import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { channel: 'chrome' } }),
      instances: [{ browser: 'chromium' }]
    },
    restoreMocks: true,
    maxWorkers: 1,
    server: {
      deps: {
        inline: ['@ionic/angular', '@ionic/core']
      }
    },
    coverage: {
      provider: 'istanbul',
      reportsDirectory: 'coverage/app',
      reporter: ['text-summary', 'html', 'lcovonly']
    }
  }
});
