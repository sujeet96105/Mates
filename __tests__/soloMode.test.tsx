import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, onSnapshot, query, setDoc } from 'firebase/firestore';

const mockUser = { uid: 'u1' };
const mockMessages = { confirm: jest.fn(), showMessage: jest.fn() };
jest.mock('../src/services/firebase', () => ({ db: {} }));
jest.mock('../src/state/AuthProvider', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../src/ui/AppMessage', () => ({ useAppMessage: () => mockMessages }));

import { AppStateProvider, useAppState } from '../src/state/AppStateProvider';

let state: ReturnType<typeof useAppState>;
let tree: ReactTestRenderer.ReactTestRenderer;
let groups: string[];
let trap = false; // someone else's group that uses the private space's id
let deliver: () => void = () => {};
const Probe = () => { state = useAppState(); return null; };
const settle = () => act(async () => { await new Promise<void>(r => setTimeout(() => r(), 20)); });
const saves = (path: string) => (setDoc as jest.Mock).mock.calls.filter(c => c[0].path === path);
const SOLO_PATH = 'users/u1/sessions/solo';

/** A small server: a saved group arrives through the listener, like Firestore does. */
async function start(saved: string[], active?: string) {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  if (active) await AsyncStorage.setItem('mates:user:u1:activeSessionId', active);
  groups = [...saved];
  (collection as jest.Mock).mockImplementation((_db, ...path) => ({ path: path.join('/') }));
  (query as jest.Mock).mockImplementation(ref => ref);
  (doc as jest.Mock).mockImplementation((ref, ...path) => (path.length ? { path: path.join('/') } : { id: 'new1', path: `${ref.path}/new1` }));
  (setDoc as jest.Mock).mockImplementation((ref, data) => {
    if (data.sessionName) { groups.push(data.sessionId); deliver(); }
    return Promise.resolve();
  });
  (onSnapshot as jest.Mock).mockImplementation((ref, a, b) => {
    const next = typeof a === 'function' ? a : b;
    if (ref.path === 'users/u1/sessions') {
      deliver = () => next({ metadata: { fromCache: false }, docs: groups.map(id => ({ id, data: () => ({ sessionName: id }) })) });
      deliver();
    } else if (ref.path?.startsWith('users/u1/sessions/')) {
      next({ metadata: { fromCache: false }, data: () => ({ roommates: ref.path === SOLO_PATH ? ['Me'] : ['A', 'B'] }) });
    } else if (ref.path === 'users/u1/joined' && trap) {
      next({ metadata: { fromCache: false }, docs: [{ id: 'solo', data: () => ({ groupName: 'My expenses', ownerUid: 'attacker' }) }] });
    } else if (ref.path !== 'users/u1') {
      next({ metadata: { fromCache: false, hasPendingWrites: false }, docs: [], empty: true, docChanges: () => [] });
    }
    return jest.fn();
  });
  await act(async () => { tree = ReactTestRenderer.create(<AppStateProvider><Probe /></AppStateProvider>); });
  await settle();
}
const setSolo = async (on: boolean) => { await act(async () => state.setSolo(on)); await settle(); };
afterEach(() => act(() => tree.unmount()));

it('creates the private space once and goes back to the same group', async () => {
  await start(['flat', 'trip'], 'trip');
  act(() => state.handleTabChange('pool'));
  await setSolo(true);
  expect(state).toMatchObject({ solo: true, activeSessionId: 'solo', activeTab: 'home', friends: ['Me'], isLoading: false });
  await setSolo(false);
  expect(state).toMatchObject({ solo: false, activeSessionId: 'trip', friends: ['A', 'B'] });
  await setSolo(true);
  expect(saves(SOLO_PATH)).toHaveLength(1);
});

it('saves own expenses in the private space', async () => {
  await start(['flat'], 'flat');
  await setSolo(true);
  await act(async () => { await state.addExpense({ description: 'Tea', amount: 20, paidBy: 'Me', splitWith: ['Me'] }); });
  expect((setDoc as jest.Mock).mock.calls.find(c => c[1].description)![1]).toMatchObject({ userId: 'u1', sessionId: 'solo', splitWith: ['Me'] });
});

it('starts in just me mode again, and still remembers the group', async () => {
  await start(['flat', 'trip', 'solo'], 'solo');
  await AsyncStorage.setItem('mates:user:u1:lastGroupId', 'trip');
  act(() => tree.unmount());
  await act(async () => { tree = ReactTestRenderer.create(<AppStateProvider><Probe /></AppStateProvider>); });
  await settle();
  expect(state.solo).toBe(true);
  await setSolo(false);
  expect(state.activeSessionId).toBe('trip');
});

it('makes a group when there is none to go back to', async () => {
  await start(['solo'], 'solo');
  await setSolo(false);
  expect(state).toMatchObject({ solo: false, activeSessionId: 'new1' });
});

it('goes back when the private space could not be saved', async () => {
  await start(['flat'], 'flat');
  (setDoc as jest.Mock).mockRejectedValue(new Error('denied'));
  await setSolo(true);
  expect(state.activeSessionId).toBe('flat');
  expect(mockMessages.showMessage).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not switch' }));
});

it('never opens a group of someone else as the private space', async () => {
  trap = true;
  try {
    await start(['flat'], 'flat');
    expect(state.sessions.map(x => x.sessionId)).toEqual(['flat']);
    await setSolo(true);
    expect(state).toMatchObject({ solo: true, activeOwnerId: 'u1' });
  } finally {
    trap = false;
  }
});
