import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import storage from '@react-native-async-storage/async-storage';
import { setDoc } from 'firebase/firestore';
import { pendingDrafts, stageDrafts, type Draft } from '../src/data/outbox';
import { useOutbox } from '../src/state/useOutbox';

jest.mock('../src/services/firebase', () => ({ db: {} }));

const row: Draft = {
  firestoreId: 'bubble-1', description: 'Tea', paidBy: 'A', splitWith: ['A', 'B'],
  amount: 50, userId: 'owner', createdBy: 'member', sessionId: 'flat',
  date: '2026-12-30', time: '10:00', category: 'Food',
};

function Wallet({ synced, bills }: { synced: boolean; bills: Draft[] }) {
  useOutbox('member', 'owner', 'flat', synced, bills);
  return null;
}

it.each([true, false])('restores a local draft on launch, server has document = %s', async exists => {
  await storage.clear();
  (setDoc as jest.Mock).mockReset().mockResolvedValue(undefined);
  await stageDrafts('member', [row, { ...row, firestoreId: 'bubble-2', sessionId: 'other' }]);
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => { tree = TestRenderer.create(<Wallet synced={false} bills={[]} />); });
  expect(setDoc).not.toHaveBeenCalled();
  const bills = exists ? [{ ...row, description: 'Already edited' }] : [];
  await act(async () => { tree.update(<Wallet synced bills={bills} />); });
  expect(setDoc).toHaveBeenCalledTimes(exists ? 0 : 1);
  expect(await pendingDrafts('member')).toMatchObject([{ firestoreId: 'bubble-2' }]);
  act(() => tree.unmount());
});
