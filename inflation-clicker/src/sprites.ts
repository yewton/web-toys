/**
 * 画像スプライト（敵・アイテム）の名簿。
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
}

export const enemies: readonly Sprite[] = [
  { id: 'troll', label: 'トロール' },
  { id: 'moai', label: 'モアイ' },
  { id: 'golem', label: 'ゴーレム' },
  { id: 'crocodile', label: 'クロコダイル' },
  { id: 'scorpion', label: 'スコーピオン' },
  { id: 'trex', label: 'ティラノサウルス' },
  { id: 'dragon', label: 'ドラゴン' },
  { id: 'phoenix', label: 'フェニックス' },
  { id: 'villain', label: '魔導騎士' },
  { id: 'boss', label: '魔王' },
];

/** 攻撃力を押し上げる強化アイテム。取得のたびにランダムに選ぶだけで、効果に差はない。 */
export const items: readonly Sprite[] = [
  { id: 'orb', label: '力のオーブ' },
  { id: 'crystal', label: '氷晶のかけら' },
  { id: 'blade', label: '魔剣' },
  { id: 'rune', label: 'ルーンの石板' },
  { id: 'star', label: '閃光の星核' },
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
