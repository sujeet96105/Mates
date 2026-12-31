import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AppState, Linking, NativeModules, Platform } from 'react-native';
import storage from '@react-native-async-storage/async-storage';
import { UpdateNotice } from '../src/ui/UpdateNotice';

const availableVersion = jest.fn();
const hour = 3600000;
const originalOS = Platform.OS;
const originalState = AppState.currentState;
let tree: TestRenderer.ReactTestRenderer;
let now = 100 * hour;
const visible = () => JSON.stringify(tree.toJSON()).includes('Update available');
const mount = async () => {
  await act(async () => { tree = TestRenderer.create(<UpdateNotice />); });
};
const press = async (title: string) => {
  await act(async () => {
    await tree.root.findAll(n => n.props.accessibilityLabel === title && n.props.onPress)[0].props.onPress();
  });
};

beforeEach(async () => {
  jest.clearAllMocks();
  now += 100 * hour;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  Platform.OS = 'android';
  AppState.currentState = 'active';
  NativeModules.BillBuddyUpdates = { availableVersion };
  availableVersion.mockReset().mockResolvedValue(18);
  await storage.clear();
});

afterEach(() => {
  act(() => tree.unmount());
  Platform.OS = originalOS;
  AppState.currentState = originalState;
  delete NativeModules.BillBuddyUpdates;
  jest.restoreAllMocks();
});

it('only opens the store after an explicit tap', async () => {
  await mount();
  expect(visible()).toBe(true);
  expect(Linking.openURL).not.toHaveBeenCalled();
  await press('Update');
  expect(Linking.openURL).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=com.billbuddy.app');
});

it('respects Later across remounts, and reminds after a day', async () => {
  await mount();
  await press('Later');
  expect(visible()).toBe(false);
  act(() => tree.unmount());
  now += hour;
  await mount();
  expect(visible()).toBe(false);
  expect(availableVersion).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
  now += 23 * hour;
  await mount();
  expect(visible()).toBe(true);
  expect(Linking.openURL).not.toHaveBeenCalled();
});

it('shows a newer version even when the prior one was dismissed', async () => {
  await mount();
  await press('Later');
  act(() => tree.unmount());
  availableVersion.mockResolvedValue(19);
  now += 6 * hour;
  await mount();
  expect(visible()).toBe(true);
});

it('does not interrupt an offline or up-to-date user', async () => {
  availableVersion.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(0);
  await mount();
  expect(visible()).toBe(false);
  act(() => tree.unmount());
  now += hour;
  await mount();
  expect(visible()).toBe(false);
  expect(availableVersion).toHaveBeenCalledTimes(2);
});
