const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const randomHealth = "At the start of your turn, give +1 HP to a random friendly minion";
const endTurn = id => ({ id, from: "opponent", action: { type: "END_TURN" } });
const play = { id: 1, from: "player", action: { type: "PLAY", uid: 1 } };

function minion(uid, changes = {}) {
    return { uid, id: uid, atk: 1, hp: 2, baseHP: 2, mechanics: [], ...changes };
}

function snapshot(changes = {}) {
    return {
        stateCounter: 1,
        yourTurn: false,
        hand: [],
        board: [],
        latestActions: [],
        opponent: { username: "opponent", board: [] },
        ...changes
    };
}

function loadClient({ failTransfer = false, blessing } = {}) {
    const targets = new Map();
    const indicators = [];
    const errors = [];
    const transfers = [];
    const refreshed = [];
    const context = vm.createContext({
        console: { log() {}, warn: message => errors.push(message), error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        document: { getElementById: uid => targets.get(String(uid)), querySelector: () => null },
        SignatureCards: { get: card => card?.id === 24 && blessing ? { blessing, shieldBuff: { attack: 3, health: 3 } } : null },
        BoardRenderer: {
            updateStats(_element, card) {
                refreshed.push([
                    AnimationOverrides.getDisplayedAttack(card.uid, card.atk),
                    AnimationOverrides.getDisplayedHealth(card.uid, card.hp)
                ]);
            }
        },
        AnimationCombat: { create: () => ({}) },
        AnimationEffects: {
            playBuffPulse() {},
            async playBuffTransfer(_source, _target, style) {
                transfers.push(style);
                if (failTransfer) throw new Error("stat transfer failed");
            },
            showDamage: (...args) => indicators.push(args)
        }
    });

    for (const script of [
        "state.js", "state-diff.js", "ability-interpreter.js", "events.js",
        "animations/overrides.js", "animations/queue.js", "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }

    const modules = vm.runInContext(
        "({ GameState, StateDiff, AbilityInterpreter, GameEvents, GameAnimations, AnimationOverrides })",
        context
    );
    const { AnimationOverrides } = modules;
    return { ...modules, targets, indicators, transfers, refreshed, errors };
}

function selfBuffSnapshots() {
    const source = minion(1, { mechanics: ["Battlecry: Gain +1/+1 per friendly minion"] });
    return [
        snapshot({ hand: [source], yourTurn: true }),
        snapshot({
            stateCounter: 2,
            yourTurn: true,
            board: [{ ...source, atk: 2, hp: 3, baseHP: 3 }],
            latestActions: [play]
        })
    ];
}

function turnBuffSnapshots(actions, mechanics = [randomHealth]) {
    const sources = mechanics.map((text, index) => minion(index + 1, { mechanics: [text] }));
    const damaged = minion(10, { hp: 1 });
    return [
        snapshot({ board: [...sources, damaged] }),
        snapshot({
            stateCounter: 2,
            yourTurn: true,
            board: [...sources, { ...damaged, hp: 2, baseHP: 3 }],
            latestActions: actions
        })
    ];
}

test("StateDiff treats a counter-only update as idle", () => {
    const { StateDiff, AbilityInterpreter } = loadClient();
    const previous = snapshot();
    const current = snapshot({ stateCounter: 2 });
    assert.equal(StateDiff.hasChanges(StateDiff.compare(previous, current)), false);
    assert.equal(AbilityInterpreter.statBuffs(play, previous, current).length, 0);
});

test("friendly self-buff uses the previous hand stats", () => {
    const { AbilityInterpreter } = loadClient();
    const [previous, current] = selfBuffSnapshots();
    const plan = AbilityInterpreter.statBuffs(play, previous, current);
    assert.equal(plan.length, 1);
    assert.equal(plan[0].before, previous.hand[0]);
    assert.equal(plan[0].card, current.board[0]);
    assert.equal(plan[0].sourceUID, 1);
});

test("group buff includes eligible changed minions, including a damaged minion", () => {
    const { StateDiff, AbilityInterpreter } = loadClient();
    const source = minion(1, { mechanics: ["Battlecry: Increase Taunt minions' health by 2"] });
    const first = minion(2, { hp: 1, mechanics: ["Taunt"] });
    const second = minion(3, { mechanics: ["Taunt"] });
    const other = minion(4);
    const previous = snapshot({ hand: [source], board: [first, second, other] });
    const current = snapshot({
        stateCounter: 2,
        latestActions: [play],
        board: [source, ...[first, second, other].map(card => ({
            ...card, hp: card.hp + 2, baseHP: card.baseHP + 2
        }))]
    });
    const diff = StateDiff.compare(previous, current);
    assert.equal(diff.enteredBoard[0].card, source);
    assert.equal(diff.modified[0].changes.health.delta, 2);
    assert.equal(diff.modified[0].changes.baseHealth.delta, 2);
    const plan = AbilityInterpreter.statBuffs(play, previous, current);
    assert.deepEqual(Array.from(plan, target => target.card.uid), [2, 3]);
    assert.equal(plan[0].card.baseHP - plan[0].card.hp, 1);
});

test("generic attribution declines multiple fresh actions or competing sources", () => {
    const { AbilityInterpreter } = loadClient();
    const action = endTurn(1);
    for (const [previous, current] of [
        turnBuffSnapshots([action, endTurn(2)]),
        turnBuffSnapshots([action], [randomHealth, randomHealth])
    ]) {
        assert.equal(AbilityInterpreter.statBuffs(action, previous, current).length, 0);
    }
});

async function playSnapshots(previous, current, targetUID, options) {
    const client = loadClient(options);
    const { GameState, GameEvents, GameAnimations, AnimationOverrides, targets, errors } = client;
    const card = [...current.board, ...current.opponent.board].find(card => card.uid === targetUID);
    const displayedStats = () => [
        AnimationOverrides.getDisplayedAttack(card.uid, card.atk),
        AnimationOverrides.getDisplayedHealth(card.uid, card.hp)
    ];
    let firstRenderStats;
    const element = uid => ({
        id: String(uid), isConnected: true, querySelector: () => null, closest: () => null,
        classList: { contains: () => false, remove() {} }
    });
    targets.set(String(card.uid), element(card.uid));
    const playEvent = current.latestActions.find(event => event.action.type === "PLAY");
    if (playEvent && !targets.has(String(playEvent.action.uid))) {
        targets.set(String(playEvent.action.uid), element(playEvent.action.uid));
    }

    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state === current) firstRenderStats = displayedStats();
    });
    assert.equal(GameState.update(previous), true);
    assert.equal(GameState.update(current), true);
    await GameAnimations.waitUntilIdle();
    assert.equal(errors.length, options?.failTransfer || options?.failBlessing ? 1 : 0);
    return { ...client, firstRenderStats, finalStats: displayedStats() };
}

test("self-buff holds both stats before render and releases them after playback", async () => {
    const result = await playSnapshots(...selfBuffSnapshots(), 1);
    assert.deepEqual(result.firstRenderStats, [1, 2]);
    assert.deepEqual(result.finalStats, [2, 3]);
    assert.equal(result.indicators.length, 1);
    assert.equal(result.indicators[0][4], "+1/+1");
});

test("generic turn buff plays once while the legacy fallback remains available", async () => {
    const generic = await playSnapshots(...turnBuffSnapshots([endTurn(1)]), 10);
    assert.deepEqual(generic.firstRenderStats, [1, 1]);
    assert.deepEqual(generic.finalStats, [1, 2]);
    assert.equal(generic.indicators.length, 1);
    assert.equal(generic.indicators[0][4], "+1 HP");

    const fallback = await playSnapshots(...turnBuffSnapshots(
        [endTurn(1)], [randomHealth, randomHealth]
    ), 10);
    assert.deepEqual(fallback.firstRenderStats, [1, 1]);
    assert.deepEqual(fallback.finalStats, [1, 2]);
    assert.equal(fallback.indicators.length, 1);
    assert.equal(fallback.indicators[0][4], undefined);
});

test("multiple fresh turn changes leave the shared delta to snapshot rendering", async () => {
    const result = await playSnapshots(...turnBuffSnapshots([endTurn(1), endTurn(2)]), 10);
    assert.equal(result.indicators.length, 0);
    assert.deepEqual(result.firstRenderStats, [1, 2]);
    assert.deepEqual(result.finalStats, [1, 2]);
});

test("legacy fallback allows one fresh END_TURN alongside history and another action", async () => {
    const oldTurn = endTurn(1);
    const otherAction = { ...play, id: 3, action: { ...play.action, uid: 99 } };
    const [previous, current] = turnBuffSnapshots([oldTurn, endTurn(2), otherAction]);
    previous.latestActions = [oldTurn];
    const result = await playSnapshots(previous, current, 10);
    assert.deepEqual(result.firstRenderStats, [1, 1]);
    assert.deepEqual(result.finalStats, [1, 2]);
    assert.equal(result.indicators.length, 1);
    assert.equal(result.indicators[0][4], undefined);
});

function setStatSnapshots(text = "Battlecry: Set the Attack and Health of all minions to 3.") {
    const source = minion(1, { atk: 3, hp: 3, baseHP: 3, mechanics: [text] });
    const large = minion(2, { atk: 7, hp: 6, baseHP: 6 });
    const damaged = minion(3, { atk: 2, hp: 2, baseHP: 5 });
    const unchanged = minion(4, { atk: 3, hp: 3, baseHP: 3 });
    const unrelated = minion(5, { atk: 5, hp: 4, baseHP: 4 });
    return [
        snapshot({ hand: [source], board: [large, unchanged], opponent: { username: "opponent", board: [damaged, unrelated] } }),
        snapshot({
            stateCounter: 2, latestActions: [play], board: [large, unchanged, source].map(card =>
                card.uid === large.uid ? { ...card, atk: 3, hp: 3, baseHP: 3 } : card
            ),
            opponent: { username: "opponent", board: [
                { ...damaged, atk: 3, baseHP: 3 }, { ...unrelated, atk: 4, hp: 3 }
            ] }
        })
    ];
}

test("a set-stat Battlecry accepts observed changes on either board and preserves damaged HP", () => {
    const { AbilityInterpreter } = loadClient();
    const [previous, current] = setStatSnapshots();
    const source = current.board[2];
    const plan = AbilityInterpreter.setStatsBattlecry(play, source, previous, current);
    assert.deepEqual(Array.from(plan, ({ card }) => [card.uid, card.atk, card.hp]), [[2, 3, 3], [3, 3, 2]]);
    assert.equal(AbilityInterpreter.statBuffs(play, previous, current).length, 0);

    source.mechanics = ["Battlecry: Set all enemy minions' attack and HP to 3/3"];
    const enemyOnly = AbilityInterpreter.setStatsBattlecry(play, source, previous, current);
    assert.deepEqual(Array.from(enemyOnly, ({ card }) => card.uid), [3]);

    current.latestActions.push(endTurn(2));
    assert.equal(AbilityInterpreter.setStatsBattlecry(play, source, previous, current).length, 0);
});

test("set-stat playback holds decreases before render and shows the final values in teal", async () => {
    const result = await playSnapshots(...setStatSnapshots("Battlecry: Set all minions to 3/3"), 2);
    assert.deepEqual(result.firstRenderStats, [7, 6]);
    assert.deepEqual(result.finalStats, [3, 3]);
    assert.deepEqual(result.refreshed, [[3, 3]]);
    assert.deepEqual(result.transfers, ["buff-particle buff-particle--stat-set"]);
    assert.equal(result.indicators[0][4], "3/3");
    assert.equal(result.indicators[0][5], "stat-set");
});

test("set-stat playback labels the actual HP when below the new maximum", async () => {
    const result = await playSnapshots(...setStatSnapshots(), 3);
    assert.deepEqual(result.firstRenderStats, [2, 2]);
    assert.deepEqual(result.finalStats, [3, 2]);
    assert.equal(result.indicators[0][4], "3/2");
});

test("a failed set-stat transfer still refreshes the latest attack and HP", async () => {
    const result = await playSnapshots(...setStatSnapshots(), 2, { failTransfer: true });
    assert.deepEqual(result.firstRenderStats, [7, 6]);
    assert.deepEqual(result.finalStats, [3, 3]);
    assert.deepEqual(result.refreshed, [[3, 3]]);
    assert.equal(result.indicators.length, 0);
});

function blessingSnapshots({ enemy = false, selfBuff = false, empty = false, batch = false, currentHealthOnly = false } = {}) {
    const source = minion(1, { id: 24, mechanics: ["Divine Shield", "Battlecry: Give your Divine Shield minions +3/+3."] });
    const shielded = minion(2, { hp: 1, mechanics: ["Divine Shield ×2"] });
    const ordinary = minion(3);
    const unrelatedChange = minion(4, { mechanics: ["Divine Shield"] });
    const buff = card => ({ ...card, atk: card.atk + 3, hp: card.hp + 3, baseHP: card.baseHP + (currentHealthOnly ? 0 : 3) });
    const event = enemy ? { ...play, from: "opponent" } : play;
    const oldRow = empty ? [] : [shielded, ordinary, unrelatedChange];
    const newRow = empty ? [] : [buff(shielded), buff(ordinary), { ...unrelatedChange, atk: 2 }];
    newRow.push(selfBuff ? buff(source) : source);
    const previous = snapshot(enemy ? { opponent: { username: "opponent", board: oldRow } } :
        { board: oldRow, hand: [source] });
    const current = snapshot({
        stateCounter: 2, latestActions: batch ? [event, endTurn(2)] : [event],
        ...(enemy ? { opponent: { username: "opponent", board: newRow } } : { board: newRow })
    });
    return [previous, current];
}

test("Lightbringer uses observed shielded +3/+3 and includes self only with a known before value", () => {
    const { AbilityInterpreter } = loadClient();
    for (const [options, expected] of [
        [{}, [2]], [{ selfBuff: true }, [2, 1]], [{ enemy: true, selfBuff: true }, [2]],
        [{ empty: true }, []], [{ batch: true, selfBuff: true }, []], [{ currentHealthOnly: true, selfBuff: true }, [2, 1]]
    ]) {
        const [previous, current] = blessingSnapshots(options);
        const plan = AbilityInterpreter.divineShieldStatBuffs(current.latestActions[0], previous, current, { attack: 3, health: 3 });
        assert.deepEqual(Array.from(plan, entry => entry.card.uid), expected);
    }
});

test("Lightbringer keeps stats held until the custom impact and suppresses generic transfers", async () => {
    let impacts;
    const snapshots = blessingSnapshots({ enemy: true, currentHealthOnly: true });
    snapshots[1].opponent.board.at(-1).mechanics = ["Divine Shield", "Battlecry: Give +3/+3 to your minions with a Divine Shield."];
    const result = await playSnapshots(...snapshots, 2, {
        async blessing(source, reveal, targets) {
            reveal();
            impacts = [source.id, ...targets.map(({ element }) => element.id)];
            targets[0].impact();
            targets[0].impact();
        }
    });
    assert.deepEqual(impacts, ["1", "2"]);
    assert.deepEqual(result.firstRenderStats, [1, 1]);
    assert.deepEqual(result.finalStats, [4, 4]);
    assert.deepEqual(result.transfers, []);
    assert.deepEqual(result.indicators.map(indicator => indicator[4]), ["+3/+3"]);
});

test("Lightbringer still enters with zero targets and restores remaining stats after a visual failure", async () => {
    let targetCount;
    const empty = await playSnapshots(...blessingSnapshots({ empty: true }), 1, {
        blessing(_source, reveal, targets) { reveal(); targetCount = targets.length; }
    });
    assert.equal(targetCount, 0);
    assert.equal(empty.indicators.length, 0);

    const failure = await playSnapshots(...blessingSnapshots(), 2, {
        failBlessing: true,
        blessing() { throw new Error("blessing failed"); }
    });
    assert.deepEqual(failure.firstRenderStats, [1, 1]);
    assert.deepEqual(failure.finalStats, [4, 4]);
    assert.deepEqual(failure.transfers, [undefined]);
    assert.equal(failure.indicators.length, 1);
});
