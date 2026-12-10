# Magix — roadmap and verification

## Current handoff

- **Branch:** `feature/magix-refresh`. The user authorized publishing Steps 22.8–22.9 and this handoff on 2026-12-10.
- **Steps 22.8–22.9:** the user confirmed browser validation and publishing for the top-left opponent nameplate and turn UI.
- **Step 22.11, tavern scene:** the user approved moving on from the responsive 16:9 tavern scene. Pushed as `cecf078`. The existing chat uses an interim layout.
- **Step 22.12, tavern menu controls:** the user confirmed the gold wordmark, bronze controls, username plaque, and secondary Logout link in the browser. Pushed as `39325a6`.
- **Step 22.13, tavern chat:** the user confirmed the blackboard-only chat and its final perspective alignment in the browser. Pushed as `8b93f8c`.
- **Step 22.14, fireplace:** the user confirmed the localized firelight, brighter rising embers, and faster sparks that glide outward as they fade. Pushed as `6a5e355`.
- **Step 22.15, lantern and candle lighting:** the user confirmed the localized flicker on the lanterns and candles, including both window lanterns. Pushed as `fadd2d8`.
- **Step 22.16, additional atmosphere:** the user confirmed the staggered twinkles on five painted window stars. Pushed as `e3b2094`.
- **Step 22.17, final polish:** the user confirmed the final tavern pass in the browser. The menu skips gameplay-only assets, the Play idle glow pauses with the scene, and keyboard focus is clearer. The tavern polish phase is complete.
- **Local checks:** `node --test tests` passes all 143 tests. Changed JavaScript passed `node --check` and `game.php` and `partials/header.php` passed PHP lint during implementation. The local checks did not send live actions.
- **Assets to preserve:** the legacy End Turn WebPs remain in `images/ui`. The tavern scene uses the tracked `images/magix_tavern.png`. The other source PNGs remain local under `images/`.

## Shipped milestones

| Step | Scope and verification |
| --- | --- |
| 21 | Snapshot-driven animation families and queue cleanup. Mechanics, stats, board changes, hand/deck effects, mana changes, and lethal sequencing. The user reported no issues during broad match testing. The mutual area-Deathrattle fix shipped as `1aa580a` after user approval and has a dedicated fixture. |
| 22.1 | Enemy hand bounds and overlap, friendly mana crystals, and source-row recentering after a Confusion pull. Pushed as `ebf51b3`. The user confirmed the crystals and approved the placement and pull follow-up. |
| 22.2 | Responsive Hero Power inspection on both sides. Pushed as `e5a49c1` after user approval. The complete user-supplied Magix descriptions shipped with 22.3. |
| 22.3–22.4 | Shared activation, themed summons, Druid healing, and Hunter, Priest and Warlock effects. User confirmed playback. Pushed as `9db1e4f` and `e4a71d7`. |
| 22.5 | Mage missiles and the validated leech follow-up. Pushed as `521ead6` and `1ddad15`. |
| 22.6 | Fel Cleave and separate after-power area damage, then Mage’s fallback projectile, shadow destruction, immediate Confusion attacks, Hero Power clicks during mana gain, and the new fireball sprite. User approved pushes `d4f13bd` and `0f84bcd`. |
| 22.7 | Shaman’s delayed hit and illustrated lightning bolt. User approved push `d930152`. |

## Roadmap closeout

The user closed the planned work after Step 22.17 and moved to individual tweaks. Step 22.10, targeting and readiness, was retired from the plan at the user’s direction.

The user confirmed the first follow-up tweak in the browser. The full-card frame now sits over the portrait so the name ribbon covers the artwork edge.

## Regression pointers

- `turn-display` and `action-queue` fixtures cover turn presentation, repeated polls, reconnect, match cleanup, and queued actions. `defeat-animation` covers missing lethal events.
- `area-damage`, `hero-battlecries`, `destruction`, `battlecry-summons`, and `deathrattle-summons` cover impact ordering, Hero Powers, shields, wipes, and aftermath. `card-draw`, `mechanic-grants`, and `stat-buffs` cover hand/deck visibility and presentation holds.
- Use ability wording for live tests. The larger historical card-ID inventory is in `ROADMAP.md` at `d930152`. Its entries were collected from prior screenshots and discussion. Check current snapshots before using them as rules or adding an ability handler.
