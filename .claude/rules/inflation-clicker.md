---
paths:
  - "inflation-clicker/**"
---

# inflation-clicker internals

Source files are heavily commented in Japanese. This rule captures only **cross-file constraints and non-obvious design decisions** — things you cannot infer from reading a single file.

## Design invariants

- **Courses differ ONLY in `hp.e`.** All density/attack tuning is global and derived from HP. The five courses are 命数-named after their own HP exponent: 無量大数 `10^68` / 摩婆羅 `10^896` / 界分 `10^7168` / 不可説不可説転 `10^(7·2^122)` / グラハム数 `10^1.7e308`. Only グラハム数 is `extreme: true` (amber warning card in menu).
- **Gameplay is three-variable and phase-free** (`state.ts` / `game.ts`): `atk.e` (per-click damage magnitude, moves only via the post-item ramp) / `atkTargetE` (ramp target, bumped one `chunkAtE` per item) / `damageE` (cumulative log10 damage; defeat at `damageE ≥ hp.e`). No fuel, phase gates, or idle trickle.
- **Dynamic density** (`config.ts`) keeps per-click gauge drain rate course-agnostic: `chunkAtE(e) = max(C0=1, e/INFL_E=100)` and `expPerBoxAt = ITEMS_PER_BOX · chunkAtE` grow in lockstep, so `consumed`-per-click stays constant across all courses. `consumedAtDamage` stretches the integral so `consumed` lands exactly on `totalSegments` at defeat.
- **Number display policy** (`format.ts`): 厳密でなくてよいが嘘にならない / 命数で数字の羅列を避ける / 無量大数を無尽蔵に並べない。Any change must preserve all three.

## Cross-file constraints

- **HP is shown only by the gauge.** No HP number is displayed anywhere in the UI; the exponent reaches the player through 攻撃力 and damage particles instead.
- **Module direction is `main → game → {ui, gaugeView, particles, hpGauge}`**, with `mechanics.ts` / `hpGauge.ts` / `config.ts` staying pure (no DOM) so they are testable under the node environment. Keep it acyclic.
- **`gaugeView.ts` is excluded from coverage** (`vite.config.ts` → `coverage.exclude`) because it is canvas-only; its pure model lives in `hpGauge.ts`, which is tested.
- **The enemy "hardening" shell is cosmetic.** `setHardening` only varies shell opacity by `damageE / hp.e` — it must never gate gameplay, or courses would stop differing solely in HP.
- **Saves are one slot per course**, keyed `inflationClicker.save.<diff>`; a defeated run clears its own slot so 「つづきから」 never resumes a finished game.
- **`window.__clicker` and the on-screen debug buttons are DEV-only** (`import.meta.env.DEV`), so production builds tree-shake them. Anything added there must stay inside that guard.
