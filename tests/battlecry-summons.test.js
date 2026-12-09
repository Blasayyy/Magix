const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function setup({ uids = [2, 3, 4, 5], enemy = false, extraAction, removedCard, failingUID } = {}) {
    const entries = [];
    const handlers = new Map();
    const materialized = [];
    let finishSource;
    const sourceFinished = new Promise(resolve => { finishSource = resolve; });
    const elements = new Map([
        ["1", { id: "1", isConnected: true, animate: () => ({ finished: sourceFinished }) }],
        ...uids.map(uid => [String(uid), { id: String(uid), isConnected: true }])
    ]);
    const context = vm.createContext({
        console: { log() {} },
        setTimeout: setImmediate,
        document: { getElementById: uid => elements.get(String(uid)) },
        AnimationQueue: {
            register: (type, handler) => handlers.set(type, handler),
            enqueue: (type, data) => entries.push({ type, data })
        },
        AnimationEffects: { playSummonEffects() {}, playBuffPulse() {} },
        AnimationCombat: { create: () => ({}) },
        BoardRenderer: {
            materializeMinion(element) {
                materialized.push(element.id);
                if (element.id === failingUID) throw new Error("summon failed");
            }
        }
    });
    for (const script of ["state-diff.js", "ability-interpreter.js", "animations/overrides.js", "animations.js"]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const animations = vm.runInContext("GameAnimations", context);
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "PLAY", uid: 1 } };
    const cards = [{ uid: 1, mechanics: ["Battlecry: Summon minions"], id: 1 },
        ...uids.map(uid => ({ uid, id: 2 }))];
    const previous = { hand: [], board: removedCard ? [removedCard] : [],
        opponent: { username: "opponent", board: [] }, latestActions: [] };
    const current = {
        ...previous,
        board: enemy ? [] : cards,
        opponent: { ...previous.opponent, board: enemy ? cards : [] },
        latestActions: extraAction ? [event, extraAction] : [event]
    };
    animations.process(event, current, previous);
    return {
        animations, entries, elements, materialized, finishSource,
        playBattlecry: () => handlers.get("SPAWN_BATTLECRY")(entries.at(-1).data)
    };
}

test("four Battlecry summons are held synchronously and enter after the source summon", async () => {
    const { animations, elements, materialized, finishSource, playBattlecry } = setup();
    assert.equal(animations.isSummonPending(1), false);
    for (const uid of [2, 3, 4, 5]) assert.equal(animations.isSummonPending(uid), true);

    animations.playSummon(elements.get("1"));
    const playback = playBattlecry();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(materialized, []);
    finishSource();
    await playback;
    assert.deepEqual(materialized, ["2", "3", "4", "5"]);
    for (const uid of [2, 3, 4, 5]) assert.equal(animations.isSummonPending(uid), false);
});

test("enemy reveal queues before its Battlecry summons", () => {
    const { animations, entries } = setup({ enemy: true, uids: [2, 3] });
    assert.deepEqual(entries.map(entry => entry.type), ["CARD_REVEAL", "SPAWN_BATTLECRY"]);
    for (const uid of [1, 2, 3]) assert.equal(animations.isSummonPending(uid), true);
});

test("ambiguous snapshots leave new minions to normal board rendering", () => {
    for (const options of [
        { extraAction: { id: 2, action: { type: "PLAY", uid: 2 } } },
        { removedCard: { uid: 10, id: 10 } }
    ]) {
        const { animations, entries } = setup(options);
        assert.deepEqual(entries, []);
        assert.equal(animations.isSummonPending(2), false);
    }
});

test("single-minion Battlecry still materializes its summon", async () => {
    const { materialized, playBattlecry } = setup({ uids: [2] });
    await playBattlecry();
    assert.deepEqual(materialized, ["2"]);
});

test("a failed summon still clears pending status and inserts the remaining minions", async () => {
    const { animations, materialized, playBattlecry } = setup({ failingUID: "2" });
    await assert.rejects(playBattlecry(), /summon failed/);
    assert.deepEqual(materialized, ["2", "3", "4", "5"]);
    for (const uid of [2, 3, 4, 5]) assert.equal(animations.isSummonPending(uid), false);
});
