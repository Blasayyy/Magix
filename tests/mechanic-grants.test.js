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

function loadClient({ failTransfer = false, failSilence = false } = {}) {
    const elements = new Map();
    const events = [];
    const visualStyles = [];
    const errors = [];
    let finishTransfer;
    const transfer = new Promise(resolve => { finishTransfer = resolve; });
    let finishSummon;
    const summon = new Promise(resolve => { finishSummon = resolve; });
    function createElement() {
        const classes = new Set();
        return {
            children: [],
            appendChild(child) { this.children.push(child); },
            replaceChildren() { this.children = []; },
            classList: {
                contains: name => classes.has(name),
                toggle(name, value) {
                    if (value) classes.add(name);
                    else classes.delete(name);
                }
            }
        };
    }
    function addMinion(uid) {
        const classes = new Set(["minion"]);
        const overlays = new Map([[".card-desc", createElement()]]);
        const node = {
            id: String(uid), isConnected: true,
            style: {},
            classList: {
                contains: name => classes.has(name),
                toggle(name, value) {
                    if (value) classes.add(name);
                    else classes.delete(name);
                }
            },
            appendChild(child) {
                overlays.set(`.${child.className}`, child);
                events.push([child.className, node.id]);
                child.remove = () => overlays.delete(`.${child.className}`);
            },
            querySelector: selector => overlays.get(selector) ?? null,
            animate: () => ({ finished: summon })
        };
        elements.set(String(uid), node);
        return node;
    }
    const context = vm.createContext({
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        enemyHasTaunt: true,
        document: {
            getElementById: uid => elements.get(String(uid)),
            createElement
        },
        CardPreview: { update() {} },
        AnimationCombat: { create: () => ({}) },
        AnimationEffects: {
            playSummonEffects: element => events.push(["summon", element.id]),
            playBuffPulse(element, variant) {
                events.push(["pulse", element.id]);
                if (variant) visualStyles.push(variant);
            },
            async playBuffTransfer(source, target, particles) {
                events.push(["transfer", source.id, target.id]);
                if (particles) visualStyles.push(particles);
                await transfer;
                if (failTransfer) throw new Error("transfer failed");
            },
            playSilenceBurst(element) {
                if (failSilence) throw new Error("silence failed");
                if (element?.isConnected) events.push(["silence burst", element.id]);
            }
        }
    });

    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js", "board.js", "card-art.js",
        "animations/overrides.js", "animations/queue.js", "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }

    const modules = vm.runInContext(
        "({ GameState, GameEvents, GameAnimations, AnimationOverrides, BoardRenderer, CardArt, AbilityInterpreter })", context
    );
    return { ...modules, context, elements, events, visualStyles, errors, addMinion, finishTransfer, finishSummon };
}

test("the interpreter identifies a random shield grant on either player's board", () => {
    const { AbilityInterpreter } = loadClient();
    for (const options of [{}, { enemy: true, text: "Battlecry: Give Divine Shield to a random friendly minion." }]) {
        const { event, played, previous, current } = fixture(options);
        const plan = AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current);
        assert.equal(plan.mechanic, shield);
        assert.deepEqual(Array.from(plan.targets, ({ card }) => card.uid), [2]);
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
        const plan = AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current);
        assert.deepEqual(Array.from(plan?.targets ?? [], ({ card }) => card.uid), expected);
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

test("leftmost Taunt and state-only Stealth are attributed to the observed minion", () => {
    const { AbilityInterpreter } = loadClient();
    for (const [enemy, mechanic, text] of [
        [false, "Taunt", "Battlecry: The minion on the far left gains Taunt"],
        [true, "Stealth", "Battlecry: Your left-most minion receives Stealth."]
    ]) {
        const { event, played, previous, current } = fixture({ enemy, text });
        const board = enemy ? current.opponent.board : current.board;
        board[1].mechanics = mechanic === "Taunt" ? [mechanic] : [];
        if (mechanic === "Stealth") board[1].state = "STEALTH";
        const plan = AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current);
        assert.equal(plan.mechanic, mechanic);
        assert.deepEqual(Array.from(plan.targets, ({ card }) => card.uid), [2]);

        [board[1], board[2]] = [board[2], board[1]];
        const oldBoard = enemy ? previous.opponent.board : previous.board;
        [oldBoard[0], oldBoard[1]] = [oldBoard[1], oldBoard[0]];
        assert.equal(AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current), null);
    }
});

for (const mechanic of ["Taunt", "Stealth"]) {
    test(`${mechanic} changes its board visual at impact`, async () => {
        const client = loadClient();
        const { GameState, GameEvents, GameAnimations, BoardRenderer, CardArt, addMinion,
            finishSummon, finishTransfer, events, visualStyles, errors } = client;
        const { previous, current } = fixture({ text: `Battlecry: Your leftmost minion gains ${mechanic}` });
        current.board[1].mechanics = [mechanic];
        const target = addMinion(2);
        const visible = () => target.classList.contains(`has-${mechanic.toLowerCase()}`);
        let atRender;
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(snapshot => {
            if (snapshot !== current) return;
            BoardRenderer.updateBoardCard(target, current.board[1], true);
            CardArt.updateMinionFrame(target, current.board[1]);
            atRender = visible();
            GameAnimations.playSummon(addMinion(1));
        });
        GameState.update(previous);
        GameState.update(current);
        finishSummon();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(atRender, false);
        assert.equal(visible(), false);
        assert.deepEqual(events.slice(-2), [["pulse", "1"], ["transfer", "1", "2"]]);
        finishTransfer();
        await GameAnimations.waitUntilIdle();
        assert.equal(visible(), true);
        const style = mechanic.toLowerCase();
        assert.deepEqual(visualStyles, [style, `buff-particle buff-particle--${style}`, style]);
        if (mechanic === "Taunt") assert.match(target.style.backgroundImage, /taunt\.webp/);
        else assert.equal(target.querySelector(".stealth-effect")?.className, "stealth-effect");
        assert.deepEqual(errors, []);
    });
}

test("targeting uses real Taunt and Stealth even while their visual grant is held", () => {
    const { GameState, BoardRenderer, CardArt, AnimationOverrides, addMinion } = loadClient();
    const taunt = minion(2, ["Taunt"]);
    const concealed = { ...minion(3, ["Taunt"]), state: "STEALTH" };
    GameState.update({ stateCounter: 1, hand: [], board: [], opponent: { board: [taunt, concealed] }, yourTurn: true });
    AnimationOverrides.holdMechanic(taunt.uid, "Taunt", false);
    AnimationOverrides.holdMechanic(concealed.uid, "Stealth", false);
    const visibleTarget = addMinion(taunt.uid);
    const blockedTarget = addMinion(concealed.uid);
    BoardRenderer.updateBoardCard(visibleTarget, taunt, false);
    BoardRenderer.updateBoardCard(blockedTarget, concealed, false);
    CardArt.updateMinionFrame(visibleTarget, taunt);
    assert.equal(visibleTarget.classList.contains("is-targetable"), true);
    assert.equal(visibleTarget.classList.contains("has-taunt"), false);
    assert.equal(blockedTarget.classList.contains("is-targetable"), false);
    assert.equal(blockedTarget.classList.contains("has-stealth"), false);
});

test("a grant to an already-shielded minion adds a blue stack and counts only the standalone shield text", async () => {
    const { GameState, GameEvents, GameAnimations, BoardRenderer, addMinion,
        finishTransfer, errors } = loadClient();
    const { previous, current } = fixture();
    const otherAbility = "Battlecry: Give Divine Shield to your minions";
    previous.board[0].mechanics = [shield, otherAbility];
    current.board[1].mechanics = [shield, otherAbility, shield];
    const target = addMinion(2);
    addMinion(1);
    const description = () => target.querySelector(".card-desc").children.map(child => child.textContent);
    const stacked = () => target.querySelector(".divine-shield")?.classList.contains("is-stacked");
    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(snapshot => {
        if (snapshot !== current) return;
        BoardRenderer.updateShield(target, current.board[1]);
        atRender = [description(), stacked()];
    });
    GameState.update(previous);
    GameState.update(current);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(atRender, [[shield, otherAbility], false]);
    finishTransfer();
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(description(), ["Divine Shield ×2", otherAbility]);
    assert.equal(stacked(), true);

    BoardRenderer.updateShield(target, { ...current.board[1], mechanics: [shield, otherAbility] });
    assert.deepEqual(description(), [shield, otherAbility]);
    assert.equal(stacked(), false);
    BoardRenderer.updateShield(target, { ...current.board[1], mechanics: [otherAbility] });
    assert.deepEqual(description(), [otherAbility]);
    assert.equal(target.querySelector(".divine-shield"), null);
    assert.deepEqual(errors, []);
});

test("an open hover preview follows the live shield count while retaining original ability text", async () => {
    const { context, addMinion, BoardRenderer } = loadClient();
    const target = addMinion(2);
    const handlers = new Map();
    const rect = () => ({ left: 0, right: 10, top: 0, width: 10, height: 10 });
    target.addEventListener = (name, handler) => handlers.set(name, handler);
    target.getBoundingClientRect = rect;
    const preview = addMinion("preview");
    preview.classList.add = () => {};
    preview.getBoundingClientRect = rect;
    preview.remove = () => {};
    context.window = { addEventListener() {} };
    context.clearTimeout = clearImmediate;
    context.CardRenderer = { create: () => preview };
    context.CardDefinitions = { get: () => ({ mechanics: ["Taunt", shield] }) };
    context.document.querySelector = () => ({ getBoundingClientRect: rect, appendChild() {} });
    const filename = path.join(__dirname, "..", "javascript", "card-preview.js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    const cardPreview = vm.runInContext("CardPreview", context);
    let card = minion(2, ["Taunt", "Divine Shield x2"]);
    const labels = () => preview.querySelector(".card-desc").children.map(child => child.textContent);
    cardPreview.attach(target, () => card);
    handlers.get("mouseenter")();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(labels(), ["Taunt", "Divine Shield ×2"]);

    card = { ...card, mechanics: [shield] };
    BoardRenderer.updateShield(target, card);
    assert.deepEqual(labels(), ["Taunt", shield]);
    card = { ...card, mechanics: [] };
    BoardRenderer.updateShield(target, card);
    assert.deepEqual(labels(), ["Taunt"]);
    BoardRenderer.markSilenced(target, card);
    cardPreview.update();
    assert.deepEqual(labels(), ["Silenced"]);
});

function silenceFixture(text = "Battlecry: Silence ALL minions.") {
    const { event, played, previous, current } = fixture({ text });
    const ward = { ...minion(2, ["Taunt", shield, "Deathrattle: Draw a card"]), atk: 4 };
    const hidden = { ...minion(4), state: "STEALTH" };
    const untouched = minion(3);
    previous.board = [ward, untouched];
    previous.opponent.board = [hidden];
    current.board = [played, { ...ward, atk: 2, mechanics: ["Silenced"] }, untouched];
    current.opponent.board = [{ ...hidden, state: "SLEEP" }];
    return { event, previous, current };
}

test("silence checks the observed losses on both sides, including state-only Stealth", () => {
    const { AbilityInterpreter } = loadClient();
    const { event, previous, current } = silenceFixture();
    const interpret = () => AbilityInterpreter.silenceBattlecry(event, previous, current);
    assert.deepEqual(Array.from(interpret().targets, ({ after }) => after.uid), [2, 4]);

    previous.hand[0].mechanics = ["Battlecry: Silence all enemy minions"];
    assert.deepEqual(Array.from(interpret().targets, ({ after }) => after.uid), [4]);

    current.latestActions.push({ id: 2, action: { type: "ATTACK" } });
    assert.equal(interpret(), null);
});

for (const failSilence of [false, true]) {
    test(failSilence ? "a failed silence burst still releases the held visuals and stats" :
        "silence holds visuals until the burst and then leaves a persistent mark", async () => {
        const { GameState, GameEvents, GameAnimations, AnimationOverrides, BoardRenderer, CardArt, addMinion,
            finishSummon, events, errors } = loadClient({ failSilence });
        const { previous, current } = silenceFixture();
        const ward = addMinion(2);
        const hidden = addMinion(4);
        const untouched = addMinion(3);
        let atRender;
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(snapshot => {
            if (snapshot !== current) return;
            BoardRenderer.updateBoardCard(ward, snapshot.board[1], true);
            BoardRenderer.updateBoardCard(hidden, snapshot.opponent.board[0], false);
            CardArt.updateMinionFrame(ward, snapshot.board[1]);
            atRender = [
                ward.classList.contains("has-taunt"), ward.classList.contains("has-divine-shield"),
                ward.classList.contains("has-deathrattle"), hidden.classList.contains("has-stealth"),
                ward.classList.contains("is-silenced"),
                AnimationOverrides.getDisplayedAttack(2, 2)
            ];
            GameAnimations.playSummon(addMinion(1));
        });
        GameState.update(previous);
        GameState.update(current);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(atRender, [true, true, true, true, false, 4]);
        assert.equal(events.some(([type]) => type === "silence burst"), false);

        finishSummon();
        await GameAnimations.waitUntilIdle();
        assert.deepEqual(events.filter(([type]) => type === "silence burst"),
            failSilence ? [] : [["silence burst", "2"], ["silence burst", "4"]]);
        for (const mechanic of ["has-divine-shield", "has-deathrattle", "has-taunt"]) {
            assert.equal(ward.classList.contains(mechanic), false);
        }
        assert.equal(hidden.querySelector(".stealth-effect"), null);
        assert.equal(ward.querySelector(".silenced-mark")?.title, "Silenced");
        assert.equal(hidden.classList.contains("is-silenced"), true);
        assert.equal(untouched.classList.contains("is-silenced"), false);
        assert.equal(AnimationOverrides.getDisplayedAttack(2, 2), 2);
        assert.equal(errors.length, failSilence ? 1 : 0);

        BoardRenderer.updateBoardCard(hidden, current.opponent.board[0], false);
        assert.equal(hidden.classList.contains("is-silenced"), true);
        BoardRenderer.updateBoardCard(hidden, { ...current.opponent.board[0], id: 55 }, false);
        assert.equal(hidden.querySelector(".silenced-mark"), null);
    });
}
