const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function setup({ uids = [2, 3, 4, 5], enemy = false, extraAction, removedCard, failingUID, turnSummon, snapshots } = {}) {
    const entries = [];
    const handlers = new Map();
    const materialized = [];
    const variants = [];
    const warnings = [];
    let finishSource;
    const sourceFinished = new Promise(resolve => { finishSource = resolve; });
    const elements = new Map([
        ["1", { id: "1", isConnected: true, classList: { contains: () => false }, animate: () => ({ finished: sourceFinished }) }],
        ...uids.map(uid => [String(uid), { id: String(uid), isConnected: true }])
    ]);
    const context = vm.createContext({
        console: { log() {}, warn: text => warnings.push(text) },
        setTimeout: setImmediate,
        document: { getElementById: uid => elements.get(String(uid)) },
        AnimationQueue: {
            register: (type, handler) => handlers.set(type, handler),
            enqueue: (type, data) => entries.push({ type, data })
        },
        AnimationEffects: { playSummonEffects() {}, playBuffPulse() {} },
        SignatureCards: { get: card => card?.id === 49 && turnSummon ? { turnSummon } : null },
        AnimationCombat: { create: () => ({}) },
        BoardRenderer: {
            getSummonDestination: () => ({ left: 41, top: 33, width: 20, height: 24 }),
            materializeMinion(element, variant) {
                materialized.push(element.id);
                variants.push(variant);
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
    const inputs = snapshots ?? { event, current, previous };
    animations.process(inputs.event, inputs.current, inputs.previous);
    return {
        animations, entries, elements, materialized, variants, warnings, finishSource,
        playBattlecry: () => handlers.get("SPAWN_BATTLECRY")(entries.at(-1).data),
        playTurnSummon: () => handlers.get("SIGNATURE_TURN_SUMMON")(entries.at(-1).data)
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

function groveSnapshots({ enemy = false, multiple = false, full = false, batch = false,
    missingSource = false, otherSummoner = false, wrongArrival = false, simultaneousBuff = false } = {}) {
    const source = { uid: 1, id: 49, mechanics: ["At the start of your turn, spawn a 2/2 minion with taunt"] };
    const guardian = { uid: 2, id: 7, atk: 2, hp: 2, baseHP: 2, mechanics: wrongArrival ? [] : ["Taunt"] };
    const filler = Array.from({ length: full ? 6 : 5 }, (_, index) => ({
        id: 18, uid: 10 + index, atk: 1, hp: 2, baseHP: 2, mechanics: []
    }));
    if (simultaneousBuff) filler[0].mechanics = ["At the start of your turn, give +1 HP to a random friendly minion"];
    const before = [source, ...filler];
    if (multiple) before[1] = { ...source, uid: 10 };
    if (otherSummoner) before[1] = { uid: 10, id: 15, mechanics: ["At the start of your turn, summon a minion"] };
    const after = before.filter(card => !missingSource || card.uid !== source.uid);
    if (simultaneousBuff) after[2] = { ...after[2], hp: 3, baseHP: 3 };
    if (!full) after.push(guardian);
    const event = { id: 1, from: enemy ? "player" : "opponent", action: { type: "END_TURN" } };
    const previous = {
        yourTurn: enemy, hand: [], board: enemy ? [] : before, latestActions: [],
        opponent: { username: "opponent", board: enemy ? before : [] }
    };
    const current = {
        ...previous, yourTurn: !enemy, board: enemy ? [] : after,
        opponent: { ...previous.opponent, board: enemy ? after : [] },
        latestActions: batch ? [event, { id: 2, action: { type: "PLAY", uid: 2 } }] : [event]
    };
    return { event, current, previous };
}

test("Call of the Wild holds a confirmed guardian for either player and materializes once on cue", async () => {
    for (const enemy of [false, true]) {
        let observed;
        const client = setup({
            uids: [2], snapshots: groveSnapshots({ enemy }),
            async turnSummon(source, rect, reveal) {
                observed = [source.id, rect.left, client.animations.isSummonPending(2), ...client.materialized];
                await reveal("signature-grove");
                await reveal();
            }
        });
        assert.equal(client.animations.isSummonPending(2), true);
        await client.playTurnSummon();
        assert.deepEqual(observed, ["1", 41, true]);
        assert.deepEqual(client.materialized, ["2"]);
        assert.deepEqual(client.variants, ["signature-grove"]);
        assert.equal(client.animations.isSummonPending(2), false);
    }
});

test("Call of the Wild leaves uncertain arrivals to normal rendering and preserves other turn buffs", () => {
    for (const scenario of ["multiple", "full", "batch", "missingSource", "otherSummoner", "wrongArrival"]) {
        const client = setup({ snapshots: groveSnapshots({ [scenario]: true }), turnSummon() {} });
        assert.equal(client.animations.isSummonPending(2), false, scenario);
        assert.equal(client.entries.some(entry => entry.type === "SIGNATURE_TURN_SUMMON"), false, scenario);
    }
    const client = setup({ snapshots: groveSnapshots({ simultaneousBuff: true }), turnSummon() {} });
    assert.deepEqual(client.entries.map(entry => entry.type), ["STAT_CHANGE", "SIGNATURE_TURN_SUMMON"]);
});

test("Call of the Wild falls back once and clears the hold after a visual failure", async () => {
    const client = setup({
        uids: [2], snapshots: groveSnapshots(),
        turnSummon() { throw new Error("grove visual failed"); }
    });
    await client.playTurnSummon();
    assert.deepEqual(client.materialized, ["2"]);
    assert.deepEqual(client.variants, [undefined]);
    assert.equal(client.animations.isSummonPending(2), false);
    assert.equal(client.warnings.length, 1);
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
