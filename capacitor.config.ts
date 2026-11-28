import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vervechat.app',
  appName: 'VerveChat',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0B1114',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
