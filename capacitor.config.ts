import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mpt.assurance',
  appName: 'Project Temperature',
  webDir: 'dist',
  ios: { contentInset: 'never' },
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#12302d', showSpinner: false },
  },
};

export default config;
