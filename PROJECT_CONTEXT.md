# Magix — technical handoff

See [ROADMAP.md](ROADMAP.md) for the current checkpoint, shipped milestones, verification, and next tasks. See [AGENTS.md](AGENTS.md) for the development agreement.

## Setup and server

- Local setup is Windows PowerShell, VS Code, Firefox, PHP 8.3 with OpenSSL, and Node for fixtures. From the repository root, run `php -S localhost:8000`. There is no build step.
- `ajax-state.php` polls normally every second and retries errors after three seconds. `ajax-game.php` forwards actions. The PHP client throttles calls at 250 ms and `GameAPI` uses a 300 ms cooldown and one in-flight request. A busy Hero Power click can wait for that slot. Duplicate clicks share the request, and an ended turn, spent power, or dead hero cancels it before dispatch.
- Snapshots include `stateCounter`, `latestActions`, `yourTurn`, `remainingTurnTime`, `board`, `hand`, hero class and HP/mana values, deck counts and `heroPowerAlreadyUsed`. The opponent object exposes its board, hand size, name, class and resource values. Enemy hand identities are private. Readiness and spent-power fields are used where available.
- A minion's `uid` identifies the instance and `id` identifies the card definition. Typical fields are `atk`, `hp`, `baseHP`, `cost`, `mechanics`, and `state`. The client uses `baseHP` as maximum health.
- Actions include `PLAY` with `uid`, `ATTACK` with `uid` and `targetuid`, `HERO_POWER`, `END_TURN`, and surrender. Hero attack targets arrive as 0 or, in some events, null. There is no per-hit Mage target order in the inspected event data.

## Client structure and sequencing

- Classic scripts load through `partials/header.php`. `StateDiff` precedes `AbilityInterpreter`. Load queue, overrides, effects, and combat before `animations.js`. `game-js.js` wires the listeners and renders last.
- `GameState` validates and rejects stale/equal counters, retains previous/current snapshots, and notifies subscribers synchronously. `GameEvents` sorts and deduplicates fresh actions and ignores opening history. A single poll may contain several actions. `StateDiff` reports observed board ownership, arrivals, departures, stat and mechanic changes, hero resources, and hand/deck changes. `AbilityInterpreter` attributes supported effects using those facts and the action text.
- `GameAnimations` prepares effects before `BoardRenderer` reconciles the DOM. `AnimationQueue` serializes playback and catches handler errors. `AnimationOverrides` holds health, attack, and mechanic appearance through impact. `AnimationCombat` owns attack geometry and combat playback. `AnimationEffects` provides reusable visual primitives. Keep each pending element and hold tied to its own queued work.
- `BoardRenderer` reconciles by UID, FLIP-animates siblings, and preserves pending deaths or summons until playback. Pending summons stay outside the flex row while hidden. Enemy card plays reveal before summoning. Hero Power summons use their own charge and transfer. Confusion and control reserve the old slot through the pull. An immediate attack can follow a uniquely observed Confusion transfer in the same poll and rebind to the new slot.
- `CardDefinitions`, `CardCatalog`, `CardArt`, `CardRenderer`, and `CardPreview` share definitions, art, and previews. `Targeting` uses a pointer-transparent SVG arrow and rechecks readiness and the turn on release. Hand play uses native drag. Appearance holds should only affect what is drawn.
- For terminal wins or losses, the game waits for queued animations before hero destruction. If an action response omits a finishing friendly attack, `GameAPI` can synthesize its presentation when HP crosses zero. For an omitted enemy finisher, only a unique compatible continuation of the last observed nonlethal hero attack is animated. Ambiguous terminal responses proceed to hero destruction.

## Implemented effect families

- Combat and area effects cover shield-break timing, HP holds, minion removal before Deathrattle effects and summons, and multiple compatible area Deathrattles with separate source waves and an observed damage total. Targeted hero damage, healing, and leech reuse projectile and transfer primitives with capped observed changes. Board wipes use distinct start-of-turn and Battlecry treatments. A unique random-destroy target gets a shadow disintegration after its Battlecry or attributable Deathrattle.
- Stats and mechanics include passive and triggered buffs, set-stat effects, Taunt, Stealth, shield grants and stacking, Silence, Confusion, control, and transformations. Multiple shields display blue and reflect the count in live text, one shield is gold, and the last break removes the label. Silence uses a subtle tint and sparkly diagonal band. Transform attribution supports a same-UID card ID change or a unique compatible replacement.
- Draws use a shared card flight for turn, Battlecry, and Deathrattle sources. Enemy cards stay face-down and indexed. Generated cards and returns use the appropriate board origin. Discards and end-of-turn hand discounts have their own effects. Friendly mana grants and Hero Power refresh cues use presentation holds and observed results.
- All ten user-confirmed Magix Hero Power descriptions and class icons live in `hero-power-tooltip.js`, keyed by snapshot class names such as `DemonHunter`. One tooltip serves both buttons. The enemy control is inspection-only. Per-class cost is unavailable in the inspected client data.
- Hero Powers use a shared button charge. Warrior, Rogue, Paladin, Shaman and Druid add themed summons, with capped Druid healing. Hunter uses the amber draw, Priest uses the observed +2/+1, and Warlock uses capped crimson leech. Mage plays three snapshot-compatible missile impacts where possible. Ambiguity uses one untargeted arcane discharge. Fel Cleave targets the pre-action board edges, with two blades converging for a single gameplay hit against a lone minion or hero. The projectile powers can separate attributable after-power area triggers, and Mage can separate a supported leech trigger. Shaman’s token uses explicit end-of-turn text to queue an illustrated lightning strike. Terminal snapshots that omit the trigger use the regular endgame path.

## Board UI

- The centered board uses the 1920 × 1147 artwork and container-relative dimensions. Keep the artwork unchanged. Enemy card backs overlap progressively inside a bounded hand area, leaving the mana counter clear.
- `mana-display.js` shows server current/max counters for both sides. The friendly artwork tray has stable crystal slots, capped at the reported maximum, with spent, refilled, and new-crystal visuals. Resource holds preserve impact timing. Excess temporary mana can appear in the number without creating an extra slot.
- The local opponent nameplate shows `opponent.username` as plain text at the board’s top-left. Empty names hide it and long names truncate.
- The local `turn-display.js` drives the button, hero-frame glow, countdown and independent turn banner. The shared SVG is traced from a 160 × 92 native-pixel socket region starting at (1424, 472), with a 0.95 inset and CSS palettes. Previous WebPs are retained in `images/ui`. The timer uses authoritative seconds, including same-counter polls for the same turn. The API provides no maximum duration, so the progress bar uses the highest observed sample since a visible transition. It starts with seconds only after connection or reconnect. Banners run outside the gameplay queue and clear on reconnect or game end. Reduced motion suppresses persistent effects.

## Tavern menu

- `menu.php` loads page-specific `css/tavern-menu.css` through the shared header. The 16:9 scene fits the viewport and uses the 3840 × 2160 `images/magix_tavern.png` artwork as its coordinate space. The title and actions use scene-relative placement. Narrow views arrange the actions in two columns.
- The existing hosted chat iframe sits along the scene’s lower edge when there is room and flows below the scene on smaller displays. This is the interim layout for Step 22.11. The gameplay iframe sends styling hints using `postMessage`. The tavern iframe’s supported options and usable minimum width still need verification before choosing a blackboard integration.

## Known limitations

- Readiness currently checks turn, attack and sleep state, and targeting checks Stealth and Taunt. General minion readiness still lacks an explicit `Cannot attack` mechanic guard. The separate inferred lethal fallback already checks it.
- Batches, competing triggers and Deathrattles, unknown mechanic text, ambiguous replacement UIDs, and omitted terminal events can prevent precise attribution. Ordinary snapshot rendering is expected for unsupported combinations. Individual missile order is reconstructed for presentation.
