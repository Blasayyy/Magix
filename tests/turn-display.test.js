const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function setup() {
    const animations = [];
    const count = { textContent: "" };
    const label = { textContent: "" };
    const button = { disabled: true, querySelector: () => label };
    const timer = {
        dataset: {},
        classList: new Set(),
        style: new Map(),
        querySelector: () => count
    };
    timer.classList.toggle = (name, on) => on ? timer.classList.add(name) : timer.classList.delete(name);
    timer.classList.remove = name => timer.classList.delete(name);
    timer.style.setProperty = (name, value) => timer.style.set(name, value);
    const banner = {
        hidden: true,
        animate() {
            let resolve, reject;
            const finished = new Promise((done, fail) => { resolve = done; reject = fail; });
            const animation = { finished, cancel: reject, finish: resolve };
            animations.push(animation);
            return animation;
        }
    };
    const nodes = { "#end-turn-button": button, "#time-remaining": timer, "#turn-banner": banner };
    const board = { dataset: {}, querySelector: selector => nodes[selector] };
    const context = vm.createContext({
        board,
        document: { hidden: false, addEventListener() {} },
        window: { matchMedia: () => ({ matches: false }), addEventListener() {} }
    });
    const source = fs.readFileSync(path.join(__dirname, "..", "javascript", "turn-display.js"), "utf8");
    const display = vm.runInContext(source + "\nTurnDisplay.create(board)", context);
    const render = (yourTurn, remainingTurnTime) => display.render({ yourTurn, remainingTurnTime });
    return { display, render, button, label, count, timer, board, banner, animations };
}

test("only a turn transition announces the turn and starts a measured countdown", async () => {
    const { render, button, label, count, timer, board, banner, animations } = setup();
    render(false, 19);
    assert.equal(button.disabled, true);
    assert.equal(label.textContent, "Enemy Turn");
    assert.equal(count.textContent, "19s");
    assert.equal(timer.classList.has("has-progress"), false);
    assert.equal(animations.length, 0);

    render(true, "45");
    render(true, 9);
    assert.equal(board.dataset.activeTurn, "friendly");
    assert.equal(button.disabled, false);
    assert.equal(label.textContent, "End Turn");
    assert.equal(banner.textContent, "Your Turn");
    assert.equal(animations.length, 1);
    assert.equal(timer.style.get("--turn-progress"), 9 / 45);
    assert.equal(timer.dataset.urgency, "warning");
    render(true, 5);
    assert.equal(timer.dataset.urgency, "critical");
    animations[0].finish();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(banner.hidden, true);

    render(false, 7);
    render(false, 4);
    assert.equal(banner.textContent, "Enemy Turn");
    assert.equal(timer.dataset.urgency, "normal");
    assert.equal(timer.style.get("--turn-progress"), 4 / 7);
    assert.equal(animations.length, 2);
});

test("reconnection suppresses the initial banner and match end clears the turn cues", () => {
    const { display, render, button, timer, board, banner, animations } = setup();
    render(false, 4);
    render(true, 45);
    assert.equal(banner.hidden, false);
    display.reset();
    render(false, 24);
    assert.equal(animations.length, 1);
    assert.equal(banner.hidden, true);
    assert.equal(timer.classList.has("has-progress"), false);
    display.stop();
    render(true, 40);
    assert.equal(board.dataset.activeTurn, undefined);
    assert.equal(timer.hidden, true);
    assert.equal(button.disabled, true);
});
