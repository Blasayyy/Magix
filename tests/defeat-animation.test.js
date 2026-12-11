const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const observedAttack = {
    id: 1, from: "opponent", action: { type: "ATTACK", uid: 1, targetuid: null }
};
const finisher = { uid: 2, atk: 4, hp: 3, state: "READY" };

async function playDefeat({
    hp = 2,
    candidates = [finisher],
    latestActions = [observedAttack],
    observeAttack = true,
    ownBoard = [],
    yourTurn = false,
    result = "LAST_GAME_LOST",
    failFinisher = false,
    waitForAction
} = {}) {
    const playback = [];
    const errors = [];
    const window = { addEventListener() {}, location: {} };
    const current = {
        stateCounter: 2, hp, hand: [], board: ownBoard, yourTurn, latestActions,
        opponent: {
            username: "opponent",
            board: [{ uid: 1, atk: 3, hp: 2, state: "SLEEP" }, ...candidates]
        }
    };
    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        window,
        GameAPI: { waitForAction },
        fetch: async () => ({ ok: true, json: async () => result }),
        document: {
            getElementById: uid => uid === "friendly-hero"
                ? { isConnected: true }
                : { classList: { contains: () => true } }
        },
        AnimationEffects: {},
        AnimationCombat: {
            create: () => ({})
        },
        recordAttack: (event, next, previous) => {
            if (failFinisher && event.id == null) throw new Error("finisher failed");
            return [event.action.uid, previous.hp, next.hp];
        },
        recordDestruction: friendly => playback.push(["destruction", friendly]),
        recordPlayback: attack => playback.push(attack)
    });
    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js",
        "animations/overrides.js", "animations/queue.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    vm.runInContext(`
        AnimationCombat.create = () => ({
            prepareAttackEvent: (event, next, previous) =>
                AnimationQueue.enqueue("ATTACK", recordAttack(event, next, previous)),
            async playAttack(attack) {
                await new Promise(resolve => setTimeout(resolve, 1));
                recordPlayback(attack);
            }
        });
    `, context);
    for (const script of ["animations.js", "game-js.js"]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }
    const { GameState, GameEvents, GameAnimations, state } = vm.runInContext(
        "({ GameState, GameEvents, GameAnimations, state })", context
    );
    GameAnimations.playHeroDestruction = context.recordDestruction;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    if (observeAttack) {
        GameState.update({ ...current, hp: 5, stateCounter: 1, latestActions: [] });
    }
    GameState.update(current);

    await state();
    await state();
    assert.equal(GameState.getCurrent(), current);
    return { playback, errors, href: window.location.href };
}

test("defeat queues an omitted enemy finisher before hero destruction, once", async () => {
    const { playback, errors, href } = await playDefeat();
    assert.deepEqual(playback, [[1, 5, 2], [2, 2, 0], ["destruction", true]]);
    assert.equal(href, "endgame.php?result=lost");
    assert.deepEqual(errors, []);
});

test("defeat keeps the existing sequence when the attacker is ambiguous or blocked", async () => {
    for (const options of [
        { candidates: [finisher, { ...finisher, uid: 3 }] },
        { candidates: [{ ...finisher, state: "SLEEP" }] },
        { candidates: [{ ...finisher, mechanics: ["Cannot attack"] }] },
        { ownBoard: [{ mechanics: ["Taunt"] }] },
        { yourTurn: true },
        { latestActions: [observedAttack, { id: 2, from: "opponent", action: { type: "HERO_POWER" } }] },
        { observeAttack: false }
    ]) {
        const { playback, errors } = await playDefeat(options);
        assert.equal(playback.some(([uid]) => uid === finisher.uid), false);
        assert.deepEqual(playback.at(-1), ["destruction", true]);
        assert.deepEqual(errors, []);
    }
});

test("an observed lethal attack does not get a duplicate finisher", async () => {
    const lethal = { ...observedAttack, id: 2, action: { ...observedAttack.action, uid: 2 } };
    const { playback } = await playDefeat({ hp: 0, latestActions: [lethal] });
    assert.deepEqual(playback, [[2, 5, 0], ["destruction", true]]);
});

test("victory and failed finisher preparation both keep hero destruction", async () => {
    const victory = await playDefeat({ result: "LAST_GAME_WON" });
    assert.deepEqual(victory.playback, [[1, 5, 2], ["destruction", false]]);
    assert.equal(victory.href, "endgame.php?result=won");

    const defeat = await playDefeat({ failFinisher: true });
    assert.deepEqual(defeat.playback, [[1, 5, 2], ["destruction", true]]);
    assert.equal(defeat.errors.length, 1);
});

test("the endgame waits for a pending action to prepare its final effect", async () => {
    const order = [];
    let finishAction;
    const pending = new Promise(resolve => { finishAction = resolve; });
    const defeat = playDefeat({
        yourTurn: true, observeAttack: false, latestActions: [],
        waitForAction: () => { order.push("waiting"); return pending; }
    }).then(result => { order.push(...result.playback); });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(order, ["waiting"]);
    order.push("action prepared");
    finishAction();
    await defeat;
    assert.deepEqual(order, ["waiting", "action prepared", ["destruction", true]]);
});
