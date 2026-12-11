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

function loadClient({ failFire = false, realCombat = false, failPowerTransfer = false, failArcane = false, signature } = {}) {
    const elements = new Map(["friendly-hero", "enemy-hero", "friendly-hp", "enemy-hp", "hero-power", "enemy-hero-power", "friendly-board", "enemy-board"]
        .map(id => [id, { id, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) }]));
    const visuals = [];
    const areaEffects = [];
    const errors = [];
    const powerEffects = [];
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
                add: (...names) => names.forEach(name => classes.add(name)),
                remove: (...names) => names.forEach(name => classes.delete(name))
            },
            querySelector: selector => selector === ".card-hp" ? health : null,
            closest: selector => selector === `#${side}-board` ? board : null,
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
            cloneNode() {
                const clone = createMinion(card, side);
                clone.classList.add(...classes);
                return clone;
            },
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
                appendChild(element) {
                    if (element.classList?.contains("animation-minion")) {
                        powerEffects.push(["attack", element.style.left, element.classList.contains("control-transfer-pending")]);
                    }
                },
                getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 })
            })
        },
        AnimationCombat: { create: () => ({}) },
        SignatureCards: { get: card => card?.id === 40 ? signature : null },
        CardRenderer: {
            create(card) {
                const reveal = createMinion(card, "enemy");
                reveal.removeAttribute("id");
                return reveal;
            }
        },
        AnimationEffects: {
            playSummonEffects() {},
            async playShamanLightning(source, target, onImpact) {
                powerEffects.push(["lightning", source.id, target.id]);
                onImpact();
            },
            createMinionPullProxy: () => ({ id: "proxy", isConnected: true, remove() {} }),
            async playMinionPull(_proxy, target) { powerEffects.push(["pulled", target.id]); },
            async playArcaneMissile(button, target, index, impact = true) {
                powerEffects.push([impact ? "missile" : "discharge", button.id, target.id, index]);
                if (failArcane) throw new Error("missile failed");
            },
            async playFelBlade(button, target, index, converging) {
                powerEffects.push(["blade", button.id, target.id, index, converging]);
            },
            playBuffPulse: (element, variant) => powerEffects.push(["charge", element.id, variant]),
            async playBuffTransfer(button, target, variant, destination) {
                powerEffects.push(["transfer", button.id, target.id, variant, destination?.left]);
                if (failPowerTransfer) throw new Error("power transfer failed");
            },
            playHealingEffect: element => powerEffects.push(["heal", element.id]),
            async playDisintegration(element, variant) {
                visuals.push(["disintegration", element.id, variant]);
            },
            async playCardDraw(origin, slot, showFront, _fromBoard, accent) {
                powerEffects.push(["draw", origin.id, slot.id, showFront, accent]);
            },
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
            showDamage(element, amount, _healing, _buff, label) {
                visuals.push(label ? ["label", element.id, label] : ["damage", element.id, amount]);
            },
            playImpact() {}
        },
        BoardRenderer: {
            reserveTransferSlot: () => () => {},
            updateConfusion() {},
            updateStats() {},
            getSummonDestination: () => ({ left: 42 }),
            materializeMinion(element, variant) {
                visuals.push(["summoned", element.id]);
                if (variant) powerEffects.push(["burst", element.id, variant]);
                return element.summonFinished;
            },
            updateShield: (element, card) => {
                const { AnimationOverrides, StateDiff } = vm.runInContext("({ AnimationOverrides, StateDiff })", context);
                const count = AnimationOverrides.getDisplayedShieldCount(card.uid, StateDiff.countDivineShields(card));
                visuals.push(count ? ["shield count", element.id, count] : ["shield removed", element.id]);
            }
        }
    });
    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js",
        "animations/overrides.js", "animations/queue.js",
        ...(realCombat ? ["animations/combat.js"] : []), "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const modules = vm.runInContext("({ GameState, GameEvents, GameAnimations, AbilityInterpreter, AnimationOverrides })", context);
    return { ...modules, addMinion, elements, visuals, areaEffects, errors, powerEffects };
}

function devourSnapshots({ enemy = false, noBuff = false, silenced = false, protectedTarget = false, mutualDeath = false,
    heroTarget = false, batch = false, currentHPOnly = false } = {}) {
    const anthony = { ...minion(1, 5, silenced ? [] : ["Charge", "After killing a minion, gain +1/+2"]), id: 40, atk: 4 };
    const otherAnthony = { ...anthony, uid: 4 };
    const victim = { ...minion(2, 3, protectedTarget ? [shield] : [summon]), atk: mutualDeath ? 5 : 2 };
    const token = minion(3, 2);
    const event = { id: 1, from: enemy ? "opponent" : "player",
        action: { type: "ATTACK", uid: 1, targetuid: heroTarget ? 0 : 2 } };
    const previousOwn = [anthony, otherAnthony];
    const previousOther = heroTarget ? [] : [victim];
    const after = { ...anthony, atk: noBuff ? 4 : 5, hp: noBuff ? 3 : 5, baseHP: noBuff || currentHPOnly ? 5 : 7 };
    const currentOwn = mutualDeath ? [otherAnthony] : [after, otherAnthony];
    const currentOther = heroTarget ? [] : protectedTarget ? [{ ...victim, mechanics: [] }] : [token];
    const previous = {
        stateCounter: 1, hp: 20, hand: [], board: enemy ? previousOther : previousOwn, latestActions: [],
        opponent: { username: "opponent", hp: 20, board: enemy ? previousOwn : previousOther }
    };
    const current = {
        ...previous, stateCounter: 2, board: enemy ? currentOther : currentOwn,
        latestActions: batch ? [event, { id: 2, action: { type: "END_TURN" } }] : [event],
        opponent: { ...previous.opponent, board: enemy ? currentOwn : currentOther }
    };
    return { event, previous, current, token };
}

const killBuff = { attack: 1, health: 2 };

test("Soul Devour requires the attacking UID's confirmed kill and growth", () => {
    const { AbilityInterpreter } = loadClient();
    for (const options of [{}, { enemy: true }, { currentHPOnly: true }]) {
        const { event, previous, current } = devourSnapshots(options);
        const plan = AbilityInterpreter.killStatBuff(event, previous, current, killBuff);
        assert.deepEqual([plan.after.uid, plan.impactHP, plan.attackGain, plan.healthGain], [1, 3, 1, 2]);
    }
    for (const condition of ["noBuff", "silenced", "protectedTarget", "mutualDeath", "heroTarget", "batch"]) {
        const { event, previous, current } = devourSnapshots({ [condition]: true });
        assert.equal(AbilityInterpreter.killStatBuff(event, previous, current, killBuff), null, condition);
    }
});

test("Soul Devour holds Anthony's stats through the hit and releases them before Deathrattle summoning", async () => {
    for (const fail of [false, true]) {
        const { event, previous, current, token } = devourSnapshots({ enemy: fail });
        const signature = {
            killBuff,
            attack() { return { impact() { client.visuals.push(["fel strike"]); }, cleanup() {} }; },
            async consume(attacker, _origin, impact) {
                client.visuals.push(["soul", attacker.id, stats(), client.elements.get("2").isConnected]);
                if (fail) throw new Error("optional visual failed");
                impact();
            }
        };
        const client = loadClient({ realCombat: true, signature });
        const { GameState, GameEvents, GameAnimations, AnimationOverrides, addMinion, visuals, errors } = client;
        const stats = () => [AnimationOverrides.getDisplayedAttack(1, 5), AnimationOverrides.getDisplayedHealth(1, 5)];
        previous.board.forEach(card => addMinion(card, "friendly"));
        previous.opponent.board.forEach(card => addMinion(card, "enemy"));
        let atRender;
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(state => {
            if (state !== current) return;
            atRender = [stats(), GameAnimations.isSummonPending(token.uid)];
            addMinion(token, event.from === "opponent" ? "friendly" : "enemy");
        });
        GameState.update(previous);
        GameState.update(current);
        await GameAnimations.waitUntilIdle();
        assert.deepEqual(atRender, [[4, 5], true]);
        assert.deepEqual(visuals.filter(([type]) => ["fel strike", "removed", "soul", "label", "summoned"].includes(type)), [
            ["fel strike"], ["removed", "2"], ["soul", "1", [4, 3], false], ["label", "1", "+1/+2"], ["summoned", "3"]
        ]);
        assert.deepEqual(stats(), [5, 5]);
        assert.equal(errors.length, fail ? 1 : 0);
    }
});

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

test("one area hit detects the loss of one shield even when the mechanic text remains", () => {
    const { AbilityInterpreter } = loadClient();
    const target = minion(2, 3, [shield, shield]);
    const { event, previous, current } = snapshots([target], [{ ...target, mechanics: [shield] }]);
    const plan = AbilityInterpreter.areaDamageBattlecry(event, source, previous, current);
    assert.equal(plan.minions.length, 1);
    assert.equal(plan.minions[0].shieldBroken, true);
    assert.equal(plan.minions[0].damage, 0);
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
    assert.deepEqual(Array.from(result.sourceUIDs), [1]);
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
    assert.deepEqual(Array.from(result.sourceUIDs), [2]);
    assert.equal(result.intermediate.board[0].hp, 1);
    assert.equal(result.plan.minions[0].before.uid, 1);
    assert.equal(result.plan.minions[0].after, null);
});

test("two identical area Deathrattles each emit a wave after mutual combat death", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, errors } = loadClient({ realCombat: true });
    const { previous, current } = deathrattleCombat();
    const attacker = { ...minion(1, 4, ["Taunt", blast]), id: 68, atk: 4 };
    const defender = { ...attacker, uid: 2 };
    const shielded = minion(3, 3, [shield]);
    const bystander = minion(4, 5);
    previous.board = [attacker, bystander];
    previous.opponent.board = [defender, shielded];
    current.board = [{ ...bystander, hp: 1 }];
    current.opponent.board = [{ ...shielded, hp: 1, mechanics: [] }];
    current.hp = 16;
    current.opponent.hp = 16;
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));

    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state === current) {
            atRender = [
                GameAnimations.getDisplayedHealth("friendly-hp", 16),
                GameAnimations.getDisplayedHealth("enemy-hp", 16),
                GameAnimations.getDisplayedHealth(3, 1),
                GameAnimations.getDisplayedShield(3, false)
            ];
        }
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();

    assert.deepEqual(atRender, [20, 20, 3, true]);
    assert.deepEqual(visuals.filter(([effect]) => effect === "removed" || effect === "deathrattle wave")
        .map(effect => effect.slice(0, 3)), [
        ["removed", "1"], ["removed", "2"], ["deathrattle wave", "1", false], ["deathrattle wave", "2", false]
    ]);
    const secondWave = visuals.findIndex(([effect, uid]) => effect === "deathrattle wave" && uid === "2");
    assert.deepEqual(visuals.slice(secondWave + 1), [
        ["damage", "friendly-hero", 4], ["damage", "enemy-hero", 4],
        ["damage", "4", 4], ["shield break", "3"], ["shield removed", "3"], ["damage", "3", 2]
    ]);
    assert.deepEqual(errors, []);
});

function powerSnapshots({ enemy = false, heroClass = "Paladin", extraTrigger = false, batch = false } = {}) {
    const trigger = ["When you use your Hero Power, deal 2 damage to all enemies."];
    const sourceCard = minion(1, 3, trigger);
    const shielded = minion(2, 2, [shield]);
    const target = minion(3, 3);
    const rogue = heroClass === "Rogue";
    const powerSummon = { ...minion(4, 1, rogue ? ["Charge", "Stealth"] : [shield]), atk: rogue ? 2 : 1 };
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "HERO_POWER" } };
    const caster = { heroClass, hp: 20, board: extraTrigger
        ? [sourceCard, minion(5, 3, ["After using your Hero Power: Deal 1 to all enemies."])]
        : [sourceCard] };
    const victim = { hp: 20, board: [shielded, target] };
    const previous = {
        stateCounter: 1, hand: [], latestActions: [],
        ...(enemy ? victim : caster),
        opponent: { username: "opponent", ...(enemy ? caster : victim) }
    };
    const casterAfter = { ...caster, board: [...caster.board, powerSummon] };
    const victimAfter = { hp: 18, board: [{ ...shielded, mechanics: [] }, { ...target, hp: 1 }] };
    const current = {
        ...previous,
        stateCounter: 2,
        latestActions: batch ? [event, { id: 2, action: { type: "END_TURN" } }] : [event],
        ...(enemy ? victimAfter : casterAfter),
        opponent: { username: "opponent", ...(enemy ? casterAfter : victimAfter) }
    };
    return { event, previous, current, powerSummon };
}

test("a summoning Hero Power supports one area trigger and targets its enemy side", () => {
    const { AbilityInterpreter } = loadClient();
    for (const [enemy, heroClass] of [[false, "Paladin"], [true, "Rogue"]]) {
        const { event, previous, current } = powerSnapshots({ enemy, heroClass });
        const result = AbilityInterpreter.areaDamageAfterHeroPower(event, previous, current);
        assert.deepEqual(Array.from(result.sourceUIDs), [1]);
        assert.deepEqual(Array.from(result.summonUIDs), [4]);
        assert.deepEqual(Array.from(result.plan.minions, target => [
            target.before.uid, target.damage, Boolean(target.shieldBroken)
        ]), [[2, 0, true], [3, 2, false]]);
        assert.deepEqual(Array.from(result.plan.heroes, hit => [hit.side, hit.delta]), [
            [enemy ? "friendly" : "enemy", -2]
        ]);
    }
});

test("the one-damage Paladin trigger also produces an area plan on its own", () => {
    const { AbilityInterpreter } = loadClient();
    const { event, previous, current } = powerSnapshots();
    previous.board[0].mechanics = ["Whenever you use your hero power, deal 1 to all enemies."];
    current.opponent.hp = 19;
    current.opponent.board[1].hp = 2;

    const result = AbilityInterpreter.areaDamageAfterHeroPower(event, previous, current);
    assert.deepEqual(Array.from(result.sourceUIDs), [1]);
    assert.deepEqual(Array.from(result.plan.minions, target => target.damage), [0, 1]);
    assert.equal(result.plan.heroes[0].delta, -1);
});

test("Hero Power triggers work without a summon and skip batched or out-of-range damage", () => {
    const { AbilityInterpreter } = loadClient();
    const batch = powerSnapshots({ batch: true });
    assert.equal(AbilityInterpreter.areaDamageAfterHeroPower(batch.event, batch.previous, batch.current), null);
    const { event, previous, current } = powerSnapshots({ heroClass: "Mage" });
    current.board = previous.board;
    current.opponent.hp = 17;
    const result = AbilityInterpreter.areaDamageAfterHeroPower(event, previous, current);
    assert.equal(result.plan.minions.length, 2);
    assert.equal(result.plan.heroes.length, 0);
    assert.equal(result.summonUIDs.length, 0);
});

test("Paladin's 1/1 Divine Shield summon plays before its triggered damage", async () => {
    const client = loadClient();
    const { GameState, GameEvents, GameAnimations, addMinion, elements, areaEffects, visuals, errors, powerEffects } = client;
    const { previous, current, powerSummon } = powerSnapshots();
    let finishSummon;
    const summonFinished = new Promise(resolve => { finishSummon = resolve; });
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));

    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        atRender = [
            GameAnimations.getDisplayedHealth(3, 1),
            GameAnimations.getDisplayedHealth("enemy-hp", 18),
            GameAnimations.getDisplayedShield(2, false)
        ];
        assert.equal(GameAnimations.isSummonPending(4), true);
        addMinion(powerSummon, "friendly");
        elements.get("4").summonFinished = summonFinished;
    });
    GameState.update(previous);
    GameState.update(current);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(atRender, [3, 20, true]);
    assert.deepEqual(areaEffects, []);

    finishSummon();
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(areaEffects, [["fire", "2"], ["fire", "3"], ["fire", "enemy-hero"]]);
    assert.deepEqual(visuals, [
        ["summoned", "4"], ["damage", "enemy-hero", 2], ["shield break", "2"], ["shield removed", "2"], ["damage", "3", 2]
    ]);
    assert.deepEqual(powerEffects, [
        ["charge", "hero-power", "power-paladin"],
        ["transfer", "hero-power", "4", "buff-particle power-paladin", 42],
        ["burst", "4", "power-paladin"]
    ]);
    assert.equal(elements.get("enemy-hp").textContent, 18);
    assert.deepEqual(errors, []);
});

test("two Hero Power triggers show the observed combined hit and break shields once", async () => {
    const client = loadClient();
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, areaEffects, errors } = client;
    const { previous, current, powerSummon } = powerSnapshots({ extraTrigger: true });
    current.opponent.hp = 17;
    // The first trigger consumes the shield and the second deals one HP of damage.
    current.opponent.board[0].hp = 1;
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state === current) addMinion(powerSummon, "friendly");
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(areaEffects, [["fire", "2"], ["fire", "3"], ["fire", "enemy-hero"]]);
    assert.deepEqual(visuals, [
        ["summoned", "4"], ["damage", "enemy-hero", 3], ["shield break", "2"], ["shield removed", "2"],
        ["damage", "2", 1], ["damage", "3", 2]
    ]);
    assert.deepEqual(errors, []);
});

test("the enemy Hero Power button charges and summons before the triggered area damage", async () => {
    const client = loadClient();
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, errors, powerEffects } = client;
    const { previous, current, powerSummon } = powerSnapshots({ enemy: true });
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        assert.equal(GameAnimations.isSummonPending(4), true);
        addMinion(powerSummon, "enemy");
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visuals, [
        ["summoned", "4"], ["damage", "friendly-hero", 2],
        ["shield break", "2"], ["shield removed", "2"], ["damage", "3", 2]
    ]);
    assert.equal(GameAnimations.isSummonPending(4), false);
    assert.deepEqual(powerEffects, [
        ["charge", "enemy-hero-power", "power-paladin"],
        ["transfer", "enemy-hero-power", "4", "buff-particle power-paladin", 42],
        ["burst", "4", "power-paladin"]
    ]);
    assert.deepEqual(errors, []);
});

test("unique friendly and enemy Hero Power summons match their class, while batches fall back", () => {
    const { AbilityInterpreter } = loadClient();
    for (const [heroClass, atk, hp, mechanics] of [
        ["Warrior", 1, 2, ["Taunt"]], ["Rogue", 2, 1, ["Charge", "Stealth"]],
        ["Paladin", 1, 1, [shield]], ["Shaman", 0, 1, []], ["Druid", 1, 1, []]
    ]) {
        for (const enemy of [false, true]) {
            const { event, previous, current, powerSummon } = powerSnapshots({ enemy, heroClass });
            Object.assign(powerSummon, { atk, hp, baseHP: hp, mechanics });
            const side = enemy ? "enemy" : "friendly";
            const interpret = () => AbilityInterpreter.summoningHeroPower(event, previous, current, side, heroClass);
            assert.equal(interpret().spawnedUID, "4", heroClass);
            const board = enemy ? current.opponent.board : current.board;
            board.push({ ...powerSummon, uid: 9 });
            assert.equal(interpret().spawnedUID, null);
            board.pop();
            current.latestActions.push({ id: 2, action: { type: "PLAY" } });
            assert.equal(interpret(), null);
        }
    }
});

test("Druid's capped heal and pending summon both resolve even if its transfer fails", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, elements, visuals, errors, powerEffects } =
        loadClient({ failPowerTransfer: true });
    const { previous, current, powerSummon } = powerSnapshots({ heroClass: "Druid" });
    previous.hp = 29;
    current.hp = 30;
    previous.board = [];
    current.board = [powerSummon];
    powerSummon.mechanics = [];
    current.opponent = previous.opponent;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        assert.equal(GameAnimations.isSummonPending(4), true);
        assert.equal(GameAnimations.getDisplayedHealth("friendly-hp", 30), 29);
        addMinion(powerSummon, "friendly");
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.equal(GameAnimations.isSummonPending(4), false);
    assert.equal(elements.get("friendly-hp").textContent, 30);
    assert.deepEqual(powerEffects, [
        ["charge", "hero-power", "power-druid"],
        ["transfer", "hero-power", "4", "buff-particle power-druid", 42],
        ["burst", "4", "power-druid"],
        ["heal", "friendly-hero"]
    ]);
    assert.deepEqual(visuals, [["summoned", "4"], ["damage", "friendly-hero", 1]]);
    assert.equal(errors.length, 1);
});

test("an ambiguous batched Mage power gives one non-impacting discharge without holding unrelated changes", async () => {
    const { GameState, GameEvents, GameAnimations, powerEffects, errors } = loadClient();
    const { previous, current } = powerSnapshots({ enemy: true, heroClass: "Mage", batch: true });
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(GameAnimations.isSummonPending(4), false);
    GameState.update({ ...current, stateCounter: 3 });
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(powerEffects, [
        ["charge", "enemy-hero-power", "power-mage"],
        ["discharge", "enemy-hero-power", "friendly-board", 0]
    ]);
    assert.deepEqual(errors, []);
});

test("Hunter requires a matching deck and hand change and Priest requires a unique +2/+1", () => {
    const { AbilityInterpreter } = loadClient();
    for (const enemy of [false, true]) {
        const { event, previous, current } = powerSnapshots({ enemy, heroClass: "Hunter" });
        const side = enemy ? "enemy" : "friendly";
        const before = enemy ? previous.opponent : previous;
        const after = enemy ? current.opponent : current;
        const power = heroClass => AbilityInterpreter.utilityHeroPower(event, previous, current, side, heroClass, "power-button");
        before.remainingCardsCount = 5;
        after.remainingCardsCount = 4;
        previous.opponent.handSize = 2;
        current.opponent.handSize = enemy ? 3 : 2;
        current.hand = enemy ? [] : [{ uid: 10 }];
        assert.equal(power("Hunter").draw.keys[0], enemy ? 2 : "10");
        after.remainingCardsCount = 5;
        assert.equal(power("Hunter").draw, null);

        before.board = [{ ...minion(8, 2), atk: 1, baseHP: 3 }];
        after.board = [{ ...minion(8, 3), atk: 3, baseHP: 4 }];
        assert.equal(power("Priest").buff[0].card.uid, 8);
        after.board[0].atk++;
        assert.equal(power("Priest"), null);
    }
});

test("Warlock plays direct leech before separately attributed area damage", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, errors, powerEffects } = loadClient();
    const { previous, current } = powerSnapshots({ heroClass: "Warlock" });
    previous.hp = 29;
    current.hp = 30;
    current.board = previous.board;
    current.opponent.hp = 16;
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(GameAnimations.getDisplayedHealth("enemy-hp", 16), 20);
    assert.equal(GameAnimations.getDisplayedHealth("friendly-hp", 30), 29);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(powerEffects, [
        ["charge", "hero-power", "power-warlock"],
        ["transfer", "enemy-hero", "friendly-hero", "leech-particle", undefined],
        ["heal", "friendly-hero"]
    ]);
    assert.deepEqual(visuals, [
        ["damage", "enemy-hero", 2], ["damage", "friendly-hero", 1],
        ["damage", "enemy-hero", 2], ["shield break", "2"], ["shield removed", "2"], ["damage", "3", 2]
    ]);
    assert.equal(GameAnimations.getDisplayedHealth("enemy-hp", 16), 16);
    assert.deepEqual(errors, []);
});

test("Hunter's enemy charge precedes a face-down amber draw", async () => {
    const { GameState, GameEvents, GameAnimations, elements, powerEffects, errors } = loadClient();
    const { previous, current } = powerSnapshots({ enemy: true, heroClass: "Hunter" });
    previous.opponent = { username: "opponent", heroClass: "Hunter", board: [], handSize: 0, remainingCardsCount: 5 };
    current.opponent = { ...previous.opponent, handSize: 1, remainingCardsCount: 4 };
    current.board = previous.board;
    elements.set("card-left-enemy", { id: "card-left-enemy" });
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        assert.equal(GameAnimations.isCardDrawPending("enemy", 0), true);
        elements.set("enemy-cards", { children: [{ id: "back", classList: { remove() {} } }] });
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(powerEffects, [
        ["charge", "enemy-hero-power", "power-hunter"], ["draw", "card-left-enemy", "back", false, "hunter"]
    ]);
    assert.equal(GameAnimations.isCardDrawPending("enemy", 0), false);
    assert.deepEqual(errors, []);
});

test("Priest holds the previous stats until holy energy reaches the selected minion", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, powerEffects, visuals, errors } = loadClient();
    const { previous, current } = powerSnapshots({ heroClass: "Priest" });
    const target = { ...minion(8, 2), atk: 1 };
    previous.board = [target];
    current.board = [{ ...target, atk: 3, hp: 3, baseHP: 3 }];
    current.opponent = previous.opponent;
    addMinion(target, "friendly");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(GameAnimations.getDisplayedHealth(8, 3), 2);
    await GameAnimations.waitUntilIdle();
    assert.equal(GameAnimations.getDisplayedHealth(8, 3), 3);
    assert.deepEqual(powerEffects, [
        ["charge", "hero-power", "power-paladin"],
        ["transfer", "hero-power", "8", "buff-particle power-paladin", undefined],
        ["charge", "8", "power-paladin"]
    ]);
    assert.deepEqual(visuals, [["label", "8", "+2/+1"]]);
    assert.deepEqual(errors, []);
});

function mageSnapshots({ enemy = false, before = [], after = [], heroHP = [20, 20] } = {}) {
    const caster = { heroClass: "Mage", board: [], hp: 20 };
    const victim = { heroClass: "Warrior", board: before, hp: heroHP[0] };
    const victimAfter = { ...victim, board: after, hp: heroHP[1] };
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "HERO_POWER" } };
    const previous = {
        ...(enemy ? victim : caster), hand: [], latestActions: [], stateCounter: 1,
        opponent: { username: "opponent", ...(enemy ? caster : victim) }
    };
    const current = {
        ...previous, ...(enemy ? victimAfter : caster), latestActions: [event], stateCounter: 2,
        opponent: { username: "opponent", ...(enemy ? caster : victimAfter) }
    };
    return { event, previous, current };
}

test("Arcane Missiles reconstruct visible shields, lethal damage and a compatible summoning Deathrattle", () => {
    const { AbilityInterpreter } = loadClient();
    const old = minion(4, 1, [shield, summon]);
    const { event, previous, current } = mageSnapshots({
        before: [old], after: [minion(9, 1)], heroHP: [20, 19]
    });
    const interpret = () => AbilityInterpreter.arcaneMissiles(event, previous, current, "friendly");
    assert.equal(interpret().minions[0].shields, 1);
    assert.equal(interpret().minions[0].damage, 1);
    assert.equal(interpret().minions[0].after, null);
    old.mechanics = [shield, blast];
    assert.equal(interpret(), null);
    old.mechanics = [shield, summon];
    current.opponent.hp = 18;
    assert.equal(interpret(), null);
    current.opponent.hp = 19;
    previous.board.push(minion(2, 2, ["When you use your Hero Power, deal 1 damage to all enemies."]));
    assert.equal(interpret(), null);
});

test("enemy missiles break a shield and apply repeated one-point impacts from the enemy button", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, elements, visuals, errors, powerEffects } = loadClient();
    const old = minion(4, 3, [shield]);
    const { previous, current } = mageSnapshots({ enemy: true, before: [old], after: [{ ...old, hp: 1, mechanics: [] }] });
    addMinion(old, "friendly");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(GameAnimations.getDisplayedHealth(4, 1), 3);
    assert.equal(GameAnimations.getDisplayedShield(4, false), true);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(powerEffects, [
        ["charge", "enemy-hero-power", "power-mage"],
        ["missile", "enemy-hero-power", "4", 0], ["missile", "enemy-hero-power", "4", 1],
        ["missile", "enemy-hero-power", "4", 2]
    ]);
    assert.deepEqual(visuals, [["shield break", "4"], ["shield removed", "4"], ["damage", "4", 1], ["damage", "4", 1]]);
    assert.equal(elements.get("4").health.textContent, 1);
    assert.deepEqual(errors, []);
});

test("a proven lethal Mage hit uses only the available missiles and failed flight releases the hero HP hold", async () => {
    for (const failArcane of [false, true]) {
        const { GameState, GameEvents, GameAnimations, elements, visuals, errors, powerEffects } = loadClient({ failArcane });
        const { previous, current } = mageSnapshots({ heroHP: [2, 0] });
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.update(previous);
        GameState.update(current);
        assert.equal(GameAnimations.getDisplayedHealth("enemy-hp", 0), 2);
        await GameAnimations.waitUntilIdle();
        assert.equal(elements.get("enemy-hp").textContent, 0);
        assert.deepEqual(powerEffects.filter(([kind]) => kind === "missile"), [
            ["missile", "hero-power", "enemy-hero", 0], ["missile", "hero-power", "enemy-hero", 1]
        ]);
        assert.deepEqual(visuals, failArcane ? [] : [["damage", "enemy-hero", 1], ["damage", "enemy-hero", 1]]);
        assert.equal(errors.length, failArcane ? 1 : 0);
    }
});

test("a minion killed by a Mage missile leaves before its Deathrattle summon materializes", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, errors } = loadClient();
    const victim = minion(4, 1, [summon]);
    const spawned = minion(9, 1);
    const { previous, current } = mageSnapshots({ before: [victim], after: [spawned], heroHP: [20, 18] });
    addMinion(victim, "enemy");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        assert.equal(GameAnimations.isSummonPending(9), true);
        addMinion(spawned, "enemy");
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visuals, [
        ["damage", "4", 1], ["damage", "enemy-hero", 1], ["damage", "enemy-hero", 1],
        ["removed", "4"], ["summoned", "9"]
    ]);
    assert.deepEqual(errors, []);
});

test("Mage missiles finish before a slain minion destroys an observed random target", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, errors } = loadClient();
    const casterVictim = minion(8, 4);
    const source = minion(4, 1, ["Deathrattle: Destroy a random enemy minion"]);
    const { previous, current } = mageSnapshots({ before: [source], heroHP: [20, 18] });
    previous.board = [casterVictim];
    addMinion(casterVictim, "friendly");
    addMinion(source, "enemy");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visuals, [
        ["damage", "4", 1], ["damage", "enemy-hero", 1], ["damage", "enemy-hero", 1],
        ["removed", "4"], ["disintegration", "8", "shadow-destruction"], ["removed", "8"]
    ]);
    assert.deepEqual(errors, []);
});

test("Mage separates compatible secondary damage on an empty enemy board", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, areaEffects, errors } = loadClient();
    const trigger = minion(2, 2, ["When you use your Hero Power, deal 2 damage to all enemies."]);
    const { previous, current } = mageSnapshots({ heroHP: [20, 15] });
    previous.board.push(trigger);
    current.board = previous.board;
    addMinion(trigger, "friendly");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visuals.map(hit => hit[2]), [1, 1, 1, 2]);
    assert.deepEqual(areaEffects, [["fire", "enemy-hero"]]);
    assert.deepEqual(errors, []);
});

test("Mage plays three missiles before the minion's leech on either side, with only observed healing", async () => {
    for (const enemy of [false, true]) {
        const { GameState, GameEvents, GameAnimations, addMinion, elements, visuals, powerEffects, errors } = loadClient();
        const victim = minion(3, 3, [shield]);
        const source = minion(2, 2, ["After using Hero Power: Leech 2HP from the enemy hero."]);
        const { previous, current } = mageSnapshots({
            enemy, before: [victim], after: [{ ...victim, hp: 2, mechanics: [] }], heroHP: [20, 17]
        });
        const side = enemy ? "enemy" : "friendly";
        const opposing = enemy ? "friendly" : "enemy";
        const casterBefore = enemy ? previous.opponent : previous;
        const casterAfter = enemy ? current.opponent : current;
        casterBefore.board = casterAfter.board = [source];
        casterBefore.hp = enemy ? 30 : 29;
        casterAfter.hp = 30;
        addMinion(source, side);
        addMinion(victim, opposing);
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.update(previous);
        GameState.update(current);
        assert.equal(GameAnimations.getDisplayedHealth(`${opposing}-hp`, 17), 20);
        await GameAnimations.waitUntilIdle();
        const [charge, ...effects] = powerEffects;
        assert.deepEqual(charge, ["charge", enemy ? "enemy-hero-power" : "hero-power", "power-mage"]);
        assert.deepEqual(effects.slice(0, 3).map(effect => [effect[0], effect[2]]), [
            ["missile", "3"], ["missile", `${opposing}-hero`], ["missile", "3"]
        ]);
        assert.deepEqual(effects[3], ["charge", "2", undefined]);
        assert.deepEqual(effects[4], ["transfer", `${opposing}-hero`, `${side}-hero`, "leech-particle", undefined]);
        assert.deepEqual(visuals, [
            ["shield break", "3"], ["shield removed", "3"], ["damage", `${opposing}-hero`, 1],
            ["damage", "3", 1], ["damage", `${opposing}-hero`, 2],
            ...(enemy ? [] : [["damage", "friendly-hero", 1]])
        ]);
        assert.equal(elements.get(`${opposing}-hp`).textContent, 17);
        assert.deepEqual(errors, []);
    }
});

test("Mage separates stacked one- and two-damage triggers from missiles on a populated board", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, areaEffects, errors } = loadClient();
    const first = minion(3, 5, [shield]);
    const middle = minion(4, 5);
    const { previous, current } = mageSnapshots({
        before: [first, middle], after: [{ ...first, hp: 2, mechanics: [] }, { ...middle, hp: 2 }], heroHP: [20, 15]
    });
    previous.board = [
        minion(1, 2, ["After using Hero Power: Deal 1HP to all enemies."]),
        minion(2, 2, ["After using your Hero Power, deal 2 damage to all enemies."])
    ];
    current.board = previous.board;
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(GameAnimations.getDisplayedHealth(3, 2), 5);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visuals, [
        ["shield break", "3"], ["shield removed", "3"], ["damage", "enemy-hero", 1], ["damage", "enemy-hero", 1],
        ["damage", "enemy-hero", 3], ["damage", "3", 3], ["damage", "4", 3]
    ]);
    assert.deepEqual(areaEffects, [["fire", "3"], ["fire", "4"], ["fire", "enemy-hero"]]);
    assert.deepEqual(errors, []);
});

test("Mage queues missiles, Stormbound Elemental and Sanguine Warlock from one snapshot", async () => {
    for (const [enemy, failArcane] of [[false, false], [true, false], [false, true]]) {
        const { GameState, GameEvents, GameAnimations, addMinion, visuals, powerEffects, areaEffects, errors } = loadClient({ failArcane });
        const target = minion(3, 5);
        const { previous, current } = mageSnapshots({
            enemy, before: [target], after: [{ ...target, hp: 3 }], heroHP: [20, 15]
        });
        const ownBefore = enemy ? previous.opponent : previous;
        const ownAfter = enemy ? current.opponent : current;
        const ownSide = enemy ? "enemy" : "friendly";
        const opposing = enemy ? "friendly" : "enemy";
        ownBefore.board = ownAfter.board = [
            { ...minion(60, 3, ["After using your hero power, deal 1 damage to all enemies"]), id: 60 },
            { ...minion(61, 2, ["After using your hero power, leech 2 HP from the opponent's hero"]), id: 61 }
        ];
        ownAfter.hp = 22;
        ownBefore.board.forEach(card => addMinion(card, ownSide));
        addMinion(target, opposing);
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.update(previous);
        GameState.update(current);
        assert.equal(GameAnimations.getDisplayedHealth(3, 3), 5);
        assert.equal(GameAnimations.getDisplayedHealth(`${opposing}-hp`, 15), 20);
        assert.equal(GameAnimations.getDisplayedHealth(`${ownSide}-hp`, 22), 20);
        await GameAnimations.waitUntilIdle();
        assert.equal(powerEffects.filter(([type]) => type === "missile").length, 3);
        assert.deepEqual(areaEffects, [["fire", "3"], ["fire", `${opposing}-hero`]]);
        assert.ok(powerEffects.some(([type, uid]) => type === "charge" && uid === "60"));
        assert.ok(powerEffects.some(([type, uid]) => type === "charge" && uid === "61"));
        assert.ok(visuals.some(entry => entry.join(":") === `damage:${opposing}-hero:2`));
        assert.equal(GameAnimations.getDisplayedHealth(`${ownSide}-hp`, 22), 22);
        assert.equal(errors.length, failArcane ? 1 : 0);
    }
});

test("Mage can separate a fire trigger that must break the shield before a missile can deal damage", () => {
    const { AbilityInterpreter } = loadClient();
    const victim = minion(3, 5, [shield]);
    const { event, previous, current } = mageSnapshots({
        before: [victim], after: [{ ...victim, hp: 4, mechanics: [] }], heroHP: [20, 16]
    });
    previous.board = current.board = [minion(1, 2, ["After using your Hero Power, deal 2 damage to all enemies."])];
    const plan = AbilityInterpreter.arcaneMissiles(event, previous, current, "friendly");
    assert.equal(plan.areaFirst, true);
    assert.equal(plan.areaPlan.minions[0].shieldBroken, true);
    assert.equal(plan.minions[0].damage, 1);
    assert.equal(plan.heroes[0].delta, -2);
});

test("Fel Cleave sweeps both edges or converges on a lone target for one damage event", async () => {
    for (const enemy of [false, true]) {
        for (const count of [0, 1, 3]) {
            const { GameState, GameEvents, GameAnimations, addMinion, visuals, powerEffects, errors } = loadClient();
            const cards = Array.from({ length: count }, (_, index) => minion(3 + index, 5, count === 3 && index === 0 ? [shield] : []));
            const after = cards.map((card, index) => {
                if (count === 1) return { ...card, hp: 3 };
                if (index === 0) return { ...card, mechanics: [] };
                return index === count - 1 ? { ...card, hp: 4 } : card;
            });
            const { previous, current } = mageSnapshots({ enemy, before: cards, after, heroHP: [20, count ? 20 : 17] });
            for (const snapshot of [previous, current]) (enemy ? snapshot.opponent : snapshot).heroClass = "DemonHunter";
            const victim = enemy ? "friendly" : "enemy";
            const button = enemy ? "enemy-hero-power" : "hero-power";
            cards.forEach(card => addMinion(card, victim));
            GameEvents.subscribe(GameAnimations.process);
            GameState.subscribe(GameEvents.process);
            GameState.update(previous);
            GameState.update(current);
            await GameAnimations.waitUntilIdle();
            const loneTarget = count ? "3" : `${victim}-hero`;
            const targetUIDs = count === 3 ? ["3", "5"] : [loneTarget, loneTarget];
            assert.deepEqual(powerEffects, [
                ["charge", button, "power-fel"], ...targetUIDs.map((uid, index) => ["blade", button, uid, index, count < 2])
            ]);
            assert.deepEqual(visuals.at(-1), ["damage", targetUIDs.at(-1), count === 3 ? 1 : count === 1 ? 2 : 3]);
            if (count < 2) assert.equal(visuals.length, 1);
            assert.deepEqual(errors, []);
        }
    }
});

test("Fel Cleave preserves a separate after-Hero-Power area trigger", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, areaEffects, visuals, powerEffects, errors } = loadClient();
    const cards = [3, 4, 5].map(uid => minion(uid, 4));
    const { previous, current } = mageSnapshots({
        before: cards, after: cards.map(card => ({ ...card, hp: card.uid === 4 ? 2 : 1 })), heroHP: [20, 18]
    });
    previous.heroClass = current.heroClass = "DemonHunter";
    previous.board = current.board = [minion(1, 2, ["After using Hero Power: Deal 2 damage to all enemies."])];
    previous.board.forEach(card => addMinion(card, "friendly"));
    cards.forEach(card => addMinion(card, "enemy"));
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(powerEffects.map(effect => effect[0]), ["charge", "blade", "blade"]);
    assert.deepEqual(visuals.slice(0, 2), [["damage", "3", 1], ["damage", "5", 1]]);
    assert.deepEqual(areaEffects, [["fire", "3"], ["fire", "4"], ["fire", "5"], ["fire", "enemy-hero"]]);
    assert.deepEqual(errors, []);
});

test("confirmed Fel Cleave still shows blades when a snapshot cannot identify their targets", async () => {
    for (const omittedAction of [false, true]) {
        const { GameState, GameEvents, GameAnimations, powerEffects, visuals, errors } = loadClient();
        const { previous, current } = mageSnapshots({ before: [], after: [], heroHP: [20, 19] });
        previous.heroClass = current.heroClass = "DemonHunter";
        previous.yourTurn = current.yourTurn = true;
        previous.heroPowerAlreadyUsed = false;
        current.heroPowerAlreadyUsed = true;
        if (omittedAction) current.latestActions = [];
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.update(previous);
        if (omittedAction) GameAnimations.prepareLocalResult("HERO_POWER", {}, current, previous);
        GameState.update(current);
        await GameAnimations.waitUntilIdle();
        assert.deepEqual(powerEffects, [
            ["charge", "hero-power", "power-fel"],
            ["blade", "hero-power", "enemy-board", 0, true],
            ["blade", "hero-power", "enemy-board", 1, true]
        ]);
        assert.deepEqual(visuals, []);
        assert.deepEqual(errors, []);
    }
});

test("a confused attacker plays its pull and attacks from the new slot even in one snapshot", async () => {
    for (const batched of [true, false]) {
        const { GameState, GameEvents, GameAnimations, addMinion, elements, powerEffects, visuals, errors } =
            loadClient({ realCombat: true });
        const stolen = { ...minion(4, 2), atk: 2 };
        const caster = minion(1, 2, ["Battlecry: Confuse a random enemy minion."]);
        const moved = { ...stolen, state: "CONFUSED" };
        const play = { id: 1, from: "opponent", action: { type: "PLAY", uid: 1 } };
        const attack = { id: 2, from: "opponent", action: { type: "ATTACK", uid: 4, targetuid: 0 } };
        const previous = { stateCounter: 1, hand: [], hp: 20, board: [stolen], latestActions: [],
            opponent: { username: "opponent", hp: 20, board: [] } };
        const transfer = { ...previous, stateCounter: 2, board: [], latestActions: [play],
            opponent: { ...previous.opponent, board: [caster, moved] } };
        const current = { ...transfer, stateCounter: 3, hp: 18, latestActions: [play, attack] };
        addMinion(stolen, "friendly");
        const source = elements.get("4");
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(snapshot => {
            if (snapshot === previous || elements.has("1")) return;
            assert.equal(GameAnimations.isControlTransferPending(4), true);
            source.isConnected = false;
            addMinion(caster, "enemy");
            addMinion(moved, "enemy");
            const destination = elements.get("4");
            destination.parentElement = { id: "enemy-board" };
            destination.classList.add("control-transfer-pending");
            destination.getBoundingClientRect = () => ({ left: 42, top: 50, width: 10, height: 10 });
        });
        GameState.update(previous);
        if (!batched) GameState.update(transfer);
        GameState.update(current);
        assert.equal(GameAnimations.getDisplayedHealth("friendly-hp", 18), 20);
        await GameAnimations.waitUntilIdle();
        assert.deepEqual(powerEffects.filter(effect => ["pulled", "attack"].includes(effect[0])), [
            ["pulled", "4"], ["attack", "42px", false]
        ]);
        assert.deepEqual(visuals, [["summoned", "1"], ["damage", "friendly-hero", 2], ["damage", "4", 0]]);
        assert.equal(elements.get("friendly-hp").textContent, 18);
        assert.deepEqual(errors, []);
    }
});

test("a random-destroy Deathrattle leaves the shielded target on board until after combat", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, elements, visuals, errors } = loadClient({ realCombat: true });
    const source = { ...minion(4, 1, ["Deathrattle: Destroy a random enemy minion."]), atk: 1 };
    const enemy = { ...minion(5, 3, [shield]), atk: 1 };
    const previous = {
        stateCounter: 1, board: [source], hand: [], latestActions: [],
        opponent: { username: "opponent", board: [enemy] }
    };
    const current = {
        ...previous, stateCounter: 2, board: [], opponent: { ...previous.opponent, board: [] },
        latestActions: [{ id: 1, from: "player", action: { type: "ATTACK", uid: 4, targetuid: 5 } }]
    };
    addMinion(source, "friendly");
    addMinion(enemy, "enemy");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(elements.get("5").classList.contains("animation-pending-removal"), true);
    await GameAnimations.waitUntilIdle();
    assert.ok(visuals.findIndex(event => event[0] === "removed" && event[1] === "4") <
        visuals.findIndex(event => event[0] === "disintegration" && event[1] === "5"));
    assert.deepEqual(visuals.slice(-2), [["disintegration", "5", "shadow-destruction"], ["removed", "5"]]);
    assert.deepEqual(errors, []);
});

function turnEndSnapshots({ enemy = false } = {}) {
    const { event: powerEvent, previous, current } = powerSnapshots({ enemy });
    const event = { ...powerEvent, action: { type: "END_TURN" } };
    const ending = enemy ? previous.opponent : previous;
    const endingAfter = enemy ? current.opponent : current;
    ending.board[0].mechanics = ["At the end of your turn, deal 2 damage to all enemies."];
    endingAfter.board = ending.board;
    previous.yourTurn = !enemy;
    current.yourTurn = enemy;
    current.latestActions = [event];
    return { event, previous, current };
}

test("end-of-turn damage plans hits against the incoming player on either side", () => {
    const { AbilityInterpreter } = loadClient();
    for (const enemy of [false, true]) {
        const { event, previous, current } = turnEndSnapshots({ enemy });
        const result = AbilityInterpreter.areaDamageAtTurnEnd(event, previous, current);
        assert.deepEqual(Array.from(result.sourceUIDs), [1]);
        assert.deepEqual(Array.from(result.plan.minions, target => [
            target.before.uid, target.damage, Boolean(target.shieldBroken)
        ]), [[2, 0, true], [3, 2, false]]);
        assert.deepEqual(Array.from(result.plan.heroes, hit => [hit.side, hit.delta]), [
            [enemy ? "friendly" : "enemy", -2]
        ]);
    }
});

test("end-of-turn Shaman bolts hold the incoming hero's HP and cap the final hit on either side", async () => {
    for (const enemy of [false, true]) {
        const { GameState, GameEvents, GameAnimations, addMinion, powerEffects, visuals, errors } = loadClient();
        const { previous, current } = turnEndSnapshots({ enemy });
        const beforeCaster = enemy ? previous.opponent : previous;
        const afterCaster = enemy ? current.opponent : current;
        const beforeVictim = enemy ? previous : previous.opponent;
        const afterVictim = enemy ? current : current.opponent;
        beforeCaster.board = afterCaster.board = [7, 8].map(uid => ({
            ...minion(uid, 1, ["At the end of your turn, deal 2HP to the opponent's hero."]), atk: 0
        }));
        beforeVictim.board = afterVictim.board = [];
        beforeVictim.hp = 3;
        afterVictim.hp = 0;
        beforeCaster.board.forEach(card => addMinion(card, enemy ? "enemy" : "friendly"));
        const side = enemy ? "friendly" : "enemy";
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.update(previous);
        GameState.update(current);
        assert.equal(GameAnimations.getDisplayedHealth(`${side}-hp`, 0), 3);
        GameState.update({ ...current, stateCounter: current.stateCounter + 1 });
        await GameAnimations.waitUntilIdle();
        assert.deepEqual(powerEffects, [
            ["charge", "7", "power-shaman"], ["lightning", "7", `${side}-hero`],
            ["charge", "8", "power-shaman"], ["lightning", "8", `${side}-hero`]
        ]);
        assert.deepEqual(visuals, [["damage", `${side}-hero`, 2], ["damage", `${side}-hero`, 1]]);
        assert.equal(GameAnimations.getDisplayedHealth(`${side}-hp`, 0), 0);
        assert.deepEqual(errors, []);
    }
});

test("a Shaman turn-end bolt and area damage split one observed hero loss", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, areaEffects, visuals, errors } = loadClient();
    const { previous, current } = turnEndSnapshots();
    const token = minion(7, 1, ["End of your turn: Deal 2 damage to the enemy hero"]);
    previous.board = current.board = [...previous.board, token];
    current.opponent.hp = previous.opponent.hp - 4;
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visuals.slice(0, 2), [["damage", "enemy-hero", 2], ["damage", "enemy-hero", 2]]);
    assert.ok(areaEffects.some(effect => effect[1] === "enemy-hero"));
    assert.deepEqual(errors, []);
});

test("end-of-turn attribution skips competing turn effects and inconsistent transitions", () => {
    const { AbilityInterpreter } = loadClient();
    for (const change of [
        ({ previous, current }) => { current.yourTurn = previous.yourTurn; },
        ({ event }) => { event.from = "opponent"; },
        ({ current }) => { current.latestActions.push({ id: 2, action: { type: "HERO_POWER" } }); },
        ({ previous }) => {
            previous.opponent.board[0].mechanics.push("At the start of your turn, destroy all minions");
        },
        ({ previous }) => {
            previous.board[0].mechanics.push("At the end of your turn, restore 2 HP to all minions");
        }
    ]) {
        const fixture = turnEndSnapshots();
        change(fixture);
        const { event, previous, current } = fixture;
        assert.equal(AbilityInterpreter.areaDamageAtTurnEnd(event, previous, current), null);
    }
});

test("turn-end fire releases hero and minion holds before secondary Deathrattle summons", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, areaEffects, visuals, errors } = loadClient();
    const { previous, current } = turnEndSnapshots();
    previous.board[0].mechanics = ["At the end of your turn, deal 1 to all enemies"];
    const dying = minion(3, 1, [summon]);
    const token = minion(5, 1);
    previous.opponent.board[1] = dying;
    current.opponent.board[1] = token;
    current.opponent.hp = 19;
    previous.board.forEach(card => addMinion(card, "friendly"));
    previous.opponent.board.forEach(card => addMinion(card, "enemy"));

    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        atRender = [
            GameAnimations.getDisplayedHealth("enemy-hp", 19),
            GameAnimations.getDisplayedShield(2, false),
            GameAnimations.isSummonPending(5)
        ];
        addMinion(token, "enemy");
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(atRender, [20, true, true]);
    assert.deepEqual(areaEffects, [["fire", "2"], ["fire", "3"], ["fire", "enemy-hero"]]);
    assert.deepEqual(visuals, [
        ["damage", "enemy-hero", 1], ["shield break", "2"], ["shield removed", "2"],
        ["damage", "3", 1], ["removed", "3"], ["summoned", "5"]
    ]);
    assert.deepEqual(errors, []);
});

test("consecutive combat hits consume one stacked shield at a time before HP is lost", async () => {
    const { GameState, GameEvents, GameAnimations, addMinion, visuals, errors } = loadClient({ realCombat: true });
    const attacker = { ...minion(1, 3), atk: 1 };
    const target = { ...minion(2, 3, [shield, shield]), atk: 0 };
    addMinion(attacker, "friendly");
    addMinion(target, "enemy");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    const previous = {
        stateCounter: 1, hp: 20, hand: [], board: [attacker], latestActions: [],
        opponent: { username: "opponent", hp: 20, board: [target] }
    };
    GameState.update(previous);
    const renderCounts = [];
    for (const [index, mechanics, hp] of [[2, [shield], 3], [3, [], 3], [4, [], 2]]) {
        const event = { id: index, from: "player", action: { type: "ATTACK", uid: 1, targetuid: 2 } };
        GameState.update({
            ...previous, stateCounter: index, latestActions: [event],
            opponent: { ...previous.opponent, board: [{ ...target, hp, mechanics }] }
        });
        renderCounts.push(GameAnimations.getDisplayedShield(2, mechanics.length > 0));
        await GameAnimations.waitUntilIdle();
    }
    assert.deepEqual(renderCounts, [true, true, false]);
    assert.deepEqual(visuals.filter(([type]) => type === "shield break" || type === "shield count" || type === "shield removed"), [
        ["shield break", "2"], ["shield count", "2", 1], ["shield break", "2"], ["shield removed", "2"]
    ]);
    assert.deepEqual(visuals.filter(([type, uid]) => type === "damage" && uid === "2"), [
        ["damage", "2", 0], ["damage", "2", 0], ["damage", "2", 1]
    ]);
    assert.deepEqual(errors, []);
});
