import { Linking, Platform } from 'react-native';

export const PRIVACY_POLICY_URL = 'https://zentiq-b5d40.web.app/privacy-policy';

export async function openPrivacyPolicy(): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const electronBridge = (window as any).electronPrinter;
    if (electronBridge && typeof electronBridge.openExternal === 'function') {
      await electronBridge.openExternal(PRIVACY_POLICY_URL);
      return;
    }
    window.open(PRIVACY_POLICY_URL, '_blank', 'noopener,noreferrer');
    return;
  }
  await Linking.openURL(PRIVACY_POLICY_URL);
}
