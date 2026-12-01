import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.anomdev.sangrededragon',
  appName: 'Sangre de Kanto',
  webDir: 'dist-web',
  backgroundColor: '#020617',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    CapacitorUpdater: {
      autoUpdate: 'atBackground',
      appReadyTimeout: 10000,
      resetWhenUpdate: true,
    },
    SplashScreen: {
      launchShowDuration: 0,
      backgroundColor: '#020617',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#020617',
    },
  },
};

export default config;
