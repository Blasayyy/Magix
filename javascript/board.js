const BoardRenderer = (() => {

    const initializedBoards = new WeakSet();
    const silencedCards = new WeakMap();
    const transferSlots = new WeakMap();

    function capturePositions(container) {
        const positions = new Map();

        for (const element of container.children) {
            if (
                element.classList.contains("minion") &&
                !element.classList.contains("animation-pending-removal") &&
                !element.classList.contains("summon-pending")
            ) {
                positions.set(
                    element,
                    element.getBoundingClientRect()
                );
            }
        }

        return positions;
    }

    function animateReposition(container, previousPositions) {
        for (const [element, previous] of previousPositions) {
            if (
                element.parentElement !== container ||
                element.classList.contains("animation-pending-removal") ||
                element.classList.contains("summon-pending")
            ) {
                continue;
            }

            const current = element.getBoundingClientRect();

            const dx = previous.left - current.left;
            const dy = previous.top - current.top;

            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
                continue;
            }

            element.animate([
                {
                    translate: `${dx}px ${dy}px`
                },
                {
                    translate: "0px 0px"
                }
            ], {
                duration: 250,
                easing: "cubic-bezier(0.2, 0.8, 0.2, 1)"
            });
        }
    }

    function reserveTransferSlot(minion) {
        const slot = document.createElement("div");
        slot.className = "control-transfer-slot";
        transferSlots.set(minion, slot);

        return () => {
            transferSlots.delete(minion);
            const row = slot.parentElement;
            if (!row) return;
            const previousPositions = capturePositions(row);
            slot.remove();
            animateReposition(row, previousPositions);
        };
    }

    function reconcile(container, cards, createCard, updateCard) {
        const isInitialRender = !initializedBoards.has(container);
        const existingCards = new Map(
            Array.from(container.children)
                .filter(element => !element.classList.contains("control-transfer-slot"))
                .map(element => [element.id, element])
        );

        const previousPositions = capturePositions(container);

        const summonedMinions = [];

        const activeUIDs = new Set(
            cards.map(card => String(card.uid))
        );

        // Remove cards that no longer exist,
        // unless a death animation is still playing
        for (const [uid, element] of existingCards) {
            if (!activeUIDs.has(uid)) {
                if (!element.classList.contains("animation-pending-removal")) {
                    const slot = transferSlots.get(element);
                    if (slot) container.insertBefore(slot, element);
                    element.remove();
                }

                existingCards.delete(uid);
            }
        }

        // Create or update cards
        cards.forEach((card, index) => {
            const uid = String(card.uid);

            let element = existingCards.get(uid);

            const isNewCard = !element;

            if (isNewCard) {
                element = createCard(card);
            }

            updateCard(element, card);
            if (element.classList.contains("minion")) {
                element.classList.toggle("control-transfer-pending", GameAnimations.isControlTransferPending(uid));
            }

            // Maintain the correct card order
            const activeElements = Array.from(container.children)
                .filter(child =>
                    !child.classList.contains("animation-pending-removal") &&
                    !child.classList.contains("control-transfer-slot")
                );

            const elementAtIndex = activeElements[index];

            if (elementAtIndex !== element) {
                container.insertBefore(
                    element,
                    elementAtIndex ?? null
                );
            }

            if (
                isNewCard &&
                !isInitialRender &&
                element.classList.contains("minion")
            ) {
                if (!element.classList.contains("control-transfer-pending") && GameAnimations.isSummonPending(uid)) {
                    element.classList.add("summon-pending");
                }

                summonedMinions.push(element);
            }
        });

        if (summonedMinions.length > 0) {
            animateReposition(container, previousPositions);

            for (const element of summonedMinions) {
                if (!element.classList.contains("summon-pending") &&
                    !element.classList.contains("control-transfer-pending")) {
                    GameAnimations.playSummon(element);
                }
            }
        }

        initializedBoards.add(container);
    }

    function getSummonDestination(element) {
        if (!element.classList.contains("summon-pending")) return element.getBoundingClientRect();
        // Measure the final flex slot without painting or releasing the pending summon.
        element.classList.remove("summon-pending");
        try {
            return element.getBoundingClientRect();
        } finally {
            element.classList.add("summon-pending");
        }
    }

    function materializeMinion(element, variant) {
        const container = element?.parentElement;

        if (!container) return;

        const previousPositions = capturePositions(container);

        element.classList.remove("summon-pending");

        animateReposition(container, previousPositions);

        if (!element.classList.contains("animation-pending-removal")) {
            return GameAnimations.playSummon(element, variant);
        }
    }

    function updateStats(element, card) {
        updateText(element, ".mana-cost", AnimationOverrides.getDisplayedMechanic(card.uid, "Hand Cost", card.cost));
        updateText(element, ".card-attack",
            AnimationOverrides.getDisplayedAttack(card.uid, card.atk));
        const displayedHP = GameAnimations.getDisplayedHealth(
            card.uid,
            card.hp
        );

        updateText(element, ".card-hp", displayedHP);
        updateDescription(element, card);
    }

    function updateDescription(element, card, mechanics = card.mechanics) {
        const description = element.querySelector(".card-desc");
        if (!description) return;
        const count = AnimationOverrides.getDisplayedShieldCount(card.uid, StateDiff.countDivineShields(card));
        const labels = StateDiff.formatDivineShields(mechanics, count).filter(text => !StateDiff.isConfusionStatus(text));
        if (AnimationOverrides.getDisplayedMechanic(card.uid, "Confusion", StateDiff.isConfused(card))) {
            labels.push("Confused");
        }
        const existing = Array.from(description.children, child => child.textContent);
        if (existing.length === labels.length && existing.every((text, index) => text === labels[index])) {
            return;
        }
        description.replaceChildren();
        for (const label of labels) {
            const ability = document.createElement("div");
            ability.className = "card-ability";
            ability.textContent = label;
            description.appendChild(ability);
        }
    }

    function updateText(element, selector, value) {
        const node = element.querySelector(selector);

        if (node && node.textContent !== String(value)) {
            node.textContent = value;
        }
    }

    function updateShield(element, card) {
        const count = AnimationOverrides.getDisplayedShieldCount(card.uid, StateDiff.countDivineShields(card));
        const hasDivineShield = count > 0;
        element.classList.toggle("has-divine-shield", hasDivineShield);

        let shield = element.querySelector(".divine-shield");
        if (hasDivineShield && !shield) {
            shield = document.createElement("div");
            shield.className = "divine-shield";
            element.appendChild(shield);
        } else if (!hasDivineShield && shield) {
            shield.remove();
        }
        if (hasDivineShield) shield.classList.toggle("is-stacked", count > 1);
        updateDescription(element, card);
        CardPreview.update();
    }

    function updateStealth(element, card) {
        const hasStealth = AnimationOverrides.getDisplayedMechanic(
            card.uid, "Stealth", (card.mechanics ?? []).includes("Stealth") || card.state === "STEALTH"
        );
        element.classList.toggle("has-stealth", hasStealth);
        const stealth = element.querySelector(".stealth-effect");
        if (hasStealth && !stealth) {
            const overlay = document.createElement("div");
            overlay.className = "stealth-effect";
            element.appendChild(overlay);
        } else if (!hasStealth && stealth) {
            stealth.remove();
        }
    }

    function updateConfusion(element, card) {
        const visible = AnimationOverrides.getDisplayedMechanic(card.uid, "Confusion", StateDiff.isConfused(card));
        const marker = element.querySelector(".confusion-mark");
        if (visible === Boolean(marker)) return;
        if (visible) {
            const badge = document.createElement("div");
            badge.className = "confusion-mark";
            badge.title = "Confused";
            element.appendChild(badge);
        } else {
            marker.remove();
        }
        updateDescription(element, card);
        CardPreview.update();
    }

    function isSilenced(element, card) {
        const observed = silencedCards.get(element);
        const actual = (observed && observed.uid === card.uid && observed.id === card.id) ||
            (card.mechanics ?? []).includes("Silenced");
        return AnimationOverrides.getDisplayedMechanic(card.uid, "Silenced", actual);
    }

    function updateSilenced(element, card) {
        const observed = silencedCards.get(element);
        if (observed && (observed.uid !== card.uid || observed.id !== card.id)) {
            silencedCards.delete(element);
        }
        const silenced = isSilenced(element, card);
        element.classList.toggle("is-silenced", silenced);
        const marker = element.querySelector(".silenced-mark");
        if (silenced && !marker) {
            const badge = document.createElement("div");
            badge.className = "silenced-mark";
            badge.title = "Silenced";
            element.appendChild(badge);
        } else if (!silenced && marker) {
            marker.remove();
        }
    }

    function markSilenced(element, card) {
        silencedCards.set(element, { uid: card.uid, id: card.id });
        updateSilenced(element, card);
    }

    function updateBoardCard(element, card, friendly) {
        const mechanics = card.mechanics ?? [];
        const yourTurn = GameState.getCurrent()?.yourTurn === true;

        const hasTaunt = mechanics.includes("Taunt");

        const hasStealth =
            mechanics.includes("Stealth") ||
            card.state === "STEALTH";

        const hasDeathrattle = AnimationOverrides.getDisplayedMechanic(
            card.uid, "Deathrattle",
            mechanics.some(mechanic => mechanic.toLowerCase().startsWith("deathrattle"))
        );

        const isSleeping = card.state === "SLEEP";

        const canAttack =
            friendly &&
            yourTurn &&
            !isSleeping;

        const canBeTargeted =
            !friendly &&
            yourTurn &&
            !hasStealth &&
            (!enemyHasTaunt || hasTaunt);

        element.draggable = false;

        // Remove legacy inline highlighting
        element.style.boxShadow = "";
        element.style.borderRadius = "";

        // Dynamic visual states
        element.classList.toggle("is-ready", canAttack);
        element.classList.toggle("is-targetable", canBeTargeted);
        element.classList.toggle("is-sleeping", friendly && isSleeping);
        element.classList.toggle("has-deathrattle", hasDeathrattle);
        updateShield(element, card);
        updateStealth(element, card);
        updateConfusion(element, card);
        updateSilenced(element, card);

        // Damaged health
        const health = element.querySelector(".card-hp");

        const displayedHP = GameAnimations.getDisplayedHealth(
            card.uid,
            card.hp
        );

        health?.classList.toggle(
            "is-damaged",
            displayedHP < card.baseHP
        );
    }

    return {
        getSummonDestination,
        reserveTransferSlot,
        reconcile,
        updateStats,
        updateDescription,
        updateShield,
        updateStealth,
        updateConfusion,
        markSilenced,
        isSilenced,
        updateBoardCard,
        materializeMinion
    };
})();
