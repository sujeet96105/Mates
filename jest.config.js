module.exports = {
  preset: 'react-native',
  setupFiles: ['<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|react-native-safe-area-context|react-native-svg|react-native-google-mobile-ads|@react-native-async-storage|@notifee|firebase)/)',
  ],
};
