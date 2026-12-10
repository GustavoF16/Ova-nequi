import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    restoreMocks: true,
    maxWorkers: 1,
    server: {
      deps: {
        inline: ['@ionic/angular', '@ionic/core']
      }
    },
    coverage: {
      provider: 'istanbul',
      reportsDirectory: 'coverage/vitest-pilot',
      reporter: ['text-summary', 'html', 'lcovonly']
    }
  }
});
