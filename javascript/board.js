const BoardRenderer = (() => {

    const initializedBoards = new WeakSet();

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

    function reconcile(container, cards, createCard, updateCard) {
        const isInitialRender = !initializedBoards.has(container);
        const existingCards = new Map(
            Array.from(container.children).map(element => [
                element.id,
                element
            ])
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

            // Maintain the correct card order
            const activeElements = Array.from(container.children)
                .filter(child =>
                    !child.classList.contains("animation-pending-removal")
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
                if (GameAnimations.isSummonPending(uid)) {
                    element.classList.add("summon-pending");
                }

                summonedMinions.push(element);
            }
        });

        if (summonedMinions.length > 0) {
            animateReposition(container, previousPositions);

            for (const element of summonedMinions) {
                if (!element.classList.contains("summon-pending")) {
                    GameAnimations.playSummon(element);
                }
            }
        }

        initializedBoards.add(container);
    }

    function materializeMinion(element) {
        const container = element?.parentElement;

        if (!container) return;

        const previousPositions = capturePositions(container);

        element.classList.remove("summon-pending");

        animateReposition(container, previousPositions);

        if (!element.classList.contains("animation-pending-removal")) {
            return GameAnimations.playSummon(element);
        }
    }

    function updateStats(element, card) {
        updateText(element, ".mana-cost", card.cost);
        updateText(element, ".card-attack",
            AnimationOverrides.getDisplayedAttack(card.uid, card.atk));
        const displayedHP = GameAnimations.getDisplayedHealth(
            card.uid,
            card.hp
        );

        updateText(element, ".card-hp", displayedHP);

        const description = element.querySelector(".card-desc");
        const mechanics = card.mechanics ?? [];

        if (description) {
            const existing = Array.from(description.children)
                .map(child => child.textContent);

            if (JSON.stringify(existing) !== JSON.stringify(mechanics)) {
                description.replaceChildren();

                for (const mechanic of mechanics) {
                    const ability = document.createElement("div");
                    ability.className = "card-ability";
                    ability.textContent = mechanic;
                    description.appendChild(ability);
                }
            }
        }
    }

    function updateText(element, selector, value) {
        const node = element.querySelector(selector);

        if (node && node.textContent !== String(value)) {
            node.textContent = value;
        }
    }

    function updateShield(element, card) {
        const hasDivineShield = GameAnimations.getDisplayedShield(
            card.uid,
            (card.mechanics ?? []).some(
                mechanic => mechanic.toLowerCase().startsWith("divine shield")
            )
        );
        element.classList.toggle("has-divine-shield", hasDivineShield);

        const shield = element.querySelector(".divine-shield");
        if (hasDivineShield && !shield) {
            const overlay = document.createElement("div");
            overlay.className = "divine-shield";
            element.appendChild(overlay);
        } else if (!hasDivineShield && shield) {
            shield.remove();
        }
    }

    function updateBoardCard(element, card, friendly) {
        const mechanics = card.mechanics ?? [];
        const yourTurn = GameState.getCurrent()?.yourTurn === true;

        const hasTaunt = mechanics.includes("Taunt");

        const hasStealth =
            mechanics.includes("Stealth") ||
            card.state === "STEALTH";

        const hasDeathrattle = mechanics.some(
            mechanic => mechanic.toLowerCase().startsWith("deathrattle")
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
        element.classList.toggle("has-stealth", hasStealth);
        element.classList.toggle("has-deathrattle", hasDeathrattle);
        updateShield(element, card);

        let stealth = element.querySelector(".stealth-effect");

        if (hasStealth && !stealth) {
            stealth = document.createElement("div");
            stealth.className = "stealth-effect";
            element.appendChild(stealth);
        } else if (!hasStealth && stealth) {
            stealth.remove();
        }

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
        reconcile,
        updateStats,
        updateShield,
        updateBoardCard,
        materializeMinion
    };
})();
