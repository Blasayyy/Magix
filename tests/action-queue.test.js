const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadClient() {
    let now = 0;
    let snapshot = { yourTurn: true, hp: 30, opponent: { hp: 30 } };
    let finishPlay;
    const playResponse = new Promise(resolve => { finishPlay = resolve; });
    const updated = [];
    const requests = [];
    const context = vm.createContext({
        performance: { now: () => now },
        setTimeout(callback, delay) { now += delay; return setImmediate(callback); },
        GameState: {
            getCurrent: () => snapshot,
            isValid: result => result && typeof result === "object",
            update(result) { snapshot = result; updated.push(result); }
        },
        FormData: class extends Map { append(key, value) { this.set(key, value); } },
        async fetch(_url, { body }) {
            const type = body.get("type");
            requests.push({ type, now, mana: snapshot.mp });
            return { ok: true, json: () => type === "PLAY" ? playResponse : { ...snapshot, heroPowerAlreadyUsed: true } };
        }
    });
    const source = fs.readFileSync(path.join(__dirname, "..", "javascript", "api.js"), "utf8");
    const api = vm.runInContext(source + "\nGameAPI", context);
    return { api, requests, updated, finishPlay: change => finishPlay({ ...snapshot, ...change }) };
}

test("a Hero Power pressed during a mana-grant request is sent once after the snapshot and cooldown", async () => {
    const { api, requests, updated, finishPlay } = loadClient();
    const play = api.sendAction("PLAY", { uid: 4 });
    const first = api.sendAction("HERO_POWER");
    const duplicate = api.sendAction("HERO_POWER");
    assert.deepEqual(requests.map(request => request.type), ["PLAY"]);
    assert.equal(await api.sendAction("ATTACK"), "TOO_MANY_ACTIONS");
    finishPlay({ mp: 2 });
    await Promise.all([play, first, duplicate]);
    assert.deepEqual(requests.map(request => [request.type, request.now, request.mana]), [
        ["PLAY", 0, undefined], ["HERO_POWER", 300, 2]
    ]);
    assert.equal(updated.at(-1).heroPowerAlreadyUsed, true);
});

test("a queued Hero Power is dropped if the player's turn ends before dispatch", async () => {
    const { api, requests, finishPlay } = loadClient();
    const play = api.sendAction("PLAY");
    const power = api.sendAction("HERO_POWER");
    finishPlay({ yourTurn: false });
    await play;
    assert.equal(await power, null);
    assert.deepEqual(requests.map(request => request.type), ["PLAY"]);
});
