/**
 * 仮数 (m) と指数 (e) で巨大数を表す軽量クラス。
 * 値は常に `m × 10^e`（1 <= m < 10、または m === 0）に正規化される。
 * HP・攻撃力・1 発のダメージなど「表示する巨大数」を保持するのが役割で、
 * 累積ダメージだけは指数だけを持つ素の number（`state.damageE`）として
 * `mechanics.ts` の `logAdd` で加算する（指数がオーバーフローしないため）。
 */
export class BigNum {
  m: number;
  e: number;

  constructor(mantissa: number, exponent: number) {
    if (Number.isNaN(mantissa) || Number.isNaN(exponent)) {
      this.m = 0;
      this.e = 0;
    } else {
      this.m = mantissa;
      this.e = exponent;
      this.normalize();
    }
  }

  /** 仮数を 1 <= m < 10 に収め、はみ出した桁を指数へ繰り上げる。 */
  normalize(): void {
    if (this.m === 0) {
      this.e = 0;
      return;
    }
    if (Math.abs(this.m) < 1e-10) {
      this.m = 0;
      this.e = 0;
      return;
    }
    const adjustE = Math.floor(Math.log10(this.m));
    if (adjustE !== 0) {
      this.m /= Math.pow(10, adjustE);
      this.e += adjustE;
    }
    if (this.m >= 10) {
      this.m /= 10;
      this.e += 1;
    }
  }

  /** this < other → -1, this === other → 0, this > other → 1。 */
  cmp(other: BigNum): number {
    if (this.m === 0 && other.m === 0) return 0;
    if (this.m === 0) return -1;
    if (other.m === 0) return 1;
    if (this.e > other.e) return 1;
    if (this.e < other.e) return -1;
    if (this.m > other.m) return 1;
    if (this.m < other.m) return -1;
    return 0;
  }

  isZero(): boolean {
    return this.m === 0 && this.e === 0;
  }
}
