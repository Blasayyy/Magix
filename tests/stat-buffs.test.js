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

function loadClient() {
    const targets = new Map();
    const indicators = [];
    const errors = [];
    const context = vm.createContext({
        console: { log() {}, warn: message => errors.push(message), error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        document: { getElementById: uid => targets.get(String(uid)) },
        BoardRenderer: { updateStats() {} },
        AnimationCombat: { create: () => ({}) },
        AnimationEffects: {
            playBuffPulse() {},
            async playBuffTransfer() {},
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
    return { ...modules, targets, indicators, errors };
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

async function playSnapshots(previous, current, targetUID) {
    const client = loadClient();
    const { GameState, GameEvents, GameAnimations, AnimationOverrides, targets, indicators, errors } = client;
    const card = current.board.find(card => card.uid === targetUID);
    const displayedStats = () => [
        AnimationOverrides.getDisplayedAttack(card.uid, card.atk),
        AnimationOverrides.getDisplayedHealth(card.uid, card.hp)
    ];
    let firstRenderStats;
    targets.set(String(card.uid), { isConnected: true, querySelector: () => null });

    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state === current) firstRenderStats = displayedStats();
    });
    assert.equal(GameState.update(previous), true);
    assert.equal(GameState.update(current), true);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(errors, []);
    return { firstRenderStats, finalStats: displayedStats(), indicators };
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
