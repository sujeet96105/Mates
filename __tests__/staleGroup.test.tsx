import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, getDoc, onSnapshot, query, runTransaction, setDoc, where } from 'firebase/firestore';

const mockUser = { uid: 'u1' };
const mockMessages = { confirm: jest.fn(), showMessage: jest.fn() };
jest.mock('../src/services/firebase', () => ({ db: {} }));
jest.mock('../src/state/AuthProvider', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../src/ui/AppMessage', () => ({ useAppMessage: () => mockMessages }));

import { AppStateProvider, useAppState } from '../src/state/AppStateProvider';

let state: ReturnType<typeof useAppState>;
const Probe = () => { state = useAppState(); return null; };

/** Starts the app with 'gone' saved as the active group while the server has `groups`. */
async function start(groups: string[], fromCache: boolean, joined: string[] = [], denied = false) {
  jest.clearAllMocks();
  await AsyncStorage.setItem('mates:user:u1:activeSessionId', 'gone');
  (collection as jest.Mock).mockImplementation((_db, ...path) => ({ path: path.join('/') }));
  (query as jest.Mock).mockImplementation(ref => ref);
  (doc as jest.Mock).mockImplementation((ref, ...path) => (path.length ? { path: path.join('/') } : { id: 'new1', path: `${ref.path}/new1` }));
  (getDoc as jest.Mock).mockResolvedValue({ exists: () => true, data: () => ({ roommates: [], categories: ['Other'] }) });
  (setDoc as jest.Mock).mockResolvedValue(undefined);
  (runTransaction as jest.Mock).mockResolvedValue(undefined);
  (onSnapshot as jest.Mock).mockImplementation((ref, a, b, c) => {
    const next = typeof a === 'function' ? a : b;
    const fail = typeof a === 'function' ? b : c;
    if (ref.path === 'users/u1/joined') {
      next({ metadata: { fromCache }, docs: joined.map(id => ({ id, data: () => ({ groupName: id, ownerUid: 'owner' }) })) });
    }
    if (ref.path === 'users/owner/sessions/gone') {
      if (denied) fail({ code: 'permission-denied' });
      else next({ metadata: { fromCache }, data: () => ({ roommates: ['A', 'B'], members: { u1: { name: 'B' } } }) });
    }
    if (ref.path === 'users/u1/sessions') {
      const snap = { metadata: { fromCache }, docs: groups.map(id => ({ id, data: () => ({ sessionName: id }) })) };
      next(snap); next(snap); // metadata changes make it fire more than once
    }
    return jest.fn();
  });
  let tree: ReactTestRenderer.ReactTestRenderer;
  await act(async () => { tree = ReactTestRenderer.create(<AppStateProvider><Probe /></AppStateProvider>); });
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise<void>(r => setTimeout(() => r(), 5)); });
  const active = state.activeSessionId;
  act(() => tree.unmount());
  return active;
}
const created = () => (setDoc as jest.Mock).mock.calls.filter(c => c[1]?.sessionName);

it('opens another group when the saved one was deleted', async () => {
  expect(await start(['flat'], false)).toBe('flat');
  expect(created()).toHaveLength(0);
});
it('creates one default group when none exist', async () => {
  expect(await start([], false)).toBe('new1');
});
it('does nothing while offline', async () => {
  expect(await start([], true)).toBe('gone');
  expect(created()).toHaveLength(0);
});

it('opens a joined group from its owner\'s account and files expenses under the owner', async () => {
  expect(await start(['flat'], false, ['gone'])).toBe('gone');
  expect(state.friends).toEqual(['A', 'B']);
  expect(state.isGroupOwner).toBe(false);
  await act(async () => { await state.addExpense({ description: 'Milk', amount: 50, paidBy: 'B', splitWith: ['A', 'B'] }); });
  expect((setDoc as jest.Mock).mock.calls.find(c => c[1]?.description)![1])
    .toMatchObject({ userId: 'owner', createdBy: 'u1', sessionId: 'gone' });
  expect(where).toHaveBeenCalledWith('userId', '==', 'owner');
});
it('goes back to an own group when access to a joined one is lost', async () => {
  expect(await start(['flat'], false, ['gone'], true)).toBe('flat');
  expect(runTransaction).toHaveBeenCalledTimes(1);
  expect(mockMessages.showMessage).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining('no longer shared') }));
});
it('keeps loading until the open group has answered', async () => {
  expect(await start(['gone'], false)).toBe('gone'); // its friends and expenses never arrive here
  expect(state.isLoading).toBe(true);
});

it('does not open expense listeners for inactive wallet previews', async () => {
  await start(['gone', 'other', 'solo'], false);
  const listeners = (onSnapshot as jest.Mock).mock.calls.filter(([ref]) => ref.path === 'expenses');
  expect(listeners).toHaveLength(1);
});
