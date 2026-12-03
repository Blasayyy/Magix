const GameAnimations = (() => {

    const queue = [];

    let playing = false;

    const healthOverrides = new Map();
    const shieldOverrides = new Map();

    function holdShield(uid) {
        const key = String(uid);

        shieldOverrides.set(
            key,
            (shieldOverrides.get(key) ?? 0) + 1
        );
    }

    function releaseShield(uid) {
        const key = String(uid);
        const count = shieldOverrides.get(key) ?? 0;

        if (count <= 1) {
            shieldOverrides.delete(key);
        } else {
            shieldOverrides.set(key, count - 1);
        }
    }

    function getDisplayedShield(uid, actualShield) {
        return shieldOverrides.has(String(uid)) || actualShield;
    }

    function getDisplayedHealth(key, actualHealth) {
        const pending = healthOverrides.get(String(key));

        return pending?.[0]?.before ?? actualHealth;
    }

    function holdHealth(key, before, after) {
        key = String(key);

        if (!healthOverrides.has(key)) {
            healthOverrides.set(key, []);
        }

        const entry = { before, after };

        healthOverrides.get(key).push(entry);

        return { key, entry };
    }

    function releaseHealth(hold) {
        const pending = healthOverrides.get(hold.key);

        if (!pending) return;

        const index = pending.indexOf(hold.entry);

        if (index !== -1) {
            pending.splice(index, 1);
        }

        if (pending.length === 0) {
            healthOverrides.delete(hold.key);
        }
    }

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

    function process(event, current, previous) {
        if (event.action.type !== "ATTACK") return;

        const { uid, targetuid } = event.action;

        const damage = calculateCombatDamage(
            uid,
            targetuid,
            previous
        );

        const attacker = document.getElementById(uid);

        if (!attacker?.classList.contains("minion")) {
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

        if (!target) return;

        const container = document.querySelector(
            ".game-container"
        );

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

        const clone = attacker.cloneNode(true);

        clone.removeAttribute("id");

        clone.classList.remove(
            "is-ready",
            "is-targetable",
            "is-targeting",
            "targeting-hover",
            "drag-over"
        );

        clone.classList.add("animation-minion");

        clone.draggable = false;

        clone.style.left =
            `${attackerRect.left - boardRect.left}px`;

        clone.style.top =
            `${attackerRect.top - boardRect.top}px`;

        clone.style.width = `${attackerRect.width}px`;
        clone.style.height = `${attackerRect.height}px`;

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
                "animation-hidden"
            );

            targetClone.classList.add("animation-minion");
            targetClone.classList.add("animation-dead-target");

            targetClone.draggable = false;

            targetClone.style.left =
                `${targetRect.left - boardRect.left}px`;

            targetClone.style.top =
                `${targetRect.top - boardRect.top}px`;

            targetClone.style.width = `${targetRect.width}px`;
            targetClone.style.height = `${targetRect.height}px`;

            container.appendChild(targetClone);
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

        if (damage?.attackerShieldBroken) {
            holdShield(uid);
        }

        if (damage?.defenderShieldBroken) {
            holdShield(targetuid);
        }

        queue.push({
            container,
            attacker,
            attackerDied,
            clone,
            target,
            targetClone,
            damage,
            healthHolds,
            dx: targetX - startX,
            dy: targetY - startY
        });

        playQueue();
    }

    async function playQueue() {
        if (playing) return;

        playing = true;

        try {
            while (queue.length > 0) {
                const animation = queue.shift();

                try {
                    await playAttack(animation);
                } catch (error) {
                    console.error(
                        "[GameAnimations] Attack failed:",
                        error
                    );
                }
            }
        } finally {
            playing = false;
        }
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

    function showDamage(target, amount) {
        if (!target?.isConnected || !(amount > 0)) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();

        const indicator = document.createElement("div");

        indicator.className = "damage-indicator";
        indicator.textContent = `-${amount}`;

        indicator.style.left = `${
            targetRect.left - boardRect.left + targetRect.width / 2
        }px`;

        indicator.style.top = `${
            targetRect.top - boardRect.top + targetRect.height / 2
        }px`;

        container.appendChild(indicator);

        const animation = indicator.animate([
            {
                transform: "translate(-50%, -50%) scale(0.4)",
                opacity: 0,
                offset: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1.3)",
                opacity: 1,
                offset: 0.15
            },
            {
                transform: "translate(-50%, -65%) scale(1)",
                opacity: 1,
                offset: 0.35
            },
            {
                transform: "translate(-50%, -100%) scale(1)",
                opacity: 1,
                offset: 0.65
            },
            {
                transform: "translate(-50%, -160%) scale(0.9)",
                opacity: 0,
                offset: 1
            }
        ], {
            duration: 900,
            easing: "ease-out"
        });

        animation.finished
            .catch(() => {})
            .finally(() => indicator.remove());
    }

    function playImpact(target, dx, dy) {
        if (!target?.isConnected) return;

        const distance = Math.hypot(dx, dy) || 1;
        const recoil = target.getBoundingClientRect().height * 0.08;

        const recoilX = (dx / distance) * recoil;
        const recoilY = (dy / distance) * recoil;

        target.animate([
            {
                translate: "0px 0px"
            },
            {
                translate: `${recoilX}px ${recoilY}px`,
                offset: 0.25
            },
            {
                translate: `${-recoilX * 0.3}px ${-recoilY * 0.3}px`,
                offset: 0.6
            },
            {
                translate: "0px 0px"
            }
        ], {
            duration: 250,
            easing: "ease-out"
        });

        target.animate([
            {
                filter: "brightness(1)"
            },
            {
                filter: "brightness(1.8)",
                offset: 0.15
            },
            {
                filter: "brightness(1.3)",
                offset: 0.4
            },
            {
                filter: "brightness(1)"
            }
        ], {
            duration: 200,
            easing: "ease-out"
        });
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

    function playShieldBreak(element) {
        if (!element?.isConnected) return;

        const shield = element.querySelector(".divine-shield");

        if (!shield) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const shieldRect = shield.getBoundingClientRect();

        const effect = shield.cloneNode(true);

        effect.classList.add("shield-break-effect");

        effect.style.left = `${shieldRect.left - boardRect.left}px`;
        effect.style.top = `${shieldRect.top - boardRect.top}px`;
        effect.style.width = `${shieldRect.width}px`;
        effect.style.height = `${shieldRect.height}px`;

        container.appendChild(effect);

        const animation = effect.animate([
            {
                transform: "scale(1)",
                opacity: 1,
                filter: "brightness(1.5)",
                offset: 0
            },
            {
                transform: "scale(1.15)",
                opacity: 1,
                filter: "brightness(3)",
                offset: 0.2
            },
            {
                transform: "scale(1.4)",
                opacity: 0.6,
                filter: "brightness(2)",
                offset: 0.5
            },
            {
                transform: "scale(1.7)",
                opacity: 0,
                filter: "brightness(1.5)",
                offset: 1
            }
        ], {
            duration: 400,
            easing: "ease-out"
        });

        animation.finished
            .catch(() => {})
            .finally(() => effect.remove());
    }

    function removeShield(element) {
        if (!element) return;

        element.classList.remove("has-divine-shield");
        element.querySelector(".divine-shield")?.remove();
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
        dx,
        dy
    }) {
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
    }

    return {
        process,
        getDisplayedHealth,
        getDisplayedShield
    };

})();