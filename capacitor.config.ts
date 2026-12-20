import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.colhodm.vintner',
  appName: 'Vintner',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#17130f',
    preferredContentMode: 'mobile',
  },
};

export default config;
