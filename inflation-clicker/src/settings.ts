/**
 * 表示設定。ゲームの進行（state.ts）とは別物で、コース横断・撃破しても消えない。
 * そのためセーブスロットには載せず、独立したキーで持つ。
 */

/** 敵とアイテムの見た目。`image` は描き下ろし、`emoji` は絵文字。 */
export type ArtStyle = 'image' | 'emoji';

const ART_STYLE_KEY = 'inflationClicker.artStyle';
const DEFAULT_ART_STYLE: ArtStyle = 'image';

export function getArtStyle(): ArtStyle {
  try {
    return localStorage.getItem(ART_STYLE_KEY) === 'emoji' ? 'emoji' : DEFAULT_ART_STYLE;
  } catch {
    // localStorage が使えない環境では既定のまま動かす
    return DEFAULT_ART_STYLE;
  }
}

export function setArtStyle(style: ArtStyle): void {
  try {
    localStorage.setItem(ART_STYLE_KEY, style);
  } catch {
    // 保存できなくても表示自体は切り替わるので、黙って諦める
  }
}
