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
- **Local checks:** `node --test tests` passes all 165 tests. Changed JavaScript passed `node --check` and `game.php` and `partials/header.php` passed PHP lint during implementation. The local checks did not send live actions.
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

**Step 23.1, Daddy Ranch signature card:** local ID 54 identity and portrait, a registry-backed phoenix entrance, and observed enemy destruction and self-damage through the existing queue. The user confirmed browser validation. Fixtures cover both players, an empty board, lethal self-damage, Deathrattle sequencing, batched snapshots, and cosmetic fallback.

**Step 23.2, Adrian the Lightbringer:** the user confirmed the entrance and reported missing per-minion blessings. Buff attribution now accepts matching current-HP changes when maximum HP stays unchanged and uses the registered Battlecry rather than matching text. The user confirmed browser validation. Fixtures cover both sides, stacked shields, a provable friendly self-buff, an empty board, batched snapshots, and visual fallback.

**Step 23.3, Anthony the Devourer:** card 40 uses the local portrait, a Fel Awakening entrance, Fel Strike at the existing combat impact, and Soul Devour for an observed kill-triggered buff. Fixtures cover both sides, shield, silence, missing growth, mutual death, hero attacks, batch ambiguity, failed visuals, and Deathrattle summon order. The user confirmed browser validation.

**Step 23.4, Louis Cannabis:** card 97 has Herbal Awakening and an observed-target Hotbox through the existing Confusion queue. Fixtures cover impact timing, duplicate suppression, empty and ambiguous boards, unchanged Confusion, and fallback. The user confirmed browser validation.

**Step 23.5, Tonton Cristou:** card 49 has a grove entrance and a themed summon for an attributable 2/2 Taunt arrival. Fixtures cover both sides, a nearly full and full row, multiple sources, a removed source, simultaneous buffs, batched actions, and visual fallback. The user confirmed browser validation.

**Step 23.6, Sheriff Bilie:** card 41 has a High Noon entrance and a dynamically illustrated wanted poster for a confirmed random destruction. Fixtures cover enemy reveal order, a shielded victim, removal before Deathrattle summons, missing or ambiguous victims, and standard-effect fallback. The user confirmed browser validation.

**Step 23.7, 67 time:** card 50 has a local name, rabbit portrait, and crop favoring the clock. Its start-of-turn destruction animation is unchanged. The user confirmed browser validation.

**Step 23.8, 1-mana catalogue:** eight cards have individual names and 512 × 512 WebP portraits with the sheet separators removed. The user confirmed browser validation.

**Step 23.9, 2-mana catalogue:** fourteen additional cards have individual names and 512 × 512 WebP portraits. The lower two illustrations on Sheet D are reserved for 3-mana cards. The user confirmed browser validation.

**Step 23.10, 3-mana catalogue:** 23 names and 512 × 512 WebP portraits from six sheets. IDs and mana costs verified against the public catalogue. The lower-right illustration on Sheet F remains unassigned. The user confirmed browser validation.

**Step 23.11, 4-mana catalogue:** 16 names and 512 × 512 WebP portraits from four sheets. IDs and mana costs verified against the public catalogue. The user confirmed browser validation.

**Step 23.12, 5-mana catalogue:** 12 names and 512 × 512 WebP portraits from three sheets. IDs and mana costs verified against the public catalogue. Browser confirmation is pending.

**Step 23.13, 6-mana catalogue:** 12 names and 512 × 512 WebP portraits from three sheets. IDs and mana costs verified against the public catalogue. Cards 26, 68, 72, and 94 have adjusted portrait positioning. Browser confirmation is pending.

**Step 23.14, 7-mana catalogue:** eight names and 512 × 512 WebP portraits from `images/7mana-sheet.png`. Browser confirmation is pending.

**Step 23.15, 8-mana and remaining 7-mana catalogue:** four names and 512 × 512 WebP portraits from `images/8mana-sheet.png`, including card 112 at 7 mana. Browser confirmation is pending.

**Step 23.16, 9-mana and first 10-mana portrait:** four names and 512 × 512 WebP portraits from `images/9mana-sheet.png`, including card 32 at 10 mana. Browser confirmation is pending.

**Step 23.17, final catalogue and audit:** card IDs 33, 64, and 103 have individual names and portraits. Eternal Soulguard is encoded and unassigned because no verified snapshot identifies the card definition produced by Ner’zhul’s Deathrattle. Browser confirmation is pending.

The public catalogue contains 112 definitions. All 111 positive-cost definitions have individual artwork and names. The only remaining fallback is ID 1, a zero-cost 1/1 whose deck eligibility is unverified. Of the 13 described fixed summon profiles, eight come from card abilities and five from Hero Powers. Only the summon of ID 71 by card 105 has an explicitly documented result ID. ID 71 already has a portrait and name. The other profiles cannot be counted as distinct token definitions from the available evidence.

The audit resolved all mapped paths and fallbacks and decoded 121 assets, including the frames and reserved Soulguard portrait. It found no duplicate names, paths, or byte-identical mapped portraits. All seven personalized cards are mapped. Local renderers share the catalogue and the hosted deck editor owns its own display. Two previously assigned names exceed the 80% ribbon in font measurements, Warsong Drummer (about 80.4%) and Swarm Commander (about 85.8%). The Sheriff Bilie and Adrian PNGs are the largest mapped card assets at about 2.67 MB and 2.65 MB. Earlier layout and asset mappings were preserved.

**Follow-up, tavern username:** the local fix saves the authenticated username for the profile plaque. Existing sessions pick it up after signing in again. It remains uncommitted pending browser confirmation.

**Follow-up, combined Hero Power triggers:** the validated catalogue through 4 mana was pushed as `b12d215`. The local animation fix separates the primary power, Stormbound Elemental’s area damage, and Sanguine Warlock’s leech when the snapshot supports attribution. Fixtures cover both sides and failed projectile playback. The user confirmed browser validation.

**Follow-up, Fel Cleave and lethal Daddy Ranch:** confirmed Fel Cleave activations have an untargeted fallback. Lethal Daddy Ranch plays use the catalogue’s actual sacrifice wording, and the endgame gives pending action effects time to queue before hero destruction. Fixtures cover omitted history, terminal-only results, and the endgame ordering. The user confirmed browser validation.

**Step 24.1, victory screen:** the original-ratio tavern artwork replaces the victory popup. Scene-relative controls and ambient effects support widescreen layout, keyboard focus, and reduced motion. Local Edge checks covered 1920x1080, 3440x1440, 1440x900, 1280x800, and 390x844, including navigation and the defeat route. Live match verification is pending.

**Step 24.2, defeat screen and shared result layout:** the defeat scene adds the silver crest title, a crimson Return to Tavern button, and restrained ruby light, ash, and smoke. Both outcomes share the responsive result template and CSS. Local Edge checks covered 1920x1080, 3440x1440, 1440x900, 1280x800, and 390x844, including reduced motion, keyboard focus, and guest navigation. Live match verification is pending.

## Regression pointers

- `turn-display` and `action-queue` fixtures cover turn presentation, repeated polls, reconnect, match cleanup, and queued actions. `defeat-animation` covers missing lethal events.
- `area-damage`, `hero-battlecries`, `destruction`, `battlecry-summons`, and `deathrattle-summons` cover impact ordering, Hero Powers, shields, wipes, and aftermath. `card-draw`, `mechanic-grants`, and `stat-buffs` cover hand/deck visibility and presentation holds.
- Use ability wording for live tests. The larger historical card-ID inventory is in `ROADMAP.md` at `d930152`. Its entries were collected from prior screenshots and discussion. Check current snapshots before using them as rules or adding an ability handler.
