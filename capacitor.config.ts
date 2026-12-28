import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.lijin.renqing',
  appName: '人情账簿',
  webDir: 'dist',
  android: { backgroundColor: '#f7f8fa', allowMixedContent: false },
  plugins: { LocalNotifications: { smallIcon: 'ic_stat_ledger', iconColor: '#f56665' } },
};
export default config;
