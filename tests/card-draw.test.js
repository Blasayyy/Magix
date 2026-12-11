const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function states({ enemy = false, count = 1 } = {}) {
    const existing = { uid: 10, id: 1, mechanics: [] };
    const added = Array.from({ length: count }, (_, index) => ({ uid: 11 + index, id: 2, mechanics: [] }));
    const previous = {
        stateCounter: 1, yourTurn: enemy, hand: [existing], board: [], remainingCardsCount: 20,
        opponent: { username: "opponent", board: [], remainingCardsCount: 25, handSize: 2 }
    };
    const current = {
        ...previous, stateCounter: 2, yourTurn: !enemy,
        hand: enemy ? previous.hand : [...previous.hand, ...added],
        remainingCardsCount: enemy ? 20 : 20 - count,
        opponent: {
            ...previous.opponent,
            handSize: enemy ? 2 + count : 2,
            remainingCardsCount: enemy ? 25 - count : 25
        }
    };
    return { previous, current, added };
}

function loadClient({ rejected = false, realCombat = false } = {}) {
    const animations = [];
    const timeouts = [];
    const errors = [];
    const elements = new Map();
    let finish;
    const finished = new Promise(resolve => { finish = resolve; });
    let finishSource;
    const sourceFinished = new Promise(resolve => { finishSource = resolve; });
    const board = makeElement("game-container", 0, 0, 900, 500);
    function makeElement(id, left = 0, top = 0, width = 60, height = 84) {
        const element = {
            id, className: "", style: { setProperty(name, value) { this[name] = String(value); } },
            children: [], isConnected: true,
            classList: {
                contains(name) { return element.className.split(/\s+/).includes(name); },
                add(...names) {
                    element.className = [...new Set([...element.className.split(/\s+/), ...names])].join(" ").trim();
                },
                remove(...names) {
                    element.className = element.className.split(/\s+/).filter(value => !names.includes(value)).join(" ");
                },
                toggle(name, force) {
                    if (force) this.add(name);
                    else this.remove(name);
                }
            },
            appendChild(child) {
                child.parentElement = element;
                element.children.push(child);
            },
            get lastElementChild() { return element.children.at(-1); },
            remove() {
                element.isConnected = false;
                if (element.parentElement) {
                    element.parentElement.children = element.parentElement.children.filter(child => child !== element);
                }
            },
            removeAttribute(name) { if (name === "id") element.id = ""; },
            setAttribute() {},
            querySelector() { return null; },
            closest(selector) {
                return selector === `#${element.parentElement?.id}` ? element.parentElement : null;
            },
            cloneNode() {
                const clone = makeElement(id, left, top, width, height);
                clone.className = element.className;
                return clone;
            },
            getBoundingClientRect: () => ({ left, top, width, height }),
            animate(frames) {
                animations.push({ element, frames });
                if (element.classList.contains("enemy-card-reveal") || element.classList.contains("minion")) {
                    return { finished: sourceFinished };
                }
                return { finished: finished.then(() => {
                    if (rejected) throw new Error("draw failed");
                }) };
            }
        };
        return element;
    }
    for (const [id, left, top] of [
        ["friendly-cards", 300, 420], ["enemy-cards", 300, 0],
        ["friendly-board", 380, 290], ["enemy-board", 380, 230],
        ["card-left-friendly", 725, 300], ["card-left-enemy", 725, 140]
    ]) {
        elements.set(id, makeElement(id, left, top, 14, 16));
    }

    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout(callback, delay) {
            timeouts.push(delay);
            return setImmediate(callback);
        },
        clearTimeout: clearImmediate,
        window: { addEventListener() {} },
        document: {
            createElement: () => makeElement(""),
            querySelector: () => board,
            getElementById: id => elements.get(String(id))
        },
        CardRenderer: { create: () => makeElement("enemy-reveal") },
        BoardRenderer: {
            reconcile(container, cards, _create, update) {
                const active = new Set(cards.map(card => String(card.uid)));
                for (const element of [...container.children]) {
                    if (!active.has(element.id)) element.remove();
                }
                for (const card of cards) {
                    const uid = String(card.uid);
                    let element = elements.get(uid);
                    if (!element || element.parentElement !== container) {
                        element = makeElement(uid, 260, 420);
                        element.className = "card";
                        elements.set(uid, element);
                        container.appendChild(element);
                    }
                    update(element, card);
                }
            },
            updateStats() {},
            materializeMinion() {}
        },
        AnimationCombat: { create: () => ({}) }
    });
    for (const script of [
        "state.js", "state-diff.js", "events.js", "ability-interpreter.js", "animations/overrides.js",
        "animations/queue.js", "animations/effects.js",
        ...(realCombat ? ["animations/combat.js"] : []), "animations.js", "game-js.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
        if (script === "animations/effects.js") vm.runInContext(`
            AnimationEffects.playSummonEffects = () => {};
            AnimationEffects.playImpact = () => {};
            AnimationEffects.showDamage = () => {};
            AnimationEffects.playFireEffect = () => {};
        `, context);
    }
    const modules = vm.runInContext(
        "({ GameState, GameEvents, AbilityInterpreter, GameAnimations, AnimationOverrides, displayEnemyCards, displayFriendlyHand })",
        context
    );
    return { ...modules, board, elements, finish, finishSource, makeElement, animations, timeouts, errors };
}

function battlecryStates({ enemy = false, count = 1, text = "Draw a card" } = {}) {
    const { previous, current, added } = states({ enemy, count });
    const played = { uid: 20, id: 2, mechanics: [`Battlecry: ${text}`] };
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "PLAY", uid: played.uid } };
    previous.yourTurn = current.yourTurn;
    if (enemy) {
        current.opponent.board = [played];
        current.opponent.handSize--;
    } else {
        previous.hand.push(played);
        current.board = [played];
    }
    previous.latestActions = [];
    current.latestActions = [event];
    return { previous, current, added, event, played };
}

function generatedStates({ enemy = false, count = 2, text = "Add two 1/1 Taunt minions to your hand" } = {}) {
    const result = battlecryStates({ enemy, count, text });
    result.current.remainingCardsCount = result.previous.remainingCardsCount;
    result.current.opponent.remainingCardsCount = result.previous.opponent.remainingCardsCount;
    return result;
}

test("generated cards are identified without a deck decrease on either side", () => {
    const { AbilityInterpreter } = loadClient();
    for (const [options, keys] of [
        [{}, ["11", "12"]],
        [{ count: 1, text: "Get a random card" }, ["11"]],
        [{ enemy: true, text: "Add 2 1/1 Taunt to hand" }, [1, 2]]
    ]) {
        const { event, played, previous, current } = generatedStates(options);
        const plan = AbilityInterpreter.generatedHandCards(event, played, previous, current);
        assert.equal(plan.side, options.enemy ? "enemy" : "friendly");
        assert.equal(plan.fromSource, true);
        assert.deepEqual(Array.from(plan.keys), keys);
        assert.equal(AbilityInterpreter.battlecryDraws(event, played, previous, current).length, 0);
    }
});

test("generated flights skip deck draws, returned minions and excess additions", () => {
    const { AbilityInterpreter } = loadClient();
    for (const change of [
        ({ current }) => { current.remainingCardsCount--; },
        ({ previous, added }) => { previous.board = [added[0]]; },
        ({ played }) => { played.mechanics = ["Battlecry: Add a random card to your hand"]; },
        ({ current }) => { current.latestActions.push({ id: 2, action: { type: "PLAY", uid: 31 } }); }
    ]) {
        const fixture = generatedStates();
        change(fixture);
        const { event, played, previous, current } = fixture;
        assert.equal(AbilityInterpreter.generatedHandCards(event, played, previous, current), null);
    }
});

function returnStates({ enemy = false, sameUID = false } = {}) {
    const result = generatedStates({ enemy, count: 1, text: "Return a random friendly minion to your hand." });
    const returned = { uid: 31, id: 2, hp: 4, mechanics: [] };
    if (enemy) result.previous.opponent.board.push(returned);
    else {
        result.previous.board.push(returned);
        if (sameUID) result.added[0].uid = returned.uid;
    }
    return { ...result, returned };
}

test("a return requires one matching departure and one arrival with the deck unchanged", () => {
    const { AbilityInterpreter } = loadClient();
    for (const options of [{ sameUID: true }, {}, { enemy: true }]) {
        const { event, played, previous, current, returned, added } = returnStates(options);
        const plan = AbilityInterpreter.returnedHandCard(event, played, previous, current);
        assert.equal(plan.side, options.enemy ? "enemy" : "friendly");
        assert.equal(plan.returningUID, returned.uid);
        assert.deepEqual(Array.from(plan.keys), options.enemy ? [1] : [String(added[0].uid)]);
    }
    for (const change of [
        ({ added }) => { added[0].id = 99; },
        ({ current }) => { current.remainingCardsCount--; },
        ({ previous }) => { previous.board.push({ uid: 32, id: 2 }); },
        ({ current }) => { current.board.push({ uid: 31, id: 2 }); },
        ({ played }) => { played.mechanics = ["Battlecry: Add a random minion to your hand"]; }
    ]) {
        const fixture = returnStates();
        change(fixture);
        const { event, played, previous, current } = fixture;
        assert.equal(AbilityInterpreter.returnedHandCard(event, played, previous, current), null);
    }
});

function discardStates({ enemy = false } = {}) {
    const result = battlecryStates({ enemy, text: "Your opponent discards a card at random." });
    const { previous, current } = result;
    previous.hand = enemy ? [{ uid: 11, id: 7, mechanics: [] }] : previous.hand;
    current.hand = enemy ? [] : previous.hand.filter(card => card.uid !== result.played.uid);
    current.remainingCardsCount = previous.remainingCardsCount;
    current.opponent.remainingCardsCount = previous.opponent.remainingCardsCount;
    current.opponent.handSize = previous.opponent.handSize - 1;
    return result;
}

test("discard attribution excludes a deck change and identifies the side that lost a card", () => {
    const { AbilityInterpreter } = loadClient();
    for (const enemy of [false, true]) {
        const { event, played, previous, current } = discardStates({ enemy });
        const plan = AbilityInterpreter.battlecryDiscards(event, played, previous, current);
        assert.equal(plan.side, enemy ? "friendly" : "enemy");
        assert.deepEqual(Array.from(plan.keys), enemy ? ["11"] : [1]);
        if (enemy) current.remainingCardsCount--;
        else current.opponent.remainingCardsCount--;
        assert.equal(AbilityInterpreter.battlecryDiscards(event, played, previous, current), null);
    }
});

test("discard uses a face-down proxy for the enemy hand and removes it after the effect", async () => {
    const { GameState, GameEvents, GameAnimations, displayEnemyCards, displayFriendlyHand,
        board, elements, finish, finishSource, makeElement, errors } = loadClient();
    const { previous, current, played } = discardStates();
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        displayFriendlyHand(state.hand);
        displayEnemyCards(state.opponent.handSize);
        if (state === current) {
            const caster = makeElement(String(played.uid));
            caster.className = "minion";
            elements.set(caster.id, caster);
            GameAnimations.playSummon(caster);
        }
    });
    GameState.update(previous);
    GameState.update(current);
    assert.equal(elements.get("enemy-cards").children.length, 1);
    const proxy = board.children[0];
    assert.equal(proxy.classList.contains("cardback"), true);
    assert.equal(proxy.children.length, 0);
    finishSource();
    finish();
    await GameAnimations.waitUntilIdle();
    assert.equal(proxy.isConnected, false);
    assert.deepEqual(errors, []);
});

test("end-of-turn hand discounts hold the old cost until the effect resolves", async () => {
    const { GameState, GameEvents, GameAnimations, AnimationOverrides, makeElement, elements, finish, errors } = loadClient();
    const source = { uid: 21, id: 8, mechanics: ["At the end of your turn, reduce the cost of all cards in your hand by 1"] };
    const previous = {
        stateCounter: 1, yourTurn: true, latestActions: [], hp: 20,
        hand: [{ uid: 10, id: 1, cost: 3 }], board: [source], opponent: { username: "opponent", board: [] }
    };
    const current = {
        ...previous, stateCounter: 2, yourTurn: false,
        hand: [{ ...previous.hand[0], cost: 2 }],
        latestActions: [{ id: 1, from: "player", action: { type: "END_TURN" } }]
    };
    const caster = makeElement("21");
    elements.set("21", caster);
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.update(previous);
    GameState.update(current);
    assert.equal(AnimationOverrides.getDisplayedMechanic(10, "Hand Cost", 2), 3);
    finish();
    await GameAnimations.waitUntilIdle();
    assert.equal(AnimationOverrides.getDisplayedMechanic(10, "Hand Cost", 2), 2);
    assert.deepEqual(errors, []);
});

test("an area-damage death can draw for the minion's owner after removal", async () => {
    const { GameState, GameEvents, GameAnimations, displayEnemyCards, displayFriendlyHand,
        board, elements, finish, finishSource, makeElement, errors } = loadClient();
    const { previous, current, event, played } = battlecryStates({ text: "Deal 2 to all enemy minions" });
    const dying = { uid: 2, id: 63, hp: 2, baseHP: 2, mechanics: ["Deathrattle: Draw a card"] };
    previous.opponent.board = [dying];
    current.opponent.board = [];
    current.opponent.remainingCardsCount = previous.opponent.remainingCardsCount - 1;
    current.opponent.handSize = previous.opponent.handSize + 1;
    current.remainingCardsCount = previous.remainingCardsCount;
    current.hand = previous.hand.filter(card => card.uid !== played.uid);
    const node = makeElement(String(dying.uid));
    node.className = "minion";
    elements.set(node.id, node);
    elements.get("enemy-board").appendChild(node);
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        displayFriendlyHand(state.hand);
        displayEnemyCards(state.opponent.handSize);
    });
    GameState.update(previous);
    GameState.update({ ...current, latestActions: [event] });
    const slot = elements.get("enemy-cards").children[2];
    assert.equal(slot.classList.contains("card-draw-pending"), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(node.isConnected, true);
    assert.equal(board.children.some(child => child.className === "draw-flight"), false);
    finishSource();
    await new Promise(resolve => setImmediate(() => setImmediate(() => setImmediate(resolve))));
    assert.equal(node.isConnected, false);
    assert.equal(board.children.some(child => child.className === "draw-flight"), true);
    finish();
    await GameAnimations.waitUntilIdle();
    assert.equal(slot.classList.contains("card-draw-pending"), false);
    assert.deepEqual(errors, []);
});

test("a wipe draw is attributed only to a known removal and leaves a turn draw to the incoming player", () => {
    const { AbilityInterpreter } = loadClient();
    const { previous, current } = states({ enemy: true });
    const source = { uid: 21, id: 63, mechanics: ["Deathrattle: Draw a card"] };
    previous.board = [source];
    current.hand = [...previous.hand, { uid: 11, id: 7 }];
    current.remainingCardsCount = previous.remainingCardsCount - 1;
    const event = { id: 1, from: "player", action: { type: "END_TURN" } };
    previous.latestActions = [];
    current.latestActions = [event];
    assert.equal(AbilityInterpreter.deathrattleDrawAfterRemoval(event, previous, current, []), null);
    const draw = AbilityInterpreter.deathrattleDrawAfterRemoval(event, previous, current, [21]);
    assert.equal(draw.side, "friendly");
    assert.deepEqual(Array.from(draw.keys), ["11"]);

    previous.board = [];
    previous.opponent.board = [source];
    assert.equal(AbilityInterpreter.deathrattleDrawAfterRemoval(event, previous, current, [21]), null);
});

for (const enemy of [false, true]) {
    test(`a returned ${enemy ? "enemy" : "friendly"} minion launches from its former board position`, async () => {
        const { GameState, GameEvents, GameAnimations, displayEnemyCards, displayFriendlyHand,
            board, elements, finish, finishSource, makeElement, animations, errors } = loadClient();
        const { previous, current, played, returned } = returnStates({ enemy, sameUID: true });
        const original = makeElement(String(returned.uid), 430, 200, 50, 70);
        original.className = "card minion is-ready";
        elements.set(original.id, original);
        elements.get(enemy ? "enemy-board" : "friendly-board").appendChild(original);
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(GameAnimations.prepareTurnDraws);
        GameState.subscribe(state => {
            displayFriendlyHand(state.hand);
            displayEnemyCards(state.opponent.handSize);
            if (state === current) {
                original.remove();
                const caster = makeElement(String(played.uid), 540, 268, 72, 100);
                caster.className = "minion";
                caster.closest = () => elements.get("enemy-board");
                elements.set(String(played.uid), caster);
                if (!enemy) GameAnimations.playSummon(caster);
            }
        });
        GameState.update(previous);
        GameState.update(current);
        const slot = enemy ? elements.get("enemy-cards").children[1] : elements.get("31");
        const proxy = board.children.find(element => element.classList.contains("control-transfer-proxy"));
        assert.equal(original.isConnected, false);
        assert.equal(proxy?.isConnected, true);
        assert.equal(slot.classList.contains("card-draw-pending"), true);
        finishSource();
        await new Promise(resolve => setImmediate(() => setImmediate(resolve)));
        const flight = board.children.find(element => element.className === "draw-flight");
        assert.equal(proxy.isConnected, false);
        assert.equal(flight?.style.left, "425px");
        assert.equal(flight?.style.top, "193px");
        assert.equal(flight.children[0].children.length, 1);
        assert.equal(flight.children[0].children[0].classList.contains("cardback"), enemy);
        assert.equal(animations.some(({ element }) => element.className === "draw-flight-card"), false);
        finish();
        await GameAnimations.waitUntilIdle();
        assert.equal(slot.classList.contains("card-draw-pending"), false);
        assert.deepEqual(errors, []);
    });
}

for (const enemy of [false, true]) {
    test(`generated cards launch from the ${enemy ? "enemy" : "friendly"} minion`, async () => {
        const { GameState, GameEvents, GameAnimations, displayEnemyCards, displayFriendlyHand,
            board, elements, finish, finishSource, makeElement, errors } = loadClient();
        const { previous, current, played } = generatedStates({ enemy });
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(GameAnimations.prepareTurnDraws);
        GameState.subscribe(state => {
            displayFriendlyHand(state.hand);
            displayEnemyCards(state.opponent.handSize);
            if (state === current) {
                const source = makeElement(String(played.uid), 540, 268, 72, 100);
                source.className = "minion";
                source.closest = () => elements.get("enemy-board");
                elements.set(String(played.uid), source);
                if (!enemy) GameAnimations.playSummon(source);
            }
        });
        GameState.update(previous);
        GameState.update(current);
        const slots = enemy ? elements.get("enemy-cards").children.slice(1) : [elements.get("11"), elements.get("12")];
        assert.equal(slots.every(slot => slot.classList.contains("card-draw-pending")), true);
        assert.equal(board.children.some(element => element.className === "draw-flight"), false);
        finishSource();
        await new Promise(resolve => setImmediate(() => setImmediate(() => setImmediate(resolve))));
        const flights = board.children.filter(element => element.className === "draw-flight");
        assert.equal(flights.length, 2);
        for (const flight of flights) {
            assert.equal(flight.style.left, "546px");
            assert.equal(flight.style.top, "276px");
            assert.equal(flight.children[0].children.length, enemy ? 1 : 2);
        }
        finish();
        await GameAnimations.waitUntilIdle();
        assert.equal(slots.some(slot => slot.classList.contains("card-draw-pending")), false);
        assert.deepEqual(errors, []);
    });
}

test("Battlecry draws account for the played card and can serve both hands", () => {
    const { AbilityInterpreter } = loadClient();
    const plan = (event, played, previous, current) =>
        Array.from(AbilityInterpreter.battlecryDraws(event, played, previous, current), draw =>
            [draw.side, Array.from(draw.keys)]
        );
    for (const enemy of [false, true]) {
        const { event, played, previous, current } = battlecryStates({ enemy });
        assert.deepEqual(plan(event, played, previous, current), [enemy ? ["enemy", [1]] : ["friendly", ["11"]]]);
    }
    const { event, played, previous, current } = battlecryStates({ count: 2, text: "Both players draw two cards" });
    current.opponent.handSize += 1;
    current.opponent.remainingCardsCount -= 1;
    assert.deepEqual(plan(event, played, previous, current), [["friendly", ["11", "12"]], ["enemy", [2]]]);

    current.latestActions.push({ id: 2, from: "player", action: { type: "HERO_POWER" } });
    assert.deepEqual(plan(event, played, previous, current), []);
});

test("Battlecry draw declines generated cards, unrelated hand removals and combined turn draws", () => {
    const { AbilityInterpreter } = loadClient();
    for (const change of [
        ({ current, previous }) => { current.remainingCardsCount = previous.remainingCardsCount; },
        ({ current }) => { current.hand.shift(); },
        ({ current, previous }) => { current.yourTurn = !previous.yourTurn; },
        ({ played }) => { played.mechanics = ["Battlecry: Add a random card to your hand"]; }
    ]) {
        const fixture = battlecryStates();
        change(fixture);
        const { event, played, previous, current } = fixture;
        assert.equal(AbilityInterpreter.battlecryDraws(event, played, previous, current).length, 0);
    }
});

for (const enemy of [false, true]) {
    test(`a ${enemy ? "hidden enemy" : "friendly"} Battlecry draw waits for the source`, async () => {
        const { GameState, GameEvents, GameAnimations, displayEnemyCards, displayFriendlyHand,
            board, elements, finish, finishSource, makeElement, animations, errors } = loadClient();
        const { previous, current, played } = battlecryStates({ enemy });
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(GameAnimations.prepareTurnDraws);
        GameState.subscribe(state => {
            displayFriendlyHand(state.hand);
            displayEnemyCards(state.opponent.handSize);
            if (state === current) {
                const source = makeElement(String(played.uid));
                source.className = "minion";
                source.closest = () => elements.get("enemy-board");
                elements.set(String(played.uid), source);
                if (!enemy) GameAnimations.playSummon(source);
            }
        });
        GameState.update(previous);
        GameState.update(current);
        const slot = enemy ? elements.get("enemy-cards").children[1] : elements.get("11");
        assert.equal(slot.classList.contains("card-draw-pending"), true);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(animations.some(({ element }) => element.className === "draw-flight"), false);
        finishSource();
        await new Promise(resolve => setImmediate(() => setImmediate(resolve)));
        const flight = board.children.find(element => element.className === "draw-flight");
        assert.equal(flight?.children[0].children.length, enemy ? 1 : 2);
        finish();
        await GameAnimations.waitUntilIdle();
        assert.equal(slot.classList.contains("card-draw-pending"), false);
        assert.deepEqual(errors, []);
    });
}

test("normal turn draws require matching hand and deck changes", () => {
    const { AbilityInterpreter } = loadClient();
    const { previous, current } = states({ count: 2 });
    assert.equal(AbilityInterpreter.turnDraws(null, current), null);
    assert.deepEqual(Array.from(AbilityInterpreter.turnDraws(previous, current).keys), ["11", "12"]);
    assert.equal(AbilityInterpreter.turnDraws(previous, { ...current, remainingCardsCount: 20 }), null);
    assert.equal(AbilityInterpreter.turnDraws(previous, { ...current, hand: current.hand.slice(1) }), null);
    assert.equal(AbilityInterpreter.turnDraws(previous, { ...current, yourTurn: previous.yourTurn }), null);

    const enemyTurn = states({ enemy: true, count: 2 });
    assert.deepEqual(Array.from(AbilityInterpreter.turnDraws(enemyTurn.previous, enemyTurn.current).keys), [2, 3]);
    assert.equal(AbilityInterpreter.turnDraws(enemyTurn.previous, {
        ...enemyTurn.current, opponent: { ...enemyTurn.current.opponent, handSize: 3 }
    }), null);
});

function deathrattleStates({ enemy = false } = {}) {
    const { previous, current } = states({ enemy });
    const deathrattle = ["Deathrattle: Draw a card"];
    const attacker = { uid: 1, id: 40, atk: 2, hp: enemy ? 4 : 2, baseHP: 4, mechanics: enemy ? [] : deathrattle };
    const defender = { uid: 2, id: 41, atk: 2, hp: enemy ? 2 : 4, baseHP: 4, mechanics: enemy ? deathrattle : [] };
    const event = { id: 1, from: "player", action: { type: "ATTACK", uid: 1, targetuid: 2 } };
    previous.yourTurn = current.yourTurn = true;
    previous.latestActions = [];
    current.latestActions = [event];
    previous.board = [attacker];
    previous.opponent.board = [defender];
    current.board = enemy ? [{ ...attacker, hp: 2 }] : [];
    current.opponent.board = enemy ? [] : [{ ...defender, hp: 2 }];
    return { event, previous, current, dying: enemy ? defender : attacker };
}

test("Deathrattle draw goes to the owner of the minion killed in combat", () => {
    const { AbilityInterpreter } = loadClient();
    for (const enemy of [false, true]) {
        const { event, previous, current } = deathrattleStates({ enemy });
        const draw = AbilityInterpreter.deathrattleDraws(event, previous, current);
        assert.equal(draw.side, enemy ? "enemy" : "friendly");
        assert.deepEqual(Array.from(draw.keys), enemy ? [2] : ["11"]);
    }
});

test("Deathrattle draw skips a shielded source, other Deathrattles and ambiguous hands", () => {
    const { AbilityInterpreter } = loadClient();
    for (const change of [
        ({ dying }) => { dying.mechanics.push("Divine Shield"); },
        ({ previous, current }) => {
            previous.opponent.board[0].hp = 2;
            previous.opponent.board[0].mechanics = ["Deathrattle: Draw 1 card"];
            current.opponent.board = [];
        },
        ({ current }) => { current.hand.shift(); },
        ({ previous, current }) => { current.remainingCardsCount = previous.remainingCardsCount; },
        ({ current }) => { current.latestActions.push({ id: 2, action: { type: "END_TURN" } }); }
    ]) {
        const fixture = deathrattleStates();
        change(fixture);
        const { event, previous, current } = fixture;
        assert.equal(AbilityInterpreter.deathrattleDraws(event, previous, current), null);
    }
});

for (const enemy of [false, true]) {
    test(`the ${enemy ? "opponent's" : "player's"} Deathrattle draw launches after removal`, async () => {
        const { GameState, GameEvents, GameAnimations, displayEnemyCards, displayFriendlyHand,
            board, elements, finish, finishSource, makeElement, errors } = loadClient({ realCombat: true });
        const { previous, current, dying } = deathrattleStates({ enemy });
        for (const [side, cards] of [["friendly", previous.board], ["enemy", previous.opponent.board]]) {
            for (const card of cards) {
                const minion = makeElement(String(card.uid));
                minion.className = "card minion";
                elements.set(minion.id, minion);
                elements.get(`${side}-board`).appendChild(minion);
            }
        }
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(GameAnimations.prepareTurnDraws);
        GameState.subscribe(state => {
            displayFriendlyHand(state.hand);
            displayEnemyCards(state.opponent.handSize);
        });
        GameState.update(previous);
        GameState.update(current);

        const dyingElement = elements.get(String(dying.uid));
        const slot = enemy ? elements.get("enemy-cards").children[2] : elements.get("11");
        assert.equal(dyingElement.isConnected, true);
        assert.equal(dyingElement.classList.contains("animation-pending-removal"), true);
        assert.equal(slot.classList.contains("card-draw-pending"), true);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(board.children.some(element => element.className === "draw-flight"), false);

        finishSource();
        await new Promise(resolve => setImmediate(() => setImmediate(resolve)));
        assert.equal(dyingElement.isConnected, false);
        const flight = board.children.find(element => element.className === "draw-flight");
        assert.equal(flight?.children[0].children.length, enemy ? 1 : 2);
        finish();
        await GameAnimations.waitUntilIdle();
        assert.equal(slot.classList.contains("card-draw-pending"), false);
        assert.deepEqual(errors, []);
    });
}

for (const [enemy, rejected] of [[false, false], [true, false], [false, true]]) {
    test(rejected ? "failed flights still reveal the real cards" :
        `${enemy ? "enemy" : "friendly"} draws launch at the deck counter and land in the hand`, async () => {
        const client = loadClient({ rejected });
        const { GameState, GameAnimations, displayEnemyCards, displayFriendlyHand,
            board, elements, finish, animations, timeouts, errors } = client;
        const { previous, current } = states({ enemy, count: 2 });
        GameState.subscribe(GameAnimations.prepareTurnDraws);
        GameState.subscribe(state => {
            displayFriendlyHand(state.hand);
            displayEnemyCards(state.opponent.handSize);
        });
        GameState.update(previous);
        const initialEnemyBack = elements.get("enemy-cards").children[0];
        assert.equal(animations.length, 0);
        GameState.update(current);

        const slots = enemy ? elements.get("enemy-cards").children.slice(2) : [elements.get("11"), elements.get("12")];
        assert.equal(elements.get("enemy-cards").children[0], initialEnemyBack);
        assert.equal(slots.every(slot => slot.classList.contains("card-draw-pending")), true);
        await new Promise(resolve => setImmediate(() => setImmediate(resolve)));
        assert.equal(board.children.length, 2);
        assert.equal(timeouts.includes(120), true);
        for (const flight of board.children) {
            const [card] = flight.children;
            assert.equal(flight.style.left, "702px");
            assert.equal(flight.style.top, enemy ? "106px" : "266px");
            assert.equal(card.children[0].className, "cardback draw-flight-face");
            assert.equal(card.children.length, enemy ? 1 : 2);
            if (!enemy) {
                assert.equal(card.children[1].classList.contains("draw-flight-front"), true);
                assert.equal(card.children[1].id, "");
                assert.equal(card.children[1].classList.contains("card-draw-pending"), false);
            }
        }
        assert.equal(animations.filter(({ element }) => element.className === "draw-flight-card").length, enemy ? 0 : 2);
        finish();
        await GameAnimations.waitUntilIdle();
        assert.equal(board.children.length, 0);
        assert.equal(slots.some(slot => slot.classList.contains("card-draw-pending")), false);
        assert.equal(errors.length, rejected ? 1 : 0);
    });
}
