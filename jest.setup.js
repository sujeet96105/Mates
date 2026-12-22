/* global jest */
// Mocks for native modules and Firebase so components can render under Jest.

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const anim = { duration: () => anim, delay: () => anim, springify: () => anim };
  return { __esModule: true, default: { View, createAnimatedComponent: (c) => c }, FadeInUp: anim, LinearTransition: anim };
});

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    onForegroundEvent: jest.fn(() => jest.fn()),
    onBackgroundEvent: jest.fn(),
    getInitialNotification: jest.fn(() => Promise.resolve(null)),
    requestPermission: jest.fn(() => Promise.resolve()),
    createChannel: jest.fn(() => Promise.resolve('exports')),
    displayNotification: jest.fn(() => Promise.resolve()),
  },
  EventType: { PRESS: 1 },
  AndroidImportance: { HIGH: 4 },
}));

jest.mock('react-native-google-mobile-ads', () => {
  const React = require('react');
  const Stub = () => null;
  return {
    __esModule: true,
    default: () => ({ initialize: jest.fn(() => Promise.resolve([])) }),
    BannerAd: Stub,
    BannerAdSize: { ANCHORED_ADAPTIVE_BANNER: 'ANCHORED_ADAPTIVE_BANNER', BANNER: 'BANNER' },
    NativeAd: { createForAdRequest: jest.fn(() => Promise.reject(new Error('no ads in tests'))) },
    NativeAdView: ({ children }) => React.createElement(React.Fragment, null, children),
    NativeAsset: ({ children }) => React.createElement(React.Fragment, null, children),
    NativeAssetType: {},
    NativeMediaView: Stub,
    NativeAdEventType: {},
    TestIds: {},
  };
});

jest.mock('react-native-share', () => ({ __esModule: true, default: { open: jest.fn() } }));

jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: { DownloadDirectoryPath: '/tmp', writeFile: jest.fn(), exists: jest.fn() },
}));

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  setDoc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(() => Promise.resolve({ docs: [] })),
  query: jest.fn(),
  where: jest.fn(),
  deleteDoc: jest.fn(),
  writeBatch: jest.fn(),
  updateDoc: jest.fn(() => Promise.resolve()),
  runTransaction: jest.fn(() => Promise.resolve()),
  deleteField: jest.fn(() => 'DELETE'),
  arrayUnion: jest.fn((...v) => ({ union: v })),
  arrayRemove: jest.fn((...v) => ({ remove: v })),
  onSnapshot: jest.fn(() => jest.fn()),
}));

jest.mock('react-native-html-to-pdf', () => ({ convert: jest.fn(() => Promise.resolve({ filePath: '/tmp/x.pdf' })) }));
