const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const battlecry = "Battlecry: Destroy all minions";
const startOfTurn = "At the start of your turn, destroy all minions";
const damageDeathrattle = "Deathrattle: Deal 2 to the opponent's hero";
const summonDeathrattle = "Deathrattle: Summon a minion";
const phoenixBattlecry = "Battlecry : Destroy all enemy minions, -2 hero HP for each killed";
const minion = (uid, mechanics = []) => ({ uid, id: uid, hp: 2, baseHP: 2, mechanics });

function setup({ start = false, consumed = false, enemy = false, batch = false, failWave = false,
    signature = false, sheriff = false, failSignature = false, lethal = false, empty = false, damageTrigger = false } = {}) {
    const log = [];
    const errors = [];
    const rect = { left: 0, top: 0, width: 100, height: 100 };
    const elements = new Map();
    function addElement(id, isMinion = false) {
        const classes = new Set(isMinion ? ["minion"] : []);
        elements.set(String(id), {
            id: String(id), isConnected: true,
            classList: { contains: name => classes.has(name), add: name => classes.add(name), remove: name => classes.delete(name) },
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
    const source = minion(1, [signature ? phoenixBattlecry : start ? startOfTurn : battlecry]);
    if (signature) source.id = 54;
    if (sheriff) {
        source.id = 41;
        source.mechanics = ["Battlecry : Destroy a random enemy minion"];
    }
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
    if (signature || sheriff) {
        const casterBefore = enemy ? previous.opponent : previous;
        const casterAfter = enemy ? current.opponent : current;
        const opposingBefore = enemy ? previous : previous.opponent;
        const opposingAfter = enemy ? current : current.opponent;
        const victims = empty ? [] : [minion(3, [damageTrigger ? damageDeathrattle : summonDeathrattle,
            ...(sheriff ? ["Divine Shield"] : [])])];
        casterBefore.board = oldFriendly;
        casterAfter.board = [...oldFriendly, source];
        opposingBefore.board = victims;
        opposingAfter.board = empty || damageTrigger ? [] : [token];
        casterBefore.hp = lethal ? 1 : 20;
        casterAfter.hp = empty || sheriff ? casterBefore.hp : lethal ? 0 : damageTrigger ? 16 : 18;
        opposingAfter.hp = opposingBefore.hp;
    }

    const context = vm.createContext({
        console: { log() {}, warn: (...args) => log.push(["warning", args[0]]), error: (...args) => errors.push(args) },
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
        SignatureCards: {
            get: card => card?.id === 54 ? {
                terminalSacrifice: 2,
                async destruction(origin, row, targets, _cards, terminalWave) {
                    log.push(["phoenix", origin.id, row.id, ...targets.map(target => target.id)]);
                    if (terminalWave) log.push(["terminal wave"]);
                    if (failSignature) throw new Error("signature failed");
                    return { sacrificeOrigin: { x: 9, y: 12 }, finish: () => log.push(["aftermath"]) };
                }
            } : card?.id === 41 ? {
                entrance(origin, reveal) {
                    log.push(["high noon", origin.id]);
                    reveal();
                },
                destruction(origin, _row, targets, cards) {
                    log.push(["wanted", origin.id, targets[0].isConnected, cards[0].id]);
                    if (failSignature) throw new Error("poster failed");
                    return { skipDisintegration: true, finish: () => log.push(["bounty claimed"]) };
                }
            } : null
        },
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
            playFireball: async (origin, target) => log.push([signature && origin?.x === 9 ? "sacrifice" : "deathrattle", target.id]),
            showDamage: (hero, amount) => { if (signature) log.push(["damage", hero.id, amount]); },
            playImpact() {}
        },
        BoardRenderer: {
            materializeMinion(element) {
                if (sheriff && element.id === "1") return vm.runInContext("GameAnimations", context).playSummon(element);
                log.push(["summon", element.id]);
            }
        }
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

async function playPhoenix(options) {
    const fixture = setup({ signature: !options.sheriff, ...options });
    const { GameState, GameEvents, GameAnimations, previous, current, elements, addElement } = fixture;
    const healthKey = options.enemy ? "enemy-hp" : "friendly-hp";
    const caster = options.enemy ? current.opponent : current;
    let held, removalPending, summonPending;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(snapshot => {
        if (snapshot !== current) return;
        held = GameAnimations.getDisplayedHealth(healthKey, caster.hp);
        removalPending = elements.get("3")?.classList.contains("animation-pending-removal");
        summonPending = GameAnimations.isSummonPending(4);
        addElement(1, true);
        if (!options.empty && !options.damageTrigger) addElement(4, true);
        if (!options.enemy) GameAnimations.playSummon(elements.get("1"));
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    return { ...fixture, held, removalPending, summonPending, finalHP: GameAnimations.getDisplayedHealth(healthKey, caster.hp) };
}

test("signature destruction holds the caster's HP and resolves before Deathrattle summons on both sides", async () => {
    for (const enemy of [false, true]) {
        const { held, finalHP, removalPending, summonPending, log, errors } = await playPhoenix({ enemy });
        const side = enemy ? "enemy" : "friendly";
        assert.deepEqual([held, finalHP, removalPending, summonPending], [20, 18, true, true]);
        const firstEffect = log.findIndex(([type]) => type === "phoenix");
        assert.deepEqual(log.slice(0, firstEffect), enemy
            ? [["reveal"], ["summon", "1"], ["removed", "reveal"]]
            : [["summon", "1"]]);
        assert.deepEqual(log.slice(firstEffect, -1), [
            ["phoenix", "1", enemy ? "friendly-board" : "enemy-board", "3"],
            ["disintegration", "3", "fracture"], ["removed", "3"],
            ["sacrifice", `${side}-hero`], ["damage", `${side}-hero`, 2], ["aftermath"]
        ]);
        assert.deepEqual(log.at(-1), ["summon", "4"]);
        assert.deepEqual(errors, []);
    }
});

test("Sheriff Bilie reveals, keeps the identified outlaw on board, and replaces generic destruction", async () => {
    for (const enemy of [false, true]) {
        const { log, errors, removalPending, summonPending } = await playPhoenix({ sheriff: true, enemy });
        assert.equal(removalPending, true);
        assert.equal(summonPending, true);
        assert.deepEqual(log, [
            ...(enemy ? [["reveal"], ["removed", "reveal"]] : []),
            ["high noon", "1"], ["wanted", "1", true, 3], ["removed", "3"],
            ["bounty claimed"], ["summon", "4"]
        ]);
        assert.deepEqual(errors, []);
    }
});

test("High Noon plays alone with no confirmed victim and a failed poster falls back once", async () => {
    for (const options of [{ empty: true }, { batch: true }]) {
        const { log, removalPending } = await playPhoenix({ sheriff: true, ...options });
        assert.equal(removalPending, options.empty ? undefined : false);
        assert.deepEqual(log, [["high noon", "1"]]);
    }
    const { log, errors } = await playPhoenix({ sheriff: true, failSignature: true });
    assert.deepEqual(log.filter(([type]) => type === "transfer" || type === "disintegration" || type === "summon"), [
        ["transfer", "1", "3"], ["disintegration", "3", "shadow-destruction"], ["summon", "4"]
    ]);
    assert.deepEqual(errors, []);
});

test("empty boards skip the sacrifice and a lethal sacrifice only shows observed HP lost", async () => {
    const empty = await playPhoenix({ empty: true });
    assert.deepEqual(empty.log, [["summon", "1"], ["phoenix", "1", "enemy-board"], ["aftermath"]]);
    const lethal = await playPhoenix({ lethal: true });
    assert.equal(lethal.held, 1);
    assert.equal(lethal.finalHP, 0);
    assert.ok(lethal.log.some(entry => entry.join(":") === "damage:friendly-hero:1"));
});

test("a terminal Daddy Ranch response plays the inferno and sacrifice without guessing casualties", async () => {
    const { GameState, GameAnimations, previous, elements, log, errors } = setup({ signature: true, lethal: true });
    GameState.update(previous);
    GameAnimations.prepareLocalResult("PLAY", { uid: 1 }, "LAST_GAME_LOST", previous);
    GameAnimations.prepareLocalResult("PLAY", { uid: 1 }, "LAST_GAME_LOST", previous);
    assert.equal(elements.get("3").classList.contains("animation-pending-removal"), false);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(log, [
        ["phoenix", "friendly-board", "enemy-board"], ["terminal wave"],
        ["sacrifice", "friendly-hero"], ["damage", "friendly-hero", 1], ["aftermath"]
    ]);
    assert.equal(elements.get("3").isConnected, true);
    assert.equal(elements.get("friendly-hp").textContent, 0);
    assert.equal(GameState.getCurrent(), previous);
    assert.deepEqual(errors, []);
});

test("a lethal snapshot missing the Daddy Ranch play uses the actual casualties", async () => {
    const { GameState, GameAnimations, previous, current, elements, addElement, log, errors } =
        setup({ signature: true, lethal: true });
    current.latestActions = [];
    GameState.update(previous);
    GameAnimations.prepareLocalResult("PLAY", { uid: 1 }, current, previous);
    assert.equal(elements.get("3").classList.contains("animation-pending-removal"), true);
    assert.equal(GameAnimations.getDisplayedHealth("friendly-hp", 0), 1);
    addElement(1, true);
    addElement(4, true);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(log, [
        ["phoenix", "1", "enemy-board", "3"], ["disintegration", "3", "fracture"], ["removed", "3"],
        ["sacrifice", "friendly-hero"], ["damage", "friendly-hero", 1], ["aftermath"], ["summon", "4"]
    ]);
    assert.deepEqual(errors, []);
});

test("verified self-damage and Deathrattle hero damage each play once", async () => {
    const { log, held, finalHP } = await playPhoenix({ damageTrigger: true });
    assert.equal(held, 20);
    assert.equal(finalHP, 16);
    assert.deepEqual(log.filter(([type]) => ["sacrifice", "damage", "deathrattle"].includes(type)), [
        ["sacrifice", "friendly-hero"], ["damage", "friendly-hero", 2],
        ["deathrattle", "friendly-hero"], ["damage", "friendly-hero", 2]
    ]);
});

test("failed signature effects fall back and batched snapshots skip attribution", async () => {
    const failed = await playPhoenix({ failSignature: true });
    assert.ok(failed.log.some(entry => entry.join(":") === "wave:1:fracture"));
    assert.equal(failed.finalHP, 18);
    assert.deepEqual(failed.errors, []);
    const batched = await playPhoenix({ batch: true });
    assert.equal(batched.removalPending, false);
    assert.equal(batched.held, 18);
    assert.equal(batched.log.some(([type]) => type === "phoenix" || type === "damage"), false);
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
