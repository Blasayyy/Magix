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
        ["1", "friendly-hero", "enemy-hero", "friendly-hp", "enemy-hp", "friendly-mana", "enemy-mana", "hero-power"].map(id =>
            [id, { id, isConnected: true, getBoundingClientRect: rect }]
        )
    );
    const crystals = [];
    const tray = {
        dataset: {},
        children: crystals,
        get lastElementChild() { return crystals.at(-1); },
        appendChild: crystal => crystals.push(crystal)
    };
    elements.set("friendly-mana-crystals", tray);
    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        document: {
            querySelector: () => ({ getBoundingClientRect: rect }),
            getElementById: uid => elements.get(String(uid)),
            createElement: () => {
                const classes = new Set();
                const crystal = {
                    set className(value) { value.split(" ").forEach(name => classes.add(name)); },
                    classList: {
                        toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
                        contains: name => classes.has(name)
                    },
                    addEventListener() {},
                    remove: () => crystals.splice(crystals.indexOf(crystal), 1)
                };
                return crystal;
            }
        },
        AnimationEffects: {
            playFireball: async (_origin, target) => visuals.push(["fireball", target.id]),
            playArcaneMissile: async (button, target) => visuals.push(["missile", button.id, target.id]),
            playBuffPulse() {},
            playImpact() {},
            playHealingEffect() {},
            playBuffTransfer: async (from, to, style) => {
                if (failTransfer) throw new Error("transfer failed");
                visuals.push([style, from.id, to.id]);
            },
            showDamage: (hero, amount, healing, _buff, label) =>
                visuals.push(label ? [hero.id, label] : [hero.id, amount, healing])
        },
        AnimationCombat: { create: () => ({}) }
    });
    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js",
        "animations/overrides.js", "mana-display.js", "animations/queue.js", "animations.js"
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

function resourceFixture(text, { cost = 1, maxGain = 0, finalMana = 3, refresh = false } = {}) {
    const { card, event, previous, current } = fixture(text, { after: [20, 20] });
    previous.hand = [{ ...card, cost }];
    Object.assign(previous, { mp: 3, maxMp: 4, yourTurn: true, heroPowerAlreadyUsed: refresh });
    Object.assign(current, { mp: finalMana, maxMp: 4 + maxGain, yourTurn: true, heroPowerAlreadyUsed: false });
    return { card, event, previous, current };
}

test("a temporary crystal can offset the play cost, and an empty crystal can increase only the maximum", () => {
    const { AbilityInterpreter } = loadClient();
    const plan = ({ event, card, previous, current }) =>
        AbilityInterpreter.playedResourceChange(event, card, previous, current);
    const temporary = plan(resourceFixture("Battlecry : Get 1 crystal (this turn only)"));
    assert.equal(temporary.mana.holdValue, 2);
    assert.equal(temporary.mana.amount, 1);
    assert.equal(temporary.mana.unit, "mana");
    const permanent = plan(resourceFixture("Gain an empty Mana Crystal", { maxGain: 1, finalMana: 2 }));
    assert.equal(permanent.mana.holdValue, null);
    assert.equal(permanent.mana.unit, "crystal");
    assert.equal(plan(resourceFixture("Get 1 crystal (this turn only)", { finalMana: 2 })), null);
    assert.equal(plan(resourceFixture("Taunt", { maxGain: 1 })), null);
});

test("resource attribution declines turn changes, batches and unobserved Hero Power refreshes", () => {
    const { AbilityInterpreter } = loadClient();
    const { event, card, previous, current } = resourceFixture("Battlecry: Refresh your Hero Power.");
    const plan = () => AbilityInterpreter.playedResourceChange(event, card, previous, current);
    assert.equal(plan(), null);
    previous.heroPowerAlreadyUsed = true;
    assert.equal(plan().powerTarget, "hero-power");
    delete current.heroPowerAlreadyUsed;
    assert.equal(plan(), null);
    current.heroPowerAlreadyUsed = false;
    current.yourTurn = false;
    assert.equal(plan(), null);
    current.yourTurn = true;
    current.latestActions.push({ id: 2 });
    assert.equal(plan(), null);
});

async function playResource(text, options, clientOptions) {
    const client = loadClient(clientOptions);
    const { GameState, GameEvents, GameAnimations, elements } = client;
    const { previous, current } = resourceFixture(text, options);
    const mana = elements.get("friendly-mana");
    let firstRender;
    let firstCrystalCount;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        GameAnimations.renderMana(state);
        if (state === current) {
            firstRender = mana.textContent;
            firstCrystalCount = elements.get("friendly-mana-crystals").children.length;
        }
    });
    assert.equal(GameState.update(previous), true);
    assert.equal(GameState.update(current), true);
    await GameAnimations.waitUntilIdle();
    return { ...client, firstRender, firstCrystalCount, finalMana: mana.textContent };
}

test("a Hero Power confirmed during the mana grant waits for the crystal to appear", async () => {
    const { GameState, GameEvents, GameAnimations, elements, visuals, errors } = loadClient();
    const { previous, current } = resourceFixture("Gain an empty Mana Crystal", { finalMana: 2, maxGain: 1 });
    previous.heroClass = current.heroClass = "Mage";
    const power = { id: 2, from: "player", action: { type: "HERO_POWER" } };
    const powered = {
        ...current, stateCounter: 3, mp: 0, latestActions: [...current.latestActions, power],
        opponent: { ...current.opponent, hp: 17 }
    };
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(GameAnimations.renderMana);
    GameState.update(previous);
    GameState.update(current);
    GameState.update(powered);
    assert.equal(elements.get("friendly-mana").textContent, "0/4");
    assert.equal(GameAnimations.getDisplayedHealth("enemy-hp", 17), 20);
    await GameAnimations.waitUntilIdle();
    assert.equal(elements.get("friendly-mana").textContent, "0/5");
    assert.equal(elements.get("enemy-hp").textContent, 17);
    assert.deepEqual(visuals.filter(event => event[0] === "missile" || event[1] === "+1 crystal"), [
        ["friendly-mana", "+1 crystal"],
        ["missile", "hero-power", "enemy-hero"], ["missile", "hero-power", "enemy-hero"], ["missile", "hero-power", "enemy-hero"]
    ]);
    assert.deepEqual(errors, []);
});

test("mana shows the post-payment balance before the transfer and restores the snapshot at impact", async () => {
    const result = await playResource("Get 1 crystal (this turn only)");
    assert.equal(result.firstRender, "2/4");
    assert.equal(result.finalMana, "3/4");
    assert.deepEqual(result.visuals, [
        ["buff-particle buff-particle--mana", "1", "friendly-mana"],
        ["friendly-mana", "+1 mana"]
    ]);
    assert.deepEqual(result.errors, []);
});

test("a failed resource transfer releases held mana", async () => {
    const result = await playResource("Get 1 crystal (this turn only)", {}, { failTransfer: true });
    assert.equal(result.firstRender, "2/4");
    assert.equal(result.finalMana, "3/4");
    assert.equal(result.errors.length, 1);
});

test("a spent-to-ready Hero Power change highlights the player's power", async () => {
    const result = await playResource("Battlecry: Refresh your Hero Power", { refresh: true, finalMana: 2 });
    assert.equal(result.firstRender, "2/4");
    assert.deepEqual(result.visuals, [
        ["buff-particle buff-particle--mana", "1", "hero-power"],
        ["hero-power", "Hero Power Ready"]
    ]);
    assert.deepEqual(result.errors, []);
});

test("a permanent crystal stays out of the tray until the resource effect lands", async () => {
    const result = await playResource("Gain an empty Mana Crystal", { finalMana: 2, maxGain: 1 });
    assert.equal(result.firstRender, "2/4");
    assert.equal(result.firstCrystalCount, 4);
    assert.equal(result.finalMana, "2/5");
    const crystals = result.elements.get("friendly-mana-crystals").children;
    assert.equal(crystals.length, 5);
    assert.equal(crystals.filter(crystal => crystal.classList.contains("is-available")).length, 2);
    assert.equal(crystals.filter(crystal => crystal.classList.contains("is-new")).length, 1);
});

test("mana crystals reconcile empty, spent, replenished and capped trays without replacing slots", () => {
    const { GameAnimations, elements } = loadClient();
    const tray = elements.get("friendly-mana-crystals");
    const lit = () => tray.children.filter(crystal => crystal.classList.contains("is-available")).length;
    const render = (mp, maxMp) => GameAnimations.renderMana({ mp, maxMp, opponent: { mp: 3, maxMp: 5 } });
    render(0, 0);
    assert.equal(tray.children.length, 0);
    render(3, 5);
    const original = [...tray.children];
    assert.equal(tray.children.length, 5);
    assert.equal(lit(), 3);
    assert.equal(elements.get("enemy-mana").textContent, "3/5");
    render(1, 5);
    assert.equal(lit(), 1);
    render(5, 5);
    assert.equal(lit(), 5);
    render(5, 5);
    assert.deepEqual(tray.children, original);
    render(11, 10);
    assert.equal(tray.children.length, 10);
    assert.equal(lit(), 10);
    assert.equal(elements.get("friendly-mana").textContent, "11/10");
    assert.equal(tray.children[0], original[0]);
    render(2, 2);
    assert.equal(tray.children.length, 2);
});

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
