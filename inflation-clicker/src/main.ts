import './style.css';
import { initGame } from './game';
import { reloadOnServiceWorkerUpdate } from './pwa';
import { state } from './state';

// iOS Safari は viewport の user-scalable=no を無視するため、
// ピンチズーム（gesture イベント）を明示的に抑止して連打中の暴発拡大を防ぐ。
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}

initGame();

// 新しいバージョンが届いたら読み直す。連打の最中に画面が飛ばないよう、
// メニューに戻るまで待つ（進行は都度セーブされているので待っても失われない）。
reloadOnServiceWorkerUpdate(() => state.screen === 'menu');
