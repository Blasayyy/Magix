# Magix — roadmap and next session

## Current checkpoint
The user approved Step 22.6 for push. It adds Demon Hunter Fel Cleave with converging blades on lone targets and separates projectile damage from recognized after-Hero-Power area triggers. The Mage leech follow-up shipped as 1ddad15.

The user approved the Step 22.6 follow-up for push. An immediate attack can follow a Confusion pull, and a Hero Power click during a mana-grant request waits for the client cooldown before sending.

The follow-up also adds shadow disintegration for random-destroy Battlecries and attributable Deathrattles. Mage uses an untargeted arcane discharge when a confirmed power lacks a safe missile breakdown.

## Completed
- API compatibility, polling, action throttling, victory/defeat screen.
- Responsive board, WebP assets, incremental DOM/FLIP, previews, mechanics visuals, SVG targeting.
- Combat, damage/shield timing, enemy reveals, summons, hero destruction.
- Initial AoE, Deathrattle damage/heal, turn buff, spawn, leech, selfdamage, board wipe animations.
- Extracted overrides, queue, effects, combat. StateDiff and first generic ability interpreter.
- Stat-buff regression fixtures (`node --test tests/stat-buffs.test.js`) and a legacy turn-buff guard for ambiguous turn transitions.
- Battlecry summon sequencing and fixtures (`node --test tests/battlecry-summons.test.js`). Browser cases are cards 6 and 56 for single summons, 23 and 53 for multiple summons, and the enemy card reveal where available.
- Deathrattle summon sequencing and fixtures (`node --test tests/deathrattle-summons.test.js`). Verify single and multiple summons in the browser with cards 66/72/94/105/64 as available.
- Shared hero Battlecry animations and fixtures (`node --test tests/hero-battlecries.test.js`). Browser cases include self-damage 44, leech 9, opposing hero damage 15/57 and friendly hero restoration 14/103, subject to the server's mechanic text.
- Snapshot-based enemy-wide damage attribution and fixtures (`node --test tests/area-damage.test.js`). Check card 17 against a survivor, Divine Shield and a summoning Deathrattle in the browser.
- Mixed hero and minion area damage fixtures. Browser case: a Battlecry that deals damage to all other characters, with both heroes and minions on both sides. The source minion should be excluded.
- Combat-triggered area Deathrattle fixtures. Verify a Deathrattle that damages all characters. The attack and source removal should precede the wave and its separate damage.
- Defeat animation fixtures cover a finishing hit omitted by the terminal response, ambiguous attacker selection, and a finishing hit already present in a snapshot.
- After-Hero-Power area damage fixtures cover both players, powers with and without summons, shield and HP timing, and combined damage when multiple matching triggers fire together.
- End-of-turn area damage fixtures cover both players, competing start-of-turn effects, shield and HP timing, and Deathrattle summon order.
- The destroy-all-minions Battlecry shares board-wipe sequencing and uses an amber ring with shard particles. Fixtures cover either player, the friendly source being consumed, and cleanup after a failed wave.
- Divine Shield grant fixtures cover friendly and enemy attribution, shield visibility before and after impact, and ordering with queued shield breaks.
- Taunt and Stealth share the mechanic-grant sequence and have distinct steel-blue and violet cues. Fixtures cover alternate leftmost wording, state-only Stealth and immediate targeting rules.
- Divine Shield stack fixtures cover a grant to a shielded minion, live hover text, blue for multiple shields, gold for one, and shield removal after the last charge is spent.
- Silence fixtures cover observed losses on both sides, held visuals and stats, persistent marks, hover text, and cleanup on errors or minion replacement.
- Set-stat fixtures cover increases, decreases, damaged HP under a new maximum, both boards, and cleanup after a failed effect.
- Confusion fixtures cover state and mechanic markers, either caster, ambiguous targets, status removal, and cross-board pull timing and cleanup.
- Normal turn draw fixtures cover matching hand and deck changes, the friendly flip, private enemy draws, staggering, and cleanup after an animation failure.
- Battlecry draw fixtures cover the played card leaving the hand, both players drawing, short decks, enemy privacy, and summon/reveal ordering.
- Deathrattle draw fixtures cover a single direct combat source, minion removal before the flight, either owner, and ambiguity fallback.
- Generated-card fixtures cover cards launching from either player's source minion, unchanged deck counts, enemy privacy, and fallback for returns or ambiguous effects.
- Return-to-hand fixtures cover the old board position, matching friendly hand cards, hidden enemy backs, and fallback when the departure and arrival cannot be matched.
- Discard, hand-discount and non-combat Deathrattle draw fixtures cover privacy, unchanged decks for discards, held costs and draw timing after removal.
- Control and transform fixtures cover one observed board transfer, same-UID card changes, unambiguous replacement pairs and preservation of the prior appearance until the animation.
- Mana and Hero Power refresh fixtures cover a grant offsetting the play cost, maximum-mana growth, a spent-to-ready refresh, ambiguous snapshot fallback and cleanup after a failed transfer.
- Mutual combat deaths with two compatible area Deathrattles play a wave from each source before applying the observed combined result.
- Step 21.27 reviewed animation queue cleanup and removed routine action, snapshot and animation traces from the game client. Warnings and errors remain available.

## Recommended next increments (proposed, not mandatory)
1. Step 22.7: Hero Power regression and visual polish, including the Shaman summon’s delayed end-of-turn damage.
2. Step 22.8: review targeting and interaction feedback, including how the board communicates which cards can act.

## Card mechanic inventory from prior game screenshots/discussion
This is a working inventory, not authoritative server data. Verify exact wording, IDs and trigger behavior in live snapshots/catalog before implementing. IDs not listed here may be vanilla or simple mechanics; no claim of complete catalogue. Generic effects should use descriptions/deltas, not hardcode these IDs except justified fallback.

| Family | Cards / descriptions |
|---|---|
| Battlecry stat buffs | 52 gain +1/+1 per friendly 1-attack minion; 59 random friendly +1/+1; 55 Taunt +2/+2; 84 Stealth +2/+2; 24 Divine Shield +3/+3; 18 friendly attack +1; 34 friendly HP +2; 58 friendly attack +2; 42 gain +1/+1 per hand card; 43 gain +1/+1 per board minion |
| Start-turn buffs | 82 self +1/+1; 85 random friendly +1 HP |
| Reactive buffs | 36 whenever you play card +1/+1; 40 after kill +1/+2; 51/107 own hero healed +1/+1; 108 own hero healed +2/+2; 109 opponent hero healed +1/+1; 67 Deathrattle friendly minions +1/+1 |
| Battlecry summons | 6 spawn minion; 56 spawn 2/1 Charge; 23 spawn 2; 53 spawn four 1/1 Charge |
| Other summons | 49 start turn 2/2 Taunt; 66 Deathrattle 2/1 Charge; 72 Deathrattle two 2/3; 94 Deathrattle 3/1 Charge and 1/3 Taunt; 105 Deathrattle two #71; 64 Deathrattle 7/7 Taunt |
| Direct damage | 15 Battlecry opponent hero 2; 57 opponent hero 6; 44/45 own hero 3; 37/38 start turn opponent hero 2/3; 71 Deathrattle opponent hero 2 |
| AoE | 17 Battlecry enemy minions 2; 39 all other characters 1; 68 Deathrattle all characters 2; 60/62 after hero power all enemies 1/2; 93 end turn all enemies 1 |
| Healing/leech | 9/20 Battlecry leech1/2; 61 after hero power leech2; 14 Battlecry own hero restore4; 103 restore12; 69 Deathrattle own hero restore5; 74/75/76 opponent hero restore5; 77 both heroes restore4 |
| Destroy | 50 start turn all minions; 33 Battlecry all minions; 41 random enemy; 65 Deathrattle random enemy; 70 all Taunt; 54 all enemy minions, own hero loses2 per killed |
| Mechanics | 19 Battlecry random friendly Divine Shield; 80 leftmost Taunt; 102 leftmost Stealth; 78 silence ALL; 97/98/99/100 confuse random enemy; 81 Cannot attack |
| Hand/deck | 10 Battlecry draw1; 28 draw2; 63 Deathrattle draw1; 48 add two 1/1 Taunt to hand; 91 random card to hand; 46/95 opponent discard random; 101 return random friendly to hand; 104 both draw2; 92 end turn reduce hand costs1 |
| Other | 73 gain mana crystal; 106 refresh hero power; 35 set all minion attack/health to3; 47 take control random enemy; 96 Deathrattle all minions transform into one costing1 less (verify exact semantics) |

## Acceptance criteria for each increment
No console errors, no duplicate animations, no stuck overrides, no prematurely appearing summons, no missing dying targets, correct actual stats after queue drains, no regressions in lethal flow. Syntax/fixture checks plus user browser test. Commit only after user approval. Update this roadmap with what was actually tested.
