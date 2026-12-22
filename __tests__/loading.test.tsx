import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Image } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ScreenSkeleton } from '../src/ui/Skeleton';
import SplashScreen from '../src/ui/SplashScreen';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 30, left: 0, right: 0, bottom: 0 } };
const render = (el: React.ReactElement) => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  act(() => { tree = ReactTestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{el}</SafeAreaProvider>); });
  return tree;
};
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it.each(['home', 'expenses', 'pool', 'balances', 'borrow'] as const)('%s skeleton explains a slow connection', tab => {
  const tree = render(<ScreenSkeleton tab={tab} />);
  expect(JSON.stringify(tree.toJSON())).not.toContain('internet');
  act(() => { jest.advanceTimersByTime(8100); });
  expect(JSON.stringify(tree.toJSON())).toContain('internet');
  act(() => tree.unmount());
});

it('splash shows the logo', () => {
  const tree = render(<SplashScreen />);
  expect(tree.root.findAllByType(Image)).toHaveLength(1);
  act(() => tree.unmount());
});
