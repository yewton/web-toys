## Summary

<!-- What changed and why -->

## Test plan

<!--
Include only when manual verification is needed (e.g. new features, bug fixes).
Omit for text changes, dependency updates, and other mechanically verifiable changes.
-->

## Visual regression tests (ants-nest-simulator)

> [!IMPORTANT]
> Delete this entire section if the PR does **not** touch `ants-nest-simulator/` or `tests/ant-nest-*`. When it does, every item below must be checked before requesting review — CI does not run these.

- [ ] `npx playwright test ant-nest-evolution` was run locally (timestamped screenshots in `tests/screenshots/evolution-*.png`)
- [ ] Reviewed the screenshots: tunnels excavated underground and a surface mound form, growing gradually over time (no instantaneous bursts)
- [ ] `npx playwright test ant-nest-visual` passes (deterministic acceptance: soil conserved, tunnels + connected cavity + mound)
- [ ] `npx playwright test ant-nest-regression` passes on seeds 42/1/7 (exact soil conservation + no whole-substrate collapse; if a threshold is loosened, justify it in the description)
