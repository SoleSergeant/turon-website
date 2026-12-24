import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ExpoConfig } from 'expo/config';

// Android compares versionCode: raise both for every release (scripts/apk.sh prints them).
const VERSION = '1.0.7';
const VERSION_CODE = 8;
// Firebase's file for notifications. Without it the app builds and says notifications aren't set up.
const firebase = existsSync(join(__dirname, 'google-services.json'));

const config: ExpoConfig = {
  name: 'Turon Admin',
  slug: 'turon-admin',
  scheme: 'turonadmin',
  version: VERSION,
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  android: {
    package: 'one.turon.admin',
    versionCode: VERSION_CODE,
    adaptiveIcon: { foregroundImage: './assets/adaptive.png', backgroundColor: '#013399' },
    allowBackup: false, // the login must not travel in phone backups
    // Added by the framework, not used here.
    blockedPermissions: ['RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE'].map(p => `android.permission.${p}`),
    ...(firebase ? { googleServicesFile: './google-services.json' } : {}),
  },
  plugins: [
    ['expo-camera', { cameraPermission: 'Turon Admin uses the camera to scan check-in codes.', recordAudioAndroid: false }],
    ['expo-notifications', { icon: './assets/notification.png', color: '#013399' }],
    ['expo-splash-screen', { image: './assets/adaptive.png', imageWidth: 180, backgroundColor: '#013399' }],
    'expo-secure-store',
    'expo-web-browser',
    'expo-font',
  ],
  extra: { versionCode: VERSION_CODE, push: firebase },
};
export default config;
