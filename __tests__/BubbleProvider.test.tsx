import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { doc, setDoc } from 'firebase/firestore';

jest.mock('../src/native/FloatingBubble', () => ({
  __esModule: true,
  default: {
    isSupported: jest.fn(() => true),
    startBubble: jest.fn(),
    stopBubble: jest.fn(),
    canDrawOverlays: jest.fn(() => Promise.resolve(true)),
    requestOverlayPermission: jest.fn(() => Promise.resolve()),
    isEnabled: jest.fn(() => Promise.resolve(true)),
    setEnabled: jest.fn(),
    saveUserInfo: jest.fn(),
    clearUserInfo: jest.fn(),
    reportQueuedResult: jest.fn(),
    isIgnoringBatteryOptimizations: jest.fn(() => Promise.resolve(true)),
    openAppSettings: jest.fn(() => Promise.resolve()),
    setTheme: jest.fn(),
    setPoolEnabled: jest.fn(),
    getPendingExpenses: jest.fn(() => Promise.resolve([])),
    removePendingExpenses: jest.fn(),
  },
  BubbleEvents: { DISABLED: 'ON_BUBBLE_DISABLED' },
}));

let mockUser: any = { uid: 'u1', displayName: 'A', email: 'a@x.test' };
jest.mock('../src/state/AuthProvider', () => ({ useAuth: () => ({ user: mockUser, isLoading: false }) }));
jest.mock('../src/state/AppStateProvider', () => ({
  useAppState: () => ({ activeOwnerId: 'u1', activeSessionId: 's1', categories: ['Food'], friends: ['A', 'B'], isLoading: mockGroupLoading }),
}));
let mockGroupLoading = false;
const mockShowMessage = jest.fn();
const mockConfirm = jest.fn(() => Promise.resolve(true));
jest.mock('../src/ui/AppMessage', () => ({ useAppMessage: () => ({ showMessage: mockShowMessage, confirm: mockConfirm }) }));
jest.mock('../src/services/firebase', () => ({
  db: {},
  auth: { authStateReady: () => Promise.resolve(), currentUser: { uid: 'u1' } },
}));

import { BubbleProvider, useBubbleSettings } from '../src/state/BubbleProvider';
import FloatingBubbleMock from '../src/native/FloatingBubble';

const mockNative = FloatingBubbleMock as unknown as Record<string, jest.Mock>;

const flush = () => act(async () => { await new Promise<void>(r => setTimeout(() => r(), 0)); });

let ctxValue: ReturnType<typeof useBubbleSettings>;
const Probe = () => {
  ctxValue = useBubbleSettings();
  return null;
};

async function renderProvider() {
  let tree: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<BubbleProvider><Probe /></BubbleProvider>);
  });
  await flush();
  return tree!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockNative.isSupported.mockReturnValue(true);
  mockNative.canDrawOverlays.mockResolvedValue(true);
  mockNative.isEnabled.mockResolvedValue(true);
  mockNative.getPendingExpenses.mockResolvedValue([]);
  mockUser = { uid: 'u1', displayName: 'A', email: 'a@x.test' };
  (setDoc as jest.Mock).mockImplementation(() => Promise.resolve());
  (doc as jest.Mock).mockReturnValue({ id: 'doc1' });
});

describe('BubbleProvider', () => {
  it('restores the enabled state, syncs user context and starts the bubble', async () => {
    const tree = await renderProvider();
    expect(ctxValue.bubbleEnabled).toBe(true);
    expect(mockNative.saveUserInfo).toHaveBeenCalledWith('u1', 'A', 's1', ['Food'], ['A', 'B'], 'u1');
    expect(mockNative.startBubble).toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('does not overwrite the bubble\'s friends while the group is loading', async () => {
    mockGroupLoading = true;
    const tree = await renderProvider();
    mockGroupLoading = false;
    expect(mockNative.saveUserInfo).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('syncs queued bubble expenses on start, using queueId as the document id', async () => {
    mockNative.getPendingExpenses.mockResolvedValueOnce([
      { queueId: 'q1', description: 'Cab', amount: 120, paidBy: 'B', splitWith: ['A', 'B'], category: 'Travel', sessionId: 's1', userId: 'u1', date: '2026-01-04' },
      { queueId: 'q2', description: 'Other user', amount: 5, paidBy: 'X', splitWith: ['X'], sessionId: 's9', userId: 'someone-else' },
    ]);
    const tree = await renderProvider();
    await flush();
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(doc).toHaveBeenCalledWith({}, 'expenses', 'q1');
    expect((setDoc as jest.Mock).mock.calls[0][1]).toMatchObject({ description: 'Cab', date: '2026-01-04', userId: 'u1' });
    expect(mockNative.removePendingExpenses).toHaveBeenCalledWith(['q1']);
    expect(mockShowMessage).toHaveBeenCalledWith(expect.objectContaining({ title: 'Quick-add synced' }));
    act(() => tree.unmount());
  });

  it('stops the bubble and clears context when signed out', async () => {
    mockUser = null;
    const tree = await renderProvider();
    expect(mockNative.clearUserInfo).toHaveBeenCalled();
    expect(mockNative.stopBubble).toHaveBeenCalled();
    expect(mockNative.startBubble).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('turning the toggle off persists and stops the bubble', async () => {
    const tree = await renderProvider();
    await act(async () => { await ctxValue.onToggle(false); });
    expect(mockNative.setEnabled).toHaveBeenLastCalledWith(false);
    expect(ctxValue.bubbleEnabled).toBe(false);
    expect(mockNative.stopBubble).toHaveBeenCalled();
    act(() => tree.unmount());
  });
});

describe('BubbleProvider battery hint', () => {
  it('flags battery optimisation when the bubble is on and opens app settings', async () => {
    mockNative.isIgnoringBatteryOptimizations.mockResolvedValue(false);
    const tree = await renderProvider();
    expect(ctxValue.batteryRestricted).toBe(true);
    ctxValue.openBatterySettings();
    expect(mockNative.openAppSettings).toHaveBeenCalled();
    act(() => tree.unmount());
  });
});

describe('BubbleProvider permission prompt', () => {
  it('shows the custom rationale dialog and opens settings on Continue', async () => {
    mockNative.isEnabled.mockResolvedValue(false);
    mockNative.canDrawOverlays.mockResolvedValue(false);
    mockConfirm.mockResolvedValueOnce(true);
    const tree = await renderProvider();
    await act(async () => { await ctxValue.onToggle(true); });
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Allow the floating bubble', steps: expect.any(Array) }));
    expect(mockNative.requestOverlayPermission).toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('keeps the bubble off when the user taps Not now', async () => {
    mockNative.isEnabled.mockResolvedValue(false);
    mockNative.canDrawOverlays.mockResolvedValue(false);
    mockConfirm.mockResolvedValueOnce(false);
    const tree = await renderProvider();
    await act(async () => { await ctxValue.onToggle(true); });
    expect(mockNative.requestOverlayPermission).not.toHaveBeenCalled();
    expect(mockNative.setEnabled).toHaveBeenLastCalledWith(false);
    expect(ctxValue.bubbleEnabled).toBe(false);
    act(() => tree.unmount());
  });
});
