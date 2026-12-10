# Magix — roadmap and verification

## Current handoff

- **Branch:** `feature/magix-refresh`. The user authorized publishing Steps 22.8–22.9 and this handoff on 2026-12-10.
- **Step 22.8, opponent nameplate:** the user approved the visual direction and moved the label to the board’s top-left. Earlier local layout fixtures passed at two viewport sizes. The final placement has no recorded live-match confirmation.
- **Step 22.9, turn UI:** includes the revised socket-traced SVG button, hero-frame illumination, countdown, and transition banners. The earlier WebP button shape was rejected in the browser. The replacement SVG passed local layout and interaction fixtures at viewport sizes 1414 × 807 and 614 × 807. User live-match confirmation is pending.
- **Local checks:** `node --test tests` passes all 143 tests. Changed JavaScript passed `node --check` and `game.php` and `partials/header.php` passed PHP lint during implementation. The local checks did not send live actions.
- **Assets to preserve:** the legacy End Turn WebPs remain in `images/ui`. The source PNGs `arcane-missile.png`, `endturnbuttons.png`, `fel-blade.png`, `fireball.png`, `lightning.png`, `magix_tavern.png`, and `mana-crystal.png` remain local under `images/`.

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

## Next

1. Validate Steps 22.8–22.9 in a browser match. Check the opponent plaque, both End Turn states, hero glow, 10s/5s urgency, timer reset at a turn change, one banner per transition, and no banner on refresh. Resize at least once, and exercise targeting and hand drag during a banner.
2. **Step 22.10, targeting and readiness.** Review actionable minion cues and valid-target feedback, including a minion with **Cannot attack**. Verify the server’s available state and mechanic markers before changing client readiness.

## Regression pointers

- `turn-display` and `action-queue` fixtures cover turn presentation, repeated polls, reconnect, match cleanup, and queued actions. `defeat-animation` covers missing lethal events.
- `area-damage`, `hero-battlecries`, `destruction`, `battlecry-summons`, and `deathrattle-summons` cover impact ordering, Hero Powers, shields, wipes, and aftermath. `card-draw`, `mechanic-grants`, and `stat-buffs` cover hand/deck visibility and presentation holds.
- Use ability wording for live tests. The larger historical card-ID inventory is in `ROADMAP.md` at `d930152`. Its entries were collected from prior screenshots and discussion. Check current snapshots before using them as rules or adding an ability handler.
