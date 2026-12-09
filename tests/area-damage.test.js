const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = { uid: 1, id: 17, hp: 2, mechanics: ["Battlecry: Deal 2 to all enemy minions"] };
const mixedSource = { ...source, mechanics: ["Battlecry: Deal 1 damage to all other characters."] };
const shield = "Divine Shield";
const summon = "Deathrattle: Summon a minion";
const blast = "Deathrattle: Deal 2 damage to all characters";
const minion = (uid, hp, mechanics = []) => ({ uid, id: uid, hp, baseHP: hp, mechanics });

function snapshots(before, after, { enemy = false, batch = false, mixed = false } = {}) {
    const playedCard = mixed ? mixedSource : source;
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "PLAY", uid: source.uid } };
    const previous = {
        stateCounter: 1, hp: 20, hand: [], board: enemy ? before : [], latestActions: [],
        opponent: { username: "opponent", hp: 20, board: enemy ? [] : before }
    };
    const current = {
        ...previous,
        stateCounter: 2,
        latestActions: batch ? [event, { id: 2, action: { type: "END_TURN" } }] : [event],
        board: enemy ? after : [playedCard],
        opponent: { ...previous.opponent, board: enemy ? [playedCard] : after }
    };
    return { event, previous, current };
}

function loadClient({ failFire = false, realCombat = false } = {}) {
    const elements = new Map(["friendly-hero", "enemy-hero", "friendly-hp", "enemy-hp"]
        .map(id => [id, { id, isConnected: true }]));
    const visuals = [];
    const areaEffects = [];
    const errors = [];
    const board = { children: [] };
    function createMinion(card, side) {
        const classes = new Set(["minion"]);
        const health = { textContent: card.hp, classList: { toggle() {} } };
        const element = {
            id: String(card.uid),
            health,
            isConnected: true,
            parentElement: board,
            style: {},
            classList: {
                contains: name => classes.has(name),
                add: name => classes.add(name),
                remove: (...names) => names.forEach(name => classes.delete(name))
            },
            querySelector: selector => selector === ".card-hp" ? health : null,
            closest: selector => selector === `#${side}-board` ? board : null,
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
            cloneNode: () => createMinion(card, side),
            removeAttribute() { this.id = ""; },
            animate: () => ({ finished: new Promise(resolve => setImmediate(() => setImmediate(resolve))) }),
            remove() {
                this.isConnected = false;
                if (this.id) visuals.push(["removed", this.id]);
            }
        };
        return element;
    }
    function addMinion(card, side) {
        const element = createMinion(card, side);
        board.children.push(element);
        elements.set(element.id, element);
    }
    const context = vm.createContext({
        console: { log() {}, warn: (...args) => errors.push(args), error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        clearTimeout: clearImmediate,
        document: {
            getElementById: uid => elements.get(String(uid)),
            querySelector: () => ({
                appendChild() {},
                getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 })
            })
        },
        AnimationCombat: { create: () => ({}) },
        AnimationEffects: {
            playFireEffect(element) {
                if (failFire) throw new Error("fire failed");
                areaEffects.push(["fire", element.id]);
            },
            playFelWave(element, originRect) {
                if (failFire) throw new Error("wave failed");
                areaEffects.push(["fel", element.id]);
                if (originRect) visuals.push([
                    "deathrattle wave", element.id, element.isConnected, elements.get("2").health.textContent
                ]);
            },
            playShieldBreak: element => visuals.push(["shield break", element.id]),
            removeShield: element => visuals.push(["shield removed", element.id]),
            showDamage: (element, amount) => visuals.push(["damage", element.id, amount]),
            playImpact() {}
        },
        BoardRenderer: { materializeMinion: element => visuals.push(["summoned", element.id]) }
    });
    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js",
        "animations/overrides.js", "animations/queue.js",
        ...(realCombat ? ["animations/combat.js"] : []), "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const modules = vm.runInContext("({ GameState, GameEvents, GameAnimations, AbilityInterpreter })", context);
    return { ...modules, addMinion, elements, visuals, areaEffects, errors };
}

test("area damage attributes observed HP loss, shield loss and compatible lethal damage", () => {
    const { AbilityInterpreter } = loadClient();
    const survivor = minion(2, 3);
    const shielded = minion(3, 2, [shield]);
    for (const enemy of [false, true]) {
        const { event, previous, current } = snapshots(
            [survivor, shielded, minion(4, 1)],
            [{ ...survivor, hp: 2 }, { ...shielded, mechanics: [] }],
            { enemy }
        );
        const plan = AbilityInterpreter.areaDamageBattlecry(event, source, previous, current);
        assert.deepEqual(Array.from(plan.minions, target => [
            target.before.uid, target.damage, Boolean(target.shieldBroken), !target.after
        ]), [[2, 1, false, false], [3, 0, true, false], [4, 1, false, true]]);
    }
});

test("area damage declines batches and ambiguous or incompatible target changes", () => {
    const { AbilityInterpreter } = loadClient();
    const survivor = minion(2, 5);
    const lowHealth = minion(3, 1);
    const shielded = minion(4, 1, [shield]);
    for (const { event, previous, current } of [
        snapshots([survivor], [{ ...survivor, hp: 3 }], { batch: true }),
        snapshots([survivor, shielded], []),
        snapshots([lowHealth], [minion(8, 1)]),
        snapshots([survivor], [{ ...survivor, hp: 1 }]),
        snapshots([survivor], [{ ...survivor, hp: 3, baseHP: 3 }]),
        snapshots([survivor], [{ ...survivor, hp: 3, id: 9 }]),
        snapshots([survivor], [{ ...survivor, hp: 0 }], { enemy: true })
    ]) {
        const plan = AbilityInterpreter.areaDamageBattlecry(event, source, previous, current);
        assert.equal(plan.minions.length + plan.heroes.length, 0);
    }
    const moved = snapshots([survivor], []);
    moved.current.board.push({ ...survivor, hp: 3 });
    assert.equal(AbilityInterpreter.areaDamageBattlecry(moved.event, source, moved.previous, moved.current).minions.length, 0);
});

test("all other characters excludes the source and declines conflicting hero changes", () => {
    const { AbilityInterpreter } = loadClient();
    const bystander = minion(6, 3);
    const dying = minion(4, 1, ["Deathrattle: Deal 2 to the opponent's hero"]);
    const { event, previous, current } = snapshots([bystander, dying], [{ ...bystander, hp: 2 }], { mixed: true });
    previous.board = [mixedSource];
    current.board = [{ ...mixedSource, hp: 1 }];
    current.hp = 19;
    current.opponent.hp = 19;
    const plan = AbilityInterpreter.areaDamageBattlecry(event, mixedSource, previous, current);
    assert.deepEqual(Array.from(plan.minions, target => target.before.uid), [6, 4]);
    assert.equal(plan.heroes.length, 0);
});

async function playArea({ failFire = false, mixed = false } = {}) {
    const client = loadClient({ failFire });
    const { GameState, GameEvents, GameAnimations, addMinion, elements } = client;
    const survivor = minion(2, 3);
    const shielded = minion(3, 2, [shield]);
    const token = minion(5, 1);
    const { previous, current } = snapshots(
        [survivor, shielded, minion(4, 1, [summon])],
        [{ ...survivor, hp: 2 }, { ...shielded, mechanics: [] }, token],
        { mixed }
    );
    if (mixed) {
        const friendly = minion(6, 2);
        previous.board = [friendly];
        current.board.push({ ...friendly, hp: 1 });
        current.hp = 19;
        current.opponent.hp = 19;
        addMinion(friendly);
    }
    previous.opponent.board.forEach(addMinion);

    let atRender;
    let heroHPAtRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        addMinion(mixed ? mixedSource : source);
        atRender = {
            hp: GameAnimations.getDisplayedHealth(2, 2),
            shield: GameAnimations.getDisplayedShield(3, false),
            removal: elements.get("4").classList.contains("animation-pending-removal"),
            summon: GameAnimations.isSummonPending(5)
        };
        heroHPAtRender = [
            GameAnimations.getDisplayedHealth("friendly-hp", state.hp),
            GameAnimations.getDisplayedHealth("enemy-hp", state.opponent.hp)
        ];
        addMinion(token);
    });
    assert.equal(GameState.update(previous), true);
    assert.equal(GameState.update(current), true);
    await GameAnimations.waitUntilIdle();
    return {
        ...client, atRender, heroHPAtRender,
        finalHP: GameAnimations.getDisplayedHealth(2, 2),
        finalShield: GameAnimations.getDisplayedShield(3, false),
        pendingSummon: GameAnimations.isSummonPending(5)
    };
}

test("area damage holds the first render and removes the dying minion before its summon", async () => {
    const result = await playArea();
    assert.deepEqual(result.atRender, { hp: 3, shield: true, removal: true, summon: true });
    assert.deepEqual(result.areaEffects, [["fire", "2"], ["fire", "3"], ["fire", "4"]]);
    assert.deepEqual(result.visuals, [
        ["damage", "2", 1], ["shield break", "3"], ["shield removed", "3"],
        ["damage", "4", 1], ["removed", "4"], ["summoned", "5"]
    ]);
    assert.equal(result.elements.get("2").health.textContent, 2);
    assert.equal(result.finalHP, 2);
    assert.equal(result.finalShield, false);
    assert.equal(result.pendingSummon, false);
    assert.deepEqual(result.errors, []);
});

test("area effect failure releases holds and the queued Deathrattle summon still runs", async () => {
    const result = await playArea({ failFire: true });
    assert.deepEqual(result.visuals, [["shield removed", "3"], ["removed", "4"], ["summoned", "5"]]);
    assert.equal(result.elements.get("2").health.textContent, 2);
    assert.equal(result.finalHP, 2);
    assert.equal(result.finalShield, false);
    assert.equal(result.pendingSummon, false);
    assert.equal(result.errors.length, 1);
});

test("all other characters hits both heroes and both boards before Deathrattle summons", async () => {
    const result = await playArea({ mixed: true });
    assert.deepEqual(result.heroHPAtRender, [20, 20]);
    assert.deepEqual(result.areaEffects, [["fel", "1"]]);
    assert.deepEqual(result.visuals, [
        ["damage", "friendly-hero", 1], ["damage", "enemy-hero", 1],
        ["damage", "6", 1],
        ["damage", "2", 1], ["shield break", "3"], ["shield removed", "3"],
        ["damage", "4", 1], ["removed", "4"], ["summoned", "5"]
    ]);
    assert.equal(result.elements.get("friendly-hp").textContent, 19);
    assert.equal(result.elements.get("enemy-hp").textContent, 19);
    assert.deepEqual(result.errors, []);
});

test("failed mixed area damage releases both hero HP holds", async () => {
    const result = await playArea({ mixed: true, failFire: true });
    assert.deepEqual(result.heroHPAtRender, [20, 20]);
    assert.equal(result.elements.get("friendly-hp").textContent, 19);
    assert.equal(result.elements.get("enemy-hp").textContent, 19);
    assert.equal(result.errors.length, 1);
});

function deathrattleCombat() {
    const attacker = { ...minion(1, 2, [blast]), atk: 1 };
    const defender = { ...minion(2, 4), atk: 2 };
    const shielded = minion(3, 3, [shield]);
    const dying = minion(4, 1, [summon]);
    const token = minion(5, 1);
    const event = { id: 1, from: "player", action: { type: "ATTACK", uid: 1, targetuid: 2 } };
    const previous = {
        stateCounter: 1, hp: 20, hand: [], latestActions: [], board: [attacker, dying],
        opponent: { username: "opponent", hp: 20, board: [defender, shielded] }
    };
    const current = {
        ...previous,
        stateCounter: 2, hp: 18, latestActions: [event], board: [token],
        opponent: { ...previous.opponent, hp: 18, board: [{ ...defender, hp: 1 }, { ...shielded, mechanics: [] }] }
    };
    return { event, previous, current, token };
}

test("area Deathrattle separates the combat hit from the blast and declines ambiguous snapshots", () => {
    const { AbilityInterpreter } = loadClient();
    const { event, previous, current } = deathrattleCombat();
    const result = AbilityInterpreter.areaDamageDeathrattle(event, previous, current);
    assert.equal(result.sourceUID, 1);
    assert.equal(result.intermediate.opponent.board[0].hp, 3);
    assert.deepEqual(Array.from(result.plan.minions, target =>
        [target.before.uid, target.damage, Boolean(target.shieldBroken)]),
    [[2, 2, false], [3, 0, true], [4, 1, false]]);
    assert.deepEqual(Array.from(result.plan.heroes, target => target.delta), [-2, -2]);

    const batched = { ...current, latestActions: [event, { id: 2, action: { type: "END_TURN" } }] };
    assert.equal(AbilityInterpreter.areaDamageDeathrattle(event, previous, batched), null);
    const noDirectDeath = { ...previous, board: [{ ...previous.board[0], hp: 3 }, previous.board[1]] };
    assert.equal(AbilityInterpreter.areaDamageDeathrattle(event, noDirectDeath, current), null);
    const missingHealthyMinion = { ...previous, board: [...previous.board, minion(6, 6)] };
    assert.equal(AbilityInterpreter.areaDamageDeathrattle(event, missingHealthyMinion, current), null);
});

test("combat plays first, then the blast from the removed minion, then secondary summons", async () => {
    const client = loadClient({ realCombat: true });
    const { GameState, GameEvents, GameAnimations, addMinion, elements, visuals, errors } = client;
    const { previous, current, token } = deathrattleCombat();
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));
    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        addMinion(token, "friendly");
        atRender = [
            GameAnimations.getDisplayedHealth(2, 1),
            GameAnimations.getDisplayedHealth("friendly-hp", 18),
            GameAnimations.getDisplayedShield(3, false),
            GameAnimations.isSummonPending(token.uid)
        ];
    });

    assert.equal(GameState.update(previous), true);
    assert.equal(GameState.update(current), true);
    await GameAnimations.waitUntilIdle();

    assert.deepEqual(atRender, [4, 20, true, true]);
    assert.deepEqual(visuals, [
        ["damage", "2", 1], ["damage", "1", 2], ["removed", "1"],
        ["deathrattle wave", "1", false, 3],
        ["damage", "friendly-hero", 2], ["damage", "enemy-hero", 2],
        ["damage", "2", 2], ["shield break", "3"], ["shield removed", "3"],
        ["damage", "4", 1], ["removed", "4"], ["summoned", "5"]
    ]);
    assert.equal(elements.get("2").health.textContent, 1);
    assert.equal(elements.get("friendly-hp").textContent, 18);
    assert.equal(GameAnimations.isSummonPending(token.uid), false);
    assert.deepEqual(errors, []);
});

test("a defending Deathrattle source can finish off the attacker in the blast", () => {
    const { AbilityInterpreter } = loadClient();
    const { event, previous, current } = deathrattleCombat();
    previous.board = [{ ...minion(1, 3), atk: 2 }];
    previous.opponent.board = [{ ...minion(2, 2, [blast]), atk: 2 }];
    current.board = [];
    current.opponent.board = [];

    const result = AbilityInterpreter.areaDamageDeathrattle(event, previous, current);
    assert.equal(result.sourceUID, 2);
    assert.equal(result.intermediate.board[0].hp, 1);
    assert.equal(result.plan.minions[0].before.uid, 1);
    assert.equal(result.plan.minions[0].after, null);
});
