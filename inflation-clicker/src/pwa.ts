/**
 * 新しいバージョンがデプロイされたときに、ページを自動で読み直す仕組み。
 *
 * このアプリは Service Worker が資産を配る。SW 自体は skipWaiting + clientsClaim
 * （`vite.config.ts` の workbox 設定）で新版へ入れ替わるが、**開いているページは
 * 読み込み済みの JS/CSS で動き続ける**ので、それだけでは「デプロイしたのに古いまま」
 * になる。交代を検知して読み直すところまでやって初めて更新が届く。
 */

/**
 * SW が新版に交代したらページを読み直す。
 *
 * `isSafeToReload` が false を返す間は待つ。プレイ中に画面が飛ぶのを避けるため。
 */
export function reloadOnServiceWorkerUpdate(isSafeToReload: () => boolean): void {
  if (!('serviceWorker' in navigator)) return;
  // 初回訪問（まだ SW の管理下にない）では登録の完了時にも controllerchange が飛ぶ。
  // そこで読み直すと初回だけ無駄なリロードが入るので、既に管理下のときだけ購読する。
  if (!navigator.serviceWorker.controller) return;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const tryReload = (): void => {
      if (isSafeToReload()) {
        window.location.reload();
        return;
      }
      window.setTimeout(tryReload, 1000);
    };
    tryReload();
  });
}
