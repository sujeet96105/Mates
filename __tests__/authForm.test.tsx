import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockAuth = {
  googleLogin: jest.fn(() => Promise.resolve(null)),
  login: jest.fn((): Promise<string | null> => Promise.resolve(null)), register: jest.fn(() => Promise.resolve(null)),
  resetUserPassword: jest.fn(() => Promise.resolve(null)),
};
jest.mock('../src/native/GoogleLogin', () => ({ googleAvailable: true }));
jest.mock('../src/services/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/state/AuthProvider', () => ({ useAuth: () => mockAuth }));
import { AuthContainer } from '../src/screens/AuthScreens';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let tree: ReactTestRenderer.ReactTestRenderer;
const field = (label: string) => tree.root.findAll(n => n.props.label === label && typeof n.props.onChangeText === 'function')[0];
const type = (label: string, v: string) => act(() => field(label).props.onChangeText(v));
const press = (title: string) => act(async () => { await tree.root.findAll(n => n.props.title === title && n.props.onPress)[0].props.onPress(); });
const tab = (text: string) => act(() => tree.root.findAll(n => n.props.accessibilityRole === 'tab' && n.props.onPress && JSON.stringify(n.findAll(c => c.props.children === text).length) !== '0')[0].props.onPress());
const shown = () => JSON.stringify(tree.toJSON());
beforeEach(() => {
  jest.clearAllMocks();
  act(() => { tree = ReactTestRenderer.create(<SafeAreaProvider initialMetrics={metrics}><AuthContainer /></SafeAreaProvider>); });
});
afterEach(() => act(() => tree.unmount()));

it('keeps what was typed after a wrong password, and cleans the email', async () => {
  mockAuth.login.mockResolvedValueOnce('Incorrect email or password.');
  type('Email', ' Aman@Gmail.com ');
  type('Password', 'wrong1');
  await press('Log in');
  expect(mockAuth.login).toHaveBeenCalledWith('aman@gmail.com', 'wrong1');
  expect(shown()).toContain('Incorrect email or password.');
  expect(field('Password').props.value).toBe('wrong1');
});

it('checks the sign-up form and then says to check the email', async () => {
  tab('Sign up');
  type('Your name', 'Aman');
  type('Email', 'aman@gmail.com');
  type('Password', '123');
  await press('Create account');
  expect(mockAuth.register).not.toHaveBeenCalled();
  type('Password', '12345678');
  await press('Create account');
  expect(mockAuth.register).toHaveBeenCalledWith('aman@gmail.com', '12345678', 'Aman');
  expect(shown()).toContain('Check your email');
});

it('offers Google without requiring a password on both tabs', async () => {
  for (const mode of ['Log in', 'Sign up']) {
    tab(mode);
    await act(async () => {
      await tree.root.findAll(n => n.props.accessibilityLabel === 'Continue with Google' && n.props.onPress)[0].props.onPress();
    });
  }
  expect(mockAuth.googleLogin).toHaveBeenCalledTimes(2);
  expect(mockAuth.register).not.toHaveBeenCalled();
});
