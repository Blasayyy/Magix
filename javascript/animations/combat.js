const AnimationCombat = (() => {
    function create({ prepareDeathrattle, playDeathrattles, removeAndRecenter, isControlTransferPending }) {
        const { enqueue } = AnimationQueue;
        const { holdHealth, releaseHealth, holdShield, releaseShield } = AnimationOverrides;
        const { playShieldBreak, playImpact, showDamage } = AnimationEffects;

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

            const attackerShield = StateDiff.countDivineShields(attacker);
            const defenderShield = StateDiff.countDivineShields(defender);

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

        function prepareAttackEvent(event, current, previous) {
            const { uid, targetuid } = event.action;

            const attacker = document.getElementById(uid);

            const friendly = event.from != null ? event.from !== current.opponent.username
                : !attacker || Boolean(attacker.closest("#friendly-board"));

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

            const friendly = event.from != null ? event.from !== current.opponent.username
                : Boolean(attacker.closest("#friendly-board"));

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
                "control-transfer-pending",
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
                    "control-transfer-pending",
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

            const previousCards = [...(previous?.board ?? []), ...(previous?.opponent.board ?? [])];
            const currentCards = [...current.board, ...current.opponent.board];
            const shieldHolds = [];
            for (const [broken, original, copy] of [
                [damage?.attackerShieldBroken, attacker, clone],
                [damage?.defenderShieldBroken, target, targetClone]
            ]) {
                if (!broken) continue;
                const before = previousCards.find(card => String(card.uid) === original.id);
                const after = currentCards.find(card => String(card.uid) === original.id);
                const count = StateDiff.countDivineShields(before);
                if (count <= StateDiff.countDivineShields(after)) continue;
                shieldHolds.push({
                    original, copy, before,
                    after: after ?? { ...before, mechanics: StateDiff.formatDivineShields(before.mechanics, 0) },
                    hold: holdShield(original.id, count)
                });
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
                shieldHolds,
                deathrattles,
                followAttacker: isControlTransferPending(uid),
                followTarget: isControlTransferPending(targetuid)
            };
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

        async function playAttack({
            container,
            attacker,
            attackerDied,
            clone,
            target,
            targetClone,
            damage,
            healthHolds,
            shieldHolds,
            deathrattles = [],
            followAttacker,
            followTarget
        }) {
            const originalAttacker = attacker;
            const originalTarget = target;
            if (followAttacker) attacker = document.getElementById(attacker.id) ?? attacker;
            if (followTarget) target = document.getElementById(target.id) ?? target;
            for (const shield of shieldHolds) {
                if (shield.original === originalAttacker) shield.original = attacker;
                if (shield.original === originalTarget) shield.original = target;
            }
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

                const latest = GameState.getCurrent();
                const cards = [...(latest?.board ?? []), ...(latest?.opponent.board ?? [])];
                for (const { original, copy, after, hold } of shieldHolds) {
                    try {
                        if (animate) playShieldBreak(copy ?? original);
                    } finally {
                        releaseShield(hold);
                        const card = cards.find(card => String(card.uid) === original.id) ?? after;
                        BoardRenderer.updateShield(original, card);
                        if (copy) BoardRenderer.updateShield(copy, card);
                    }
                }
            }

            let impactTimer;
            try {
                for (const { copy, before } of shieldHolds) {
                    if (copy) BoardRenderer.updateShield(copy, before);
                }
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

                impactTimer = setTimeout(() => {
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

            } finally {
                clearTimeout(impactTimer);
                applyHealth();
                applyShields();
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

        return { prepareAttackEvent, playAttack };
    }
    return { create };
})();
