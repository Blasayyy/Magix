const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const battlecry = "Battlecry: Destroy all minions";
const startOfTurn = "At the start of your turn, destroy all minions";
const damageDeathrattle = "Deathrattle: Deal 2 to the opponent's hero";
const summonDeathrattle = "Deathrattle: Summon a minion";
const minion = (uid, mechanics = []) => ({ uid, id: uid, hp: 2, baseHP: 2, mechanics });

function setup({ start = false, consumed = false, enemy = false, batch = false, failWave = false } = {}) {
    const log = [];
    const errors = [];
    const rect = { left: 0, top: 0, width: 100, height: 100 };
    const elements = new Map();
    function addElement(id, isMinion = false) {
        const classes = new Set(isMinion ? ["minion"] : []);
        elements.set(String(id), {
            id: String(id), isConnected: true,
            classList: { contains: name => classes.has(name), add: name => classes.add(name) },
            closest: selector => selector === "#enemy-board" ? elements.get("enemy-board") : null,
            getBoundingClientRect: () => rect,
            animate: () => ({ finished: new Promise(resolve => setImmediate(() => setImmediate(resolve))) }),
            remove() {
                this.isConnected = false;
                log.push(["removed", this.id]);
            }
        });
    }
    for (const id of ["friendly-board", "enemy-board", "friendly-hero", "enemy-hero", "friendly-hp", "enemy-hp"]) {
        addElement(id);
    }
    const source = minion(1, [start ? startOfTurn : battlecry]);
    const oldFriendly = [minion(2, [damageDeathrattle])];
    const oldEnemy = [minion(3, [summonDeathrattle, "Divine Shield"])];
    const token = minion(4);
    const event = {
        id: 1,
        from: start || enemy ? "opponent" : "player",
        action: start ? { type: "END_TURN" } : { type: "PLAY", uid: 1 }
    };
    const previous = {
        stateCounter: 1, hp: 20, yourTurn: !start && !enemy,
        hand: start || enemy ? [] : [source],
        board: start ? [source, ...oldFriendly] : oldFriendly,
        opponent: { username: "opponent", hp: 20, board: oldEnemy },
        latestActions: []
    };
    const current = {
        ...previous,
        stateCounter: 2, hand: [],
        yourTurn: start || !enemy,
        board: start || consumed || enemy ? [] : [source],
        opponent: { ...previous.opponent, hp: 18, board: enemy && !consumed ? [source, token] : [token] },
        latestActions: batch ? [event, { id: 2, action: { type: "HERO_POWER" } }] : [event]
    };

    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        clearTimeout: clearImmediate,
        document: {
            getElementById: uid => elements.get(String(uid)),
            querySelector: () => ({ getBoundingClientRect: () => rect, appendChild() {} })
        },
        CardRenderer: {
            create() {
                log.push(["reveal"]);
                addElement("reveal");
                return elements.get("reveal");
            }
        },
        AnimationCombat: { create: () => ({}) },
        AnimationEffects: {
            playSummonEffects: element => log.push(["summon", element.id]),
            playBuffPulse: (element, variant) => log.push(["pulse", element.id, variant]),
            async playBuffTransfer(source, target) { log.push(["transfer", source.id, target.id]); },
            async playDestructionWave(origin, variant) {
                log.push(["wave", origin.id, variant ?? "purple"]);
                if (failWave) throw new Error("wave failed");
            },
            async playDisintegration(element, variant) {
                log.push(["disintegration", element.id, variant ?? "purple"]);
            },
            playFireball: async (_origin, target) => log.push(["deathrattle", target.id]),
            showDamage() {},
            playImpact() {}
        },
        BoardRenderer: { materializeMinion: element => log.push(["summon", element.id]) }
    });
    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js",
        "animations/overrides.js", "animations/queue.js", "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }

    const modules = vm.runInContext("({ GameState, GameEvents, GameAnimations, AbilityInterpreter })", context);
    [...previous.board, ...previous.opponent.board].forEach(card => addElement(card.uid, true));
    return { ...modules, event, previous, current, elements, addElement, log, errors };
}

async function playWipe(options) {
    const fixture = setup(options);
    const { GameState, GameEvents, GameAnimations, previous, current, elements, addElement } = fixture;
    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(snapshot => {
        if (snapshot !== current) return;
        atRender = [
            elements.get("2").classList.contains("animation-pending-removal"),
            elements.get("3").classList.contains("animation-pending-removal"),
            GameAnimations.isSummonPending(4),
            GameAnimations.getDisplayedHealth("enemy-hp", 18)
        ];
        if (!options.start && !options.consumed) {
            addElement(1, true);
            if (!options.enemy) GameAnimations.playSummon(elements.get("1"));
        }
        addElement(4, true);
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    return { ...fixture, atRender };
}

test("the Battlecry uses amber disintegration after the source summon and before Deathrattles", async () => {
    const { atRender, log, errors, GameAnimations } = await playWipe({});
    assert.deepEqual(atRender, [true, true, true, 20]);
    assert.deepEqual(log, [
        ["summon", "1"], ["wave", "1", "fracture"],
        ["disintegration", "2", "fracture"], ["disintegration", "3", "fracture"],
        ["removed", "2"], ["removed", "3"], ["deathrattle", "enemy-hero"], ["summon", "4"]
    ]);
    assert.equal(GameAnimations.getDisplayedHealth("enemy-hp", 18), 18);
    assert.deepEqual(errors, []);
});

test("an enemy Battlecry waits for the card reveal before the destruction wave", async () => {
    const { log, errors } = await playWipe({ enemy: true });
    assert.deepEqual(log.slice(0, 4), [
        ["reveal"], ["summon", "1"], ["removed", "reveal"], ["wave", "1", "fracture"]
    ]);
    assert.deepEqual(errors, []);
});

test("a random-destroy Battlecry uses a shadow effect only on the observed enemy departure", async () => {
    const { GameState, GameEvents, GameAnimations, previous, current, addElement, elements, log, errors } = setup();
    const source = current.board[0];
    source.mechanics = ["Battlecry: Destroy a random enemy minion."];
    current.board.push(previous.board[0]);
    current.opponent.hp = previous.opponent.hp;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        assert.equal(elements.get("3").classList.contains("animation-pending-removal"), true);
        assert.equal(elements.get("2").classList.contains("animation-pending-removal"), false);
        addElement(1, true);
        addElement(4, true);
        GameAnimations.playSummon(elements.get("1"));
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(log, [
        ["summon", "1"], ["transfer", "1", "3"], ["pulse", "3", "shadow-destruction"],
        ["disintegration", "3", "shadow-destruction"], ["removed", "3"], ["summon", "4"]
    ]);
    assert.deepEqual(errors, []);
});

test("a consumed friendly caster can use its hand mechanic and board row as the origin", async () => {
    const { atRender, log, errors } = await playWipe({ consumed: true });
    assert.deepEqual(atRender, [true, true, true, 20]);
    assert.deepEqual(log[0], ["wave", "friendly-board", "fracture"]);
    assert.deepEqual(errors, []);
});

test("the start-of-turn wipe still plays the purple destruction effect", async () => {
    const { log, errors } = await playWipe({ start: true });
    assert.deepEqual(log[0], ["wave", "1", "purple"]);
    assert.equal(log.filter(([type, , variant]) => type === "disintegration" && variant === "purple").length, 3);
    assert.deepEqual(errors, []);
});

test("the interpreter leaves unidentified, batched or unexplained wipes to snapshot rendering", () => {
    for (const options of [{ enemy: true, consumed: true }, { batch: true }, {}]) {
        const { AbilityInterpreter, event, previous, current } = setup(options);
        if (!options.enemy && !options.batch) current.board.push(minion(10));
        assert.equal(AbilityInterpreter.destructionBattlecry(event, previous, current), null);
    }
});

test("a failed amber wave still clears removals, holds and summons", async () => {
    const { log, errors, GameAnimations } = await playWipe({ failWave: true });
    assert.deepEqual(log, [
        ["summon", "1"], ["wave", "1", "fracture"], ["removed", "2"], ["removed", "3"], ["summon", "4"]
    ]);
    assert.equal(GameAnimations.isSummonPending(4), false);
    assert.equal(GameAnimations.getDisplayedHealth("enemy-hp", 18), 18);
    assert.equal(errors.length, 1);
});
