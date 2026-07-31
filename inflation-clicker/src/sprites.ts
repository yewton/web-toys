/**
 * 敵・アイテムの名簿。
 *
 * 見た目は 1 体（1 個）につき「描き下ろし画像」と「絵文字」の 2 通りを持つ。どちらを
 * 描くかは表示設定（settings.ts）だけで決まり、抽選も進行もこの名簿の並びで動くので、
 * 設定を切り替えても中身は変わらない。
 *
 * 配信用画像は `public/inflation-clicker/images/<kind>/<id>.webp`。原画（1024px の JPEG）は
 * `inflation-clicker/assets/<kind>/` に置いてあり、`scripts/build-sprites.sh` で変換する。
 *
 * どの原画も「純黒の背景に発光する被写体」という共通のフォーマットなので、
 * 表示側（style.css）は screen 合成で背景の黒を消す前提で組んである。
 */
export interface Sprite {
  /** 画像ファイル名（拡張子なし）。敵はセーブに残る識別子でもある */
  id: string;
  /** 画像の代替テキスト。ゲーム内に名前として表示することはない */
  label: string;
  /** 絵文字表示のときに描くもの。名簿の中で重複させない（見分けが付かなくなる） */
  emoji: string;
}

export const enemies: readonly Sprite[] = [
  { id: 'troll', label: 'トロール', emoji: '🧌' },
  { id: 'moai', label: 'モアイ', emoji: '🗿' },
  { id: 'golem', label: 'ゴーレム', emoji: '🪨' },
  { id: 'crocodile', label: 'クロコダイル', emoji: '🐊' },
  { id: 'scorpion', label: 'スコーピオン', emoji: '🦂' },
  { id: 'trex', label: 'ティラノサウルス', emoji: '🦖' },
  { id: 'dragon', label: 'ドラゴン', emoji: '🐉' },
  { id: 'phoenix', label: 'フェニックス', emoji: '🐦‍🔥' },
  { id: 'villain', label: '魔導騎士', emoji: '🦹' },
  { id: 'boss', label: '魔王', emoji: '👹' },
];

/** 攻撃力を押し上げる強化アイテム。取得のたびにランダムに選ぶだけで、効果に差はない。 */
export const items: readonly Sprite[] = [
  { id: 'orb', label: '力のオーブ', emoji: '🔮' },
  { id: 'crystal', label: '氷晶のかけら', emoji: '💎' },
  { id: 'blade', label: '魔剣', emoji: '🗡️' },
  { id: 'rune', label: 'ルーンの石板', emoji: '📜' },
  { id: 'star', label: '閃光の星核', emoji: '🌟' },
];

export const defaultEnemy: Sprite = enemies[0];

/** id から敵を引く。未知の id（旧セーブなど）は undefined。 */
export function enemyById(id: string): Sprite | undefined {
  return enemies.find((e) => e.id === id);
}

export function randomEnemy(): Sprite {
  return enemies[Math.floor(Math.random() * enemies.length)];
}

export function randomItem(): Sprite {
  return items[Math.floor(Math.random() * items.length)];
}

/** 配信用画像の URL。GitHub Pages ではサブパス配信なので BASE_URL を前置する。 */
export function spriteUrl(kind: 'enemies' | 'items', id: string): string {
  return `${import.meta.env.BASE_URL}inflation-clicker/images/${kind}/${id}.webp`;
}
