const AbilityInterpreter = (() => {
    // Only attribute a snapshot to an ability when exactly one new action is visible.
    function isOnlyFreshAction(event, previous, current) {
        if (!previous || !current) return false;
        const oldIds = new Set((previous.latestActions ?? []).map(e => String(e.id)));
        const fresh = (current.latestActions ?? []).filter(e => !oldIds.has(String(e.id)));
        return fresh.length === 1 && String(fresh[0].id) === String(event.id);
    }

    function turnStartSummon(event, previous, current) {
        if (event.action.type !== "END_TURN" || !isOnlyFreshAction(event, previous, current) ||
            typeof previous.yourTurn !== "boolean" || current.yourTurn !== !previous.yourTurn ||
            typeof event.from !== "string" || current.yourTurn !== (event.from === current.opponent.username)) return null;

        const side = current.yourTurn ? "friendly" : "enemy";
        const incomingBefore = current.yourTurn ? previous.board : previous.opponent.board;
        const incomingAfter = current.yourTurn ? current.board : current.opponent.board;
        const endingBefore = current.yourTurn ? previous.opponent.board : previous.board;
        const summons = /\b(?:spawn|summon)\b|\b(?:create|put)\b.*\b(?:minion|board)\b/i;
        const triggers = incomingBefore.flatMap(card => (card.mechanics ?? [])
            .filter(text => /^(?:At (?:the )?)?start of your turn\b/i.test(text) && summons.test(text))
            .map(text => ({ card, text })));
        if (triggers.length !== 1 || endingBefore.some(card => card.mechanics?.some(text =>
            /^(?:At (?:the )?)?end of your turn\b/i.test(text) && summons.test(text)))) return null;

        const [{ card: origin, text }] = triggers;
        const source = incomingAfter.find(card => String(card.uid) === String(origin.uid) && card.id === origin.id);
        if (!source?.mechanics?.includes(text) || source.hp <= 0 ||
            !/\b(?:spawn|summon) a 2\s*\/\s*2 (?:taunt minion|minion with taunt)\.?$/i.test(text)) return null;

        const diff = StateDiff.compare(previous, current);
        if (diff.ownershipChanged.length || diff.leftBoard.some(entry =>
            entry.side === side || entry.card.mechanics?.some(isSummonDeathrattle))) return null;
        const arrivals = diff.enteredBoard.filter(entry => entry.side === side);
        if (arrivals.length !== 1) return null;
        const [{ card: guardian }] = arrivals;
        if (guardian.atk !== 2 || guardian.hp !== 2 || (guardian.baseHP ?? guardian.hp) !== 2 ||
            !guardian.mechanics?.some(mechanic => /^Taunt$/i.test(mechanic.trim()))) return null;
        return { source, guardian };
    }

    function turnDraws(previous, current) {
        if (!previous || typeof previous.yourTurn !== "boolean" || current.yourTurn !== !previous.yourTurn) {
            return null;
        }
        const side = current.yourTurn ? "friendly" : "enemy";
        return observedDraws(StateDiff.compare(previous, current), side, previous, current);
    }

    function battlecryDraws(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return [];

        const casterSide = event.from === current.opponent.username ? "enemy" : "friendly";
        const playedUID = String(event.action.uid);
        const fromHand = casterSide === "friendly"
            ? previous.hand.find(card => String(card.uid) === playedUID)
            : null;
        const battlecry = (card ?? fromHand)?.mechanics?.find(text => /^Battlecry\s*:/i.test(text));
        const draw = readDraw(battlecry?.replace(/^Battlecry\s*:\s*/i, ""));
        if (!draw) return [];

        const otherSide = casterSide === "friendly" ? "enemy" : "friendly";
        const sides = draw.bothPlayers ? [casterSide, otherSide] : [casterSide];
        const diff = StateDiff.compare(previous, current);
        return sides.map(side =>
            observedDraws(diff, side, previous, current, draw.limit, side === casterSide ? playedUID : null)
        ).filter(Boolean);
    }

    function readDraw(text) {
        const draw = text?.match(
            /^(?:(both players|each player|you)\s+)?draws?\s+(a|one|two|three|\d+)\s+cards?(?:\s+(for both players))?\.?$/i
        );
        if (!draw) return null;
        const limit = readCardCount(draw[2]);
        if (!Number.isSafeInteger(limit) || limit <= 0) return null;
        return { limit, bothPlayers: Boolean((draw[1] && draw[1].toLowerCase() !== "you") || draw[3]) };
    }

    function readCardCount(text) {
        return { a: 1, an: 1, one: 1, two: 2, three: 3 }[text.toLowerCase()] ?? Number(text);
    }

    function generatedHandCards(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn || !card) return null;

        const battlecry = (card.mechanics ?? []).find(text => /^Battlecry\s*:/i.test(text));
        const generated = battlecry?.match(
            /^Battlecry\s*:\s*(?:Add|Put|Create|Generate|Get)\s+(a|an|one|two|three|\d+)\s+.+?\s+(?:to|into|in)\s+(?:your\s+)?hand\.?$/i
        ) ?? battlecry?.match(/^Battlecry\s*:\s*Get (a) random card\.?$/i);
        if (!generated) return null;
        const limit = readCardCount(generated[1]);
        if (!Number.isSafeInteger(limit) || limit <= 0) return null;

        const friendly = event.from !== current.opponent.username;
        const from = friendly ? previous : previous.opponent;
        const to = friendly ? current : current.opponent;
        if (!unchangedDeck(from, to)) return null;

        const diff = StateDiff.compare(previous, current);
        if (diff.leftBoard.length || diff.ownershipChanged.length ||
            diff.modified.some(change => change.changes.cardId)) return null;

        const count = friendly ? diff.hands.friendly.added.length : to.handSize - from.handSize + 1;
        if (!Number.isSafeInteger(count) || count <= 0 || count > limit) return null;
        const side = friendly ? "friendly" : "enemy";
        const plan = handArrivals(diff, side, previous, current, count, String(event.action.uid));
        return plan ? { ...plan, fromSource: true } : null;
    }

    function returnedHandCard(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;

        const battlecry = (card.mechanics ?? []).find(text => /^Battlecry\s*:/i.test(text));
        if (!/^Battlecry\s*:\s*Return\s+(?:(?:a|one|1)\s+)?random\s+(?:other\s+)?(?:friendly minion|minion(?: (?:on|from) your board| you control)?)\s+(?:back\s+)?(?:to|into|in)\s+(?:your\s+|the\s+|its owner['’]s\s+)?hand\.?$/i.test(battlecry)) {
            return null;
        }

        const friendly = event.from !== current.opponent.username;
        const side = friendly ? "friendly" : "enemy";
        if (!unchangedDeck(friendly ? previous : previous.opponent, friendly ? current : current.opponent)) {
            return null;
        }
        const diff = StateDiff.compare(previous, current);
        if (diff.leftBoard.length !== 1 || diff.ownershipChanged.length ||
            diff.modified.some(change => change.changes.cardId)) return null;
        const [departure] = diff.leftBoard;
        if (departure.side !== side) return null;

        const plan = handArrivals(diff, side, previous, current, 1, String(event.action.uid));
        if (!plan) return null;
        if (friendly) {
            const [arrived] = diff.hands.friendly.added;
            if (departure.card.id == null || String(arrived.id) !== String(departure.card.id)) return null;
        }
        return { ...plan, returningUID: departure.card.uid };
    }

    function unchangedDeck(before, after) {
        return Number.isSafeInteger(before.remainingCardsCount) && before.remainingCardsCount >= 0 &&
            after.remainingCardsCount === before.remainingCardsCount;
    }

    function battlecryDiscards(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;
        const text = (card.mechanics ?? []).find(line => /^Battlecry\s*:/i.test(line));
        const opponentDiscards = text?.match(
            /^Battlecry\s*:\s*(?:(?:your|the) opponent discards?|(?:make|force) (?:your|the) opponent (?:to )?discard) (a|one|two|three|\d+) (?:random )?cards?(?: at random)?\.?$/i
        ) ?? text?.match(
            /^Battlecry\s*:\s*Discard (a|one|two|three|\d+) random cards? from (?:your|the) opponent['’]s hand\.?$/i
        );
        if (!opponentDiscards) return null;
        const amount = readCardCount(opponentDiscards[1]);
        if (!Number.isSafeInteger(amount) || amount <= 0) return null;
        const friendly = event.from === current.opponent.username;
        if (!unchangedDeck(friendly ? previous : previous.opponent, friendly ? current : current.opponent)) return null;
        if (friendly) {
            const { added, removed } = StateDiff.compare(previous, current).hands.friendly;
            if (added.length || !removed.length || removed.length > amount) return null;
            return { side: "friendly", keys: removed.map(card => String(card.uid)) };
        }
        const before = previous.opponent.handSize;
        const after = current.opponent.handSize;
        const count = before - after;
        if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) ||
            after < 0 || count <= 0 || count > amount) return null;
        return { side: "enemy", keys: Array.from({ length: count }, (_, index) => after + index) };
    }

    function turnEndHandCosts(event, previous, current) {
        if (event.action.type !== "END_TURN" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== true || current.yourTurn !== false ||
            event.from === current.opponent.username) return null;
        const sources = previous.board.flatMap(card => (card.mechanics ?? []).flatMap(text => {
            const match = text.match(
                /^(?:At (?:the )?end of your turn|End of your turn)[,:]?\s+(?:reduce|decrease|lower) (?:the )?costs? of (?:(?:all )?cards in your hand|your hand cards|your hand) by (\d+)\.?$/i
            );
            return match ? [{ sourceUID: card.uid, amount: Number(match[1]) }] : [];
        }));
        if (sources.length !== 1 || !Number.isSafeInteger(sources[0].amount)) return null;
        const diff = StateDiff.compare(previous, current);
        const costs = diff.hands.friendly.modified.flatMap(({ uid, changes }) => {
            const cost = changes.cost;
            return cost && cost.after >= 0 && cost.delta < 0 && -cost.delta <= sources[0].amount
                ? [{ uid, before: cost.before }]
                : [];
        });
        return costs.length ? { sourceUID: sources[0].sourceUID, costs } : null;
    }

    function playedResourceChange(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;

        const enemy = event.from === current.opponent.username;
        const before = enemy ? previous.opponent : previous;
        const after = enemy ? current.opponent : current;
        const sourceUID = String(event.action.uid);
        const fromHand = enemy ? null : previous.hand.find(entry => String(entry.uid) === sourceUID);
        const mechanics = (fromHand ?? card)?.mechanics ?? [];
        const powerTarget = mechanics.some(text => /^(?:Battlecry\s*:\s*)?(?:Refresh|Reset) (?:your )?Hero Power\.?$/i.test(text.trim())) &&
            before.heroPowerAlreadyUsed === true && after.heroPowerAlreadyUsed === false
            ? enemy ? "enemy-hero" : "hero-power" : null;

        const grant = mechanics.map(text => text.trim().match(
            /^(?:Battlecry\s*:\s*)?(?:Get|Gain) (a|an|one|two|three|\d+) (?:empty )?(?:mana )?crystals?(?: (\(this turn only\)|for this turn(?: only)?))?\.?$/i
        )).find(Boolean);
        const limit = grant ? readCardCount(grant[1]) : 0;
        let mana = null;
        if (Number.isSafeInteger(limit) && limit > 0 && [before.mp, after.mp].every(Number.isFinite)) {
            // The played card can spend mana before granting it. Only subtract a visible hand cost.
            const cost = fromHand?.cost;
            const paid = Number.isFinite(cost) && cost >= 0 && cost <= before.mp &&
                !current.hand.some(entry => String(entry.uid) === sourceUID);
            const baseline = paid ? before.mp - cost : before.mp;
            const refill = after.mp - baseline;
            const maxGain = after.maxMp - before.maxMp;
            const crystalGain = !grant[2] && maxGain > 0 && maxGain <= limit ? maxGain : 0;
            if (refill <= limit && (refill > 0 || crystalGain)) {
                mana = {
                    target: enemy ? "enemy-mana" : "friendly-mana",
                    holdValue: refill > 0 ? baseline : null,
                    holdMaximum: crystalGain ? before.maxMp : null,
                    amount: crystalGain || refill,
                    unit: crystalGain ? "crystal" : "mana"
                };
            }
        }
        return mana || powerTarget ? { sourceUID, mana, powerTarget } : null;
    }

    function deathrattleDraws(event, previous, current) {
        if (event.action.type !== "ATTACK" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;

        const outcome = estimateMinionCombat(event, previous);
        if (!outcome?.directDeaths.length) return null;
        return deathrattleDrawAfterRemoval(event, previous, current, outcome.directDeaths.map(card => card.uid));
    }

    function deathrattleDrawAfterRemoval(event, previous, current, affectedUIDs) {
        if (!isOnlyFreshAction(event, previous, current) || !affectedUIDs.length) return null;
        const diff = StateDiff.compare(previous, current);
        const directUIDs = new Set(affectedUIDs.map(String));
        if (diff.leftBoard.length !== directUIDs.size ||
            diff.leftBoard.some(entry => !directUIDs.has(String(entry.card.uid))) ||
            diff.ownershipChanged.length || diff.modified.some(change => change.changes.cardId)) return null;

        const triggers = combatDeathrattles(diff.leftBoard.map(entry => entry.card));
        if (triggers.length !== 1) return null;
        const [{ card, text }] = triggers;
        const draw = readDraw(text.replace(/^Deathrattle\s*:\s*/i, ""));
        if (!draw || draw.bothPlayers) return null;

        const death = diff.leftBoard.find(entry => String(entry.card.uid) === String(card.uid));
        // The incoming player's automatic draw can share a turn-change snapshot.
        if (diff.turnChanged && death.side === (current.yourTurn ? "friendly" : "enemy")) return null;
        const caster = event.from === current.opponent.username ? "enemy" : "friendly";
        const spentUID = event.action.type === "PLAY" && caster === death.side ? String(event.action.uid) : null;
        return observedDraws(diff, death.side, previous, current, draw.limit, spentUID);
    }

    function observedDraws(diff, side, previous, current, limit = Infinity, spentUID = null) {
        const count = -(diff.heroes[side].deckSize?.delta ?? 0);
        if (!Number.isSafeInteger(count) || count <= 0 || count > limit) return null;
        return handArrivals(diff, side, previous, current, count, spentUID);
    }

    function handArrivals(diff, side, previous, current, count, spentUID) {
        const spent = spentUID === null ? 0 : 1;

        if (side === "friendly") {
            const { added, removed } = diff.hands.friendly;
            if (added.length !== count || removed.length !== spent ||
                (spent && String(removed[0].uid) !== spentUID)) return null;
            return { side, keys: added.map(card => String(card.uid)) };
        }

        const before = previous.opponent.handSize;
        const after = current.opponent.handSize;
        if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) ||
            before < spent || after !== before - spent + count) return null;
        return { side, keys: Array.from({ length: count }, (_, offset) => before - spent + offset) };
    }

    function heroBattlecry(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current)) {
            return null;
        }

        const battlecry = (card.mechanics ?? []).find(text => /^Battlecry\s*:/i.test(text));
        if (!battlecry) return null;

        const direct = battlecry.match(
            /^Battlecry\s*:\s*(Deal|Restore)\s+(\d+)(?:\s+(?:HP|health))?\s+to\s+(your|the opponent's) hero\.?$/i
        );
        const leech = battlecry.match(
            /^Battlecry\s*:\s*Leech\s+(\d+)(?:\s+HP)?\s+from the opponent's hero\.?$/i
        );
        if (!direct && !leech) return null;

        const casterSide = event.from === current.opponent.username ? "enemy" : "friendly";
        const otherSide = casterSide === "friendly" ? "enemy" : "friendly";
        function heroChange(side) {
            const before = side === "friendly" ? previous.hp : previous.opponent.hp;
            const after = side === "friendly" ? current.hp : current.opponent.hp;
            return { side, before, after, delta: after - before };
        }
        const caster = heroChange(casterSide);
        const other = heroChange(otherSide);
        if (![caster.before, caster.after, other.before, other.after].every(Number.isFinite)) {
            return null;
        }

        if (leech) {
            const limit = Number(leech[1]);
            if (other.delta >= 0 || -other.delta > limit || caster.delta < 0 || caster.delta > limit) {
                return null;
            }
            return {
                sourceUID: card.uid,
                damage: other,
                healing: caster.delta > 0 ? caster : null,
                transferTo: casterSide
            };
        }

        const ownHero = direct[3].toLowerCase() === "your";
        const target = ownHero ? caster : other;
        const unrelated = ownHero ? other : caster;
        const healing = direct[1].toLowerCase() === "restore";
        const amount = healing ? target.delta : -target.delta;
        if (amount <= 0 || amount > Number(direct[2]) || unrelated.delta !== 0) return null;
        return {
            sourceUID: card.uid,
            damage: healing ? null : target,
            healing: healing ? target : null
        };
    }

    function areaDamageBattlecry(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current)) {
            return { minions: [], heroes: [] };
        }

        const battlecry = (card.mechanics ?? []).find(text => /^Battlecry\s*:/i.test(text));
        const match = battlecry?.match(
            /^Battlecry\s*:\s*Deal\s+(\d+)(?:\s+(?:damage|HP))?\s+to all (enemy minions|other characters)\.?$/i
        );
        if (!match) return { minions: [], heroes: [] };

        const hitsHeroes = match[2].toLowerCase() === "other characters";
        const enemySide = event.from === current.opponent.username ? "friendly" : "enemy";
        return planAreaDamage(StateDiff.compare(previous, current), {
            limit: Number(match[1]),
            hitsHeroes,
            enemySide: hitsHeroes ? null : enemySide,
            sourceUID: String(event.action.uid)
        });
    }

    function destructionBattlecry(event, previous, current) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current)) return null;

        const enemy = event.from === current.opponent.username;
        const sourceUID = String(event.action.uid);
        const board = enemy ? current.opponent.board : current.board;
        const previousBoard = enemy ? previous.opponent.board : previous.board;
        if (previousBoard.some(card => String(card.uid) === sourceUID)) return null;
        const source = board.find(card => String(card.uid) === sourceUID) ??
            (!enemy ? previous.hand.find(card => String(card.uid) === sourceUID) : null);
        const random = (source?.mechanics ?? []).some(text =>
            randomDestruction.test(text.replace(/^Battlecry\s*:\s*/i, "")) && /^Battlecry\s*:/i.test(text));
        const enemyWipe = (source?.mechanics ?? []).find(text =>
            /^Battlecry\s*:\s*Destroy all (?:the )?(?:enemy|opposing|opponent['’]s) minions\b/i.test(text));
        if (!random && !enemyWipe && !(source?.mechanics ?? []).some(text => /^Battlecry\s*:\s*Destroy all minions\.?$/i.test(text))) {
            return null;
        }

        const diff = StateDiff.compare(previous, current);
        const opposingSide = enemy ? "friendly" : "enemy";
        const opposingBoard = enemy ? previous.board : previous.opponent.board;
        if (diff.ownershipChanged.length || diff.modified.some(change => change.changes.cardId) ||
            (!enemyWipe && !diff.leftBoard.length)) return null;
        if (random && (diff.leftBoard.length !== 1 || diff.leftBoard[0].side !== (enemy ? "friendly" : "enemy"))) return null;
        if (enemyWipe && (diff.leftBoard.length !== opposingBoard.length ||
            diff.leftBoard.some(entry => entry.side !== opposingSide))) return null;

        const summoned = diff.enteredBoard.filter(entry => String(entry.card.uid) !== sourceUID);
        if (summoned.some(entry => !diff.leftBoard.some(departure => departure.side === entry.side &&
            (departure.card.mechanics ?? []).some(isSummonDeathrattle)))) return null;

        const plan = {
            sourceUID: source.uid,
            sourceBoardID: enemy ? "enemy-board" : "friendly-board",
            destroyedCards: diff.leftBoard.map(entry => entry.card),
            spawnedUIDs: summoned.map(entry => String(entry.card.uid)),
            variant: random ? "shadow-destruction" : "fracture"
        };
        if (enemyWipe) {
            plan.targetBoardID = `${opposingSide}-board`;
            const selfTarget = /\b(?:your (?:own )?hero|you (?:take|lose|suffer)|self[- ]damage)\b/i.test(enemyWipe);
            const perMinion = enemyWipe.match(/,\s*-(\d+)\s+hero\s+HP\s+(?:for each|per)\b/i) ??
                (selfTarget && enemyWipe.match(/\b(?:deals?|takes?|loses?|suffers?)\s+(\d+)\b.*\b(?:for each|per)\b/i));
            const before = enemy ? previous.opponent.hp : previous.hp;
            const after = enemy ? current.opponent.hp : current.hp;
            const cap = Number(perMinion?.[1]) * diff.leftBoard.length;
            const damage = before - after;
            const deathrattles = diff.leftBoard.flatMap(({ card }) => (card.mechanics ?? []).filter(text =>
                /^Deathrattle\s*:/i.test(text) && !isSummonDeathrattle(text) &&
                !readDraw(text.replace(/^Deathrattle\s*:\s*/i, ""))
            ));
            const otherDamage = deathrattles.map(text =>
                text.match(/^Deathrattle\s*:\s*Deal (\d+) to the opponent's hero$/i)?.[1]);
            if (Number.isFinite(before) && Number.isFinite(after) && before > 0 && damage > 0 && cap > 0) {
                const directHit = !deathrattles.length && damage <= cap && (damage === cap || after <= 0);
                const separateHits = after > 0 && otherDamage.every(amount => amount != null) &&
                    damage === cap + otherDamage.reduce((total, amount) => total + Number(amount), 0);
                if (directHit || separateHits) {
                    const amount = directHit ? damage : cap;
                    plan.selfDamage = { side: enemy ? "enemy" : "friendly", before, after: before - amount, delta: -amount };
                }
            }
        }
        return plan;
    }

    const randomDestruction = /^Destroy\s+(?:(?:a|one|1)\s+)?random\s+(?:enemy|opposing)\s+minion[.!]?$/i;

    const heroPowerSummons = new Map([
        ["Warrior", { attack: 1, hp: 2, matches: card => card.mechanics?.includes("Taunt") }],
        ["Rogue", { attack: 2, hp: 1, matches: card =>
            card.mechanics?.includes("Charge") && (card.mechanics.includes("Stealth") || card.state === "STEALTH") }],
        ["Paladin", { attack: 1, hp: 1, matches: card => StateDiff.countDivineShields(card) > 0 }],
        ["Shaman", { attack: 0, hp: 1 }],
        ["Druid", { attack: 1, hp: 1 }]
    ]);

    function summoningHeroPower(event, previous, current, side, heroClass) {
        const summon = heroPowerSummons.get(heroClass);
        if (!summon || event.action.type !== "HERO_POWER" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;

        const diff = StateDiff.compare(previous, current);
        if (diff.ownershipChanged.length || diff.modified.some(({ changes }) => changes.cardId)) return null;

        const caster = side === "friendly" ? previous : previous.opponent;
        const powerTriggers = caster.board.flatMap(minion => (minion.mechanics ?? []).filter(text =>
            /^(?:After|When|Whenever|Each time)\b.*hero power/i.test(text)
        ));
        const arrivals = diff.enteredBoard.filter(entry => entry.side === side);
        const competingSummon = powerTriggers.some(text => /\b(?:spawn|summon)\b/i.test(text)) ||
            diff.leftBoard.some(entry => entry.side === side && entry.card.mechanics?.some(isSummonDeathrattle));
        const card = arrivals.length === 1 && !competingSummon ? arrivals[0].card : null;
        const spawnedUID = card && card.atk === summon.attack && (card.baseHP ?? card.hp) === summon.hp &&
            (!summon.matches || summon.matches(card)) ? String(card.uid) : null;

        const health = diff.heroes[side].health;
        if (heroClass !== "Druid" || !health || health.delta <= 0 || health.delta > 2) {
            return { spawnedUID, healing: null };
        }
        const hasSecondaryEffects = diff.leftBoard.some(({ card: departed }) =>
            departed.mechanics?.some(text => /^Deathrattle\b/i.test(text) && !isSummonDeathrattle(text))
        ) || powerTriggers.some(text => /\b(?:heal|restore|leech)\b/i.test(text));
        const healing = hasSecondaryEffects ? null : { ...health, side };

        return { spawnedUID, healing };
    }

    const afterHeroPower = /^(?:(?:After|When|Whenever|Each time) (?:you use|using) (?:(?:your|the) )?hero power|After your hero power is used|After (?:your )?hero power)(?:\s*[,:]\s*|\s+)/i;

    function utilityHeroPower(event, previous, current, side, heroClass, buttonID) {
        if (!["Hunter", "Priest", "Warlock"].includes(heroClass) ||
            event.action.type !== "HERO_POWER" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;

        const enemySide = side === "friendly" ? "enemy" : "friendly";
        const caster = side === "friendly" ? previous : previous.opponent;
        const diff = StateDiff.compare(previous, current);
        const triggers = readEnemyAreaTriggers(caster.board, afterHeroPower);
        const triggerCount = caster.board.flatMap(card => card.mechanics ?? [])
            .filter(text => afterHeroPower.test(text)).length;
        if (triggers.length !== triggerCount || diff.ownershipChanged.length ||
            diff.modified.some(({ changes }) => changes.cardId) ||
            diff.leftBoard.some(({ card }) => card.mechanics?.some(text =>
                /^Deathrattle\b/i.test(text) && !isSummonDeathrattle(text)))) return null;

        if (heroClass === "Hunter") {
            return { draw: observedDraws(diff, side, previous, current, 1) };
        }
        if (heroClass === "Priest") {
            const changed = diff.modified.filter(({ side: owner, changes }) =>
                owner === side && (changes.attack || changes.baseHealth || changes.health)
            );
            const target = changed.length === 1 ? changed[0] : null;
            return target?.changes.attack?.delta === 2 && target.changes.baseHealth?.delta === 1 &&
                target.changes.health?.delta === 1
                ? { buff: [{ card: target.after, before: target.before, sourceUID: buttonID }] } : null;
        }

        const loss = diff.heroes[enemySide].health;
        const heal = diff.heroes[side].health;
        if (!loss || loss.before <= 0 || (heal && (heal.delta < 0 || heal.delta > 2))) return null;
        const afterLeech = Math.max(0, loss.before - 2);
        const secondaryDamage = triggers.reduce((total, trigger) => total + (trigger.hitsHero ? trigger.amount : 0), 0);
        if (loss.after !== Math.max(0, afterLeech - secondaryDamage)) return null;

        const areaBefore = enemySide === "friendly"
            ? { ...previous, hp: afterLeech }
            : { ...previous, opponent: { ...previous.opponent, hp: afterLeech } };
        return {
            leech: {
                sourceUID: buttonID,
                damage: { side: enemySide, before: loss.before, after: afterLeech, delta: afterLeech - loss.before },
                healing: heal ? { ...heal, side } : null,
                transferTo: side
            },
            areaBefore
        };
    }

    function areaDamageAfterHeroPower(event, previous, current) {
        if (event.action.type !== "HERO_POWER" || !isOnlyFreshAction(event, previous, current)) return null;

        const enemyPower = event.from === current.opponent.username;
        const beforeHero = enemyPower ? previous.opponent : previous;
        const casterSide = enemyPower ? "enemy" : "friendly";
        const enemySide = enemyPower ? "friendly" : "enemy";
        const triggers = readEnemyAreaTriggers(
            beforeHero.board,
            afterHeroPower
        );
        if (!triggers.length) return null;

        const diff = StateDiff.compare(previous, current);
        if (diff.ownershipChanged.length || diff.modified.some(change => change.changes.cardId) ||
            diff.leftBoard.some(entry => entry.side === casterSide)) return null;

        return {
            ...planEnemyAreaTriggers(diff, triggers, enemySide),
            summonUIDs: diff.enteredBoard.filter(entry => entry.side === casterSide).map(entry => entry.card.uid)
        };
    }

    function heroPowerTriggerCues(previous, side) {
        const caster = side === "friendly" ? previous : previous.opponent;
        const areas = readEnemyAreaTriggers(caster.board, afterHeroPower);
        const leeches = caster.board.flatMap(card => (card.mechanics ?? []).flatMap(text => {
            if (!afterHeroPower.test(text)) return [];
            const amount = Number(text.replace(afterHeroPower, "").match(
                /^leech\s+(\d+)(?:\s*HP)?\s+from\s+(?:(?:the|your)\s+)?(?:opponent(?:['’]s)?|enemy|opposing)\s+hero[.!]?$/i
            )?.[1]);
            return Number.isSafeInteger(amount) && amount > 0 ? [{ uid: card.uid, amount, text }] : [];
        }));
        return { areas, leeches };
    }

    function splitHeroPowerLeeches(event, previous, current, side, leeches, areas) {
        if (!leeches.length || !isOnlyFreshAction(event, previous, current) || previous.yourTurn !== current.yourTurn) return null;
        const friendly = side === "friendly";
        const caster = friendly ? previous : previous.opponent;
        const casterAfter = friendly ? current : current.opponent;
        const victim = friendly ? previous.opponent : previous;
        const victimAfter = friendly ? current.opponent : current;
        const triggerCount = caster.board.flatMap(card => (card.mechanics ?? []).filter(text => afterHeroPower.test(text))).length;
        const total = leeches.reduce((sum, { amount }) => sum + amount, 0);
        const heal = casterAfter.hp - caster.hp;
        const victimBeforeLeech = victimAfter.hp + total;
        if (triggerCount !== areas.length + leeches.length || !Number.isSafeInteger(heal) || heal < 0 ||
            heal > total || victimAfter.hp <= 0 || victimBeforeLeech > victim.hp) return null;

        function withoutLeech(snapshot, casterHP, victimHP) {
            const owner = friendly ? snapshot : snapshot.opponent;
            const other = friendly ? snapshot.opponent : snapshot;
            const board = owner.board.map(card => {
                const texts = leeches.filter(leech => String(leech.uid) === String(card.uid)).map(leech => leech.text);
                return texts.length ? { ...card, mechanics: card.mechanics.filter(text => !texts.includes(text)) } : card;
            });
            const casterState = { ...owner, hp: casterHP, board };
            const victimState = { ...other, hp: victimHP };
            return friendly ? { ...casterState, opponent: victimState } : { ...victimState, opponent: casterState };
        }
        let remainingHeal = heal;
        let casterHP = caster.hp;
        let victimHP = victimBeforeLeech;
        const effects = leeches.map(({ uid, amount }) => {
            const healed = Math.min(remainingHeal, amount);
            const effect = {
                sourceUID: uid,
                damage: { side: friendly ? "enemy" : "friendly", before: victimHP, after: victimHP - amount, delta: -amount },
                healing: healed ? { side, before: casterHP, after: casterHP + healed, delta: healed } : null,
                transferTo: side
            };
            victimHP -= amount;
            casterHP += healed;
            remainingHeal -= healed;
            return effect;
        });
        return { before: withoutLeech(previous, caster.hp, victim.hp),
            after: withoutLeech(current, caster.hp, victimBeforeLeech), effects };
    }

    function arcaneMissiles(event, previous, current, side) {
        if (event.action.type !== "HERO_POWER" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;

        const enemySide = side === "friendly" ? "enemy" : "friendly";
        const caster = side === "friendly" ? previous : previous.opponent;
        const victim = side === "friendly" ? previous.opponent : previous;
        const powerTriggers = caster.board.flatMap(card => (card.mechanics ?? [])
            .filter(text => /^(?:After|When|Whenever|Each time)\b.*hero power/i.test(text))
            .map(text => ({ uid: card.uid, text })));
        const leechTrigger = powerTriggers.length === 1 ? powerTriggers[0] : null;
        const leechText = leechTrigger?.text.match(afterHeroPower)
            ? leechTrigger.text.replace(afterHeroPower, "") : "";
        const leechAmount = Number(leechText.match(
            /^leech\s+(\d+)(?:\s*HP)?\s+from\s+(?:(?:the|your)\s+)?(?:opponent(?:['’]s)?|enemy|opposing)\s+hero[.!]?$/i
        )?.[1]);
        const hasLeech = Number.isSafeInteger(leechAmount) && leechAmount > 0;

        const diff = StateDiff.compare(previous, current);
        const heal = diff.heroes[side].health;
        if (diff.ownershipChanged.length || (heal && !hasLeech) || diff.heroes[side].maxHealth ||
            diff.heroes[enemySide].maxHealth || diff.heroes[side].deckSize) return null;

        const enemyDeaths = diff.leftBoard.filter(entry => entry.side === enemySide).map(({ card }) => card.uid);
        const destruction = powerTriggers.length ? null : randomDestructionAfterDamage(previous, current, enemyDeaths);
        if (destruction?.destroyedCards[0].mechanics?.some(text => /^Deathrattle\b/i.test(text) &&
            !isSummonDeathrattle(text) && !readDraw(text.replace(/^Deathrattle\s*:\s*/i, "")))) return null;
        const minions = [];
        for (const { side: owner, before, after, changes } of diff.modified) {
            const damage = before.hp - after.hp;
            const shields = StateDiff.countDivineShields(before) - StateDiff.countDivineShields(after);
            if (owner !== enemySide || changes.attack || changes.baseHealth || changes.cardId || changes.confusion ||
                !Number.isSafeInteger(damage) || damage < 0 || shields < 0 || after.hp <= 0 ||
                (damage > 0 && StateDiff.countDivineShields(after) > 0)) return null;
            const otherMechanics = changes.mechanics &&
                [...changes.mechanics.gained, ...changes.mechanics.lost].some(text => !/^Divine Shield\b/i.test(text));
            if (otherMechanics || damage + shields <= 0) return null;
            minions.push({ before, after, damage, shields, shieldBroken: shields > 0 });
        }

        for (const { side: owner, card: before } of diff.leftBoard) {
            if (destruction && String(destruction.destroyedCards[0].uid) === String(before.uid)) continue;
            if (owner !== enemySide || !Number.isSafeInteger(before.hp) || before.hp <= 0) return null;
            const deathrattles = (before.mechanics ?? []).filter(text => /^Deathrattle\b/i.test(text));
            if (deathrattles.some(text => !isSummonDeathrattle(text) &&
                !readDraw(text.replace(/^Deathrattle\s*:\s*/i, "")) &&
                !((destruction || !caster.board.length) &&
                    randomDestruction.test(text.replace(/^Deathrattle\s*:\s*/i, ""))))) return null;
            const shields = StateDiff.countDivineShields(before);
            minions.push({ before, after: null, damage: before.hp, shields, shieldBroken: shields > 0 });
        }
        const hasSummoningDeathrattle = diff.leftBoard.some(({ card }) => card.mechanics?.some(isSummonDeathrattle));
        if (diff.enteredBoard.some(entry => !destruction?.spawnedUIDs.includes(String(entry.card.uid)) &&
            (entry.side !== enemySide || !hasSummoningDeathrattle))) return null;

        let health = diff.heroes[enemySide].health;
        if (health && (!Number.isSafeInteger(health.delta) || health.delta >= 0 || health.after < 0)) return null;
        const minionHits = minions.reduce((sum, hit) => sum + hit.damage + hit.shields, 0);
        let leech;
        if (hasLeech) {
            // Leech only targets the hero. Confirm the three missile impacts first,
            // then assign the remaining observed hero loss to the known trigger.
            if (!health || minionHits > 3 || (heal && (heal.delta <= 0 || heal.delta > leechAmount))) return null;
            const heroMissiles = 3 - minionHits;
            const afterMissiles = health.before - heroMissiles;
            if (afterMissiles <= 0 || health.after !== Math.max(0, afterMissiles - leechAmount)) return null;
            leech = {
                sourceUID: leechTrigger.uid,
                damage: { ...health, side: enemySide, before: afterMissiles, delta: health.after - afterMissiles },
                healing: heal ? { ...heal, side } : null,
                transferTo: side
            };
            health = heroMissiles ? { ...health, after: afterMissiles, delta: -heroMissiles } : null;
        } else if (powerTriggers.length) {
            const triggers = readEnemyAreaTriggers(caster.board, afterHeroPower);
            if (triggers.length !== powerTriggers.length) return null;
            const victimAfter = enemySide === "friendly" ? current : current.opponent;
            return splitProjectileArea(previous, victim, victimAfter, enemySide, triggers);
        }
        const heroes = health ? [{ ...health, side: enemySide }] : [];
        const hits = minionHits - (health?.delta ?? 0);
        if (hits !== 3 && !(hits > 0 && hits < 3 && health?.after === 0)) return null;

        return { minions, heroes, visual: "arcane-missiles", leech };
    }

    function splitProjectileArea(previous, victim, victimAfter, side, triggers, cleave = false, areaFirst = false) {
        if (![victim.hp, victimAfter.hp].every(Number.isSafeInteger) || victim.hp <= 0) return null;
        const finalBoard = new Map(victimAfter.board.map(card => [String(card.uid), card]));
        const amounts = triggers.map(trigger => trigger.amount);
        const heroAreaDamage = triggers.reduce((sum, trigger) => sum + (trigger.hitsHero ? trigger.amount : 0), 0);
        // With stacked shields, different trigger orders can consume different amounts.
        // Every target must fit the same candidate order before it can be animated.
        const orders = [amounts, [...amounts].sort((a, b) => a - b), [...amounts].sort((a, b) => b - a)];
        const edges = victim.board.length > 1 ? [victim.board[0], victim.board.at(-1)] : victim.board;

        for (const order of orders) {
            const choices = victim.board.map(before => {
                const after = finalBoard.get(String(before.uid)) ?? null;
                const shields = StateDiff.countDivineShields(before);
                const initialAreaDamage = areaFirst ? order.slice(shields).reduce((sum, amount) => sum + amount, 0) : 0;
                const missileShields = areaFirst ? Math.max(0, shields - order.length) : shields;
                const missileHP = Math.max(0, before.hp - initialAreaDamage);
                const options = [];
                const fixedHits = edges.includes(before) ? 1 : 0;
                const strength = cleave && edges.length === 1 ? 2 : 1;
                for (let hits = cleave ? fixedHits : 0; hits <= Math.min(cleave ? fixedHits : 3, missileShields + missileHP); hits++) {
                    const remainingShields = Math.max(0, missileShields - hits);
                    const hp = Math.max(0, missileHP - Math.max(0, hits - missileShields) * strength);
                    const areaDamage = areaFirst ? 0 : order.slice(remainingShields).reduce((sum, amount) => sum + amount, 0);
                    const finalHP = Math.max(0, hp - areaDamage);
                    const finalShields = areaFirst ? remainingShields : Math.max(0, remainingShields - order.length);
                    if (after ? after.hp !== finalHP || StateDiff.countDivineShields(after) !== finalShields : finalHP !== 0) continue;
                    // The final snapshot does not identify new Deathrattle cards
                    // early enough to expose them between the primary and secondary effects.
                    const middleHP = areaFirst ? missileHP : hp;
                    const middleShields = areaFirst ? missileShields : remainingShields;
                    if (!middleHP && before.mechanics?.some(text => /^Deathrattle\b/i.test(text))) continue;
                    const middle = middleHP > 0 ? {
                        ...before, hp: middleHP, mechanics: StateDiff.formatDivineShields(before.mechanics, middleShields)
                    } : null;
                    options.push({ hits, before, middle, after });
                }
                return options;
            });

            function allocate(index, left, selected) {
                if (index === choices.length) return left === 0 ? selected : null;
                for (const option of choices[index]) {
                    if (option.hits > left) continue;
                    const match = allocate(index + 1, left - option.hits, [...selected, option]);
                    if (match) return match;
                }
                return null;
            }

            const heroBeforeMissiles = areaFirst ? Math.max(0, victim.hp - heroAreaDamage) : victim.hp;
            for (let heroHits = 0; heroHits <= Math.min(3, heroBeforeMissiles); heroHits++) {
                if (cleave && heroHits !== (edges.length ? 0 : Math.min(3, heroBeforeMissiles))) continue;
                const afterMissiles = heroBeforeMissiles - heroHits;
                const middleHP = areaFirst ? heroBeforeMissiles : afterMissiles;
                if (victimAfter.hp !== Math.max(0, afterMissiles - (areaFirst ? 0 : heroAreaDamage))) continue;
                let allocation = allocate(0, cleave ? edges.length : 3 - heroHits, []);
                if (!cleave && !allocation && afterMissiles === 0) {
                    for (let hits = 2 - heroHits; hits >= 0 && !allocation; hits--) allocation = allocate(0, hits, []);
                }
                if (!allocation) continue;

                const minions = [];
                const areaMinions = [];
                const board = [];
                const minionChange = (before, after) => {
                    if (!before) return null;
                    const shields = StateDiff.countDivineShields(before) - StateDiff.countDivineShields(after);
                    const damage = before.hp - (after?.hp ?? 0);
                    return damage || shields ? { before, after, damage, shields, shieldBroken: shields > 0 } : null;
                };
                for (const { before, middle, after } of allocation) {
                    if (middle) board.push(middle);
                    const first = minionChange(before, middle);
                    const second = minionChange(middle, after);
                    if (first) (areaFirst ? areaMinions : minions).push(first);
                    if (second) (areaFirst ? minions : areaMinions).push(second);
                }
                const middleVictim = { ...victim, hp: middleHP, board };
                const areaBefore = side === "friendly" ? { ...previous, hp: middleHP, board }
                    : { ...previous, opponent: middleVictim };
                const heroChange = (before, after) => before > after
                    ? [{ side, before, after, delta: after - before }] : [];
                const firstHeroes = heroChange(victim.hp, middleHP);
                const secondHeroes = heroChange(middleHP, victimAfter.hp);
                return {
                    minions, heroes: areaFirst ? secondHeroes : firstHeroes,
                    visual: cleave ? "fel-cleave" : "arcane-missiles", areaBefore,
                    areaPlan: { minions: areaMinions, heroes: areaFirst ? firstHeroes : secondHeroes, visual: "fire" },
                    areaSourceUID: triggers[0].uid, areaFirst
                };
            }
        }
        return areaFirst ? null : splitProjectileArea(previous, victim, victimAfter, side, triggers, cleave, true);
    }

    function felCleave(event, previous, current, casterSide) {
        if (event.action.type !== "HERO_POWER" || !isOnlyFreshAction(event, previous, current) ||
            previous.yourTurn !== current.yourTurn) return null;
        const enemy = casterSide === "friendly";
        const side = enemy ? "enemy" : "friendly";
        const caster = enemy ? previous : previous.opponent;
        const victim = enemy ? previous.opponent : previous;
        const other = enemy ? current.opponent : current;
        const diff = StateDiff.compare(previous, current);
        const powerTriggers = caster.board.flatMap(card => (card.mechanics ?? []).filter(text =>
            /^(?:After|When|Whenever|Each time)\b.*hero power/i.test(text)));
        if (diff.ownershipChanged.length || diff.modified.some(({ changes }) => changes.cardId) ||
            diff.leftBoard.some(({ card }) => card.mechanics?.some(text => /^Deathrattle\b/i.test(text) &&
                !isSummonDeathrattle(text) && !readDraw(text.replace(/^Deathrattle\s*:\s*/i, ""))))) return null;

        if (powerTriggers.length) {
            const triggers = readEnemyAreaTriggers(caster.board, afterHeroPower);
            const hasSummoner = diff.leftBoard.some(({ side: owner, card }) =>
                owner === side && card.mechanics?.some(isSummonDeathrattle));
            if (triggers.length !== powerTriggers.length || diff.heroes[casterSide].health ||
                diff.leftBoard.some(entry => entry.side !== side) ||
                diff.enteredBoard.some(entry => entry.side !== side || !hasSummoner) ||
                diff.modified.some(({ side: owner, changes }) =>
                    owner !== side || changes.baseHealth || changes.attack || changes.confusion ||
                    [...(changes.mechanics?.lost ?? []), ...(changes.mechanics?.gained ?? [])]
                        .some(text => !/^Divine Shield\b/i.test(text)))) return null;
            return splitProjectileArea(previous, victim, other, side, triggers, true);
        }

        const before = victim.board;
        const plan = { minions: [], heroes: [], visual: "fel-cleave" };
        if (!before.length) {
            const health = diff.heroes[side].health;
            if (!health || health.before <= 0 || health.after !== Math.max(0, health.before - 3)) return null;
            plan.heroes.push({ ...health, side });
            return plan;
        }
        const targets = before.length === 1 ? before : [before[0], before.at(-1)];
        const strength = before.length === 1 ? 2 : 1;
        const afterByUID = new Map(other.board.map(card => [String(card.uid), card]));
        for (const card of before) {
            const after = afterByUID.get(String(card.uid)) ?? null;
            const shields = StateDiff.countDivineShields(card);
            const selected = targets.includes(card);
            const shieldBroken = selected && shields > 0;
            const damage = selected && !shieldBroken ? Math.min(card.hp, strength) : 0;
            if (!Number.isSafeInteger(card.hp) || card.hp <= 0 || (after
                ? after.hp !== card.hp - damage || StateDiff.countDivineShields(after) !== shields - Number(shieldBroken)
                : card.hp !== damage)) return null;
            if (selected) plan.minions.push({ before: card, after, damage, shieldBroken });
        }
        if (diff.heroes[side].health || diff.enteredBoard.some(entry => entry.side !== side ||
            !plan.minions.some(target => !target.after && target.before.mechanics?.some(isSummonDeathrattle)))) return null;
        return plan;
    }

    function areaDamageAtTurnEnd(event, previous, current) {
        if (event.action.type !== "END_TURN" || !isOnlyFreshAction(event, previous, current)) return null;

        const friendlyEnding = previous.yourTurn;
        const opponentEnded = event.from === current.opponent.username;
        if (typeof friendlyEnding !== "boolean" || current.yourTurn !== !friendlyEnding ||
            typeof event.from !== "string" || friendlyEnding === opponentEnded) return null;

        const endingBoard = friendlyEnding ? previous.board : previous.opponent.board;
        const incomingBefore = friendlyEnding ? previous.opponent.board : previous.board;
        const incomingAfter = friendlyEnding ? current.opponent.board : current.board;
        const endPrefix = /^(?:At (?:the )?)?end of (?:your|the) turn(?:\s*[,:]\s*|\s+)/i;
        const startPrefix = /^(?:At (?:the )?start of your turn|Start of your turn)\b/i;
        const triggers = readEnemyAreaTriggers(endingBoard, endPrefix);
        const strikes = endingBoard.flatMap(card => (card.mechanics ?? []).flatMap(text => {
            if (!endPrefix.test(text)) return [];
            const match = text.replace(endPrefix, "").match(
                /^deal\s+(\d+)(?:\s*(?:damage|HP))?\s+to (?:(?:the|your)\s+)?(?:opponent(?:['’]s)?|enemy|opposing)\s+hero[.!]?$/i
            );
            const amount = Number(match?.[1]);
            return Number.isSafeInteger(amount) && amount > 0 ? [{ uid: card.uid, amount }] : [];
        }));
        if (!triggers.length && !strikes.length) return null;

        // Other turn effects can change the same targets in the same snapshot.
        const endEffects = endingBoard.flatMap(card =>
            (card.mechanics ?? []).filter(text => endPrefix.test(text))
        );
        if (triggers.length + strikes.length !== endEffects.length || [...incomingBefore, ...incomingAfter].some(card =>
            (card.mechanics ?? []).some(text => startPrefix.test(text))
        )) return null;

        const enemySide = friendlyEnding ? "enemy" : "friendly";
        const diff = StateDiff.compare(previous, current);
        if (diff.ownershipChanged.length || diff.modified.some(change => change.changes.cardId) ||
            diff.leftBoard.some(entry => entry.side !== enemySide)) return null;

        const heroHits = [];
        if (strikes.length) {
            const hero = diff.heroes[enemySide];
            const health = hero.health;
            const total = [...strikes, ...triggers.filter(trigger => trigger.hitsHero)]
                .reduce((sum, trigger) => sum + trigger.amount, 0);
            const competingDeathrattle = diff.leftBoard.some(({ card }) => card.mechanics?.some(text =>
                /^Deathrattle\s*:/i.test(text) && !isSummonDeathrattle(text) && !readDraw(text.replace(/^Deathrattle\s*:\s*/i, ""))
            ));
            if (health && !competingDeathrattle && !hero.maxHealth && health.before > 0 &&
                health.after === Math.max(0, health.before - total)) {
                let before = health.before;
                for (const { uid, amount } of strikes) {
                    if (before === 0) break;
                    const after = Math.max(0, before - amount);
                    heroHits.push({ sourceUID: uid, side: enemySide, before, after, delta: after - before });
                    before = after;
                }
                hero.health = before > health.after ? { ...health, before, delta: health.after - before } : undefined;
            } else {
                // The area effect can still account for minion changes, but its share of hero HP is unknown.
                hero.health = undefined;
            }
        }

        return { ...planEnemyAreaTriggers(diff, triggers, enemySide), heroHits };
    }

    function readEnemyAreaTriggers(board, prefix) {
        return board.flatMap(card =>
            (card.mechanics ?? []).flatMap(text => {
                const trigger = text.match(prefix);
                if (!trigger) return [];
                const damage = text.slice(trigger[0].length).match(
                    /^deal\s+(\d+)(?:\s*(?:damage|HP))?\s+to all (enemies|enemy characters|enemy minions)[.!]?$/i
                );
                if (!damage) return [];
                const amount = Number(damage[1]);
                if (!Number.isSafeInteger(amount) || amount <= 0) return [];
                return [{ uid: card.uid, amount, hitsHero: damage[2].toLowerCase() !== "enemy minions" }];
            })
        );
    }

    function planEnemyAreaTriggers(diff, triggers, enemySide) {
        // Animate observed changes within the triggers' range once per target.
        const limit = triggers.reduce((total, trigger) => total + trigger.amount, 0);
        const heroLimit = triggers.reduce((total, trigger) => total + (trigger.hitsHero ? trigger.amount : 0), 0);
        const plan = planAreaDamage(diff, {
            limit,
            hitsHeroes: heroLimit > 0,
            enemySide,
            heroLimit,
            hitAmounts: triggers.map(trigger => trigger.amount)
        });
        plan.visual = "fire";
        return { plan, sourceUIDs: [...new Set(triggers.map(trigger => trigger.uid))] };
    }

    const isSummonDeathrattle = text => /^Deathrattle\s*:\s*(Spawn|Summon)\b/i.test(text);
    function planAreaDamage(diff, {
        limit, hitsHeroes, enemySide, sourceUID, heroLimit = limit, hitAmounts = [limit]
    }) {
        const minions = [];
        const heroes = [];
        const plan = { minions, heroes, visual: hitsHeroes ? "fel-wave" : "fire" };
        if (!Number.isSafeInteger(limit) || limit <= 0) return plan;

        const includesMinion = (side, uid) =>
            (!enemySide || side === enemySide) && String(uid) !== sourceUID;
        const movedUIDs = new Set(diff.ownershipChanged.map(entry => String(entry.uid)));
        const orderedHits = [...hitAmounts].sort((a, b) => a - b);
        const maxDamageAfterShields = count => limit -
            orderedHits.slice(0, count).reduce((total, amount) => total + amount, 0);

        for (const change of diff.modified) {
            const { before, after, changes } = change;
            if (!includesMinion(change.side, change.uid) || movedUIDs.has(String(change.uid)) ||
                changes.cardId || changes.baseHealth ||
                !Number.isFinite(before.hp) || !Number.isFinite(after.hp) ||
                before.hp <= 0 || after.hp <= 0) continue;

            const damage = before.hp - after.hp;
            const shieldBefore = StateDiff.countDivineShields(before);
            const shieldAfter = StateDiff.countDivineShields(after);
            if (shieldBefore > shieldAfter && shieldBefore - shieldAfter <= orderedHits.length &&
                damage >= 0 && damage <= (shieldAfter ? 0 : maxDamageAfterShields(shieldBefore))) {
                minions.push({ before, after, damage, shieldBroken: true });
            } else if (!shieldBefore && !shieldAfter && damage > 0 && damage <= limit) {
                minions.push({ before, after, damage });
            }
        }

        // A departure is compatible with lethal damage only within the hit's limit.
        const possibleDeaths = diff.leftBoard
            .filter(({ side, card: before }) => includesMinion(side, before.uid) &&
                Number.isFinite(before.hp) && before.hp > 0 &&
                before.hp <= maxDamageAfterShields(StateDiff.countDivineShields(before)));
        for (const { side, card: before } of possibleDeaths) {
            const hasReplacementCandidates = diff.enteredBoard.some(entry =>
                entry.side === side && includesMinion(entry.side, entry.card.uid)
            );
            const hasSummoner = possibleDeaths.some(entry => entry.side === side &&
                (entry.card.mechanics ?? []).some(isSummonDeathrattle));
            if (!hasReplacementCandidates || hasSummoner) {
                minions.push({ before, after: null, damage: before.hp, shieldBroken: StateDiff.countDivineShields(before) > 0 });
            }
        }

        // Other Deathrattles can change hero HP within the same snapshot.
        const hasCompetingDeathrattle = diff.leftBoard.some(({ card }) =>
            (card.mechanics ?? []).some(text => /^Deathrattle\s*:/i.test(text) && !isSummonDeathrattle(text))
        );
        if (hitsHeroes && !hasCompetingDeathrattle) {
            for (const side of enemySide ? [enemySide] : ["friendly", "enemy"]) {
                const change = diff.heroes[side].health;
                if (change && change.delta < 0 && -change.delta <= heroLimit) {
                    heroes.push({ side, ...change });
                }
            }
        }
        return plan;
    }

    function estimateMinionCombat(event, previous) {
        const cards = [...previous.board, ...previous.opponent.board];
        const attacker = cards.find(card => String(card.uid) === String(event.action.uid));
        const defender = cards.find(card => String(card.uid) === String(event.action.targetuid));
        if (!attacker || !defender ||
            previous.board.includes(attacker) === previous.board.includes(defender) ||
            ![attacker.atk, attacker.hp, defender.atk, defender.hp].every(Number.isFinite) ||
            attacker.hp <= 0 || defender.hp <= 0 || attacker.atk < 0 || defender.atk < 0) return null;

        function afterHit(card, damage) {
            if (damage === 0) return card;
            const shields = StateDiff.countDivineShields(card);
            if (shields) {
                return { ...card, mechanics: StateDiff.formatDivineShields(card.mechanics, shields - 1) };
            }
            return card.hp > damage ? { ...card, hp: card.hp - damage } : null;
        }

        const combat = new Map([
            [String(attacker.uid), afterHit(attacker, defender.atk)],
            [String(defender.uid), afterHit(defender, attacker.atk)]
        ]);
        const directDeaths = [attacker, defender].filter(card => !combat.get(String(card.uid)));
        return { combat, directDeaths };
    }

    function combatDeathrattles(directDeaths) {
        return directDeaths.flatMap(card => (card.mechanics ?? [])
            .filter(mechanic => /^Deathrattle\s*:/i.test(mechanic))
            .map(text => ({ card, text })));
    }

    function killStatBuff(event, previous, current, { attack, health }) {
        if (event.action.type !== "ATTACK" || !isOnlyFreshAction(event, previous, current)) return null;
        const { uid, targetuid } = event.action;
        if (Number(targetuid) === 0) return null;
        const diff = StateDiff.compare(previous, current);
        const attacker = diff.modified.find(change => String(change.uid) === String(uid));
        const victim = diff.leftBoard.find(entry => String(entry.card.uid) === String(targetuid));
        if (!attacker || !victim || attacker.side === victim.side || attacker.changes.cardId ||
            diff.leftBoard.length !== 1 || diff.ownershipChanged.length ||
            StateDiff.countDivineShields(victim.card)) return null;

        const { before, after } = attacker;
        const defender = victim.card;
        if (!before.mechanics?.some(text => /^After killing a minion\b/i.test(text.trim()))) return null;
        if (![before.atk, before.hp, after.atk, after.hp, defender.atk, defender.hp].every(Number.isFinite) ||
            defender.hp <= 0 || before.atk < defender.hp || after.atk - before.atk !== attack) return null;
        if (diff.enteredBoard.some(entry => entry.side !== victim.side ||
            !defender.mechanics?.some(isSummonDeathrattle))) return null;
        if (defender.mechanics?.some(text => /^Deathrattle\s*:/i.test(text) &&
            !isSummonDeathrattle(text) && !readDraw(text.replace(/^Deathrattle\s*:\s*/i, "")) &&
            (!/^Deathrattle\s*:\s*(?:Deal|Restore)\b.*\bhero(?:es)?\.?$/i.test(text) || /\b(?:minions?|characters?)\b/i.test(text)))) return null;

        const retaliation = StateDiff.countDivineShields(before) ? 0 : defender.atk;
        const impactHP = before.hp - retaliation;
        const hpGain = after.hp - impactHP;
        const maxGain = after.baseHP - before.baseHP;
        if (impactHP <= 0 || hpGain < 0 || hpGain > health ||
            (maxGain !== health && !(hpGain === health && (!Number.isFinite(maxGain) || maxGain === 0)))) return null;
        return { before, after, impactHP, attackGain: attack, healthGain: health };
    }

    function randomDestructionAfterDamage(previous, current, primaryUIDs, playedUID) {
        if (!primaryUIDs.length) return null;
        const diff = StateDiff.compare(previous, current);
        const direct = new Set(primaryUIDs.map(String));
        const deaths = diff.leftBoard.filter(({ card }) => direct.has(String(card.uid)));
        const triggers = combatDeathrattles(deaths.map(({ card }) => card));
        if (triggers.length !== 1 || !randomDestruction.test(triggers[0].text.replace(/^Deathrattle\s*:\s*/i, ""))) return null;
        const victims = diff.leftBoard.filter(({ card }) => !direct.has(String(card.uid)));
        const [victim] = victims;
        const source = triggers[0].card;
        if (victims.length !== 1 || victim.side === deaths.find(entry => entry.card === source).side ||
            diff.ownershipChanged.length || diff.modified.some(({ changes }) => changes.cardId)) return null;
        const arrivals = diff.enteredBoard.filter(entry => String(entry.card.uid) !== String(playedUID));
        if (arrivals.some(entry => entry.side !== victim.side || !victim.card.mechanics?.some(isSummonDeathrattle))) return null;
        return {
            sourceUID: source.uid, destroyedCards: [victim.card],
            spawnedUIDs: arrivals.map(entry => String(entry.card.uid)), variant: "shadow-destruction"
        };
    }

    function combatDestructionDeathrattle(event, previous, current) {
        if (event.action.type !== "ATTACK" || !isOnlyFreshAction(event, previous, current)) return null;
        const outcome = estimateMinionCombat(event, previous);
        if (!outcome) return null;
        const { directDeaths, combat } = outcome;
        const triggers = combatDeathrattles(directDeaths);
        if (triggers.length !== 1 || !randomDestruction.test(triggers[0].text.replace(/^Deathrattle\s*:\s*/i, ""))) return null;

        const source = triggers[0].card;
        const side = previous.board.includes(source) ? "enemy" : "friendly";
        const applyCombat = board => board.map(card => {
            const uid = String(card.uid);
            return combat.has(uid) ? combat.get(uid) : card;
        }).filter(Boolean);
        const intermediate = {
            ...previous,
            board: applyCombat(previous.board),
            opponent: { ...previous.opponent, board: applyCombat(previous.opponent.board) }
        };
        const diff = StateDiff.compare(intermediate, current);
        const [departure] = diff.leftBoard;
        if (diff.leftBoard.length !== 1 || departure.side !== side || diff.ownershipChanged.length ||
            diff.modified.length || directDeaths.some(card =>
                [...current.board, ...current.opponent.board].some(after => String(after.uid) === String(card.uid)))) return null;
        if (diff.enteredBoard.some(entry => entry.side !== side || !departure.card.mechanics?.some(isSummonDeathrattle))) return null;
        return {
            intermediate,
            sourceUID: source.uid,
            destroyedCards: [departure.card],
            spawnedUIDs: diff.enteredBoard.map(entry => String(entry.card.uid)),
            variant: "shadow-destruction"
        };
    }

    function areaDamageDeathrattle(event, previous, current) {
        if (event.action.type !== "ATTACK" || !event.action.targetuid ||
            !isOnlyFreshAction(event, previous, current)) return null;

        const outcome = estimateMinionCombat(event, previous);
        if (!outcome) return null;
        const { combat, directDeaths } = outcome;
        const triggers = combatDeathrattles(directDeaths);
        if (!triggers.length) return null;

        const amounts = triggers.map(({ text }) => {
            const match = text.match(
                /^Deathrattle\s*:\s*Deal\s+(\d+)(?:\s+(?:damage|HP))?\s+to all (?:other )?characters\.?$/i
            );
            return Number(match?.[1]);
        });
        if (amounts.some(amount => !Number.isSafeInteger(amount) || amount <= 0)) return null;
        const limit = amounts.reduce((total, amount) => total + amount, 0);

        const finalBoard = [...current.board, ...current.opponent.board];
        if (directDeaths.some(card => finalBoard.some(after => String(after.uid) === String(card.uid)))) {
            return null;
        }
        const applyCombat = board => board.map(card => {
            const uid = String(card.uid);
            return combat.has(uid) ? combat.get(uid) : card;
        }).filter(Boolean);
        const intermediate = {
            ...previous,
            board: applyCombat(previous.board),
            opponent: { ...previous.opponent, board: applyCombat(previous.opponent.board) }
        };
        const blastDiff = StateDiff.compare(intermediate, current);
        if (blastDiff.ownershipChanged.length || blastDiff.modified.some(change => change.changes.cardId)) {
            return null;
        }
        const plan = planAreaDamage(blastDiff, {
            limit,
            hitsHeroes: true,
            hitAmounts: amounts
        });
        if (!plan.minions.length && !plan.heroes.length) return null;

        // A participant must match the combat estimate or have an attributable blast hit.
        for (const [uid, beforeBlast] of combat) {
            if (!beforeBlast || plan.minions.some(target => String(target.before.uid) === uid)) continue;
            const after = finalBoard.find(card => String(card.uid) === uid);
            if (!after || after.id !== beforeBlast.id || after.hp !== beforeBlast.hp ||
                StateDiff.countDivineShields(after) !== StateDiff.countDivineShields(beforeBlast)) return null;
        }
        // A predicted departure can be a death only if either hit accounts for it.
        const blastDeaths = new Set(plan.minions.filter(target => !target.after).map(target => String(target.before.uid)));
        if (blastDiff.leftBoard.some(({ card }) => !blastDeaths.has(String(card.uid)))) {
            return null;
        }
        return { intermediate, sourceUIDs: [...new Set(triggers.map(({ card }) => card.uid))], plan };
    }

    function silenceBattlecry(event, previous, current) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current)) return null;

        const sourceUID = String(event.action.uid);
        const friendly = event.from !== current.opponent.username;
        const casterBoard = friendly ? current.board : current.opponent.board;
        const played = casterBoard.find(card => String(card.uid) === sourceUID);
        const handCopy = friendly ? previous.hand.find(card => String(card.uid) === sourceUID) : null;
        const scope = [...(handCopy?.mechanics ?? []), ...(played?.mechanics ?? [])].map(text => text.match(
            /^Battlecry\s*:\s*Silence all(?:\s+(other|enemy|friendly))?(?:\s+minions)?\.?$/i
        )).find(Boolean);
        if (!scope) return null;

        const targetScope = scope[1]?.toLowerCase();
        const targets = [];
        for (const [side, before, after] of [
            [true, previous.board, current.board],
            [false, previous.opponent.board, current.opponent.board]
        ]) {
            if ((targetScope === "enemy" && side === friendly) ||
                (targetScope === "friendly" && side !== friendly)) continue;
            const oldByUID = new Map(before.map(card => [String(card.uid), card]));
            for (const card of after) {
                const uid = String(card.uid);
                if (targetScope === "other" && uid === sourceUID) continue;
                const old = oldByUID.get(uid) ?? (side === friendly && uid === sourceUID ? handCopy : null);
                if (!old || old.id !== card.id) continue;

                const mechanics = card.mechanics ?? [];
                const removed = (old.mechanics ?? []).some(text => !mechanics.includes(text));
                const shieldLost = StateDiff.countDivineShields(old) > StateDiff.countDivineShields(card);
                const stealthLost = old.state === "STEALTH" && card.state !== "STEALTH" &&
                    !mechanics.includes("Stealth");
                const confusionLost = StateDiff.isConfused(old) && !StateDiff.isConfused(card);
                const silenced = mechanics.includes("Silenced") && !old.mechanics?.includes("Silenced");
                const statsReset = oldByUID.has(uid) && (
                    (Number.isFinite(old.atk) && Number.isFinite(card.atk) && old.atk !== card.atk) ||
                    (Number.isFinite(old.baseHP) && Number.isFinite(card.baseHP) && old.baseHP !== card.baseHP)
                );
                if (removed || shieldLost || stealthLost || confusionLost || silenced || statsReset) {
                    targets.push({ before: old, after: card });
                }
            }
        }
        return targets.length ? { sourceUID: event.action.uid, targets } : null;
    }

    function mechanicGrantBattlecry(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current)) return null;

        const battlecry = (card.mechanics ?? []).find(text => /^Battlecry\s*:/i.test(text));
        const grant = battlecry?.replace(/\bthe (Taunt|Stealth) (?:mechanic|ability)\b/gi, "$1").match(
            /^Battlecry\s*:\s*(?:(?:Give|Grant) (?:a )?(Divine Shield|Taunt|Stealth|Confusion) to (.+?)|(?:Give|Grant) (.+?) (?:a )?(Divine Shield|Taunt|Stealth|Confusion)|(.+?) (?:gains?|gets?|receives?) (?:a )?(Divine Shield|Taunt|Stealth|Confusion))\.?$/i
        );
        const confuse = battlecry?.match(
            /^Battlecry\s*:\s*(?:Confuses?|Inflict Confusion on) (.+?)(?: for \d+ turns?)?\.?$/i
        );
        if (!grant && !confuse) return null;

        const mechanicText = (grant?.[1] ?? grant?.[4] ?? grant?.[6] ?? "Confusion").toLowerCase();
        const mechanic = ["Divine Shield", "Taunt", "Stealth", "Confusion"].find(name => name.toLowerCase() === mechanicText);
        const targetText = grant?.[2] ?? grant?.[3] ?? grant?.[5] ?? confuse?.[1];
        const targetsEnemy = mechanic === "Confusion";
        const random = targetsEnemy
            ? /^(?:(?:a|one|1) )?random (?:enemy(?: minion)?|opposing minion)$/i.exec(targetText)
            : /^(?:(?:a|one|1) )?random (other )?friendly minion$/i.exec(targetText);
        const group = targetsEnemy ? null : /^(?:all (other )?friendly|your( other)?) minions$/i.exec(targetText);
        const leftmost = targetsEnemy ? null : /^(?:(?:your|the) )?left[ -]?most(?: (other))?(?: friendly)? minion(?: on your (?:board|side(?: of the board)?))?$|^(?:your |the )?minion (?:on|to) the (?:far )?left(?: of your board)?$/i.exec(targetText);
        if (!random && !group && !leftmost) return null;
        const excludesSource = Boolean(random?.[1] || group?.[1] || group?.[2] || leftmost?.[1]);

        const friendlyCaster = event.from !== current.opponent.username;
        const friendly = targetsEnemy ? !friendlyCaster : friendlyCaster;
        const sourceUID = String(card.uid);
        const before = friendly ? previous.board : previous.opponent.board;
        const after = friendly ? current.board : current.opponent.board;
        const includesCard = minion => !excludesSource || String(minion.uid) !== sourceUID;
        const mechanicValue = minion => {
            if (mechanic === "Divine Shield") return StateDiff.countDivineShields(minion);
            if (mechanic === "Confusion") return StateDiff.isConfused(minion);
            return (minion.mechanics ?? []).includes(mechanic) || (mechanic === "Stealth" && minion.state === "STEALTH");
        };
        const beforeByUID = new Map(before.map(minion => [String(minion.uid), minion]));

        const targets = after.flatMap(minion => {
            if (!includesCard(minion)) return [];
            const uid = String(minion.uid);
            const old = beforeByUID.get(uid) ?? (!targetsEnemy && friendly && uid === sourceUID
                ? previous.hand.find(entry => String(entry.uid) === uid)
                : null);
            if (!old || old.id !== minion.id) return [];
            const before = mechanicValue(old);
            return mechanicValue(minion) > before ? [{ card: minion, before }] : [];
        });
        if (targetsEnemy) {
            const destination = friendlyCaster ? current.board : current.opponent.board;
            for (const minion of destination) {
                const old = beforeByUID.get(String(minion.uid));
                if (old && old.id === minion.id) {
                    targets.push({
                        card: minion,
                        before: mechanicValue(old),
                        destinationBoardID: friendlyCaster ? "friendly-board" : "enemy-board"
                    });
                }
            }
        }
        if (!targets.length || ((random || leftmost) && targets.length !== 1)) return null;
        if (leftmost) {
            const uid = String(targets[0].card.uid);
            const wasLeftmost = String(before.find(includesCard)?.uid) === uid;
            const isLeftmost = String(after.find(includesCard)?.uid) === uid;
            if (!wasLeftmost && !isLeftmost) return null;
        }

        return { mechanic, targets };
    }

    function confusionBeforeAttack(event, card, previous, current) {
        if (!previous || !card) return null;
        const seen = new Set((previous.latestActions ?? []).map(action => String(action.id)));
        const fresh = (current.latestActions ?? []).filter(action => !seen.has(String(action.id)));
        const attack = fresh.find(action => action.action.type === "ATTACK");
        if (fresh.length !== 2 || !attack || attack.from !== event.from || !(Number(attack.id) > Number(event.id))) return null;

        const diff = StateDiff.compare(previous, current);
        const [move] = diff.ownershipChanged;
        if (diff.ownershipChanged.length !== 1 || String(move.uid) !== String(attack.action.uid)) return null;
        const grant = mechanicGrantBattlecry(event, card, previous, { ...current, latestActions: [event] });
        return grant?.mechanic === "Confusion" && grant.targets[0].destinationBoardID &&
            String(grant.targets[0].card.uid) === String(move.uid) ? grant : null;
    }

    function controlBattlecry(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current)) return null;
        if (!(card.mechanics ?? []).some(text =>
            /^Battlecry\s*:\s*(?:Take control of|Gain control of|Steal) (?:(?:a|one|1) )?random (?:enemy(?: minion)?|opposing minion)\.?$/i.test(text)
        )) return null;

        const friendly = event.from !== current.opponent.username;
        const destination = friendly ? "friendly" : "enemy";
        const diff = StateDiff.compare(previous, current);
        if (diff.ownershipChanged.length !== 1) return null;
        const [move] = diff.ownershipChanged;
        const oldBoard = friendly ? previous.opponent.board : previous.board;
        const before = oldBoard.find(minion => String(minion.uid) === String(move.uid));
        if (move.to !== destination || !before || before.id !== move.card.id) return null;
        return { card: move.card, destinationBoardID: `${destination}-board` };
    }

    function battlecryTransforms(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !card || !isOnlyFreshAction(event, previous, current)) return [];
        const text = (card.mechanics ?? []).find(line => /^Battlecry\s*:/i.test(line));
        const scope = readTransformScope(text?.replace(/^Battlecry\s*:\s*/i, ""));
        if (!scope) return [];
        const side = event.from === current.opponent.username ? "enemy" : "friendly";
        return observedTransforms(StateDiff.compare(previous, current), event.action.uid, side, scope);
    }

    function combatTransforms(event, previous, current) {
        if (event.action.type !== "ATTACK" || !isOnlyFreshAction(event, previous, current)) return null;
        const outcome = estimateMinionCombat(event, previous);
        if (!outcome?.directDeaths.length) return null;
        const triggers = combatDeathrattles(outcome.directDeaths);
        if (triggers.length !== 1) return null;
        const [{ card, text }] = triggers;
        const scope = readTransformScope(text.replace(/^Deathrattle\s*:\s*/i, ""));
        if (!scope) return null;

        const applyCombat = board => board.map(minion => {
            const uid = String(minion.uid);
            return outcome.combat.has(uid) ? outcome.combat.get(uid) : minion;
        }).filter(Boolean);
        const intermediate = {
            ...previous,
            board: applyCombat(previous.board),
            opponent: { ...previous.opponent, board: applyCombat(previous.opponent.board) }
        };
        const finalUIDs = new Set([...current.board, ...current.opponent.board].map(minion => String(minion.uid)));
        if (outcome.directDeaths.some(minion => finalUIDs.has(String(minion.uid)))) return null;
        const side = previous.board.includes(card) ? "friendly" : "enemy";
        const diff = StateDiff.compare(intermediate, current);
        const targets = observedTransforms(diff, card.uid, side, scope);
        // If a combat participant received a new UID, the attack path cannot
        // preserve its endpoint through reconciliation.
        if (diff.leftBoard.some(entry => outcome.combat.has(String(entry.card.uid)))) return null;
        return targets.length ? { intermediate, targets } : null;
    }

    function readTransformScope(text) {
        const match = text?.match(
            /^Transform (?:all(?: (other|friendly|enemy))? minions|(?:a )?random (friendly|enemy) minion) into (.+)$/i
        );
        if (!match) return null;
        const savings = match[3].match(/\bcost(?:s|ing)?\s+(\d+)\s+less\b/i);
        return {
            targetSide: (match[1] ?? match[2])?.toLowerCase(),
            single: Boolean(match[2]),
            savings: savings ? Number(savings[1]) : null
        };
    }

    function observedTransforms(diff, sourceUID, side, scope) {
        const included = (card, owner) =>
            (scope.targetSide !== "other" || String(card.uid) !== String(sourceUID)) &&
            (scope.targetSide !== "friendly" || owner === side) &&
            (scope.targetSide !== "enemy" || owner !== side);
        const moved = new Set(diff.ownershipChanged.map(entry => String(entry.uid)));
        const targets = diff.modified.filter(({ uid, side, before, changes }) =>
            changes.cardId && !moved.has(String(uid)) && included(before, side)
        ).map(({ before, after }) => ({ before, after }));

        // A new UID is attributable only for one clear, same-side pair whose
        // observed cost agrees with the stated discount.
        const exits = diff.leftBoard.filter(entry => included(entry.card, entry.side));
        const entries = diff.enteredBoard.filter(entry =>
            String(entry.card.uid) !== String(sourceUID) && included(entry.card, entry.side)
        );
        if (exits.length === 1 && entries.length === 1 && diff.leftBoard.length === 1 &&
            exits[0].side === entries[0].side && Number.isSafeInteger(scope.savings)) {
            const before = exits[0].card;
            const after = entries[0].card;
            if (before.id !== after.id && Number.isFinite(before.cost) &&
                after.cost === Math.max(0, before.cost - scope.savings)) targets.push({ before, after });
        }
        return scope.single && targets.length !== 1 ? [] : targets;
    }

    function setStatsBattlecry(event, card, previous, current) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current)) return [];

        const friendly = event.from !== current.opponent.username;
        const sourceUID = String(event.action.uid);
        const fromHand = friendly ? previous.hand.find(minion => String(minion.uid) === sourceUID) : null;
        const battlecry = (card ?? fromHand)?.mechanics?.find(text => /^Battlecry\s*:/i.test(text));
        const setStats = battlecry?.match(
            /^Battlecry\s*:\s*Set (?:the )?(?:attack\s*(?:and|\/)\s*(?:health|HP)|stats) of all(?: (other|friendly|enemy))? minions to (\d+)(?:\s*\/\s*(\d+))?\.?$/i
        ) ?? battlecry?.match(
            /^Battlecry\s*:\s*Set all(?: (other|friendly|enemy))? minions?(?:['’]s?)?(?:\s+(?:attack\s*(?:and|\/)\s*(?:health|HP)|stats))? to (\d+)(?:\s*\/\s*(\d+))?\.?$/i
        );
        if (!setStats) return [];

        const scope = setStats[1]?.toLowerCase();
        const attack = Number(setStats[2]);
        const health = Number(setStats[3] ?? setStats[2]);
        if (!Number.isSafeInteger(attack) || !Number.isSafeInteger(health) || health <= 0) return [];

        const targets = [];
        for (const [ownSide, oldBoard, board] of [
            [friendly, previous.board, current.board],
            [!friendly, previous.opponent.board, current.opponent.board]
        ]) {
            if ((scope === "friendly" && !ownSide) || (scope === "enemy" && ownSide)) continue;
            const oldByUID = new Map(oldBoard.map(minion => [String(minion.uid), minion]));
            for (const minion of board) {
                const uid = String(minion.uid);
                if (scope === "other" && uid === sourceUID) continue;
                const before = oldByUID.get(uid) ?? (friendly && ownSide && uid === sourceUID ? fromHand : null);
                if (!before || before.id !== minion.id || minion.atk !== attack ||
                    ![before.atk, before.hp, before.baseHP, minion.hp, minion.baseHP].every(Number.isFinite) ||
                    minion.hp <= 0) continue;

                const maxChanged = before.baseHP !== minion.baseHP;
                const matchesHealth = minion.hp === health ||
                    (minion.baseHP === health && minion.hp <= health && (maxChanged || before.hp === minion.hp));
                if (matchesHealth && (before.atk !== minion.atk || before.hp !== minion.hp || maxChanged)) {
                    targets.push({ card: minion, before, sourceUID: event.action.uid });
                }
            }
        }
        return targets;
    }

    function divineShieldStatBuffs(event, previous, current, { attack, health }) {
        if (event.action.type !== "PLAY" || !isOnlyFreshAction(event, previous, current)) return [];
        const friendly = event.from !== current.opponent.username;
        const side = friendly ? "friendly" : "enemy";
        const sourceUID = String(event.action.uid);
        const diff = StateDiff.compare(previous, current);
        const source = diff.enteredBoard.find(entry => entry.side === side && String(entry.card.uid) === sourceUID)?.card;
        if (!source) return [];

        function observedBuff(before, card, shield = before) {
            if (!before || before.id !== card.id || !StateDiff.countDivineShields(shield)) return null;
            const attackGain = card.atk - before.atk;
            const hpGain = card.hp - before.hp;
            const maxHealthGain = card.baseHP - before.baseHP;
            if (attackGain !== attack || !Number.isFinite(hpGain) || hpGain < 0 || hpGain > health) return null;
            const knownMax = Number.isFinite(maxHealthGain);
            if (maxHealthGain !== health && !(hpGain === health && (!knownMax || maxHealthGain === 0))) return null;
            return { card, before, sourceUID: source.uid, healthGain: Math.max(hpGain, knownMax ? maxHealthGain : 0) };
        }

        const result = diff.modified
            .filter(change => change.side === side)
            .map(({ before, after }) => observedBuff(before, after))
            .filter(Boolean);
        if (friendly) {
            const before = previous.hand.find(card => String(card.uid) === sourceUID);
            const self = observedBuff(before, source, source);
            if (self) result.push(self);
        }
        return result;
    }

    function statBuffs(event, previous, current) {
        if (!isOnlyFreshAction(event, previous, current)) return [];
        const type = event.action.type;
        if (type !== "PLAY" && type !== "END_TURN") return [];
        const friendly = type === "PLAY" ? event.from !== current.opponent.username : current.yourTurn;
        const side = friendly ? "friendly" : "enemy";
        const before = friendly ? previous.board : previous.opponent.board;
        const after = friendly ? current.board : current.opponent.board;
        const uid = c => String(c.uid);
        const mechanics = c => c.mechanics ?? [];
        const diff = StateDiff.compare(previous, current);
        let sources;
        if (type === "PLAY") {
            sources = after.filter(c => uid(c) === String(event.action.uid) && mechanics(c).some(m => /^Battlecry\s*:/i.test(m) && /(?:\+\d+\s*\/\s*\+\d+|increase.*(?:attack|HP|health))/i.test(m)));
        } else {
            if (previous.yourTurn === current.yourTurn) return [];
            sources = before.filter(c => mechanics(c).some(m => /^At the start of your turn/i.test(m) && /(?:\+\d+\s*\/\s*\+\d+|\+\d+\s*HP)/i.test(m)));
        }
        if (sources.length !== 1) return [];
        const source = sources[0];
        const text = mechanics(source).find(m => (type === "PLAY" ? /^Battlecry\s*:/i : /^At the start of your turn/i).test(m) && /(?:\+\d+\s*\/\s*\+\d+|increase.*(?:attack|HP|health)|\+\d+\s*HP)/i.test(m)) ?? "";
        const self = /\bgain\b/i.test(text);
        const restriction = /taunt minions/i.test(text) ? "Taunt" : /stealth minions/i.test(text) ? "Stealth" : /divine shield minions/i.test(text) ? "Divine Shield" : null;
        const result = [];
        for (const change of diff.modified) {
            if (change.side !== side || change.changes.cardId) continue;
            const a = change.after, b = change.before;
            if (self && uid(a) !== uid(source)) continue;
            if (restriction && !mechanics(b).includes(restriction)) continue;
            const atk = a.atk - b.atk, hp = a.hp - b.hp, base = a.baseHP - b.baseHP;
            if (![atk,hp,base].every(Number.isFinite) || atk < 0 || base < 0 || hp !== base || !(atk || base)) continue;
            result.push({card:a,before:b,sourceUID:source.uid});
        }
        // Newly played self-buff cards have no previous board entry. Use the
        // friendly hand's actual stats when available, never guess enemy stats.
        if (type === "PLAY" && self && friendly) {
            const b = previous.hand.find(c => uid(c) === uid(source));
            if (b && [b.atk,b.hp,b.baseHP,source.atk,source.hp,source.baseHP].every(Number.isFinite)) {
                const atk = source.atk-b.atk, hp = source.hp-b.hp, base = source.baseHP-b.baseHP;
                if (atk >= 0 && base >= 0 && hp === base && (atk || base)) result.push({card:source,before:b,sourceUID:source.uid});
            }
        }
        return result;
    }
    return {
        isOnlyFreshAction, turnStartSummon, turnDraws, battlecryDraws, deathrattleDraws, generatedHandCards, returnedHandCard,
        battlecryDiscards, turnEndHandCosts, playedResourceChange, deathrattleDrawAfterRemoval, controlBattlecry,
        battlecryTransforms, combatTransforms,
        heroBattlecry, areaDamageBattlecry, summoningHeroPower, utilityHeroPower, areaDamageAfterHeroPower,
        heroPowerTriggerCues, splitHeroPowerLeeches, arcaneMissiles, felCleave,
        areaDamageAtTurnEnd, areaDamageDeathrattle, destructionBattlecry, mechanicGrantBattlecry,
        silenceBattlecry, setStatsBattlecry, divineShieldStatBuffs, statBuffs, killStatBuff, confusionBeforeAttack, combatDestructionDeathrattle, randomDestructionAfterDamage
    };
})();
