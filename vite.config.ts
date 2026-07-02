import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE_PATH ?? (mode === 'production' ? '/web-toys/' : '/'),
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      injectRegister: 'inline',
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        main: 'index.html',
        solitaire: 'solitaire-cascade/index.html',
        ants: 'ants-nest-simulator/index.html',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['**/src/__tests__/**/*.test.ts'],
    // Nested git worktrees under .claude/ carry their own copies of these tests;
    // they are scratch branches, not part of this tree's suite.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
    reporters: ['default', 'junit'],
    outputFile: { junit: 'test-results/junit.xml' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      exclude: [
        // DOM-only module: requires document.createElement('canvas'), untestable in node env
        '**/textures.ts',
      ],
    },
  },
}));
