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
- **Sprites are opaque JPEGs whose background is removed at render time, not by an alpha channel.** All artwork is "glowing subject on pure black". Alpha-channel approaches were rejected because segmentation (rembg) cuts off the glow, and luminance-derived alpha erases black-on-black subjects (dragon, villain, the rune tablet).
- **Enemies and items hide that black background by opposite means, and the reason is overlap.** The enemy uses `mix-blend-mode: screen` against `--page-bg`, which erases the background exactly — but two screened sprites stacked on each other just add light, and an item spawned over the enemy became invisible. So the item is drawn opaque and only its square edge is feathered by a circular `mask-image`: over the page the residual 4/255 difference is imperceptible, and over the enemy it punches a dark hole that makes the pickup obvious. Do not "unify" these two.
- **The enemy's screen blend needs three things to hold together** or a black square appears: `#arena` keeps `isolation: isolate` **and** an opaque `--page-bg` background; `--page-bg` matches `html, body`; and the build script normalizes each source's black point and feathers the frame edge.
- **Overlays on top of a screened sprite must not themselves use `screen`.** `.enemy-aura` uses `color-dodge` precisely because `screen` would also lift the black background into a visible grey disc.
- **Both art styles are always in the DOM; only CSS decides which one shows.** Every enemy and item carries an image *and* an emoji, and `body.art-emoji` swaps the pair. Sprite images are not fetched at all in emoji mode.
- **Emoji mode must not add per-paint work to the enemy**, because it is a 200px+ colour bitmap rather than a texture. Every click steps `--hit` through 20 values, so anything that forces a repaint of the glyph is paid ~20× per click and stops keeping up under sustained tapping — measured on Firefox mobile, and invisible in Chrome, where the same markup holds 60fps. So the hardening glow is an opacity-driven gradient layered *behind* the glyph, not `text-shadow`, and the hit flash (`filter: brightness`) is dropped, leaving only the compositor-friendly `translate` vibration. Removing those took raster time from 28ms to 5ms per 3s of tapping. The same effects are fine in image mode: scaling and filtering an `<img>` is a texture operation.
- **The emoji also needs the inverse blending of the sprite**, having real transparency where the sprite has opaque black: no `screen` blend (it would wash dark emoji into the page), and the aura sits behind rather than on top (`color-dodge` over nothing renders as a floating grey slab).
- **`build-sprites.sh` normalizes item size but not enemy size.** Items always appear in the same box, so per-artwork size differences read as sloppiness; enemies appear one at a time, so their original framing is kept. The item's normalized fill (70%) and the CSS mask radius are a matched pair — changing one without the other either clips the artwork or leaves a hard edge.
- **The `title` set is a full-bleed backdrop, not a sprite**, so it opts out of the black-point pass: its dark smoke gradients *are* the artwork and crushing them to black destroys it. It is also the one image that carries text on top, so `#menuScreen` layers a scrim gradient over it — readability must not depend on how bright the generated artwork happens to come out. The source is portrait and gets cropped on landscape viewports, which is why `background-position` is bottom-anchored: the glow lives at the bottom edge.
- **Everything under `public/inflation-clicker/` except `manifest.json` is generated**, not hand-made. Sources live in `inflation-clicker/assets/` (never served); `scripts/build-sprites.sh` produces `images/<set>/*.webp` and `scripts/build-clicker-icons.sh` produces the icon PNGs. Both are run by hand when the artwork changes, so ImageMagick / cwebp / pngquant are not CI dependencies.
- **The icon source is a black rounded badge floating on white**, which is wrong for a PWA icon; `build-clicker-icons.sh` flood-fills that surround to the page black before resizing. It emits `any` icons cropped to the badge and separate `maskable` icons that keep the source's outer margin, because a maskable icon gets cropped to a circle and the tight crop would lose the artwork's edges.
- **Saves are one slot per course**, keyed `inflationClicker.save.<diff>`; a defeated run clears its own slot so 「つづきから」 never resumes a finished game.
- **`window.__clicker` and the on-screen debug buttons are DEV-only** (`import.meta.env.DEV`), so production builds tree-shake them. Anything added there must stay inside that guard.
