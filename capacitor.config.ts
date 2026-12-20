import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mpt.assurance',
  appName: 'MPT Assurance',
  webDir: 'dist',
  ios: { contentInset: 'never' },
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#0f0f0e', showSpinner: false },
  },
};

export default config;
