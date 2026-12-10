import { playwright } from '@vitest/browser-playwright';
import { mergeConfig } from 'vitest/config';
import base from './vitest.config';

export default mergeConfig(base, {
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { channel: 'chrome' } }),
      instances: [{ browser: 'chromium' }]
    },
    coverage: { reportsDirectory: 'coverage/vitest-browser' }
  }
});
