const GameAnimations = (() => {

    const {
        enqueue,
        waitUntilIdle
    } = AnimationQueue;

    const pendingSummons = new Set();
    const pendingControlTransfers = new Set();
    const pendingCardDraws = { friendly: new Map(), enemy: new Map() };
    const activeSummons = new Map();
    const pendingSignatureArrivals = new Set();
    const preparedDeathrattles = new Set();
    let lastObservedEnemyHeroAttack = null;
    let terminalSacrificeQueued = false;
    let felPowerPlayedWithoutEvent = false;
    const heroPowerThemes = new Map([
        ["Warrior", "warrior"], ["Priest", "paladin"], ["Hunter", "hunter"],
        ["Warlock", "warlock"], ["DemonHunter", "fel"], ["Rogue", "rogue"],
        ["Paladin", "paladin"], ["Shaman", "shaman"], ["Druid", "druid"], ["Mage", "mage"]
    ]);

    const {
        holdShield,
        releaseShield,
        getDisplayedShield,
        getDisplayedHealth,
        getPendingHealth,
        holdHealth,
        releaseHealth
    } = AnimationOverrides;

    const {
        playFireball,
        playArcaneMissile,
        playShamanLightning,
        playFelBlade,
        playHealingEffect,
        playBuffPulse,
        playBuffTransfer,
        playSilenceBurst,
        createMinionPullProxy,
        createCardEffectProxy,
        playMinionPull,
        playMinionTransform,
        playCardDiscard,
        playHandCostChange,
        playCardDraw,
        playDestructionWave,
        playFelWave,
        playDisintegration,
        showDamage,
        playImpact,
        playShieldBreak,
        playFireEffect,
        playSummonEffects
    } = AnimationEffects;

    function isSummonPending(uid) {
        return pendingSummons.has(String(uid));
    }

    function prepareTurnDraws(current, previous) {
        const handUIDs = new Set(current.hand.map(card => String(card.uid)));
        for (const uid of pendingCardDraws.friendly.keys()) {
            if (!handUIDs.has(uid)) pendingCardDraws.friendly.delete(uid);
        }
        for (const index of pendingCardDraws.enemy.keys()) {
            if (index >= current.opponent.handSize) pendingCardDraws.enemy.delete(index);
        }

        queueCardDraws(AbilityInterpreter.turnDraws(previous, current));
    }

    function queueCardDraws(plan, sourceUID) {
        if (!plan) return;
        const pending = pendingCardDraws[plan.side];
        const keys = plan.keys.filter(key => !pending.has(key) || (plan.side === "enemy" && sourceUID != null));
        if (!keys.length) return;
        const returning = plan.returningUID != null;
        const returnProxy = returning ? createMinionPullProxy(document.getElementById(plan.returningUID)) : null;
        if (returning && !returnProxy) return;

        const draws = keys.map(key => ({ key }));
        for (const draw of draws) pending.set(draw.key, draw);
        enqueue("CARD_DRAW", { side: plan.side, draws, sourceUID, fromSource: plan.fromSource, returnProxy, accent: plan.accent });
    }

    function getDrawSlot(side, key) {
        if (side === "enemy") return document.getElementById("enemy-cards")?.children[key];
        const card = document.getElementById(key);
        return card?.parentElement?.id === "friendly-cards" ? card : null;
    }

    async function playQueuedDraws({ side, draws, sourceUID, fromSource, returnProxy, accent }) {
        const sourceReady = Promise.resolve().then(async () => {
            if (sourceUID != null) await activeSummons.get(String(sourceUID));
            if (fromSource) playBuffPulse(document.getElementById(sourceUID));
        });
        const pending = pendingCardDraws[side];
        const results = await Promise.allSettled(draws.map(async (draw, index) => {
            try {
                await sourceReady;
                if (index > 0) await new Promise(resolve => setTimeout(resolve, index * 120));
                if (pending.get(draw.key) !== draw) return;
                const origin = returnProxy ?? document.getElementById(fromSource ? sourceUID : `card-left-${side}`);
                const flight = playCardDraw(origin, getDrawSlot(side, draw.key), side === "friendly", Boolean(returnProxy), accent);
                returnProxy?.remove();
                await flight;
            } finally {
                if (pending.get(draw.key) === draw) {
                    pending.delete(draw.key);
                    getDrawSlot(side, draw.key)?.classList.remove("card-draw-pending");
                }
            }
        }));
        if (returnProxy?.isConnected) returnProxy.remove();
        const failed = results.find(result => result.status === "rejected");
        if (failed) throw failed.reason;
    }

    function prepareDiscard(event, card, current, previous) {
        const plan = AbilityInterpreter.battlecryDiscards(event, card, previous, current);
        if (!plan) return;
        const proxies = plan.keys.map(key => createCardEffectProxy(getDrawSlot(plan.side, key))).filter(Boolean);
        if (proxies.length) enqueue("DISCARD", { sourceUID: card.uid, side: plan.side, proxies });
    }

    async function playDiscard({ sourceUID, side, proxies }) {
        try {
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));
            const results = await Promise.allSettled(proxies.map(async proxy => playCardDiscard(proxy, side)));
            const failure = results.find(result => result.status === "rejected");
            if (failure) throw failure.reason;
        } finally {
            for (const proxy of proxies) proxy.remove();
        }
    }

    function prepareHandCosts(event, current, previous) {
        const plan = AbilityInterpreter.turnEndHandCosts(event, previous, current);
        if (!plan) return;
        const costs = plan.costs.map(({ uid, before }) => ({
            uid, hold: AnimationOverrides.holdMechanic(uid, "Hand Cost", before)
        }));
        enqueue("HAND_COSTS", { sourceUID: plan.sourceUID, costs });
    }

    async function playHandCosts({ sourceUID, costs }) {
        try {
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));
            playBuffPulse(document.getElementById(sourceUID), "stat-set");
            await new Promise(resolve => setTimeout(resolve, 250));
        } finally {
            for (const { hold } of costs) AnimationOverrides.releaseMechanic(hold);
            const hand = GameState.getCurrent()?.hand ?? [];
            for (const { uid } of costs) {
                const element = getDrawSlot("friendly", String(uid));
                const card = hand.find(card => String(card.uid) === String(uid));
                if (element?.isConnected && card) {
                    BoardRenderer.updateStats(element, card);
                    playHandCostChange(element);
                }
            }
        }
    }

    function renderMana(data) {
        ManaDisplay.render(data);
    }

    function prepareResourceChange(event, card, current, previous) {
        const plan = AbilityInterpreter.playedResourceChange(event, card, previous, current);
        if (!plan) return;
        const mana = plan.mana;
        const holds = [];
        if (mana?.holdValue != null) {
            holds.push(AnimationOverrides.holdMechanic(mana.target, "Mana", mana.holdValue));
        }
        if (mana?.holdMaximum != null) {
            holds.push(AnimationOverrides.holdMechanic(mana.target, "Max Mana", mana.holdMaximum));
        }
        enqueue("HERO_RESOURCES", { ...plan, holds });
    }

    async function playResourceChange({ sourceUID, mana, powerTarget, holds }) {
        try {
            await Promise.resolve();
            await activeSummons.get(sourceUID);
            const source = document.getElementById(sourceUID);
            await Promise.all([mana?.target, powerTarget].filter(Boolean).map(id =>
                playBuffTransfer(source, document.getElementById(id), "buff-particle buff-particle--mana")
            ));
        } finally {
            if (holds.length) {
                holds.forEach(AnimationOverrides.releaseMechanic);
                const latest = GameState.getCurrent();
                if (latest) renderMana(latest);
            }
        }

        if (mana) {
            const target = document.getElementById(mana.target);
            const unit = mana.unit === "crystal" && mana.amount > 1 ? "crystals" : mana.unit;
            playBuffPulse(target, "mana");
            showDamage(target, mana.amount, false, true, `+${mana.amount} ${unit}`, "mana");
        }
        if (powerTarget) {
            const target = document.getElementById(powerTarget);
            playBuffPulse(target, "power-refresh");
            showDamage(target, 1, false, true, "Hero Power Ready", "power-refresh");
        }
    }

    function queueTransforms(plan, sourceUID) {
        const targets = [];
        for (const { before, after } of plan) {
            const uid = String(after.uid);
            if (pendingControlTransfers.has(uid)) continue;
            const old = document.getElementById(before.uid);
            const proxy = createMinionPullProxy(old);
            if (!proxy) continue;
            if (old.classList.contains("animation-hidden")) proxy.style.visibility = "hidden";
            pendingControlTransfers.add(uid);
            targets.push({ uid, id: after.id, proxy });
        }
        if (targets.length) enqueue("TRANSFORM", { sourceUID, targets });
    }

    async function playTransforms({ sourceUID, targets }) {
        try {
            await Promise.resolve();
            if (sourceUID != null) await activeSummons.get(String(sourceUID));
            const latest = GameState.getCurrent();
            const board = [...(latest?.board ?? []), ...(latest?.opponent.board ?? [])];
            const results = await Promise.allSettled(targets.map(async ({ uid, id, proxy }) => {
                if (!board.some(card => String(card.uid) === uid && card.id === id)) return;
                proxy.style.visibility = "";
                await playMinionTransform(proxy, document.getElementById(uid));
            }));
            const failure = results.find(result => result.status === "rejected");
            if (failure) throw failure.reason;
        } finally {
            for (const { uid, proxy } of targets) {
                pendingControlTransfers.delete(uid);
                proxy.remove();
                document.getElementById(uid)?.classList.remove("control-transfer-pending");
            }
        }
    }

    function queueEnemySummon(card) {
        const uid = String(card.uid);

        if (pendingSummons.has(uid)) return;

        pendingSummons.add(uid);

        enqueue("CARD_REVEAL", card);
    }

    async function playEnemySummon(card) {
        const uid = String(card.uid);

        let materialized = false;
        let summonAnimation;

        function materialize() {
            if (materialized) return;

            materialized = true;

            pendingSummons.delete(uid);

            const element = document.getElementById(uid);

            if (element?.closest("#enemy-board")) {
                summonAnimation =
                    BoardRenderer.materializeMinion(element);
            }
        }

        try {
            await playCardReveal(card, materialize);
        } finally {
            materialize();
            await summonAnimation;
        }
    }

    function playCardReveal(card, onFadeStart) {
        const container = document.querySelector(".game-container");

        if (!container || !card) return;

        const reveal = CardRenderer.create(card);

        reveal.classList.add("enemy-card-reveal");

        container.appendChild(reveal);

        const animation = reveal.animate([
            {
                transform: "translate(-50%, -50%) scale(0.7)",
                opacity: 0,
                offset: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1.05)",
                opacity: 1,
                offset: 0.10
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 1,
                offset: 0.16
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 1,
                offset: 0.85
            },
            {
                transform: "translate(-50%, -50%) scale(0.9)",
                opacity: 0,
                offset: 1
            }
        ], {
            duration: 2200,
            easing: "ease-in-out"
        });

        const summonTimer = setTimeout(() => {
            onFadeStart?.();
        }, 1870);

        return animation.finished
            .catch(() => {})
            .finally(() => {
                clearTimeout(summonTimer);
                reveal.remove();
            });
    }

    function parseDeathrattle(card) {
        const mechanic = (card?.mechanics ?? []).find(
            mechanic => /^Deathrattle\s*:/i.test(mechanic)
        );

        if (!mechanic) return null;

        const heroDamage = mechanic.match(
            /^Deathrattle\s*:\s*Deal\s+(\d+)\s+to the opponent's hero$/i
        );

        if (heroDamage) {
            return {
                type: "HERO_DAMAGE",
                amount: Number(heroDamage[1]),
                target: "OPPONENT_HERO"
            };
        }

        const heroHealing = mechanic.match(
            /^Deathrattle\s*:\s*Restore\s+(\d+)\s+health to the opponent's hero$/i
        );

        if (heroHealing) {
            return {
                type: "HERO_HEAL",
                amount: Number(heroHealing[1]),
                target: "OPPONENT_HERO"
            };
        }

        const bothHeroesHealing = mechanic.match(
            /^Deathrattle\s*:\s*Restore\s+(\d+)\s+health to both heroes$/i
        );

        if (bothHeroesHealing) {
            return {
                type: "HERO_HEAL",
                amount: Number(bothHeroesHealing[1]),
                target: "BOTH_HEROES"
            };
        }

        return null;
    }

    function prepareDeathrattle(uid, current, previous) {
        if (!previous) return null;

        const key = String(uid);

        if (preparedDeathrattles.has(key)) return null;

        const friendlyCard = previous.board.find(
            card => String(card.uid) === key
        );

        const enemyCard = previous.opponent.board.find(
            card => String(card.uid) === key
        );

        const card = friendlyCard ?? enemyCard;

        if (!card) return null;

        const ability = parseDeathrattle(card);

        if (!ability) return null;

        preparedDeathrattles.add(key);

        const friendly = Boolean(friendlyCard);

        const targetSides = ability.target === "BOTH_HEROES"
            ? ["friendly", "enemy"]
            : [friendly ? "enemy" : "friendly"];

        const targets = [];

        for (const side of targetSides) {
            const before = side === "friendly"
                ? previous.hp
                : previous.opponent.hp;

            const after = side === "friendly"
                ? current.hp
                : current.opponent.hp;

            const healthKey = `${side}-hp`;

            const displayedBefore = getPendingHealth(
                healthKey,
                before
            );

            const difference = after - displayedBefore;

            const amount = ability.type === "HERO_DAMAGE"
                ? Math.min(ability.amount, -difference)
                : Math.min(ability.amount, difference);

            if (amount <= 0) continue;

            const nextHP = ability.type === "HERO_DAMAGE"
                ? displayedBefore - amount
                : displayedBefore + amount;

            targets.push({
                side,
                amount,
                healthHold: holdHealth(
                    healthKey,
                    displayedBefore,
                    nextHP
                )
            });
        }

        if (targets.length === 0) return null;

        const source = document.getElementById(uid);
        const sourceRect = source?.getBoundingClientRect();
        const boardRect = document.querySelector(
            ".game-container"
        ).getBoundingClientRect();

        const origin = sourceRect ? {
            x: sourceRect.left - boardRect.left + sourceRect.width / 2,
            y: sourceRect.top - boardRect.top + sourceRect.height / 2
        } : null;

        return {
            sourceUID: uid,
            ability,
            targets,
            origin
        };
    }

    async function playDeathrattles(deathrattles) {
        for (const deathrattle of deathrattles) {
            try {
                if (deathrattle.ability.type === "HERO_DAMAGE") {
                    await Promise.all(
                        deathrattle.targets.map(target =>
                            playFireball(
                                deathrattle.origin,
                                document.getElementById(
                                    `${target.side}-hero`
                                )
                            )
                        )
                    );
                } else {
                    await new Promise(
                        resolve => setTimeout(resolve, 300)
                    );
                }

                for (const target of deathrattle.targets) {
                    releaseHealth(target.healthHold);

                    const hero = document.getElementById(
                        `${target.side}-hero`
                    );

                    const health = document.getElementById(
                        `${target.side}-hp`
                    );

                    if (health) {
                        health.textContent = getDisplayedHealth(
                            target.healthHold.key,
                            target.healthHold.entry.after
                        );
                    }

                    if (deathrattle.ability.type === "HERO_DAMAGE") {
                        showDamage(hero, target.amount);
                        playImpact(hero, 0, 0);
                    } else if (deathrattle.ability.type === "HERO_HEAL") {
                        playHealingEffect(hero);
                        showDamage(hero, target.amount, true);
                    }
                }

                await new Promise(
                    resolve => setTimeout(
                        resolve,
                        deathrattle.ability.type === "HERO_HEAL"
                            ? 850
                            : 400
                    )
                );

            } finally {
                for (const target of deathrattle.targets) {
                    releaseHealth(target.healthHold);
                }
            }
        }
    }

    function prepareAreaDamage(event, card, current, previous) {
        const plan = AbilityInterpreter.areaDamageBattlecry(event, card, previous, current);
        queueAreaDamage(event, plan, current, previous, event.action.uid);
    }

    function queueAreaDamage(event, plan, current, previous, sourceUID, {
        waveOrigins = [],
        precedingSummonUIDs = []
    } = {}) {
        const targets = [];

        for (const { before, after, damage, shieldBroken, shields } of plan.minions) {
            const element = document.getElementById(before.uid);
            if (!element?.classList.contains("minion") ||
                element.classList.contains("animation-pending-removal")) continue;

            const died = !after;
            if (died) element.classList.add("animation-pending-removal");
            const shieldHold = shieldBroken
                ? holdShield(before.uid, StateDiff.countDivineShields(before))
                : null;

            targets.push({
                element,
                uid: before.uid,
                died,
                shieldHold,
                healthHold: damage > 0 ? holdHealth(before.uid, before.hp, after?.hp ?? 0) : null,
                after: after ?? { ...before, hp: 0, mechanics: StateDiff.formatDivineShields(before.mechanics, 0) },
                damage,
                shields
            });
        }

        if (targets.length === 0 && plan.heroes.length === 0) return false;

        const heroHits = plan.heroes.map(holdHeroChange);

        const deathrattles = targets
            .filter(target => target.died)
            .map(target =>
                prepareDeathrattle(
                    target.uid,
                    current,
                    previous
                )
            )
            .filter(Boolean);

        enqueue("AREA_DAMAGE", {
            sourceUID,
            waveOrigins,
            precedingSummonUIDs,
            visual: plan.visual,
            targets,
            heroHits,
            deathrattles
        });
        const deaths = targets.filter(target => target.died).map(target => target.uid);
        const destruction = AbilityInterpreter.isOnlyFreshAction(event, previous, current)
            ? AbilityInterpreter.randomDestructionAfterDamage(previous, current, deaths,
                event.action.type === "PLAY" ? event.action.uid : null) : null;
        if (destruction) {
            queueBoardDestruction(event, destruction, current, previous);
            return true;
        }
        queueDeathrattleSummons(event, current, previous, deaths);
        queueCardDraws(AbilityInterpreter.deathrattleDrawAfterRemoval(event, previous, current, deaths));
        return true;
    }

    async function playHealthBuff({
        sourceUID,
        targetUID,
        amount,
        baseHP,
        healthHold
    }) {
        try {
            await Promise.resolve();

            const source = document.getElementById(sourceUID);
            const target = document.getElementById(targetUID);

            if (!target?.isConnected) return;

            if (source?.isConnected && source !== target) {
                playBuffPulse(source);

                await new Promise(
                    resolve => setTimeout(resolve, 200)
                );

                await playBuffTransfer(source, target);
            }

            releaseHealth(healthHold);

            const health = target.querySelector(".card-hp");

            const displayedHP = getDisplayedHealth(
                targetUID,
                healthHold.entry.after
            );

            if (health) {
                health.textContent = displayedHP;

                health.classList.toggle(
                    "is-damaged",
                    displayedHP < baseHP
                );
            }

            playBuffPulse(target);
            showDamage(target, amount, false, true);

            await new Promise(
                resolve => setTimeout(resolve, 650)
            );

        } finally {
            releaseHealth(healthHold);
        }
    }

    function prepareBoardDestruction(event, current, previous) {
        if (!previous) return false;
        if (event.action.type !== "END_TURN") return false;
        if (previous.yourTurn === current.yourTurn) return false;

        const startingBoard = current.yourTurn
            ? previous.board
            : previous.opponent.board;

        const source = startingBoard.find(card =>
            (card.mechanics ?? []).some(mechanic =>
                /^At the start of your turn, destroy all minions$/i
                    .test(mechanic)
            )
        );

        if (!source) return false;

        const beforeCards = [
            ...previous.board,
            ...previous.opponent.board
        ];

        const afterCards = [
            ...current.board,
            ...current.opponent.board
        ];

        const beforeUIDs = new Set(
            beforeCards.map(card => String(card.uid))
        );

        const afterUIDs = new Set(
            afterCards.map(card => String(card.uid))
        );

        const destroyedCards = beforeCards.filter(card =>
            !afterUIDs.has(String(card.uid))
        );

        if (destroyedCards.length === 0) return false;

        const spawnedUIDs = afterCards
            .filter(card => !beforeUIDs.has(String(card.uid)))
            .map(card => String(card.uid));

        queueBoardDestruction(event, {
            sourceUID: source.uid, destroyedCards, spawnedUIDs
        }, current, previous);
        return true;
    }

    function queueBoardDestruction(event, {
        sourceUID, destroyedCards, spawnedUIDs, sourceBoardID, targetBoardID, variant, selfDamage, signature, terminalWave
    }, current, previous) {
        const targets = [];
        const deathrattles = [];
        const sacrifice = holdHeroChange(selfDamage);

        for (const card of destroyedCards) {
            const element = document.getElementById(card.uid);

            if (!element?.classList.contains("minion")) continue;

            if (
                element.classList.contains(
                    "animation-pending-removal"
                )
            ) continue;

            element.classList.add("animation-pending-removal");

            targets.push(element);

            const deathrattle = prepareDeathrattle(
                card.uid,
                current,
                previous
            );

            if (deathrattle) {
                deathrattles.push(deathrattle);
            }
        }

        const pendingUIDs = spawnedUIDs.filter(uid => !pendingSummons.has(uid));
        for (const uid of pendingUIDs) {
            pendingSummons.add(uid);
        }

        enqueue("BOARD_DESTRUCTION", {
            sourceUID,
            sourceBoardID,
            variant,
            targetBoardID,
            signature,
            destroyedCards,
            terminalWave,
            sacrifice,
            targets,
            deathrattles,
            spawnedUIDs: pendingUIDs
        });
        if (!terminalWave) queueCardDraws(AbilityInterpreter.deathrattleDrawAfterRemoval(
            event, previous, current, targets.map(element => element.id)
        ));
    }

    async function playBoardDestruction({
        sourceUID,
        sourceBoardID,
        targetBoardID,
        variant,
        signature,
        destroyedCards,
        terminalWave,
        sacrifice,
        targets,
        deathrattles,
        spawnedUIDs
    }) {
        let signatureImpact;
        try {
            await Promise.resolve();
            if (variant === "fracture" || variant === "shadow-destruction") await activeSummons.get(String(sourceUID));

            const source = document.getElementById(sourceUID);
            const origin = source ?? (sourceBoardID ? document.getElementById(sourceBoardID) : null);

            const sourceRect = origin?.getBoundingClientRect();

            const targetRow = targetBoardID ? document.getElementById(targetBoardID) : null;
            if (signature?.destruction) {
                try {
                    signatureImpact = await signature.destruction(origin, targetRow, targets, destroyedCards, terminalWave);
                } catch (error) {
                    console.warn("Signature animation failed, using standard destruction", error);
                }
            }
            if (!signatureImpact && variant !== "shadow-destruction" && (targets.length || !targetBoardID || terminalWave)) {
                await playDestructionWave(origin, variant);
            }

            const destructions = targets.map(async element => {
                if (!element.isConnected || signatureImpact?.reducedMotion || signatureImpact?.skipDisintegration) return;

                if (variant === "shadow-destruction") {
                    if (source?.isConnected) await playBuffTransfer(source, element, "buff-particle buff-particle--shadow-destruction");
                    playBuffPulse(element, variant);
                    await new Promise(resolve => setTimeout(resolve, 190));
                    await playDisintegration(element, variant);
                    return;
                }

                const rect = element.getBoundingClientRect();

                const distance = sourceRect
                    ? Math.hypot(
                        rect.left + rect.width / 2
                            - sourceRect.left - sourceRect.width / 2,

                        rect.top + rect.height / 2
                            - sourceRect.top - sourceRect.height / 2
                    )
                    : 0;

                const delay = signatureImpact ? 0 : Math.min(distance * 0.5, 350);

                await new Promise(
                    resolve => setTimeout(resolve, delay)
                );

                await playDisintegration(element, variant);
            });

            await Promise.all(destructions);

            // Remove the destroyed minions together.
            for (const element of targets) {
                if (element.isConnected) {
                    element.remove();
                }
            }

            if (sacrifice) {
                try {
                    const from = signatureImpact?.sacrificeOrigin ?? boardPoint(targetRow ?? origin);
                    const hero = document.getElementById(`${sacrifice.side}-hero`);
                    if (!signatureImpact?.reducedMotion && from && hero?.isConnected) await playFireball(from, hero);
                } catch (error) {
                    console.warn("Sacrifice projectile failed", error);
                } finally {
                    showHeroHealthChange(sacrifice);
                }
            }

            await signatureImpact?.finish?.();
            // Resolve supported Deathrattles.
            await playDeathrattles(deathrattles);

        } finally {
            signatureImpact?.cleanup?.();
            applyHeroHealth(sacrifice);
            // Ensure destroyed minions cannot remain stuck.
            for (const element of targets) {
                if (element.isConnected) {
                    element.remove();
                }
            }

            // Release any remaining health overrides.
            for (const deathrattle of deathrattles) {
                for (const target of deathrattle.targets) {
                    releaseHealth(target.healthHold);
                }
            }

            // Materialize newly spawned minions.
            await Promise.all(spawnedUIDs.map(async uid => {
                pendingSummons.delete(uid);

                const element = document.getElementById(uid);

                if (element?.isConnected) {
                    await BoardRenderer.materializeMinion(element);
                }
            }));
        }
    }

    function boardPoint(element) {
        if (!element?.isConnected) return null;
        const board = document.querySelector(".game-container")?.getBoundingClientRect();
        if (!board) return null;
        const rect = element.getBoundingClientRect();
        return { x: rect.left - board.left + rect.width / 2, y: rect.top - board.top + rect.height / 2 };
    }

    function prepareTurnBuffs(event, current, previous) {
        if (!previous) return;
        if (event.action.type !== "END_TURN") return;
        if (previous.yourTurn === current.yourTurn) return;

        // A shared board delta cannot identify which turn transition caused it.
        const previousActionIDs = new Set(
            (previous.latestActions ?? []).map(action => String(action.id))
        );
        const hasOtherTurnEnding = (current.latestActions ?? []).some(action =>
            action.action.type === "END_TURN" &&
            String(action.id) !== String(event.id) &&
            !previousActionIDs.has(String(action.id))
        );
        if (hasOtherTurnEnding) return;

        const friendly = current.yourTurn;

        const beforeBoard = friendly
            ? previous.board
            : previous.opponent.board;

        const afterBoard = friendly
            ? current.board
            : current.opponent.board;

        const sources = beforeBoard.filter(card =>
            (card.mechanics ?? []).some(mechanic =>
                /^At the start of your turn, give \+1 HP to a random friendly minion$/i
                    .test(mechanic)
            )
        );

        if (sources.length === 0) return;

        for (const after of afterBoard) {
            const before = beforeBoard.find(card =>
                String(card.uid) === String(after.uid)
            );

            if (!before) continue;

            const hpIncrease = after.hp - before.hp;
            const baseHPIncrease = after.baseHP - before.baseHP;

            if (hpIncrease <= 0 || baseHPIncrease <= 0) {
                continue;
            }

            if (hpIncrease !== baseHPIncrease) continue;

            const target = document.getElementById(after.uid);

            if (!target) continue;

            const healthHold = holdHealth(
                after.uid,
                before.hp,
                after.hp
            );

            enqueue("HEALTH_BUFF", {
                sourceUID: sources.length === 1
                    ? sources[0].uid
                    : null,
                targetUID: after.uid,
                amount: hpIncrease,
                baseHP: after.baseHP,
                healthHold
            });
        }
    }

    function holdHeroChange(change) {
        if (!change) return null;
        return {
            ...change,
            hold: holdHealth(`${change.side}-hp`, change.before, change.after)
        };
    }

    function applyHeroHealth(change) {
        if (!change?.hold) return;
        const { hold, side } = change;
        releaseHealth(hold);
        change.hold = null;

        const health = document.getElementById(hold.key);
        if (health) {
            const latest = GameState.getCurrent();
            const hero = side === "friendly" ? latest : latest?.opponent;
            health.textContent = getDisplayedHealth(hold.key, change.terminal ? change.after : hero?.hp ?? hold.entry.after);
        }
    }

    function showHeroHealthChange(change, delta = change.delta) {
        applyHeroHealth(change);
        const hero = document.getElementById(`${change.side}-hero`);
        if (delta > 0) {
            playHealingEffect(hero);
        } else {
            playImpact(hero, 0, 0);
        }
        showDamage(hero, Math.abs(delta), delta > 0);
    }

    function prepareHeroBattlecry(event, card, current, previous) {
        const plan = AbilityInterpreter.heroBattlecry(event, card, previous, current);
        if (!plan) return;

        enqueue("HERO_BATTLECRY", {
            ...plan,
            damage: holdHeroChange(plan.damage),
            healing: holdHeroChange(plan.healing)
        });
    }

    async function playHeroBattlecry({ sourceUID, damage, healing, transferTo, charged = false }) {
        try {
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));

            const source = document.getElementById(sourceUID);
            if (transferTo) {
                if (!charged) {
                    if (source?.isConnected) playBuffPulse(source);
                    await new Promise(resolve => setTimeout(resolve, 250));
                }
                showHeroHealthChange(damage);
                await playBuffTransfer(
                    document.getElementById(`${damage.side}-hero`),
                    document.getElementById(`${transferTo}-hero`),
                    "leech-particle"
                );
            } else if (damage) {
                const hero = document.getElementById(`${damage.side}-hero`);
                const container = document.querySelector(".game-container");
                if (container && source?.isConnected && hero?.isConnected) {
                    const boardRect = container.getBoundingClientRect();
                    const sourceRect = source.getBoundingClientRect();
                    await playFireball({
                        x: sourceRect.left - boardRect.left + sourceRect.width / 2,
                        y: sourceRect.top - boardRect.top + sourceRect.height / 2
                    }, hero);
                }
                showHeroHealthChange(damage);
            } else {
                if (source?.isConnected) playBuffPulse(source);
                await new Promise(resolve => setTimeout(resolve, 300));
            }

            if (healing) showHeroHealthChange(healing);
            const duration = healing ? 650 : transferTo ? 250 : 400;
            await new Promise(resolve => setTimeout(resolve, duration));
        } finally {
            applyHeroHealth(damage);
            applyHeroHealth(healing);
        }
    }

    function queueDeathrattleSummons(event, current, previous, affectedUIDs) {
        if (!AbilityInterpreter.isOnlyFreshAction(event, previous, current)) return;

        const diff = StateDiff.compare(previous, current);
        const affected = new Set(affectedUIDs.map(String));
        if (diff.ownershipChanged.length || diff.modified.some(change => change.changes.cardId) ||
            diff.leftBoard.some(entry => !affected.has(String(entry.card.uid)))) {
            return;
        }

        const sources = diff.leftBoard.filter(({ card }) =>
            (card.mechanics ?? []).some(mechanic =>
                /^Deathrattle\s*:\s*(Spawn|Summon)\b/i.test(mechanic)
            )
        );
        if (sources.length !== 1) return;

        const spawnedUIDs = diff.enteredBoard
            .filter(({ side, card }) =>
                side === sources[0].side && String(card.uid) !== String(event.action.uid)
            )
            .map(({ card }) => String(card.uid));
        if (!spawnedUIDs.length || spawnedUIDs.some(uid => pendingSummons.has(uid))) return;

        spawnedUIDs.forEach(uid => pendingSummons.add(uid));
        enqueue("DEATHRATTLE_SUMMON", spawnedUIDs);
    }

    function prepareSpawnBattlecry(event, card, current, previous) {
        if (!previous || !card) return;

        const hasSpawnBattlecry = (card.mechanics ?? []).some(
            mechanic => /^Battlecry\s*:\s*(Spawn|Summon)\b/i
                .test(mechanic)
        );

        if (!hasSpawnBattlecry) return;

        if (!AbilityInterpreter.isOnlyFreshAction(event, previous, current)) return;

        const diff = StateDiff.compare(previous, current);
        // These changes can signal another effect with its own summons.
        if (diff.leftBoard.length || diff.ownershipChanged.length ||
            diff.modified.some(change => change.changes.cardId)) {
            return;
        }

        const side = event.from === current.opponent.username ? "enemy" : "friendly";
        const spawnedUIDs = diff.enteredBoard
            .filter(entry => entry.side === side && String(entry.card.uid) !== String(card.uid))
            .map(entry => String(entry.card.uid));
        if (!spawnedUIDs.length || spawnedUIDs.some(uid => pendingSummons.has(uid))) return;

        spawnedUIDs.forEach(uid => pendingSummons.add(uid));
        enqueue("SPAWN_BATTLECRY", {
            sourceUID: card.uid,
            spawnedUIDs
        });
    }

    async function materializeSummons(spawnedUIDs, variant) {
        let nextSpawn = 0;

        async function materialize(uid) {
            pendingSummons.delete(uid);

            const element = document.getElementById(uid);

            if (element?.isConnected) {
                return BoardRenderer.materializeMinion(element, variant);
            }
        }

        try {
            // Reconcile the new snapshot even if the preceding effect completed immediately.
            await Promise.resolve();
            // Let each reposition finish before inserting the next minion.
            while (nextSpawn < spawnedUIDs.length) {
                const uid = spawnedUIDs[nextSpawn];
                nextSpawn++;
                await materialize(uid);
            }
        } finally {
            // Attempt all remaining insertions even if one animation failed.
            await Promise.allSettled(spawnedUIDs.slice(nextSpawn).map(materialize));
        }
    }

    async function playSpawnBattlecry({ sourceUID, spawnedUIDs }) {
        try {
            // Allow the board renderer to finish first.
            await Promise.resolve();

            // Wait for the original minion's summon animation.
            await activeSummons.get(String(sourceUID));

            const source = document.getElementById(sourceUID);

            if (source?.isConnected) {
                playBuffPulse(source);

                await new Promise(
                    resolve => setTimeout(resolve, 300)
                );
            }
        } finally {
            await materializeSummons(spawnedUIDs);
        }
    }

    function prepareTurnStartSummon(event, current, previous) {
        if (typeof SignatureCards === "undefined") return;
        const plan = AbilityInterpreter.turnStartSummon(event, previous, current);
        const play = SignatureCards.get(plan?.source)?.turnSummon;
        if (!play) return;
        const uid = String(plan.guardian.uid);
        if (pendingSummons.has(uid)) return;
        pendingSummons.add(uid);
        enqueue("SIGNATURE_TURN_SUMMON", { uid, sourceUID: plan.source.uid, play });
    }

    async function playSignatureTurnSummon({ uid, sourceUID, play }) {
        let materialization;
        const reveal = variant => materialization ??= materializeSummons([uid], variant);
        try {
            await Promise.resolve();
            const source = document.getElementById(sourceUID);
            const guardian = document.getElementById(uid);
            if (source?.isConnected && !source.classList.contains("animation-pending-removal") && guardian?.isConnected) {
                await play(source, BoardRenderer.getSummonDestination(guardian), reveal);
            }
        } catch (error) {
            console.warn("Signature turn summon failed", error);
        } finally {
            await reveal();
        }
    }

    function prepareStatBuffs(event, current, previous) {
        return queueStatChange(AbilityInterpreter.statBuffs(event, previous, current));
    }

    function queueStatChange(plan, setStats = false, powerVariant, signatureArrival) {
        if (!plan.length && !signatureArrival) return false;
        const targets = plan.map(({ card, before, sourceUID, healthGain = card.baseHP - before.baseHP }) => ({
            card, sourceUID,
            attackHold: card.atk !== before.atk
                ? AnimationOverrides.holdAttack(card.uid, before.atk, card.atk) : null,
            healthHold: card.hp !== before.hp
                ? holdHealth(card.uid, before.hp, card.hp) : null,
            attackGain: card.atk - before.atk,
            healthGain,
            hpChange: card.hp - before.hp
        }));
        if (signatureArrival) pendingSignatureArrivals.add(String(signatureArrival.uid));
        enqueue("STAT_CHANGE", { targets, setStats, powerVariant, signatureArrival });
        return true;
    }

    async function playStatChange({ targets, setStats, powerVariant, signatureArrival }) {
        const variant = powerVariant ?? (setStats ? "stat-set" : undefined);
        const particles = powerVariant ? `buff-particle ${powerVariant}` :
            setStats ? "buff-particle buff-particle--stat-set" : undefined;
        const sourceUID = signatureArrival?.uid ?? targets[0]?.sourceUID;
        const applied = new Set();

        function release(targetPlan) {
            if (applied.has(targetPlan)) return;
            applied.add(targetPlan);
            const { attackHold, healthHold } = targetPlan;
            if (attackHold) AnimationOverrides.releaseAttack(attackHold);
            if (healthHold) releaseHealth(healthHold);
        }

        function refresh({ card }) {
            const element = document.getElementById(card.uid);
            if (!element?.isConnected) return;
            const latest = GameState.getCurrent();
            const board = [...(latest?.board ?? []), ...(latest?.opponent.board ?? [])];
            const current = board.find(minion => String(minion.uid) === String(card.uid)) ?? card;
            BoardRenderer.updateStats(element, current);
            const displayedHP = getDisplayedHealth(current.uid, current.hp);
            element.querySelector(".card-hp")?.classList.toggle("is-damaged", displayedHP < current.baseHP);
        }

        function show({ card, attackGain, healthGain, hpChange }, pulse = true) {
            const target = document.getElementById(card.uid);
            if (!target?.isConnected) return;
            const label = setStats ? `${card.atk}/${card.hp}` :
                attackGain && healthGain ? `+${attackGain}/+${healthGain}` :
                attackGain ? `+${attackGain} ATK` : `+${healthGain} HP`;
            const amount = setStats
                ? Math.max(Math.abs(attackGain), Math.abs(healthGain), Math.abs(hpChange))
                : Math.max(attackGain, healthGain);
            if (pulse) playBuffPulse(target, variant);
            showDamage(target, amount, false, true, label, variant);
        }

        let remaining = targets;
        let source;
        function reveal() {
            source?.classList.remove("signature-arrival-pending");
        }
        try {
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));
            source = document.getElementById(sourceUID);
            if (signatureArrival && source?.isConnected) {
                try {
                    await signatureArrival.play(source, reveal, targets.map(plan => ({
                        element: document.getElementById(plan.card.uid),
                        impact() {
                            if (applied.has(plan)) return;
                            release(plan);
                            refresh(plan);
                            show(plan, false);
                        }
                    })));
                } catch (error) {
                    console.warn("Signature blessing failed, using standard effects", error);
                    if (source.classList.contains("signature-arrival-pending")) {
                        reveal();
                        pendingSignatureArrivals.delete(String(sourceUID));
                        await playSummon(source);
                    }
                } finally {
                    reveal();
                }
                remaining = targets.filter(target => !applied.has(target));
            }
            if (source?.isConnected && remaining.length) {
                if (!powerVariant) playBuffPulse(source, variant);
                await Promise.all(remaining.map(({ card }) => {
                    const target = document.getElementById(card.uid);
                    if (target?.isConnected && source !== target) {
                        return playBuffTransfer(source, target, particles);
                    }
                }));
            }
        } finally {
            pendingSignatureArrivals.delete(String(sourceUID));
            if (signatureArrival) reveal();
            const stillHeld = targets.filter(target => !applied.has(target));
            stillHeld.forEach(release);
            stillHeld.forEach(refresh);
        }

        remaining.forEach(target => show(target));
        if (remaining.length) await new Promise(resolve => setTimeout(resolve, 650));
    }

    function prepareMechanicGrant(event, source, current, previous, signature) {
        const control = AbilityInterpreter.controlBattlecry(event, source, previous, current);
        const plan = control ? { mechanic: null, targets: [control] } :
            AbilityInterpreter.mechanicGrantBattlecry(event, source, previous, current) ??
            AbilityInterpreter.confusionBeforeAttack(event, source, previous, current);
        if (!plan) return;

        const { mechanic } = plan;
        const targets = plan.targets.map(({ card, before, destinationBoardID }) => {
            const uid = String(card.uid);
            let proxy = null;
            let releaseSourceSlot = null;
            if (destinationBoardID && !pendingControlTransfers.has(uid)) {
                const minion = document.getElementById(uid);
                proxy = createMinionPullProxy(minion);
                if (proxy) {
                    pendingControlTransfers.add(uid);
                    releaseSourceSlot = BoardRenderer.reserveTransferSlot(minion);
                }
            }
            const hold = mechanic ? AnimationOverrides.holdMechanic(uid, mechanic, before) : null;
            return { uid, destinationBoardID, proxy, hold, releaseSourceSlot };
        });
        const custom = mechanic === "Confusion" ? signature?.confusion : null;
        enqueue("MECHANIC_GRANT", { sourceUID: source.uid, mechanic, targets, custom });
    }

    async function playMechanicGrant({ sourceUID, mechanic, targets, custom }) {
        const visual = mechanic ? { Taunt: "taunt", Stealth: "stealth", Confusion: "confusion" }[mechanic] : "stat-set";
        const particles = visual ? `buff-particle buff-particle--${visual}` : undefined;
        const applyVisual = {
            "Divine Shield": BoardRenderer.updateShield,
            "Taunt": (element, card) => CardArt.updateMinionFrame(element, card),
            "Stealth": BoardRenderer.updateStealth,
            "Confusion": BoardRenderer.updateConfusion
        }[mechanic];
        function refresh(uid) {
            const latest = GameState.getCurrent();
            const card = [...(latest?.board ?? []), ...(latest?.opponent.board ?? [])]
                .find(minion => String(minion.uid) === String(uid));
            const element = document.getElementById(uid);
            if (card && element?.isConnected) applyVisual?.(element, card);
        }

        let customPlayed = false;
        try {
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));
            const source = document.getElementById(sourceUID);
            if (source?.isConnected) {
                if (custom && targets.length === 1) {
                    const plan = targets[0];
                    const target = plan.proxy ?? document.getElementById(plan.uid);
                    if (target?.isConnected && target !== source) {
                        try {
                            await custom(source, target, () => {
                                customPlayed = true;
                                if (!plan.proxy && plan.hold) {
                                    AnimationOverrides.releaseMechanic(plan.hold);
                                    plan.hold = null;
                                    refresh(plan.uid);
                                }
                            });
                            customPlayed = true;
                        } catch (error) {
                            console.warn("Signature Confusion effect failed", error);
                        }
                    }
                }
                if (!customPlayed) {
                    playBuffPulse(source, visual);
                    await Promise.all(targets.map(({ uid, proxy }) => {
                        const target = proxy ?? document.getElementById(uid);
                        if (target?.isConnected && target !== source) {
                            return playBuffTransfer(source, target, particles);
                        }
                    }));
                }
            }
            for (const { uid, destinationBoardID, proxy } of targets) {
                if (!proxy) continue;
                const target = document.getElementById(uid);
                if (target?.parentElement?.id === destinationBoardID) {
                    await playMinionPull(proxy, target);
                }
            }
        } finally {
            for (const { uid, proxy, hold, releaseSourceSlot } of targets) {
                if (hold) AnimationOverrides.releaseMechanic(hold);
                if (proxy) {
                    pendingControlTransfers.delete(uid);
                    proxy.remove();
                    document.getElementById(uid)?.classList.remove("control-transfer-pending");
                    releaseSourceSlot();
                }
            }
            for (const { uid } of targets) refresh(uid);
        }

        if (customPlayed) return;
        for (const { uid } of targets) {
            const target = document.getElementById(uid);
            if (target?.isConnected) playBuffPulse(target, visual);
        }
    }

    function prepareSilence(event, current, previous) {
        const plan = AbilityInterpreter.silenceBattlecry(event, previous, current);
        if (!plan) return false;

        const targets = plan.targets.map(({ before, after }) => {
            const uid = after.uid;
            const oldMechanics = before.mechanics ?? [];
            const newMechanics = after.mechanics ?? [];
            const hasStealth = (card, mechanics) => card.state === "STEALTH" || mechanics.includes("Stealth");
            const hasDeathrattle = mechanics => mechanics.some(text => /^Deathrattle\b/i.test(text));
            const element = document.getElementById(uid);
            const mechanicHolds = [
                ["Divine Shield", StateDiff.countDivineShields(before), StateDiff.countDivineShields(after)],
                ["Taunt", oldMechanics.includes("Taunt"), newMechanics.includes("Taunt")],
                ["Stealth", hasStealth(before, oldMechanics), hasStealth(after, newMechanics)],
                ["Confusion", StateDiff.isConfused(before), StateDiff.isConfused(after)],
                ["Deathrattle", hasDeathrattle(oldMechanics), hasDeathrattle(newMechanics)]
            ].filter(([, oldValue, newValue]) => oldValue > newValue)
                .map(([name, oldValue]) => AnimationOverrides.holdMechanic(uid, name, oldValue));

            if (!element || !BoardRenderer.isSilenced(element, before)) {
                mechanicHolds.push(AnimationOverrides.holdMechanic(uid, "Silenced", false));
            }

            const changed = (oldValue, newValue) =>
                Number.isFinite(oldValue) && Number.isFinite(newValue) && oldValue !== newValue;
            return {
                uid, id: after.id, mechanicHolds,
                healthHold: changed(before.hp, after.hp) ? holdHealth(uid, before.hp, after.hp) : null,
                attackHold: changed(before.atk, after.atk)
                    ? AnimationOverrides.holdAttack(uid, before.atk, after.atk) : null
            };
        });
        enqueue("SILENCE", { sourceUID: plan.sourceUID, targets });
        return true;
    }

    async function playSilence({ sourceUID, targets }) {
        try {
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));
            playBuffPulse(document.getElementById(sourceUID), "silence");
            await new Promise(resolve => setTimeout(resolve, 160));
            for (const { uid } of targets) playSilenceBurst(document.getElementById(uid));
            await new Promise(resolve => setTimeout(resolve, 210));
        } finally {
            for (const { mechanicHolds, healthHold, attackHold } of targets) {
                mechanicHolds.forEach(AnimationOverrides.releaseMechanic);
                if (healthHold) releaseHealth(healthHold);
                if (attackHold) AnimationOverrides.releaseAttack(attackHold);
            }

            const latest = GameState.getCurrent();
            for (const { uid, id } of targets) {
                const matches = card => String(card.uid) === String(uid);
                const friendlyCard = latest?.board.find(matches);
                const card = friendlyCard ?? latest?.opponent.board.find(matches);
                const element = document.getElementById(uid);
                if (!card || !element?.isConnected) continue;
                if (card.id === id) BoardRenderer.markSilenced(element, card);
                BoardRenderer.updateStats(element, card);
                BoardRenderer.updateBoardCard(element, card, Boolean(friendlyCard));
                CardArt.updateMinionFrame(element, card);
            }
        }
        await new Promise(resolve => setTimeout(resolve, 260));
    }

    function process(event, current, previous) {
        if (event.action.type === "END_TURN") {
            felPowerPlayedWithoutEvent = false;
            prepareHandCosts(event, current, previous);
        }
        if (prepareBoardDestruction(event, current, previous)) {
            return;
        }

        if (event.action.type === "END_TURN") {
            const triggered = AbilityInterpreter.areaDamageAtTurnEnd(event, previous, current);
            if (triggered) {
                if (triggered.heroHits.length) enqueue("TURN_END_HERO_DAMAGE", triggered.heroHits.map(holdHeroChange));
                const [sourceUID, ...otherSourceUIDs] = triggered.sourceUIDs;
                if (sourceUID != null) {
                    queueAreaDamage(event, triggered.plan, current, previous, sourceUID, {
                        precedingSummonUIDs: otherSourceUIDs
                    });
                }
            }
            if (!prepareStatBuffs(event, current, previous)) {
                prepareTurnBuffs(event, current, previous);
            }
            prepareTurnStartSummon(event, current, previous);
        }
        if (event.action.type === "PLAY") {
            const playedCard = [
                ...current.board,
                ...current.opponent.board
            ].find(card => Number(card.uid) === Number(event.action.uid));
            const card = current.opponent.board.find(
                card => Number(card.uid) === Number(event.action.uid)
            );

            if (
                event.from === current.opponent.username &&
                card
            ) {
                queueEnemySummon(card);
            }

            const source = playedCard ?? previous?.hand.find(card => String(card.uid) === String(event.action.uid));
            const signature = typeof SignatureCards === "undefined" ? null : SignatureCards.get(source);
            const wipe = AbilityInterpreter.destructionBattlecry(event, previous, current);
            if ((signature?.blessing || signature?.entrance) && playedCard) {
                const buffs = signature.shieldBuff
                    ? AbilityInterpreter.divineShieldStatBuffs(event, previous, current, signature.shieldBuff) : [];
                queueStatChange(buffs, false, undefined, {
                    uid: playedCard.uid, play: signature.blessing ?? signature.entrance
                });
            }
            if (wipe) {
                queueBoardDestruction(event, { ...wipe, signature,
                    targetBoardID: wipe.targetBoardID ?? (signature?.destruction && wipe.variant === "fracture"
                        ? (event.from === current.opponent.username ? "friendly-board" : "enemy-board") : undefined)
                }, current, previous);
                return;
            }
            if (signature?.terminalSacrifice && event.from !== current.opponent.username && current.hp <= 0 &&
                AbilityInterpreter.isOnlyFreshAction(event, previous, current) &&
                queueTerminalSacrifice(event, previous, current.hp)) return;
            const enemy = event.from === current.opponent.username;
            const previousBoard = enemy ? previous?.opponent.board : previous?.board;
            if (signature?.destruction && !signature.entrance && playedCard &&
                !previousBoard?.some(card => String(card.uid) === String(playedCard.uid)) &&
                AbilityInterpreter.isOnlyFreshAction(event, previous, current)) {
                queueBoardDestruction(event, {
                    sourceUID: playedCard.uid, variant: "fracture", signature,
                    targetBoardID: enemy ? "friendly-board" : "enemy-board",
                    destroyedCards: [], spawnedUIDs: []
                }, current, previous);
            }

            if (prepareSilence(event, current, previous)) return;

            const setStats = AbilityInterpreter.setStatsBattlecry(event, playedCard, previous, current);
            if (!signature?.blessing && !queueStatChange(setStats, true)) {
                prepareStatBuffs(event, current, previous);
            }
            prepareMechanicGrant(event, playedCard, current, previous, signature);
            queueTransforms(AbilityInterpreter.battlecryTransforms(event, playedCard, previous, current), event.action.uid);
            prepareDiscard(event, playedCard, current, previous);

            // Handle Battlecry minion spawning
            prepareSpawnBattlecry(
                event,
                playedCard,
                current,
                previous
            );

            prepareAreaDamage(event, playedCard, current, previous);
            prepareHeroBattlecry(event, playedCard, current, previous);
            prepareResourceChange(event, playedCard, current, previous);
            for (const draws of AbilityInterpreter.battlecryDraws(event, playedCard, previous, current)) {
                queueCardDraws(draws, event.action.uid);
            }
            queueCardDraws(AbilityInterpreter.generatedHandCards(event, playedCard, previous, current), event.action.uid);
            queueCardDraws(AbilityInterpreter.returnedHandCard(event, playedCard, previous, current), event.action.uid);

            return;
        }
        if (event.action.type === "HERO_POWER") {
            prepareHeroPower(event, current, previous);
            return;
        }
        if (event.action.type !== "ATTACK") return;

        const { uid, targetuid } = event.action;
        if (event.from === current.opponent.username && Number(targetuid) === 0 &&
            current.hp > 0 && previous?.hp > current.hp) {
            lastObservedEnemyHeroAttack = event.id;
        }

        const attacker = document.getElementById(uid);
        const defender = document.getElementById(targetuid);
        const destruction = AbilityInterpreter.combatDestructionDeathrattle(event, previous, current);
        if (destruction) {
            prepareAttackEvent(event, destruction.intermediate, previous, false);
            queueBoardDestruction(event, destruction, current, destruction.intermediate);
            return;
        }
        const blast = attacker?.classList.contains("minion") && defender?.classList.contains("minion")
            ? AbilityInterpreter.areaDamageDeathrattle(event, previous, current)
            : null;
        if (blast) {
            const waveOrigins = blast.sourceUIDs.map(sourceUID => ({
                uid: sourceUID,
                rect: document.getElementById(sourceUID)?.getBoundingClientRect()
            }));
            prepareAttackEvent(event, blast.intermediate, previous, false);
            queueAreaDamage(event, blast.plan, current, blast.intermediate, blast.sourceUIDs[0], { waveOrigins });
        } else {
            const transform = attacker?.classList.contains("minion") && defender?.classList.contains("minion")
                ? AbilityInterpreter.combatTransforms(event, previous, current) : null;
            if (transform) {
                prepareAttackEvent(event, transform.intermediate, previous, false);
                queueTransforms(transform.targets);
                return;
            }
            prepareAttackEvent(event, current, previous);
            queueDeathrattleSummons(event, current, previous, [uid, targetuid]);
            queueCardDraws(AbilityInterpreter.deathrattleDraws(event, previous, current));
        }
    }

    function prepareHeroPower(event, current, previous) {
        if (!previous || (!event.local && (typeof event.from !== "string" || !event.from))) return;
        const side = !event.local && event.from === current.opponent.username ? "enemy" : "friendly";
        const buttonID = side === "enemy" ? "enemy-hero-power" : "hero-power";
        const caster = side === "enemy" ? current.opponent : current;
        if (side === "friendly" && caster.heroClass === "DemonHunter") {
            const lateEvent = felPowerPlayedWithoutEvent && !event.local &&
                previous.heroPowerAlreadyUsed === true && current.heroPowerAlreadyUsed === true &&
                !StateDiff.hasChanges(StateDiff.compare(previous, current));
            felPowerPlayedWithoutEvent = Boolean(event.local);
            if (lateEvent) return;
        }
        const theme = heroPowerThemes.get(caster.heroClass) ?? "paladin";
        const cues = AbilityInterpreter.heroPowerTriggerCues(previous, side);
        const projectile = caster.heroClass === "Mage" || caster.heroClass === "DemonHunter";
        const split = AbilityInterpreter.splitHeroPowerLeeches(event, previous, current, side, cues.leeches, cues.areas);
        const victim = snapshot => side === "friendly" ? snapshot.opponent : snapshot;
        const areaHeroDamage = cues.areas.reduce((sum, area) => sum + (area.hitsHero ? area.amount : 0), 0);
        const splitUtility = split && !projectile && heroPowerThemes.has(caster.heroClass) &&
            !["Druid", "Warlock"].includes(caster.heroClass) &&
            victim(previous).hp - victim(split.after).hp === areaHeroDamage;
        const primaryBefore = splitUtility ? split.before : previous;
        const primaryAfter = splitUtility ? split.after : current;
        const summon = AbilityInterpreter.summoningHeroPower(event, primaryBefore, primaryAfter, side, caster.heroClass);
        const spawnedUIDs = summon?.spawnedUID && !pendingSummons.has(summon.spawnedUID)
            ? [summon.spawnedUID] : [];
        spawnedUIDs.forEach(uid => pendingSummons.add(uid));
        enqueue("HERO_POWER", {
            buttonID,
            variant: `power-${theme}`,
            spawnedUIDs,
            healing: holdHeroChange(summon?.healing)
        });

        const utility = AbilityInterpreter.utilityHeroPower(event, primaryBefore, primaryAfter, side, caster.heroClass, buttonID);
        if (utility?.draw) queueCardDraws({ ...utility.draw, accent: "hunter" });
        if (utility?.buff) queueStatChange(utility.buff, false, "power-paladin");
        if (utility?.leech) {
            const { leech } = utility;
            enqueue("HERO_BATTLECRY", {
                ...leech, charged: true, damage: holdHeroChange(leech.damage), healing: holdHeroChange(leech.healing)
            });
        }

        const areaBefore = utility?.areaBefore ?? primaryBefore;
        const queueLeech = leech => enqueue("HERO_BATTLECRY", {
            ...leech, damage: holdHeroChange(leech.damage), healing: holdHeroChange(leech.healing)
        });
        if (projectile) {
            const interpret = caster.heroClass === "Mage" ? AbilityInterpreter.arcaneMissiles : AbilityInterpreter.felCleave;
            const combined = split && (cues.areas.length || cues.leeches.length > 1 || caster.heroClass !== "Mage") &&
                interpret(event, split.before, split.after, side);
            const power = combined || interpret(event, previous, current, side);
            const beforePower = combined ? split.before : previous;
            const afterPower = combined ? split.after : current;
            const discharge = () => enqueue(caster.heroClass === "Mage" ? "ARCANE_DISCHARGE" : "FEL_DISCHARGE", {
                buttonID, boardID: side === "friendly" ? "enemy-board" : "friendly-board",
                count: cues.areas.length + cues.leeches.length > 1 ? 3 : 1
            });
            if (power?.areaPlan) {
                const { areaPlan, areaBefore: between, areaSourceUID, areaFirst } = power;
                const showArea = (after, before) => {
                    if (combined) enqueue("HERO_POWER_TRIGGER_CUES", cues.areas);
                    queueAreaDamage(event, areaPlan, after, before, areaSourceUID);
                };
                if (areaFirst) {
                    showArea(between, beforePower);
                    if (!queueAreaDamage(event, power, afterPower, between, buttonID)) discharge();
                } else {
                    if (!queueAreaDamage(event, power, between, beforePower, buttonID)) discharge();
                    showArea(afterPower, between);
                }
            } else if (!power || !queueAreaDamage(event, power, afterPower, beforePower, buttonID)) {
                discharge();
            }
            for (const leech of combined ? split.effects : power?.leech ? [power.leech] : []) {
                queueLeech(leech);
            }
            if (!power && (cues.areas.length || cues.leeches.length) &&
                AbilityInterpreter.isOnlyFreshAction(event, previous, current)) {
                enqueue("HERO_POWER_TRIGGER_CUES", [...cues.areas, ...cues.leeches.map(({ uid }) => ({ uid, variant: "power-warlock" }))]);
            }
            return;
        }

        const triggered = AbilityInterpreter.areaDamageAfterHeroPower(event, areaBefore, primaryAfter);
        if (triggered) {
            if (caster.heroClass === "Warlock" && !utility?.leech) triggered.plan.heroes = [];
            const [sourceUID, ...otherSourceUIDs] = triggered.sourceUIDs;
            if (splitUtility) enqueue("HERO_POWER_TRIGGER_CUES", cues.areas);
            queueAreaDamage(event, triggered.plan, primaryAfter, areaBefore, sourceUID, {
                precedingSummonUIDs: [...triggered.summonUIDs, ...otherSourceUIDs]
            });
        }
        if (splitUtility) {
            for (const leech of split.effects) queueLeech(leech);
        } else if (cues.leeches.length && AbilityInterpreter.isOnlyFreshAction(event, previous, current)) {
            enqueue("HERO_POWER_TRIGGER_CUES", cues.leeches.map(({ uid }) => ({ uid, variant: "power-warlock" })));
        }
    }

    function queueTerminalSacrifice(event, previous, hp = 0) {
        if (terminalSacrificeQueued || previous?.yourTurn !== true || !(previous.hp > 0) ||
            typeof SignatureCards === "undefined") return false;
        const card = previous.hand.find(card => String(card.uid) === String(event.action.uid));
        const signature = SignatureCards.get(card);
        if (!signature?.terminalSacrifice || previous.hp > previous.opponent.board.length * signature.terminalSacrifice ||
            (Number.isFinite(previous.mp) && previous.mp < card.cost)) return false;

        terminalSacrificeQueued = true;
        queueBoardDestruction(event, {
            sourceUID: card.uid, sourceBoardID: "friendly-board", targetBoardID: "enemy-board",
            destroyedCards: [], spawnedUIDs: [], variant: "fracture", signature, terminalWave: true,
            selfDamage: { side: "friendly", before: previous.hp, after: hp, delta: hp - previous.hp, terminal: true }
        }, previous, previous);
        return true;
    }

    function prepareLocalResult(type, parameters, result, previous) {
        if (!previous) return;
        const latest = GameState.getCurrent();
        const event = { local: true, action: { type, ...parameters } };
        const played = type === "PLAY" && typeof SignatureCards !== "undefined"
            ? previous.hand.find(card => String(card.uid) === String(parameters.uid)) : null;
        const sacrifice = played && SignatureCards.get(played)?.terminalSacrifice;
        if (sacrifice && result === "LAST_GAME_LOST" && (latest === previous || latest?.hp <= 0)) {
            queueTerminalSacrifice(event, previous);
            return;
        }
        if (!GameState.isValid(result) || result.stateCounter <= previous.stateCounter) return;

        const lethalSacrifice = sacrifice && Number.isFinite(result.hp) && result.hp <= 0;
        const spentFelCleave = type === "HERO_POWER" && previous.heroClass === "DemonHunter" &&
            previous.yourTurn === true && previous.heroPowerAlreadyUsed !== true && result.heroPowerAlreadyUsed === true;
        if (!lethalSacrifice && !spentFelCleave) return;

        const oldIDs = new Set((previous.latestActions ?? []).map(action => String(action.id)));
        if ((result.latestActions ?? []).some(action => !oldIDs.has(String(action.id)))) return;
        event.id = `local-${type}-${result.stateCounter}`;
        if (latest === previous) {
            process(event, { ...result, latestActions: [event] }, previous);
        } else if (latest?.stateCounter === result.stateCounter &&
            !(latest.latestActions ?? []).some(action => !oldIDs.has(String(action.id)))) {
            if (lethalSacrifice && latest.hp <= 0) queueTerminalSacrifice(event, previous, result.hp);
            if (spentFelCleave) {
                felPowerPlayedWithoutEvent = true;
                enqueue("HERO_POWER", { buttonID: "hero-power", variant: "power-fel", spawnedUIDs: [] });
                enqueue("FEL_DISCHARGE", { buttonID: "hero-power", boardID: "enemy-board" });
            }
        }
    }

    async function playHeroPower({ buttonID, variant, spawnedUIDs, healing }) {
        try {
            await Promise.resolve();
            const button = document.getElementById(buttonID);
            if (button?.isConnected) {
                playBuffPulse(button, variant);
                await new Promise(resolve => setTimeout(resolve, 225));
                if (spawnedUIDs.length) {
                    const target = document.getElementById(spawnedUIDs[0]);
                    if (target?.isConnected) {
                        await playBuffTransfer(button, target, `buff-particle ${variant}`,
                            BoardRenderer.getSummonDestination(target));
                    }
                }
            }
        } finally {
            try {
                await materializeSummons(spawnedUIDs, variant);
                if (healing) showHeroHealthChange(healing);
            } finally {
                applyHeroHealth(healing);
            }
        }
    }

    function queueOpponentFinisher(snapshot) {
        if (!snapshot || snapshot.yourTurn !== false || !Number.isFinite(snapshot.hp) ||
            snapshot.hp <= 0 || snapshot.board.some(card => card.mechanics?.includes("Taunt"))) return;

        // The terminal result can omit the last action. Only infer a continuation
        // of an observed enemy attack on this hero when one candidate remains.
        const lastEvent = [...(snapshot.latestActions ?? [])].sort((a, b) => b.id - a.id)[0];
        if (!lastEvent || lastObservedEnemyHeroAttack == null ||
            String(lastEvent.id) !== String(lastObservedEnemyHeroAttack) ||
            lastEvent.from !== snapshot.opponent.username ||
            lastEvent.action.type !== "ATTACK" || Number(lastEvent.action.targetuid) !== 0) return;

        const candidates = snapshot.opponent.board.filter(card =>
            String(card.uid) !== String(lastEvent.action.uid) &&
            Number.isFinite(card.atk) && card.atk >= snapshot.hp &&
            Number.isFinite(card.hp) && card.hp > 0 &&
            typeof card.state === "string" && card.state !== "SLEEP" &&
            !(card.mechanics ?? []).some(text => /^Cannot attack\b/i.test(text))
        );
        if (candidates.length !== 1) return;

        const [attacker] = candidates;
        if (!document.getElementById(attacker.uid)?.classList.contains("minion") ||
            !document.getElementById("friendly-hero")?.isConnected) return;

        prepareAttackEvent({
            from: snapshot.opponent.username,
            action: { type: "ATTACK", uid: attacker.uid, targetuid: 0 }
        }, { ...snapshot, hp: 0 }, snapshot);
    }

    function removeAndRecenter(element) {
        const board = element.parentElement;

        if (!board) return;

        const survivors = Array.from(board.children)
            .filter(child =>
                child !== element &&
                child.classList.contains("minion") &&
                !child.classList.contains("summon-pending") &&
                !child.classList.contains("animation-pending-removal")
            );

        const previousPositions = new Map();

        for (const minion of survivors) {
            previousPositions.set(
                minion,
                minion.getBoundingClientRect()
            );
        }

        element.remove();

        for (const minion of survivors) {
            const previous = previousPositions.get(minion);
            const current = minion.getBoundingClientRect();

            const dx = previous.left - current.left;
            const dy = previous.top - current.top;

            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
                continue;
            }

            minion.animate([
                {
                    translate: `${dx}px ${dy}px`
                },
                {
                    translate: "0px 0px"
                }
            ], {
                duration: 220,
                easing: "cubic-bezier(0.2, 0.8, 0.2, 1)"
            });
        }
    }

    async function playAreaDamage({
        sourceUID,
        waveOrigins,
        precedingSummonUIDs,
        visual,
        targets,
        heroHits,
        deathrattles = []
    }) {
        const deathAnimations = [];

        function applyTarget(target) {
            if (!target.healthHold && !target.shieldHold) return;

            const latest = GameState.getCurrent();
            const card = [...(latest?.board ?? []), ...(latest?.opponent.board ?? [])]
                .find(minion => String(minion.uid) === String(target.uid)) ?? target.after;

            if (target.healthHold) {
                releaseHealth(target.healthHold);
                target.healthHold = null;
                const health = target.element.querySelector(".card-hp");
                if (target.element.isConnected && health) {
                    const hp = getDisplayedHealth(target.uid, card.hp);
                    health.textContent = hp;
                    health.classList.toggle("is-damaged", hp < card.baseHP);
                }
            }

            if (target.shieldHold) {
                releaseShield(target.shieldHold);
                target.shieldHold = null;
                if (target.element.isConnected) BoardRenderer.updateShield(target.element, card);
            }
        }

        function animateDeath({ element }) {
            const animation = element.animate([
                { opacity: 1, scale: "1", offset: 0 },
                { opacity: 1, scale: "1.08", offset: 0.3 },
                { opacity: 0, scale: "0.7", offset: 1 }
            ], { duration: 450, easing: "ease-out", fill: "forwards" });
            deathAnimations.push(animation.finished.catch(() => {}));
        }

        async function playMissiles() {
            const tracks = targets.map(target => ({
                target, element: target.element, shields: target.shields, damage: target.damage
            }));
            for (const hit of heroHits) {
                tracks.push({ hit, element: document.getElementById(`${hit.side}-hero`), shields: 0, damage: -hit.delta });
            }
            const shots = [];
            for (let round = 0; round < 3; round++) {
                for (const track of tracks) {
                    if (round < track.shields + track.damage) shots.push({ track, round });
                }
            }
            // A lethal hero impact must be the last one in this presentation.
            const terminal = shots.findIndex(({ track, round }) => track.hit?.after === 0 && round === track.damage - 1);
            if (terminal >= 0) shots.push(shots.splice(terminal, 1)[0]);

            let previousImpact = Promise.resolve();
            const button = document.getElementById(sourceUID);
            const impacts = shots.map(({ track, round }, index) => {
                const flight = (async () => {
                    if (index > 0) await new Promise(resolve => setTimeout(resolve, index * 145));
                    await playArcaneMissile(button, track.element, index);
                })().catch(error => ({ error }));
                const impact = previousImpact.then(async () => {
                    const failure = await flight;
                    if (failure) throw failure.error;
                    const { target, hit, element, shields, damage } = track;
                    if (hit) {
                        if (round === damage - 1) {
                            showHeroHealthChange(hit, -1);
                        } else {
                            hit.hold.entry.before--;
                            const counter = document.getElementById(hit.hold.key);
                            if (counter) counter.textContent = getDisplayedHealth(hit.hold.key, hit.after);
                            playImpact(element, 0, 0);
                            showDamage(element, 1);
                        }
                        return;
                    }
                    if (round < shields) {
                        playShieldBreak(element);
                        if (round === shields - 1) {
                            releaseShield(target.shieldHold);
                            target.shieldHold = null;
                        } else {
                            target.shieldHold.entry.before--;
                        }
                        BoardRenderer.updateShield(element, target.after);
                        return;
                    }
                    if (round === shields + damage - 1) {
                        applyTarget(target);
                        if (target.died && element.isConnected) animateDeath(target);
                    } else {
                        target.healthHold.entry.before--;
                        const health = element.querySelector(".card-hp");
                        if (health) {
                            const hp = getDisplayedHealth(target.uid, target.after.hp);
                            health.textContent = hp;
                            health.classList.toggle("is-damaged", hp < target.after.baseHP);
                        }
                    }
                    showDamage(element, 1);
                    playImpact(element, 0, 0);
                });
                previousImpact = impact.catch(() => {});
                return impact;
            });
            const results = await Promise.allSettled(impacts);
            await Promise.all(deathAnimations);
            const failed = results.find(result => result.status === "rejected");
            if (failed) throw failed.reason;
        }

        try {
            // Allow reconciliation and the source's summon to finish first.
            await Promise.resolve();
            const summonUIDs = [...precedingSummonUIDs, sourceUID];
            await Promise.all(summonUIDs.map(uid => activeSummons.get(String(uid))));

            if (visual === "arcane-missiles") {
                await playMissiles();
                return;
            }
            if (visual === "fel-cleave") {
                const button = document.getElementById(sourceUID);
                const destinations = [...targets.map(target => target.element), ...heroHits.map(hit =>
                    document.getElementById(`${hit.side}-hero`))];
                const converging = destinations.length === 1;
                const bladeTargets = converging ? [destinations[0], destinations[0]] : destinations;
                const flights = await Promise.allSettled(bladeTargets.map((target, index) =>
                    playFelBlade(button, target, index, converging)));
                const failed = flights.find(flight => flight.status === "rejected");
                if (failed) throw failed.reason;
            } else if (visual === "fel-wave") {
                if (waveOrigins.length) {
                    for (const [index, { uid, rect }] of waveOrigins.entries()) {
                        if (index > 0) await new Promise(resolve => setTimeout(resolve, 120));
                        playFelWave(document.getElementById(uid), rect);
                    }
                } else {
                    playFelWave(document.getElementById(sourceUID));
                }
            } else {
                for (const target of targets) {
                    playFireEffect(target.element);
                }
                for (const hit of heroHits) {
                    playFireEffect(document.getElementById(`${hit.side}-hero`));
                }
            }

            // Give the effect time to spread before applying damage.
            if (visual !== "fel-cleave") {
                const impactDelay = visual === "fel-wave" ? 350 : 250;
                await new Promise(resolve => setTimeout(resolve, impactDelay));
            }

            heroHits.forEach(hit => showHeroHealthChange(hit));
            for (const target of targets) {
                const { element } = target;

                if (!element.isConnected) continue;

                if (target.shieldHold) {
                    playShieldBreak(element);
                }
                applyTarget(target);

                if (target.damage > 0) {
                    showDamage(element, target.damage);

                    playImpact(element, 0, 0);
                }

                if (target.died) animateDeath(target);
            }

            await Promise.all(deathAnimations);

            await new Promise(resolve => setTimeout(resolve, 250));

        } finally {
            try {
                heroHits.forEach(applyHeroHealth);
                for (const target of targets) {
                    applyTarget(target);
                    if (target.died && target.element.isConnected) {
                        removeAndRecenter(target.element);
                    }
                }
                await playDeathrattles(deathrattles);
            } finally {
                for (const deathrattle of deathrattles) {
                    for (const target of deathrattle.targets) {
                        releaseHealth(target.healthHold);
                    }
                }
            }
        }
    }

    function playSummon(element, variant) {
        if (!element?.isConnected) return;

        if (pendingSignatureArrivals.has(String(element.id))) {
            element.classList.add("signature-arrival-pending");
            return;
        }

        playSummonEffects(element, variant);

        const animation = element.animate([
            {
                scale: "0.45",
                opacity: 0,
                offset: 0
            },
            {
                scale: "0.85",
                opacity: 0.8,
                offset: 0.35
            },
            {
                scale: "1.12",
                opacity: 1,
                offset: 0.65
            },
            {
                scale: "0.97",
                opacity: 1,
                offset: 0.85
            },
            {
                scale: "1",
                opacity: 1,
                offset: 1
            }
        ], {
            duration: 450,
            easing: "ease-out"
        });

        const uid = String(element.id);

        const completion = animation.finished
            .catch(() => {})
            .finally(() => {
                if (activeSummons.get(uid) === completion) {
                    activeSummons.delete(uid);
                }
            });

        activeSummons.set(uid, completion);

        return completion;
    }

    async function playHeroDestruction(friendly) {
        const hero = document.getElementById(
            friendly ? "friendly-hero" : "enemy-hero"
        );

        const container = document.querySelector(".game-container");

        if (!hero || !container) return;

        // Set the defeated hero's health to zero
        const health = document.getElementById(
            friendly ? "friendly-hp" : "enemy-hp"
        );

        if (health) health.textContent = "0";

        // Shake and flash
        const shake = hero.animate([
            { translate: "0 0", filter: "brightness(1)" },
            { translate: "-6px 3px", filter: "brightness(1.5)" },
            { translate: "7px -4px", filter: "brightness(2)" },
            { translate: "-8px -2px", filter: "brightness(1.5)" },
            { translate: "6px 4px", filter: "brightness(2.5)" },
            { translate: "-3px 0", filter: "brightness(2)" },
            { translate: "0 0", filter: "brightness(4)" }
        ], {
            duration: 450,
            easing: "ease-in-out",
            fill: "forwards"
        });

        await shake.finished.catch(() => {});

        const heroRect = hero.getBoundingClientRect();
        const boardRect = container.getBoundingClientRect();

        const centerX =
            heroRect.left - boardRect.left + heroRect.width / 2;

        const centerY =
            heroRect.top - boardRect.top + heroRect.height / 2;

        // Create an explosion of fragments
        const particles = [];

        for (let i = 0; i < 32; i++) {
            const particle = document.createElement("div");

            particle.className = "hero-destruction-particle";

            const angle = Math.random() * Math.PI * 2;
            const distance =
                heroRect.width * (0.6 + Math.random() * 1.4);

            const dx = Math.cos(angle) * distance;
            const dy = Math.sin(angle) * distance;

            const size =
                heroRect.width * (0.04 + Math.random() * 0.10);

            particle.style.left = `${centerX}px`;
            particle.style.top = `${centerY}px`;
            particle.style.width = `${size}px`;
            particle.style.height = `${size}px`;

            container.appendChild(particle);

            const animation = particle.animate([
                {
                    transform: "translate(-50%, -50%) scale(1)",
                    opacity: 1
                },
                {
                    transform: `translate(${dx}px, ${dy}px)
                                rotate(${Math.random() * 720}deg)
                                scale(0.2)`,
                    opacity: 0
                }
            ], {
                duration: 650 + Math.random() * 250,
                easing: "cubic-bezier(0.1, 0.6, 0.3, 1)",
                fill: "forwards"
            });

            particles.push(
                animation.finished
                    .catch(() => {})
                    .finally(() => particle.remove())
            );
        }

        // Collapse and fade the hero portrait
        const destruction = hero.animate([
            {
                scale: "1",
                opacity: 1,
                filter: "brightness(4)"
            },
            {
                scale: "1.15",
                opacity: 0.8,
                filter: "brightness(2)"
            },
            {
                scale: "0.65",
                opacity: 0,
                filter: "brightness(0)"
            }
        ], {
            duration: 500,
            easing: "ease-out",
            fill: "forwards"
        });

        shake.cancel();

        await Promise.all([
            destruction.finished.catch(() => {}),
            ...particles
        ]);

        hero.style.visibility = "hidden";
        destruction.cancel();
    }
    

    const { prepareAttackEvent, playAttack } = AnimationCombat.create({
        prepareDeathrattle,
        playDeathrattles,
        removeAndRecenter,
        isControlTransferPending: uid => pendingControlTransfers.has(String(uid))
    });

        // Register animation handlers

        AnimationQueue.register("ATTACK", playAttack);

        AnimationQueue.register("DEFERRED_ATTACK", async preparation => {
            const attack = await preparation;

            if (attack) {
                await playAttack(attack);
            }
        });

        AnimationQueue.register("CARD_REVEAL", playEnemySummon);
        AnimationQueue.register("CARD_DRAW", playQueuedDraws);
        AnimationQueue.register("DISCARD", playDiscard);
        AnimationQueue.register("HAND_COSTS", playHandCosts);
        AnimationQueue.register("HERO_RESOURCES", playResourceChange);
        AnimationQueue.register("HERO_POWER", playHeroPower);
        AnimationQueue.register("TURN_END_HERO_DAMAGE", async hits => {
            try {
                await Promise.resolve();
                for (const hit of hits) {
                    await activeSummons.get(String(hit.sourceUID));
                    const source = document.getElementById(hit.sourceUID);
                    const hero = document.getElementById(`${hit.side}-hero`);
                    playBuffPulse(source, "power-shaman");
                    await playShamanLightning(source, hero, () => showHeroHealthChange(hit));
                }
            } finally {
                hits.forEach(applyHeroHealth);
            }
        });
        AnimationQueue.register("ARCANE_DISCHARGE", async ({ buttonID, boardID, count = 1 }) => {
            const button = document.getElementById(buttonID);
            const board = document.getElementById(boardID);
            await Promise.allSettled(Array.from({ length: count }, async (_, index) => {
                if (index) await new Promise(resolve => setTimeout(resolve, index * 105));
                await playArcaneMissile(button, board, index, false);
            }));
        });
        AnimationQueue.register("HERO_POWER_TRIGGER_CUES", async cues => {
            for (const { uid, variant } of cues) {
                try {
                    const element = document.getElementById(uid);
                    if (element?.isConnected) playBuffPulse(element, variant);
                } catch (error) {
                    console.warn("Hero Power trigger cue failed", error);
                }
                await new Promise(resolve => setTimeout(resolve, 140));
            }
        });
        AnimationQueue.register("FEL_DISCHARGE", ({ buttonID, boardID }) => {
            const source = document.getElementById(buttonID);
            const row = document.getElementById(boardID);
            return Promise.all([0, 1].map(index => playFelBlade(source, row, index, true, false)));
        });
        AnimationQueue.register("TRANSFORM", playTransforms);

        AnimationQueue.register("AREA_DAMAGE", playAreaDamage);

        AnimationQueue.register("HEALTH_BUFF", playHealthBuff);
        AnimationQueue.register("STAT_CHANGE", playStatChange);
        AnimationQueue.register("MECHANIC_GRANT", playMechanicGrant);
        AnimationQueue.register("SILENCE", playSilence);

        AnimationQueue.register("SPAWN_BATTLECRY", playSpawnBattlecry);
        AnimationQueue.register("SIGNATURE_TURN_SUMMON", playSignatureTurnSummon);
        AnimationQueue.register("DEATHRATTLE_SUMMON", materializeSummons);

        AnimationQueue.register("HERO_BATTLECRY", playHeroBattlecry);

        AnimationQueue.register("BOARD_DESTRUCTION", playBoardDestruction);


    return {
        process,
        renderMana,
        prepareTurnDraws,
        prepareLocalResult,
        isCardDrawPending: (side, key) => pendingCardDraws[side].has(key),
        queueOpponentFinisher,
        getDisplayedHealth,
        getDisplayedShield,
        waitUntilIdle,
        playHeroDestruction,
        playSummon,
        isControlTransferPending: uid => pendingControlTransfers.has(String(uid)),
        isSummonPending
    };

})();
