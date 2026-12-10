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

function loadClient({ rejected = false } = {}) {
    const animations = [];
    const timeouts = [];
    const errors = [];
    const elements = new Map();
    let finish;
    const finished = new Promise(resolve => { finish = resolve; });
    const board = makeElement("game-container", 0, 0, 900, 500);
    function makeElement(id, left = 0, top = 0, width = 60, height = 84) {
        const element = {
            id, className: "", style: {}, children: [], isConnected: true,
            classList: {
                contains(name) { return element.className.split(/\s+/).includes(name); },
                add(...names) {
                    element.className = [...new Set([...element.className.split(/\s+/), ...names])].join(" ").trim();
                },
                remove(name) {
                    element.className = element.className.split(/\s+/).filter(value => value !== name).join(" ");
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
            cloneNode() {
                const clone = makeElement(id, left, top, width, height);
                clone.className = element.className;
                return clone;
            },
            getBoundingClientRect: () => ({ left, top, width, height }),
            animate(frames) {
                animations.push({ element, frames });
                return { finished: finished.then(() => {
                    if (rejected) throw new Error("draw failed");
                }) };
            }
        };
        return element;
    }
    for (const [id, left, top] of [
        ["friendly-cards", 300, 420], ["enemy-cards", 300, 0],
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
        window: { addEventListener() {} },
        document: {
            createElement: () => makeElement(""),
            querySelector: () => board,
            getElementById: id => elements.get(String(id))
        },
        BoardRenderer: {
            reconcile(container, cards, _create, update) {
                for (const card of cards) {
                    const uid = String(card.uid);
                    let element = elements.get(uid);
                    if (!element) {
                        element = makeElement(uid, 260, 420);
                        element.className = "card";
                        elements.set(uid, element);
                        container.appendChild(element);
                    }
                    update(element, card);
                }
            },
            updateStats() {}
        },
        AnimationCombat: { create: () => ({}) }
    });
    for (const script of [
        "state.js", "state-diff.js", "ability-interpreter.js", "animations/overrides.js",
        "animations/queue.js", "animations/effects.js", "animations.js", "game-js.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const modules = vm.runInContext(
        "({ GameState, AbilityInterpreter, GameAnimations, displayEnemyCards, displayFriendlyHand })",
        context
    );
    return { ...modules, board, elements, finish, animations, timeouts, errors };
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
