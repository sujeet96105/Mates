import { NativeModules, Platform } from 'react-native';

export const googleAvailable = Platform.OS === 'android' && !!NativeModules.BillBuddyGoogle?.choose;

export function googleOnly(user: { providerData?: { providerId: string }[] }) {
  const providers = user.providerData ?? [];
  return providers.some(p => p.providerId === 'google.com') && !providers.some(p => p.providerId === 'password');
}
