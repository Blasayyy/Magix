const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const shield = "Divine Shield";
const randomGrant = "Battlecry: Give a random friendly minion Divine Shield";
const minion = (uid, mechanics = []) => ({ uid, id: uid, hp: 2, baseHP: 2, mechanics });

function fixture({ enemy = false, text = randomGrant, self = false, secondTarget = false, batch = false } = {}) {
    const source = minion(1, [text]);
    const target = minion(2);
    const other = minion(3);
    const opponent = minion(4);
    const event = { id: 1, from: enemy ? "opponent" : "player", action: { type: "PLAY", uid: 1 } };
    const previous = {
        stateCounter: 1, hand: enemy ? [] : [source], latestActions: [],
        board: enemy ? [opponent] : [target, other],
        opponent: { username: "opponent", board: enemy ? [target, other] : [opponent] }
    };
    const played = self ? { ...source, mechanics: [text, shield] } : source;
    const casterBoard = [
        played,
        self ? target : { ...target, mechanics: [shield] },
        secondTarget ? { ...other, mechanics: [shield] } : other
    ];
    const current = {
        ...previous,
        stateCounter: 2, hand: [],
        latestActions: batch ? [event, { id: 2, action: { type: "END_TURN" } }] : [event],
        board: enemy ? [opponent] : casterBoard,
        opponent: { ...previous.opponent, board: enemy ? casterBoard : [opponent] }
    };
    return { event, played, previous, current };
}

function loadClient({ failTransfer = false } = {}) {
    const elements = new Map();
    const events = [];
    const errors = [];
    let finishTransfer;
    const transfer = new Promise(resolve => { finishTransfer = resolve; });
    let finishSummon;
    const summon = new Promise(resolve => { finishSummon = resolve; });
    function addMinion(uid) {
        const classes = new Set(["minion"]);
        let overlay;
        const node = {
            id: String(uid), isConnected: true,
            classList: {
                contains: name => classes.has(name),
                toggle(name, value) {
                    if (value) classes.add(name);
                    else classes.delete(name);
                }
            },
            appendChild(child) {
                overlay = child;
                events.push(["shield", node.id]);
                child.remove = () => { overlay = undefined; };
            },
            querySelector: selector => selector === ".divine-shield" ? overlay ?? null : null,
            animate: () => ({ finished: summon })
        };
        elements.set(String(uid), node);
        return node;
    }
    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        document: {
            getElementById: uid => elements.get(String(uid)),
            createElement: () => ({})
        },
        AnimationCombat: { create: () => ({}) },
        AnimationEffects: {
            playSummonEffects: element => events.push(["summon", element.id]),
            playBuffPulse: element => events.push(["pulse", element.id]),
            async playBuffTransfer(source, target) {
                events.push(["transfer", source.id, target.id]);
                await transfer;
                if (failTransfer) throw new Error("transfer failed");
            }
        }
    });

    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js", "board.js",
        "animations/overrides.js", "animations/queue.js", "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }

    const modules = vm.runInContext(
        "({ GameState, GameEvents, GameAnimations, AnimationOverrides, BoardRenderer, AbilityInterpreter })", context
    );
    return { ...modules, elements, events, errors, addMinion, finishTransfer, finishSummon };
}

test("the interpreter identifies a random shield grant on either player's board", () => {
    const { AbilityInterpreter } = loadClient();
    for (const options of [{}, { enemy: true, text: "Battlecry: Give Divine Shield to a random friendly minion." }]) {
        const { event, played, previous, current } = fixture(options);
        const targets = AbilityInterpreter.divineShieldBattlecry(event, played, previous, current);
        assert.deepEqual(Array.from(targets, card => card.uid), [2]);
    }
});

test("group grants use observed shield gains and random grants reject multiple candidates", () => {
    const { AbilityInterpreter } = loadClient();
    for (const [options, expected] of [
        [{ secondTarget: true, text: "Battlecry: Give all other friendly minions Divine Shield" }, [2, 3]],
        [{ secondTarget: true, text: "Battlecry: Give Divine Shield to your minions" }, [2, 3]],
        [{ self: true }, [1]],
        [{ self: true, enemy: true }, []],
        [{ secondTarget: true }, []],
        [{ batch: true }, []]
    ]) {
        const { event, played, previous, current } = fixture(options);
        const targets = AbilityInterpreter.divineShieldBattlecry(event, played, previous, current);
        assert.deepEqual(Array.from(targets, card => card.uid), expected);
    }
});

test("shield holds preserve a grant and a later break in presentation order", () => {
    const { AnimationOverrides } = loadClient();
    const { holdShield, releaseShield, getDisplayedShield } = AnimationOverrides;
    const grant = holdShield(2, false);
    holdShield(2);
    assert.equal(getDisplayedShield(2, false), false);
    releaseShield(grant);
    assert.equal(getDisplayedShield(2, false), true);
    releaseShield(grant);
    assert.equal(getDisplayedShield(2, false), true);
    releaseShield(2);
    assert.equal(getDisplayedShield(2, false), false);
});

for (const failTransfer of [false, true]) {
    test(failTransfer ? "a failed transfer still shows the granted shield" : "the shield appears at transfer impact", async () => {
        const client = loadClient({ failTransfer });
        const { GameState, GameEvents, GameAnimations, BoardRenderer, addMinion, finishSummon, finishTransfer, events, errors } = client;
        const { previous, current } = fixture();
        const target = addMinion(2);
        const overlay = () => target.querySelector(".divine-shield");
        let atRender;
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(snapshot => {
            if (snapshot !== current) return;
            BoardRenderer.updateShield(target, current.board[1]);
            atRender = overlay();
            GameAnimations.playSummon(addMinion(1));
        });
        GameState.update(previous);
        GameState.update(current);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(atRender, null);
        assert.deepEqual(events, [["summon", "1"]]);
        finishSummon();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(overlay(), null);
        assert.deepEqual(events.slice(-2), [["pulse", "1"], ["transfer", "1", "2"]]);
        finishTransfer();
        await GameAnimations.waitUntilIdle();
        assert.equal(overlay()?.className, "divine-shield");
        assert.equal(target.classList.contains("has-divine-shield"), true);
        assert.equal(errors.length, failTransfer ? 1 : 0);
    });
}
