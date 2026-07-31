import { configDefaults, defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE_PATH ?? (mode === 'production' ? '/web-toys/' : '/'),
  // 開発サーバーを LAN・トンネル越しに開くための任意設定（未設定なら vite の既定 = localhost のみ）。
  // 例: VITE_DEV_HOST=0.0.0.0 VITE_ALLOWED_HOSTS=example.trycloudflare.com npm run dev
  server: {
    host: process.env.VITE_DEV_HOST,
    allowedHosts: process.env.VITE_ALLOWED_HOSTS?.split(','),
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      injectRegister: 'inline',
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,webp}'],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        // 新しい SW に開いているページを掌握させる。これが無いと skipWaiting で
        // 活性化しても既存のページは古い SW に紐づいたままで、全タブを閉じるまで
        // 古い資産が配られ続ける。ページ側の再読み込み契機 (pwa.ts) もこれが前提。
        clientsClaim: true,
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
        clicker: 'inflation-clicker/index.html',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['**/src/__tests__/**/*.test.ts'],
    // git worktree は .claude/worktrees/ 配下に作られる（checkout-pr-worktree などが使う）。
    // そこにはリポジトリ全体の複製が入るので、除外しないと include が他ブランチのテストまで
    // 拾い、同じスイートが worktree の数だけ重複実行される。
    exclude: [...configDefaults.exclude, '**/.claude/**'],
    reporters: ['default', 'junit'],
    outputFile: { junit: 'test-results/junit.xml' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      exclude: [
        // DOM-only module: requires document.createElement('canvas'), untestable in node env
        '**/textures.ts',
        // Canvas-only renderer for the HP gauge; its pure model lives in hpGauge.ts (tested)
        '**/gaugeView.ts',
      ],
    },
  },
}));
