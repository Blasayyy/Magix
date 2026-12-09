const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const summoning = ["Deathrattle: Summon two minions"];

function minion(uid, mechanics = []) {
    return { uid, id: uid, atk: 2, hp: 2, baseHP: 2, mechanics };
}

function setup({ areaDamage = false, extraAction = false, attackerMechanics = [], defenderMechanics = summoning } = {}) {
    const attacker = minion(1, areaDamage ? ["Battlecry: Deal 2 to all enemy minions"] : attackerMechanics);
    const defender = minion(2, defenderMechanics);
    const tokens = defenderMechanics === summoning ? [minion(3), minion(4)] : [];
    const event = {
        id: 1, from: "player", action: { type: areaDamage ? "PLAY" : "ATTACK", uid: 1, targetuid: 2 }
    };
    const previous = {
        hand: [], hp: 20,
        board: areaDamage ? [] : [attacker],
        opponent: { username: "opponent", board: [defender], hp: 20 },
        latestActions: []
    };
    const current = {
        ...previous,
        hp: defenderMechanics.includes("Deathrattle: Deal 2 to the opponent's hero") ? 18 : 20,
        board: areaDamage ? [attacker] : [],
        opponent: { ...previous.opponent, board: tokens },
        latestActions: extraAction ? [event, { id: 2, action: { type: "END_TURN" } }] : [event]
    };

    const entries = [];
    const handlers = new Map();
    const materialized = [];
    const rect = () => ({ left: 0, top: 0, width: 100, height: 100 });
    const classes = new Set(["minion"]);
    const elements = new Map([
        ["2", { classList: { contains: name => classes.has(name), add: name => classes.add(name) }, getBoundingClientRect: rect }],
        ...tokens.map(card => [String(card.uid), { id: String(card.uid), isConnected: true }])
    ]);
    const context = vm.createContext({
        console: { log() {} },
        document: {
            getElementById: uid => elements.get(String(uid)),
            querySelector: () => ({ getBoundingClientRect: rect })
        },
        AnimationQueue: {
            register: (type, handler) => handlers.set(type, handler),
            enqueue: (type, data) => entries.push({ type, data })
        },
        AnimationCombat: {
            create: () => ({ prepareAttackEvent: () => entries.push({ type: "ATTACK" }) })
        },
        AnimationEffects: {},
        BoardRenderer: { materializeMinion: element => materialized.push(element.id) }
    });
    for (const script of ["state-diff.js", "ability-interpreter.js", "animations/overrides.js", "animations.js"]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const animations = vm.runInContext("GameAnimations", context);
    animations.process(event, current, previous);
    return { animations, entries, handlers, materialized };
}

for (const [name, options, precedingAnimation] of [
    ["combat", {}, "ATTACK"],
    ["area damage", { areaDamage: true }, "AREA_DAMAGE"]
]) {
    test(`Deathrattle summons are held before render and queued after ${name}`, async () => {
        const { animations, entries, handlers, materialized } = setup(options);
        assert.deepEqual(entries.map(entry => entry.type), [precedingAnimation, "DEATHRATTLE_SUMMON"]);
        assert.equal(animations.isSummonPending(3), true);
        assert.equal(animations.isSummonPending(4), true);

        await handlers.get("DEATHRATTLE_SUMMON")(entries[1].data);
        assert.deepEqual(materialized, ["3", "4"]);
        assert.equal(animations.isSummonPending(3), false);
        assert.equal(animations.isSummonPending(4), false);
    });
}

test("ambiguous actions, competing summoners and a different Deathrattle skip summon holds", () => {
    for (const options of [
        { extraAction: true },
        { attackerMechanics: summoning },
        { defenderMechanics: ["Deathrattle: Draw a card"] }
    ]) {
        const { animations, entries } = setup(options);
        assert.deepEqual(entries.map(entry => entry.type), ["ATTACK"]);
        assert.equal(animations.isSummonPending(3), false);
        assert.equal(animations.isSummonPending(4), false);
    }
});

test("existing hero-damage Deathrattle can still prepare its hold after area damage", () => {
    const { animations, entries } = setup({
        areaDamage: true, defenderMechanics: ["Deathrattle: Deal 2 to the opponent's hero"]
    });
    assert.deepEqual(entries.map(entry => entry.type), ["AREA_DAMAGE"]);
    assert.equal(entries[0].data.deathrattles[0].targets[0].amount, 2);
    assert.equal(animations.getDisplayedHealth("friendly-hp", 18), 20);
});
