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

function loadClient({ failTransfer = false, failSilence = false, failPull = false, signature } = {}) {
    const elements = new Map();
    const events = [];
    const visualStyles = [];
    const errors = [];
    let finishTransfer;
    const transfer = new Promise(resolve => { finishTransfer = resolve; });
    let finishSummon;
    const summon = new Promise(resolve => { finishSummon = resolve; });
    let finishPull;
    const pullFinished = new Promise(resolve => { finishPull = resolve; });
    function createElement() {
        const classes = new Set();
        return {
            children: [],
            get className() { return [...classes].join(" "); },
            set className(value) {
                classes.clear();
                value.split(/\s+/).forEach(name => classes.add(name));
            },
            remove() {
                const row = this.parentElement;
                row.children = row.children.filter(child => child !== this);
                this.parentElement = null;
            },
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
                add: name => classes.add(name),
                remove: name => classes.delete(name),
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
        console: { log() {}, warn: (...args) => errors.push(args), error: (...args) => errors.push(args) },
        setTimeout: setImmediate,
        enemyHasTaunt: true,
        document: {
            getElementById: uid => elements.get(String(uid)),
            createElement
        },
        CardPreview: { update() {} },
        AnimationCombat: { create: () => ({}) },
        SignatureCards: { get: card => card?.id === 97 ? signature : null, updatePortrait() {} },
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
            },
            createMinionPullProxy(element) {
                events.push(["pull origin", element.id]);
                return {
                    id: "proxy",
                    isConnected: true,
                    style: {},
                    remove() { events.push(["proxy removed"]); }
                };
            },
            async playMinionPull(_proxy, destination) {
                events.push(["pulled", destination.id, destination.parentElement.id]);
                await pullFinished;
                if (failPull) throw new Error("pull failed");
            },
            async playMinionTransform(_proxy, destination) {
                events.push(["transformed", destination.id]);
                await pullFinished;
            }
        }
    });

    for (const script of [
        "state.js", "events.js", "state-diff.js", "ability-interpreter.js", "board.js", "card-art.js", "card-definitions.js",
        "animations/overrides.js", "animations/queue.js", "animations.js"
    ]) {
        const filename = path.join(__dirname, "..", "javascript", script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    }

    const modules = vm.runInContext(
        "({ GameState, GameEvents, GameAnimations, AnimationOverrides, BoardRenderer, CardArt, CardDefinitions, AbilityInterpreter, StateDiff })", context
    );
    return { ...modules, context, elements, events, visualStyles, errors, addMinion, finishTransfer, finishSummon, finishPull };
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

function confusionFixture({ enemy = false, boardStatus = "CONFUSED", batch = false } = {}) {
    const text = "Battlecry: Confuse a random enemy minion.";
    const { event, played, previous, current } = fixture({ enemy, text, batch });
    const opposition = enemy ? current.board : current.opponent.board;
    opposition[0] = boardStatus === "CONFUSED"
        ? { ...opposition[0], state: boardStatus }
        : { ...opposition[0], mechanics: [...opposition[0].mechanics, boardStatus] };
    return { event, played, previous, current };
}

test("Confusion requires one observed status gain on the opposing board", () => {
    const { StateDiff, AbilityInterpreter } = loadClient();
    for (const options of [{}, { enemy: true, boardStatus: "Confusion" }]) {
        const { event, played, previous, current } = confusionFixture(options);
        const plan = AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current);
        assert.equal(plan.mechanic, "Confusion");
        assert.deepEqual(Array.from(plan.targets, ({ card }) => card.uid), [4]);
        assert.equal(StateDiff.compare(previous, current).modified.some(({ changes }) => changes.confusion?.after), true);
    }

    for (const options of [{ boardStatus: "Taunt" }, { batch: true }]) {
        const { event, played, previous, current } = confusionFixture(options);
        assert.equal(AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current), null);
    }
    const { event, played, previous, current } = confusionFixture();
    const other = minion(5);
    previous.opponent.board.push(other);
    current.opponent.board.push({ ...other, mechanics: ["Confused"] });
    assert.equal(AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current), null);
});

test("Confusion stars and text appear at impact and clear with the status", async () => {
    const { GameState, GameEvents, GameAnimations, BoardRenderer, addMinion,
        finishSummon, finishTransfer, events, visualStyles, errors } = loadClient();
    const { previous, current } = confusionFixture();
    const target = addMinion(4);
    const marker = () => target.querySelector(".confusion-mark");
    const labels = () => target.querySelector(".card-desc").children.map(child => child.textContent);
    let atRender;
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        BoardRenderer.updateStats(target, current.opponent.board[0]);
        BoardRenderer.updateBoardCard(target, current.opponent.board[0], false);
        atRender = [marker(), labels()];
        GameAnimations.playSummon(addMinion(1));
    });
    GameState.update(previous);
    GameState.update(current);
    finishSummon();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(atRender, [null, []]);
    assert.equal(marker(), null);
    assert.deepEqual(events.slice(-2), [["pulse", "1"], ["transfer", "1", "4"]]);
    finishTransfer();
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(visualStyles, ["confusion", "buff-particle buff-particle--confusion", "confusion"]);
    assert.equal(marker()?.title, "Confused");
    assert.deepEqual(labels(), ["Confused"]);
    BoardRenderer.updateBoardCard(target, previous.opponent.board[0], false);
    assert.equal(marker(), null);
    assert.deepEqual(labels(), []);
    assert.deepEqual(errors, []);
});

test("Louis's Hotbox reveals the authoritative Confusion marker at impact without generic playback", async () => {
    const order = [];
    let marker;
    const { GameState, GameEvents, GameAnimations, BoardRenderer, addMinion, events, errors } = loadClient({
        signature: {
            entrance(source, reveal) {
                assert.equal(source.classList.contains("signature-arrival-pending"), true);
                order.push("entrance");
                reveal();
            },
            confusion(_source, target, impact) {
                assert.equal(target.id, "4");
                assert.equal(marker(), null);
                impact();
                assert.equal(marker()?.title, "Confused");
                order.push("hotbox");
            }
        }
    });
    const { played, previous, current } = confusionFixture();
    played.id = 97;
    played.mechanics = ["Battlecry : Confuse a random enemy minion"];
    const target = addMinion(4);
    marker = () => target.querySelector(".confusion-mark");
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        BoardRenderer.updateBoardCard(target, current.opponent.board[0], false);
        assert.equal(marker(), null);
        GameAnimations.playSummon(addMinion(1));
    });
    GameState.update(previous);
    GameState.update(current);
    await GameAnimations.waitUntilIdle();
    assert.deepEqual(order, ["entrance", "hotbox"]);
    assert.deepEqual(events, [["confusion-mark", "4"]]);
    assert.deepEqual(errors, []);
});

test("Louis still enters when Confusion has no identifiable target", async () => {
    for (const condition of ["empty", "already", "batch"]) {
        let entrances = 0;
        let hotboxes = 0;
        const { GameState, GameEvents, GameAnimations, addMinion, events, errors } = loadClient({
            signature: {
                entrance(_source, reveal) { reveal(); entrances++; },
                confusion() { hotboxes++; }
            }
        });
        const { played, previous, current } = confusionFixture({ batch: condition === "batch" });
        played.id = 97;
        if (condition === "empty") {
            previous.opponent.board = [];
            current.opponent.board = [];
        } else if (condition === "already") {
            previous.opponent.board[0] = { ...previous.opponent.board[0], state: "CONFUSED" };
        }
        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(state => {
            if (state === current) GameAnimations.playSummon(addMinion(1));
        });
        GameState.update(previous);
        GameState.update(current);
        await GameAnimations.waitUntilIdle();
        assert.deepEqual([entrances, hotboxes], [1, 0], condition);
        assert.deepEqual(events, []);
        assert.deepEqual(errors, []);
    }
});

test("a Hotbox failure before impact falls back and releases the Confusion hold", async () => {
    const { GameState, GameEvents, GameAnimations, BoardRenderer, addMinion, finishTransfer, events, errors } = loadClient({
        signature: {
            entrance(_source, reveal) { reveal(); },
            confusion() { throw new Error("optional smoke failed"); }
        }
    });
    const { played, previous, current } = confusionFixture();
    played.id = 97;
    const target = addMinion(4);
    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        BoardRenderer.updateBoardCard(target, current.opponent.board[0], false);
        GameAnimations.playSummon(addMinion(1));
    });
    GameState.update(previous);
    GameState.update(current);
    finishTransfer();
    await GameAnimations.waitUntilIdle();
    assert.equal(events.filter(([type]) => type === "transfer").length, 1);
    assert.equal(target.querySelector(".confusion-mark")?.title, "Confused");
    assert.equal(errors.length, 1);
});

function movedConfusion({ enemy = false } = {}) {
    const { event, played, previous, current } = confusionFixture({ enemy });
    const destination = enemy ? current.opponent.board : current.board;
    const opposition = enemy ? current.board : current.opponent.board;
    const moved = opposition.shift();
    destination.push(moved);
    return { event, played, previous, current, moved };
}

test("Confusion identifies the opposing minion when the same UID crosses boards", () => {
    const { AbilityInterpreter } = loadClient();
    for (const enemy of [false, true]) {
        const { event, played, previous, current } = movedConfusion({ enemy });
        const plan = AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current);
        assert.equal(plan.targets[0].card.uid, 4);
        assert.equal(plan.targets[0].destinationBoardID, enemy ? "enemy-board" : "friendly-board");
    }
    const { event, played, previous, current, moved } = movedConfusion();
    moved.id = 99;
    assert.equal(AbilityInterpreter.mechanicGrantBattlecry(event, played, previous, current), null);
});

for (const [failPull, control] of [[false, false], [true, false], [false, true]]) {
    test(control ? "a control Battlecry reuses the pull without adding Confusion" :
        failPull ? "a failed pull still reveals the minion on its new board" :
        "Confusion pulls the minion into its new slot after the star transfer", async () => {
        const { GameState, GameEvents, GameAnimations, BoardRenderer, addMinion, elements, events,
            finishSummon, finishTransfer, finishPull, errors } = loadClient({ failPull });
        const { previous, current, played, moved } = movedConfusion();
        if (control) {
            played.mechanics = ["Battlecry: Take control of a random enemy minion"];
            moved.state = "SLEEP";
        }
        const survivor = { ...moved, uid: 5, state: "SLEEP", mechanics: [] };
        previous.opponent.board.push(survivor);
        current.opponent.board.push(survivor);

        function row(id) {
            return {
                id, children: [],
                insertBefore(element, next) {
                    this.children = this.children.filter(child => child !== element);
                    const index = next ? this.children.indexOf(next) : this.children.length;
                    this.children.splice(index, 0, element);
                    element.parentElement = this;
                }
            };
        }
        const friendly = row("friendly-board");
        const enemy = row("enemy-board");

        function render(state) {
            for (const [board, cards, ownSide] of [[friendly, state.board, true], [enemy, state.opponent.board, false]]) {
                BoardRenderer.reconcile(board, cards, card => {
                    const node = addMinion(card.uid);
                    node.getBoundingClientRect = () => ({
                        left: board.children.indexOf(node) * 100 - board.children.length * 50,
                        top: 0
                    });
                    node.remove = () => {
                        node.parentElement.children = node.parentElement.children.filter(child => child !== node);
                        node.isConnected = false;
                        if (elements.get(node.id) === node) elements.delete(node.id);
                    };
                    return node;
                }, (node, card) => BoardRenderer.updateBoardCard(node, card, ownSide));
            }
        }

        GameEvents.subscribe(GameAnimations.process);
        GameState.subscribe(GameEvents.process);
        GameState.subscribe(render);
        GameState.update(previous);
        const oldNode = elements.get("4");
        const survivorNode = elements.get("5");
        const originalLeft = survivorNode.getBoundingClientRect().left;
        const reposition = [];
        survivorNode.animate = frames => reposition.push(frames);
        GameState.update(current);
        const destination = elements.get("4");
        assert.equal(oldNode.isConnected, false);
        assert.equal(destination.parentElement.id, "friendly-board");
        assert.equal(destination.classList.contains("control-transfer-pending"), true);
        assert.equal(GameAnimations.isControlTransferPending(4), true);
        assert.equal(events.some(([type, uid]) => type === "summon" && uid === "4"), false);
        const slot = enemy.children[0];
        assert.equal(slot.classList.contains("control-transfer-slot"), true);
        assert.equal(survivorNode.getBoundingClientRect().left, originalLeft);
        render(current);
        assert.equal(enemy.children[0], slot);

        finishSummon();
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(events.slice(-2), [["pulse", "1"], ["transfer", "1", "proxy"]]);
        finishTransfer();
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(events.at(-1), ["pulled", "4", "friendly-board"]);
        assert.equal(destination.classList.contains("control-transfer-pending"), true);
        assert.equal(enemy.children[0], slot);
        assert.equal(reposition.length, 0);

        finishPull();
        await GameAnimations.waitUntilIdle();
        assert.equal(GameAnimations.isControlTransferPending(4), false);
        assert.equal(destination.classList.contains("control-transfer-pending"), false);
        assert.deepEqual(enemy.children, [survivorNode]);
        assert.equal(reposition[0][0].translate, "50px 0px");
        assert.equal(destination.querySelector(".confusion-mark")?.title, control ? undefined : "Confused");
        assert.equal(events.some(([type]) => type === "proxy removed"), true);
        assert.equal(errors.length, failPull ? 1 : 0);
    });
}

test("a transform pairs changed UIDs only when a unique replacement matches the cost", () => {
    const { AbilityInterpreter } = loadClient();
    const { event, played, previous, current } = fixture({
        text: "Battlecry: Transform all minions into minions costing 1 less"
    });
    previous.board[0].cost = 4;
    current.board[1] = { ...current.board[1], id: 55, cost: 3 };
    let plan = AbilityInterpreter.battlecryTransforms(event, played, previous, current);
    assert.deepEqual(Array.from(plan, ({ before, after }) => [before.uid, after.uid]), [[2, 2]]);
    current.board[1].uid = 9;
    plan = AbilityInterpreter.battlecryTransforms(event, played, previous, current);
    assert.deepEqual(Array.from(plan, ({ before, after }) => [before.uid, after.uid]), [[2, 9]]);
    current.board[1].cost = 2;
    assert.equal(AbilityInterpreter.battlecryTransforms(event, played, previous, current).length, 0);
});

test("a transform Deathrattle separates the combat hit from the replacement", () => {
    const { AbilityInterpreter } = loadClient();
    const attacker = { ...minion(1, ["Deathrattle: Transform all minions into one costing 1 less"]), atk: 2 };
    const defender = { ...minion(2), atk: 2, hp: 5, cost: 4 };
    const bystander = { ...minion(3), cost: 2 };
    const event = { id: 1, from: "player", action: { type: "ATTACK", uid: 1, targetuid: 2 } };
    const previous = {
        hand: [], board: [attacker, bystander], latestActions: [],
        opponent: { username: "opponent", board: [defender] }
    };
    const current = {
        ...previous, board: [{ ...bystander, uid: 4, id: 80, cost: 1 }], latestActions: [event],
        opponent: { ...previous.opponent, board: [{ ...defender, hp: 3, id: 81, cost: 3 }] }
    };
    const plan = AbilityInterpreter.combatTransforms(event, previous, current);
    assert.equal(plan.intermediate.opponent.board[0].hp, 3);
    assert.deepEqual(Array.from(plan.targets, ({ before, after }) => [before.uid, after.uid]), [[2, 2], [3, 4]]);
});

test("a same-UID transform animates the old form before showing the new definition", async () => {
    const { GameState, GameEvents, GameAnimations, CardDefinitions, addMinion, events,
        finishSummon, finishPull, errors } = loadClient();
    const { previous, current } = fixture({ text: "Battlecry: Transform all minions into sheep" });
    const target = addMinion(2);
    previous.board[0].mechanics = ["Taunt"];
    current.board[1] = { ...current.board[1], id: 50, mechanics: [] };
    assert.deepEqual(Array.from(CardDefinitions.get(previous.board[0]).mechanics), ["Taunt"]);
    assert.deepEqual(Array.from(CardDefinitions.get(current.board[1]).mechanics), []);

    GameEvents.subscribe(GameAnimations.process);
    GameState.subscribe(GameEvents.process);
    GameState.subscribe(state => {
        if (state !== current) return;
        target.classList.toggle("control-transfer-pending", GameAnimations.isControlTransferPending(2));
        GameAnimations.playSummon(addMinion(1));
    });
    GameState.update(previous);
    GameState.update(current);
    assert.equal(target.classList.contains("control-transfer-pending"), true);
    assert.equal(events.some(([type]) => type === "transformed"), false);
    finishSummon();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(events.at(-1), ["transformed", "2"]);
    finishPull();
    await GameAnimations.waitUntilIdle();
    assert.equal(target.classList.contains("control-transfer-pending"), false);
    assert.equal(events.at(-1)[0], "proxy removed");
    assert.deepEqual(errors, []);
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
