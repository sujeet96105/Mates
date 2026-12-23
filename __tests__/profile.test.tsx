import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockAuth = {
  user: { uid: 'u1', displayName: 'Aman', email: 'a@gmail.com' }, 
  updateProfile: jest.fn(() => Promise.resolve(null)), deleteAccount: jest.fn((): Promise<string | null> => Promise.resolve(null)),
};
jest.mock('../src/services/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/state/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('../src/state/BubbleProvider', () => ({
  useBubbleSettings: () => ({ isSupported: true, bubbleEnabled: true, isLoading: false, batteryRestricted: true, onToggle: jest.fn(), openBatterySettings: jest.fn() }),
}));
import UserProfile from '../src/screens/UserProfile';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let tree: ReactTestRenderer.ReactTestRenderer;
const press = (label: string) => act(async () => {
  await tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0].props.onPress();
});
beforeEach(async () => {
  jest.clearAllMocks();
  await act(async () => {
    tree = ReactTestRenderer.create(<SafeAreaProvider initialMetrics={metrics}><UserProfile onOpenGuide={jest.fn()} onLogout={jest.fn()} /></SafeAreaProvider>);
  });
});
afterEach(() => act(() => tree.unmount()));

it('asks for the password before deleting the account', async () => {
  await press('Delete my account');
  await press('Delete forever');
  expect(mockAuth.deleteAccount).not.toHaveBeenCalled();
  act(() => tree.root.findAll(n => typeof n.props.onChangeText === 'function')[0].props.onChangeText('secret1'));
  mockAuth.deleteAccount.mockResolvedValueOnce('Incorrect password.');
  await press('Delete forever');
  expect(mockAuth.deleteAccount).toHaveBeenCalledWith('secret1');
  expect(JSON.stringify(tree.toJSON())).toContain('Incorrect password.');
});

it('saves a trimmed name and refuses an empty one', async () => {
  await press('Edit name');
  const field = () => tree.root.findAll(n => typeof n.props.onChangeText === 'function')[0];
  act(() => field().props.onChangeText('  '));
  await press('Save');
  expect(mockAuth.updateProfile).not.toHaveBeenCalled();
  act(() => field().props.onChangeText(' Sahil '));
  await press('Save');
  expect(mockAuth.updateProfile).toHaveBeenCalledWith('Sahil');
});
