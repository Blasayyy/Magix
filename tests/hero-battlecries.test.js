const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function fixture(text, { enemy = false, before = [20, 20], after, extraAction = false } = {}) {
    const card = { uid: 1, id: 1, mechanics: [text] };
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "PLAY", uid: 1 } };
    const previous = {
        stateCounter: 1, hp: before[0], hand: [], board: [], latestActions: [],
        opponent: { username: "opponent", hp: before[1], board: [] }
    };
    const current = {
        ...previous,
        stateCounter: 2,
        hp: after[0],
        board: enemy ? [] : [card],
        latestActions: extraAction ? [event, { id: 2, action: { type: "END_TURN" } }] : [event],
        opponent: { ...previous.opponent, hp: after[1], board: enemy ? [card] : [] }
    };
    return { card, event, previous, current };
}

function loadClient({ failTransfer = false } = {}) {
    const visuals = [];
    const errors = [];
    const rect = () => ({ left: 0, top: 0, width: 10, height: 10 });
    const elements = new Map(
        ["1", "friendly-hero", "enemy-hero", "friendly-hp", "enemy-hp"].map(id =>
            [id, { id, isConnected: true, getBoundingClientRect: rect }]
        )
    );
    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        document: {
            querySelector: () => ({ getBoundingClientRect: rect }),
            getElementById: uid => elements.get(String(uid))
        },
        AnimationEffects: {
            playFireball: async (_origin, target) => visuals.push(["fireball", target.id]),
            playBuffPulse() {},
            playImpact() {},
            playHealingEffect() {},
            playBuffTransfer: async (from, to, style) => {
                if (failTransfer) throw new Error("transfer failed");
                visuals.push([style, from.id, to.id]);
            },
            showDamage: (hero, amount, healing) => visuals.push([hero.id, amount, healing])
        },
        AnimationCombat: { create: () => ({}) }
    });
    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js",
        "animations/overrides.js", "animations/queue.js", "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const modules = vm.runInContext("({ GameState, GameEvents, GameAnimations, AbilityInterpreter })", context);
    return { ...modules, elements, visuals, errors };
}

function interpret(text, options) {
    const { AbilityInterpreter } = loadClient();
    const { event, card, previous, current } = fixture(text, options);
    return AbilityInterpreter.heroBattlecry(event, card, previous, current);
}

test("damage Battlecries resolve self and opposing hero relative to the caster", () => {
    const self = interpret("Battlecry: Deal 3 HP to your hero", { after: [17, 20] });
    assert.equal(self.damage.side, "friendly");
    assert.equal(self.damage.delta, -3);

    const opposing = interpret("Battlecry: Deal 6 to the opponent's hero", {
        enemy: true, before: [2, 20], after: [0, 20]
    });
    assert.equal(opposing.damage.side, "friendly");
    assert.equal(opposing.damage.delta, -2);
});

test("healing uses the observed gain and full-health restoration has no animation", () => {
    const text = "Battlecry: Restore 4 health to your hero";
    assert.equal(interpret(text, { before: [29, 20], after: [30, 20] }).healing.delta, 1);
    assert.equal(interpret(text, { before: [30, 20], after: [30, 20] }), null);
});

test("unrelated HP changes, oversized deltas and batched actions decline attribution", () => {
    const text = "Battlecry: Deal 3 HP to your hero";
    for (const options of [
        { after: [17, 19] },
        { after: [16, 20] },
        { after: [17, 20], extraAction: true }
    ]) {
        assert.equal(interpret(text, options), null);
    }
});

async function play(text, options, clientOptions) {
    const client = loadClient(clientOptions);
    const { GameState, GameEvents, GameAnimations } = client;
    const { previous, current } = fixture(text, options);
    const displayed = () => [
        GameAnimations.getDisplayedHealth("friendly-hp", current.hp),
        GameAnimations.getDisplayedHealth("enemy-hp", current.opponent.hp)
    ];
    let firstRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state === current) {
            firstRender = displayed();
            client.elements.get("friendly-hp").textContent = firstRender[0];
            client.elements.get("enemy-hp").textContent = firstRender[1];
        }
    });
    assert.equal(GameState.update(previous), true);
    assert.equal(GameState.update(current), true);
    await GameAnimations.waitUntilIdle();
    return { ...client, firstRender, final: displayed() };
}

test("direct damage keeps health held before render and applies it at playback", async () => {
    const result = await play("Battlecry: Deal 2 to the opponent's hero", { after: [20, 18] });
    assert.deepEqual(result.firstRender, [20, 20]);
    assert.deepEqual(result.visuals, [["fireball", "enemy-hero"], ["enemy-hero", 2, false]]);
    assert.deepEqual(result.final, [20, 18]);
    assert.deepEqual(result.errors, []);
});

test("direct restoration holds health and displays the actual healing", async () => {
    const result = await play("Battlecry: Restore 4 health to your hero", {
        before: [29, 20], after: [30, 20]
    });
    assert.deepEqual(result.firstRender, [29, 20]);
    assert.deepEqual(result.visuals, [["friendly-hero", 1, true]]);
    assert.deepEqual(result.final, [30, 20]);
    assert.deepEqual(result.errors, []);
});

test("leech shows damage, transfer and actual healing in order", async () => {
    const result = await play("Battlecry: Leech 2 HP from the opponent's hero", {
        before: [29, 20], after: [30, 18]
    });
    assert.deepEqual(result.firstRender, [29, 20]);
    assert.deepEqual(result.visuals, [
        ["enemy-hero", 2, false],
        ["leech-particle", "enemy-hero", "friendly-hero"],
        ["friendly-hero", 1, true]
    ]);
    assert.deepEqual(result.final, [30, 18]);
    assert.deepEqual(result.errors, []);
});

test("leech at full health plays damage and transfer without a healing indicator", async () => {
    const result = await play("Battlecry: Leech 1 HP from the opponent's hero", {
        before: [30, 20], after: [30, 19]
    });
    assert.deepEqual(result.visuals, [
        ["enemy-hero", 1, false],
        ["leech-particle", "enemy-hero", "friendly-hero"]
    ]);
    assert.deepEqual(result.final, [30, 19]);
    assert.deepEqual(result.errors, []);
});

test("a transfer failure restores both displayed health values", async () => {
    const result = await play("Battlecry: Leech 2 HP from the opponent's hero", {
        before: [29, 20], after: [30, 18]
    }, { failTransfer: true });
    assert.deepEqual(result.final, [30, 18]);
    assert.equal(result.elements.get("friendly-hp").textContent, 30);
    assert.equal(result.elements.get("enemy-hp").textContent, 18);
    assert.equal(result.errors.length, 1);
});
