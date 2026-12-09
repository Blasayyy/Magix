const GameAnimations = (() => {

    const {
        enqueue,
        waitUntilIdle
    } = AnimationQueue;

    const pendingSummons = new Set();
    const activeSummons = new Map();
    const preparedDeathrattles = new Set();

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
        playHealingEffect,
        playBuffPulse,
        playBuffTransfer,
        playDestructionWave,
        playDisintegration,
        showDamage,
        playImpact,
        playShieldBreak,
        removeShield,
        playFireEffect,
        playSummonEffects
    } = AnimationEffects;

    function calculateCombatDamage(uid, targetuid, previous) {
        if (!previous) return null;

        const cards = [
            ...previous.board,
            ...previous.opponent.board
        ];

        const attacker = cards.find(
            card => Number(card.uid) === Number(uid)
        );

        if (!attacker) return null;

        const isHeroTarget = Number(targetuid) === 0;

        const defender = isHeroTarget
            ? null
            : cards.find(
                card => Number(card.uid) === Number(targetuid)
            );

        if (!isHeroTarget && !defender) return null;

        const hasDivineShield = card =>
            (card?.mechanics ?? []).some(
                mechanic =>
                    mechanic.toLowerCase().startsWith("divine shield")
            );

        const attackerShield = hasDivineShield(attacker);
        const defenderShield = hasDivineShield(defender);

        return {
            damageToAttacker: attackerShield
                ? 0
                : defender?.atk ?? 0,

            damageToDefender: defenderShield
                ? 0
                : attacker.atk,

            attackerShieldBroken:
                attackerShield && (defender?.atk ?? 0) > 0,

            defenderShieldBroken:
                defenderShield && attacker.atk > 0
        };
    }

    function captureCombatHealth(uid, targetuid, friendly, previous, current) {
        const holds = [];

        if (!previous) return holds;

        const previousCards = [
            ...previous.board,
            ...previous.opponent.board
        ];

        const currentCards = [
            ...current.board,
            ...current.opponent.board
        ];

        function captureMinion(cardUID) {
            const before = previousCards.find(
                card => Number(card.uid) === Number(cardUID)
            );

            const after = currentCards.find(
                card => Number(card.uid) === Number(cardUID)
            );

            if (!before) return;

            const afterHP = after?.hp ?? 0;

            if (before.hp !== afterHP) {
                holds.push({
                    ...holdHealth(cardUID, before.hp, afterHP),
                    baseHP: after?.baseHP ?? before.baseHP
                });
            }
        }

        captureMinion(uid);

        if (Number(targetuid) === 0) {
            const key = friendly ? "enemy-hp" : "friendly-hp";

            const before = friendly
                ? previous.opponent.hp
                : previous.hp;

            const after = friendly
                ? current.opponent.hp
                : current.hp;

            if (before !== after) {
                holds.push(holdHealth(key, before, after));
            }
        } else {
            captureMinion(targetuid);
        }

        return holds;
    }

    function isSummonPending(uid) {
        return pendingSummons.has(String(uid));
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

    function getBattlecry(card) {
        return (card?.mechanics ?? []).find(mechanic =>
            /^Battlecry\s*:/i.test(mechanic)
        ) ?? null;
    }

    function parseBattlecry(card) {
        const battlecry = getBattlecry(card);

        if (!battlecry) return null;

        const areaDamage = battlecry.match(
            /^Battlecry\s*:\s*Deal\s+(\d+)\s+to all enemy minions$/i
        );

        if (areaDamage) {
            return {
                type: "AREA_DAMAGE",
                amount: Number(areaDamage[1]),
                target: "ENEMY_MINIONS"
            };
        }

        const leech = battlecry.match(
            /^Battlecry\s*:\s*Leech\s+(\d+)\s+HP from the opponent's hero$/i
        );

        if (leech) {
            return {
                type: "LIFE_LEECH",
                amount: Number(leech[1])
            };
        }

        const selfDamage = battlecry.match(
            /^Battlecry\s*:\s*Deal\s+(\d+)\s+HP to your hero$/i
        );

        if (selfDamage) {
            return {
                type: "SELF_DAMAGE",
                amount: Number(selfDamage[1])
            };
        }

        return null;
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

            const pending = healthOverrides.get(healthKey);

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

    function prepareAreaDamage(event, ability, current, previous) {
        if (!previous) return;

        const friendly = event.from !== current.opponent.username;

        const previousTargets = friendly
            ? previous.opponent.board
            : previous.board;

        const currentTargets = friendly
            ? current.opponent.board
            : current.board;

        const targets = [];

        for (const before of previousTargets) {
            const after = currentTargets.find(
                card => Number(card.uid) === Number(before.uid)
            );

            const element = document.getElementById(before.uid);

            if (!element?.classList.contains("minion")) continue;

            if (element.classList.contains("animation-pending-removal")) {
                continue;
            }

            const died = !after;

            const hadShield = (before.mechanics ?? []).some(
                mechanic => /^Divine Shield/i.test(mechanic)
            );

            const hasShield = (after?.mechanics ?? []).some(
                mechanic => /^Divine Shield/i.test(mechanic)
            );

            const shieldBroken = hadShield && !hasShield && !died;

            const afterHP = after?.hp ?? 0;

            const damaged = afterHP < before.hp;

            if (!damaged && !shieldBroken) continue;

            if (died) {
                element.classList.add("animation-pending-removal");
            }

            const healthHold = damaged
                ? holdHealth(before.uid, before.hp, afterHP)
                : null;

            if (shieldBroken) {
                holdShield(before.uid);
            }

            targets.push({
                element,
                uid: before.uid,
                died,
                shieldBroken,
                healthHold,
                afterHP,
                baseHP: after?.baseHP ?? before.baseHP,
                damage: damaged ? ability.amount : 0
            });
        }

        if (targets.length === 0) return;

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
            sourceUID: event.action.uid,
            targets,
            deathrattles
        });
    }

    function debugDeathrattles(event, current, previous) {
        if (!previous) return;

        const previousCards = [
            ...previous.board,
            ...previous.opponent.board
        ];

        const currentUIDs = new Set(
            [...current.board, ...current.opponent.board]
                .map(card => Number(card.uid))
        );

        const deadCards = previousCards.filter(
            card => !currentUIDs.has(Number(card.uid))
        );

        for (const card of deadCards) {
            const deathrattles = (card.mechanics ?? []).filter(
                mechanic => /^Deathrattle\s*:/i.test(mechanic)
            );

            if (deathrattles.length === 0) continue;

            console.log("[Deathrattle Detected]", parseDeathrattle(card));

            console.log("[Deathrattle Debug]", {
                event,
                deadCard: card,
                deathrattles,
                friendly: previous.board.some(
                    minion => Number(minion.uid) === Number(card.uid)
                ),
                previousFriendlyHP: previous.hp,
                currentFriendlyHP: current.hp,
                previousEnemyHP: previous.opponent.hp,
                currentEnemyHP: current.opponent.hp
            });
        }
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

    function prepareSelfDamage(event, ability, current, previous) {
        if (!previous) return;

        const friendly = event.from !== current.opponent.username;
        const side = friendly ? "friendly" : "enemy";

        const before = friendly
            ? previous.hp
            : previous.opponent.hp;

        const after = friendly
            ? current.hp
            : current.opponent.hp;

        const damage = before - after;

        if (damage <= 0 || damage > ability.amount) return;

        const healthHold = holdHealth(
            `${side}-hp`,
            before,
            after
        );

        enqueue("SELF_DAMAGE", {
            sourceUID: event.action.uid,
            side,
            damage,
            healthHold
        });
    }

    async function playSelfDamage({
        sourceUID,
        side,
        damage,
        healthHold
    }) {
        try {
            // Wait for the board renderer and summon animation.
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));

            const container = document.querySelector(
                ".game-container"
            );

            const source = document.getElementById(sourceUID);

            const hero = document.getElementById(
                `${side}-hero`
            );

            if (source?.isConnected && hero?.isConnected) {
                const boardRect = container.getBoundingClientRect();
                const sourceRect = source.getBoundingClientRect();

                const origin = {
                    x: sourceRect.left - boardRect.left
                        + sourceRect.width / 2,

                    y: sourceRect.top - boardRect.top
                        + sourceRect.height / 2
                };

                await playFireball(origin, hero);
            }

            releaseHealth(healthHold);

            const health = document.getElementById(
                healthHold.key
            );

            if (health) {
                health.textContent = getDisplayedHealth(
                    healthHold.key,
                    healthHold.entry.after
                );
            }

            showDamage(hero, damage);
            playImpact(hero, 0, 0);

            await new Promise(
                resolve => setTimeout(resolve, 400)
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

        const targets = [];
        const deathrattles = [];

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

        const spawnedUIDs = afterCards
            .filter(card => !beforeUIDs.has(String(card.uid)))
            .map(card => String(card.uid));

        for (const uid of spawnedUIDs) {
            pendingSummons.add(uid);
        }

        enqueue("BOARD_DESTRUCTION", {
            sourceUID: source.uid,
            targets,
            deathrattles,
            spawnedUIDs
        });

        return true;
    }

    async function playBoardDestruction({
        sourceUID,
        targets,
        deathrattles,
        spawnedUIDs
    }) {
        try {
            await Promise.resolve();

            const source = document.getElementById(sourceUID);

            const sourceRect = source?.getBoundingClientRect();

            await playDestructionWave(source);

            const destructions = targets.map(async element => {
                if (!element.isConnected) return;

                const rect = element.getBoundingClientRect();

                const distance = sourceRect
                    ? Math.hypot(
                        rect.left + rect.width / 2
                            - sourceRect.left - sourceRect.width / 2,

                        rect.top + rect.height / 2
                            - sourceRect.top - sourceRect.height / 2
                    )
                    : 0;

                const delay = Math.min(distance * 0.5, 350);

                await new Promise(
                    resolve => setTimeout(resolve, delay)
                );

                await playDisintegration(element);
            });

            await Promise.all(destructions);

            // Remove the destroyed minions together.
            for (const element of targets) {
                if (element.isConnected) {
                    element.remove();
                }
            }

            // Resolve supported Deathrattles.
            await playDeathrattles(deathrattles);

        } finally {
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
            const summons = [];

            for (const uid of spawnedUIDs) {
                pendingSummons.delete(uid);

                const element = document.getElementById(uid);

                if (element?.isConnected) {
                    summons.push(
                        BoardRenderer.materializeMinion(element)
                    );
                }
            }

            await Promise.all(summons);
        }
    }

    function prepareTurnBuffs(event, current, previous) {
        if (!previous) return;
        if (event.action.type !== "END_TURN") return;
        if (previous.yourTurn === current.yourTurn) return;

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

    function prepareLifeLeech(event, ability, current, previous) {
        if (!previous) return;

        const friendly = event.from !== current.opponent.username;

        const receiverSide = friendly ? "friendly" : "enemy";
        const victimSide = friendly ? "enemy" : "friendly";

        const receiverBefore = friendly
            ? previous.hp
            : previous.opponent.hp;

        const receiverAfter = friendly
            ? current.hp
            : current.opponent.hp;

        const victimBefore = friendly
            ? previous.opponent.hp
            : previous.hp;

        const victimAfter = friendly
            ? current.opponent.hp
            : current.hp;

        const damage = victimBefore - victimAfter;
        const healing = receiverAfter - receiverBefore;

        // Avoid attributing unrelated HP changes to this ability.
        if (
            damage <= 0 ||
            damage > ability.amount ||
            healing < 0 ||
            healing > ability.amount
        ) {
            return;
        }

        const damageHold = holdHealth(
            `${victimSide}-hp`,
            victimBefore,
            victimAfter
        );

        const healingHold = healing > 0
            ? holdHealth(
                `${receiverSide}-hp`,
                receiverBefore,
                receiverAfter
            )
            : null;

        enqueue("LIFE_LEECH", {
            sourceUID: event.action.uid,
            receiverSide,
            victimSide,
            damage,
            healing,
            damageHold,
            healingHold
        });
    }

    async function playLifeLeech({
        sourceUID,
        receiverSide,
        victimSide,
        damage,
        healing,
        damageHold,
        healingHold
    }) {
        function applyHealth(hold) {
            if (!hold) return;

            releaseHealth(hold);

            const element = document.getElementById(hold.key);

            if (element) {
                element.textContent = getDisplayedHealth(
                    hold.key,
                    hold.entry.after
                );
            }
        }

        try {
            // Wait for rendering and the original summon.
            await Promise.resolve();
            await activeSummons.get(String(sourceUID));

            const source = document.getElementById(sourceUID);

            const victim = document.getElementById(
                `${victimSide}-hero`
            );

            const receiver = document.getElementById(
                `${receiverSide}-hero`
            );

            // Signal Battlecry activation.
            if (source?.isConnected) {
                playBuffPulse(source);
            }

            await new Promise(
                resolve => setTimeout(resolve, 250)
            );

            // Extract health from the opposing hero.
            applyHealth(damageHold);

            showDamage(victim, damage);
            playImpact(victim, 0, 0);

            // Transfer the stolen life energy.
            await playBuffTransfer(
                victim,
                receiver,
                "leech-particle"
            );

            // Restore health to the receiving hero.
            applyHealth(healingHold);

            if (healing > 0) {
                playHealingEffect(receiver);
                showDamage(receiver, healing, true);
            }

            await new Promise(
                resolve => setTimeout(
                    resolve,
                    healing > 0 ? 650 : 250
                )
            );

        } finally {
            releaseHealth(damageHold);

            if (healingHold) {
                releaseHealth(healingHold);
            }
        }
    }

    function prepareSpawnBattlecry(event, card, current, previous) {
        if (!previous || !card) return;

        const hasSpawnBattlecry = (card.mechanics ?? []).some(
            mechanic => /^Battlecry\s*:\s*(Spawn|Summon)\b/i
                .test(mechanic)
        );

        if (!hasSpawnBattlecry) return;

        const friendly = event.from !== current.opponent.username;

        const beforeBoard = friendly
            ? previous.board
            : previous.opponent.board;

        const afterBoard = friendly
            ? current.board
            : current.opponent.board;

        const previousUIDs = new Set(
            beforeBoard.map(minion => String(minion.uid))
        );

        const playedUIDs = new Set(
            (current.latestActions ?? [])
                .filter(action => action.action.type === "PLAY")
                .map(action => String(action.action.uid))
        );

        const spawnedCards = afterBoard.filter(minion =>
            !previousUIDs.has(String(minion.uid)) &&
            !playedUIDs.has(String(minion.uid)) &&
            String(minion.uid) !== String(card.uid)
        );

        if (spawnedCards.length !== 1) return;

        const spawnedUID = String(spawnedCards[0].uid);

        if (pendingSummons.has(spawnedUID)) return;

        pendingSummons.add(spawnedUID);

        enqueue("SPAWN_BATTLECRY", {
            sourceUID: card.uid,
            spawnedUID
        });
    }

    async function playSpawnBattlecry({
        sourceUID,
        spawnedUID
    }) {
        let materialized = false;

        function materialize() {
            if (materialized) return;

            materialized = true;
            pendingSummons.delete(String(spawnedUID));

            const element = document.getElementById(spawnedUID);

            if (element?.isConnected) {
                return BoardRenderer.materializeMinion(element);
            }
        }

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

            // Materialize the additional minion.
            await materialize();

        } finally {
            // Never leave the spawned minion permanently hidden.
            await materialize();
        }
    }

    function process(event, current, previous) {
        if (previous && event.action.type === "PLAY") {
            const playedCard = [
                ...current.board,
                ...current.opponent.board
            ].find(card =>
                String(card.uid) === String(event.action.uid)
            );

            if (Number(playedCard?.id) === 52) {
                const friendly =
                    event.from !== current.opponent.username;

                const beforeBoard = friendly
                    ? previous.board
                    : previous.opponent.board;

                const afterBoard = friendly
                    ? current.board
                    : current.opponent.board;

                console.log("[Conditional Buff Debug]", {
                    event,
                    playedCard,
                    oneAttackMinionsBefore: beforeBoard.filter(
                        card => card.atk === 1
                    ).length
                });

                console.table(afterBoard.map(card => {
                    const before = beforeBoard.find(
                        minion => minion.uid === card.uid
                    );

                    return {
                        id: card.id,
                        uid: card.uid,
                        previousATK: before?.atk,
                        currentATK: card.atk,
                        previousHP: before?.hp,
                        currentHP: card.hp,
                        previousBaseHP: before?.baseHP,
                        currentBaseHP: card.baseHP,
                        mechanics: card.mechanics?.join(", ")
                    };
                }));
            }
        }

        if (prepareBoardDestruction(event, current, previous)) {
            return;
        }

        prepareTurnBuffs(event, current, previous);
        debugDeathrattles(event, current, previous);
        if (event.action.type === "PLAY") {
            const playedCard = [
                ...current.board,
                ...current.opponent.board
            ].find(card => Number(card.uid) === Number(event.action.uid));
            const ability = parseBattlecry(playedCard);
            console.log("[Ability Debug]", {
                event: event,
                playedCard: playedCard,
                previousFriendlyBoard: previous?.board,
                currentFriendlyBoard: current.board,
                previousEnemyBoard: previous?.opponent.board,
                currentEnemyBoard: current.opponent.board,
                previousFriendlyHP: previous?.hp,
                currentFriendlyHP: current.hp,
                previousEnemyHP: previous?.opponent.hp,
                currentEnemyHP: current.opponent.hp
            });
            const card = current.opponent.board.find(
                card => Number(card.uid) === Number(event.action.uid)
            );

            if (
                event.from === current.opponent.username &&
                card
            ) {
                queueEnemySummon(card);
            }

            // Handle Battlecry minion spawning
            prepareSpawnBattlecry(
                event,
                playedCard,
                current,
                previous
            );

            if (ability?.type === "AREA_DAMAGE") {
                prepareAreaDamage(event, ability, current, previous);
            } else if (ability?.type === "LIFE_LEECH") {
                prepareLifeLeech(event, ability, current, previous);
            } else if (ability?.type === "SELF_DAMAGE") {
                prepareSelfDamage(event, ability, current, previous);
            }

            return;
        }
        if (event.action.type === "HERO_POWER") {
            if (event.from !== current.opponent.username || !previous) {
                return;
            }

            const previousUIDs = new Set(
                previous.opponent.board.map(card => Number(card.uid))
            );

            const playedUIDs = new Set(
                (current.latestActions ?? [])
                    .filter(action =>
                        action.from === current.opponent.username &&
                        action.action.type === "PLAY"
                    )
                    .map(action => Number(action.action.uid))
            );

            const summonedCards = current.opponent.board.filter(
                card =>
                    !previousUIDs.has(Number(card.uid)) &&
                    !playedUIDs.has(Number(card.uid))
            );

            for (const card of summonedCards) {
                queueEnemySummon(card);
            }

            return;
        }
        if (event.action.type !== "ATTACK") return;

        prepareAttackEvent(event, current, previous);
    }

    function prepareAttackEvent(event, current, previous) {
        const { uid, targetuid } = event.action;

        const attacker = document.getElementById(uid);

        const friendly = attacker
            ? Boolean(attacker.closest("#friendly-board"))
            : event.from !== current.opponent.username;

        const target = Number(targetuid) === 0
            ? document.getElementById(
                friendly ? "enemy-hero" : "friendly-hero"
            )
            : document.getElementById(targetuid);

        if (attacker?.classList.contains("minion") && target) {
            const attack = prepareAttack(event, current, previous);

            if (attack) {
                enqueue("ATTACK", attack);
            }

            return;
        }

        // Preserve existing dying minions before reconciliation.
        const survivingUIDs = new Set(
            [...current.board, ...current.opponent.board]
                .map(card => String(card.uid))
        );

        for (const element of [attacker, target]) {
            if (
                element?.classList.contains("minion") &&
                !survivingUIDs.has(element.id)
            ) {
                element.classList.add("animation-pending-removal");
            }
        }

        const preparation = Promise.resolve().then(() => {
            return prepareAttack(event, current, previous);
        });

        enqueue("DEFERRED_ATTACK", preparation);
    }

    function prepareAttack(event, current, previous) {
        const { uid, targetuid } = event.action;

        const damage = calculateCombatDamage(
            uid,
            targetuid,
            previous
        );

        const attacker = document.getElementById(uid);

        if (!attacker?.classList.contains("minion")) {
            console.warn("[Animation] Missing attacker", {
                event: event,
                previous: previous,
                current: current
            });

            return;
        }

        const friendly = Boolean(
            attacker.closest("#friendly-board")
        );

        const target = Number(targetuid) === 0
            ? document.getElementById(
                friendly ? "enemy-hero" : "friendly-hero"
            )
            : document.getElementById(targetuid);

        if (!target) {
            console.warn("[Animation] Missing target", {
                event: event,
                previous: previous,
                current: current
            });

            return;
        }

        const container = document.querySelector(
            ".game-container"
        );

        const clone = attacker.cloneNode(true);

        clone.removeAttribute("id");

        clone.classList.remove(
            "is-ready",
            "is-targetable",
            "is-targeting",
            "targeting-hover",
            "drag-over",
            "summon-pending",
            "animation-pending-removal",
            "animation-hidden"
        );
        

        clone.classList.add("animation-minion");

        clone.draggable = false;

        let targetClone = null;

        const targetDied =
            Number(targetuid) !== 0 &&
            ![...current.board, ...current.opponent.board]
                .some(card => Number(card.uid) === Number(targetuid));

        if (targetDied && target.classList.contains("minion")) {
            targetClone = target.cloneNode(true);
            target.classList.add("animation-pending-removal");

            targetClone.removeAttribute("id");

            targetClone.classList.remove(
                "is-ready",
                "is-targetable",
                "is-targeting",
                "targeting-hover",
                "drag-over",
                "animation-pending-removal",
                "animation-hidden",
                "summon-pending"
            );

            targetClone.classList.add("animation-minion");
            targetClone.classList.add("animation-dead-target");

            targetClone.draggable = false;

        }

        const attackerDied =
            ![...current.board, ...current.opponent.board]
                .some(card => Number(card.uid) === Number(uid));

        if (attackerDied) {
            attacker.classList.add("animation-pending-removal");
        }

        const healthHolds = captureCombatHealth(
            uid,
            targetuid,
            friendly,
            previous,
            current
        );

        const deathrattles = [];

        if (attackerDied) {
            const deathrattle = prepareDeathrattle(
                uid,
                current,
                previous
            );

            if (deathrattle) {
                deathrattles.push(deathrattle);
            }
        }

        if (targetDied) {
            const deathrattle = prepareDeathrattle(
                targetuid,
                current,
                previous
            );

            if (deathrattle) {
                deathrattles.push(deathrattle);
            }
        }

        if (damage?.attackerShieldBroken) {
            holdShield(uid);
        }

        if (damage?.defenderShieldBroken) {
            holdShield(targetuid);
        }

        return {
            container,
            attacker,
            attackerDied,
            clone,
            target,
            targetClone,
            damage,
            healthHolds,
            deathrattles
        };
    }

    function removeAndRecenter(element) {
        const board = element.parentElement;

        if (!board) return;

        const survivors = Array.from(board.children)
            .filter(child =>
                child !== element &&
                child.classList.contains("minion") &&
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

    function applyCombatHealth(healthHolds, attacker, clone, target, targetClone) {
        for (const hold of healthHolds) {
            releaseHealth(hold);

            const key = hold.key;
            const hp = hold.entry.after;

            if (key === "friendly-hp" || key === "enemy-hp") {
                const element = document.getElementById(key);

                if (element) {
                    element.textContent = hp;
                }

                continue;
            }

            const elements = [
                document.getElementById(key)
            ];

            if (String(attacker.id) === key) {
                elements.push(clone);
            }

            if (String(target.id) === key && targetClone) {
                elements.push(targetClone);
            }

            for (const element of elements) {
                const health = element?.querySelector(".card-hp");

                if (!health) continue;

                health.textContent = hp;

                health.classList.toggle(
                    "is-damaged",
                    hp < hold.baseHP
                );
            }
        }
    }

    function positionCombatClone(clone, rect, boardRect) {
        clone.style.left =
            `${rect.left - boardRect.left}px`;

        clone.style.top =
            `${rect.top - boardRect.top}px`;

        clone.style.width = `${rect.width}px`;
        clone.style.height = `${rect.height}px`;
    }

    async function playAreaDamage({
        sourceUID,
        targets,
        deathrattles = []
    }) {
        // Allow the current board reconciliation to finish.
        await Promise.resolve();

        // Wait for the source minion's summon animation, if active.
        await activeSummons.get(String(sourceUID));

        const deathAnimations = [];

        try {
            // Engulf all affected minions simultaneously.
            for (const target of targets) {
                playFireEffect(target.element);
            }

            // Let the flames build before applying damage.
            await new Promise(resolve => setTimeout(resolve, 250));

            for (const target of targets) {
                const { element } = target;

                if (!element.isConnected) continue;

                if (target.shieldBroken) {
                    playShieldBreak(element);
                    removeShield(element);
                }

                if (target.damage > 0) {
                    const health = element.querySelector(".card-hp");

                    if (health) {
                        health.textContent = target.afterHP;

                        health.classList.toggle(
                            "is-damaged",
                            target.afterHP < target.baseHP
                        );
                    }

                    showDamage(element, target.damage);

                    playImpact(element, 0, 0);
                }

                if (target.died) {
                    const animation = element.animate([
                        {
                            opacity: 1,
                            scale: "1",
                            offset: 0
                        },
                        {
                            opacity: 1,
                            scale: "1.08",
                            offset: 0.3
                        },
                        {
                            opacity: 0,
                            scale: "0.7",
                            offset: 1
                        }
                    ], {
                        duration: 450,
                        easing: "ease-out",
                        fill: "forwards"
                    });

                    deathAnimations.push(
                        animation.finished.catch(() => {})
                    );
                }
            }

            await Promise.all(deathAnimations);

            await new Promise(resolve => setTimeout(resolve, 250));

        } finally {
            for (const target of targets) {
                if (target.healthHold) {
                    releaseHealth(target.healthHold);
                }

                if (target.shieldBroken) {
                    releaseShield(target.uid);
                }

                if (target.died && target.element.isConnected) {
                    removeAndRecenter(target.element);
                }
            }
        }
        await playDeathrattles(deathrattles);
    }

    async function playAttack({
        container,
        attacker,
        attackerDied,
        clone,
        target,
        targetClone,
        damage,
        healthHolds,
        deathrattles = []
    }) {
        const boardRect = container.getBoundingClientRect();
        const attackerRect = attacker.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();

        const startX =
            attackerRect.left + attackerRect.width / 2;

        const startY =
            attackerRect.top + attackerRect.height / 2;

        const targetX =
            targetRect.left + targetRect.width / 2;

        const targetY =
            targetRect.top + targetRect.height / 2;

        const dx = targetX - startX;
        const dy = targetY - startY;

        positionCombatClone(clone, attackerRect, boardRect);

        if (targetClone) {
            positionCombatClone(targetClone, targetRect, boardRect);
            container.appendChild(targetClone);

            target.classList.add("animation-hidden");
        }

        container.appendChild(clone);

        attacker.classList.add("animation-hidden");

        let healthApplied = false;

        function applyHealth() {
            if (healthApplied) return;

            healthApplied = true;

            applyCombatHealth(
                healthHolds,
                attacker,
                clone,
                target,
                targetClone
            );
        }

        let shieldsApplied = false;

        function applyShields(animate = false) {
            if (shieldsApplied) return;

            shieldsApplied = true;

            if (damage?.attackerShieldBroken) {
                if (animate) {
                    playShieldBreak(clone);
                }

                releaseShield(attacker.id);

                removeShield(attacker);
                removeShield(clone);
            }

            if (damage?.defenderShieldBroken) {
                if (animate) {
                    playShieldBreak(targetClone ?? target);
                }

                releaseShield(target.id);

                removeShield(target);
                removeShield(targetClone);
            }
        }

        try {
            const animation = clone.animate([
                {
                    transform: "translate(0, 0)",
                    offset: 0,
                    easing: "ease-out"
                },
                {
                    transform:
                        `translate(${-dx * 0.12}px, ${-dy * 0.12}px)`,
                    offset: 0.25,
                    easing: "ease-in"
                },
                {
                    transform:
                        `translate(${dx * 0.85}px, ${dy * 0.85}px)`,
                    offset: 0.48,
                    easing: "ease-out"
                },
                {
                    transform:
                        `translate(${dx * 0.85}px, ${dy * 0.85}px)`,
                    opacity: 1,
                    offset: 0.55,
                    easing: "ease-out"
                },
                {
                    transform: attackerDied
                        ? `translate(${dx * 0.85}px, ${dy * 0.85}px) scale(0.85)`
                        : "translate(0, 0)",

                    opacity: attackerDied ? 0 : 1,

                    offset: 1
                }
            ], {
                duration: 600,
                fill: "forwards"
            });

            if (targetClone) {
                targetClone.animate([
                    {
                        opacity: 1,
                        transform: "scale(1)",
                        offset: 0
                    },
                    {
                        opacity: 1,
                        transform: "scale(1)",
                        offset: 0.48
                    },
                    {
                        opacity: 1,
                        transform: "scale(1.08)",
                        offset: 0.58
                    },
                    {
                        opacity: 0,
                        transform: "scale(0.85)",
                        offset: 0.85
                    },
                    {
                        opacity: 0,
                        transform: "scale(0.85)",
                        offset: 1
                    }
                ], {
                    duration: 600,
                    fill: "forwards"
                });
            }

            const impactTimer = setTimeout(() => {
                applyHealth();
                applyShields(true);
                playImpact(targetClone ?? target, dx, dy);

                if (damage) {
                    showDamage(
                        targetClone ?? target,
                        damage.damageToDefender
                    );

                    showDamage(
                        attacker,
                        damage.damageToAttacker
                    );
                }
            }, 288);

            await animation.finished;

            clearTimeout(impactTimer);

        } finally {
            applyHealth();
            clone.remove();
            targetClone?.remove();

            attacker.classList.remove("animation-hidden");

            if (attackerDied) {
                removeAndRecenter(attacker);
            }

            if (targetClone) {
                removeAndRecenter(target);
            }
        }
        await playDeathrattles(deathrattles);
    }

    function playSummon(element) {
        if (!element?.isConnected) return;

        playSummonEffects(element);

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
    

        // Register animation handlers

        AnimationQueue.register("ATTACK", playAttack);

        AnimationQueue.register("DEFERRED_ATTACK", async preparation => {
            const attack = await preparation;

            if (attack) {
                await playAttack(attack);
            }
        });

        AnimationQueue.register("CARD_REVEAL", playEnemySummon);

        AnimationQueue.register("AREA_DAMAGE", playAreaDamage);

        AnimationQueue.register("HEALTH_BUFF", playHealthBuff);

        AnimationQueue.register("SPAWN_BATTLECRY", playSpawnBattlecry);

        AnimationQueue.register("LIFE_LEECH", playLifeLeech);

        AnimationQueue.register("SELF_DAMAGE", playSelfDamage);

        AnimationQueue.register("BOARD_DESTRUCTION", playBoardDestruction);


    return {
        process,
        getDisplayedHealth,
        getDisplayedShield,
        waitUntilIdle,
        playHeroDestruction,
        playSummon,
        isSummonPending
    };

})();