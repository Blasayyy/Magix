const BoardRenderer = (() => {

    function reconcile(container, cards, createCard, updateCard) {
        const existingCards = new Map(
            Array.from(container.children).map(element => [
                element.id,
                element
            ])
        );

        const activeUIDs = new Set(
            cards.map(card => String(card.uid))
        );

        // Remove cards that no longer exist
        for (const [uid, element] of existingCards) {
            if (!activeUIDs.has(uid)) {
                element.remove();
                existingCards.delete(uid);
            }
        }

        // Create or update cards
        cards.forEach((card, index) => {
            const uid = String(card.uid);

            let element = existingCards.get(uid);

            if (!element) {
                element = createCard(card);
            }

            updateCard(element, card);

            // Maintain the correct card order
            const elementAtIndex = container.children[index];

            if (elementAtIndex !== element) {
                container.insertBefore(
                    element,
                    elementAtIndex ?? null
                );
            }
        });
    }

    function updateStats(element, card) {
        updateText(element, ".mana-cost", card.cost);
        updateText(element, ".card-attack", card.atk);
        updateText(element, ".card-hp", card.hp);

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

        const hasDivineShield = mechanics.some(
            mechanic => mechanic.toLowerCase()
                .startsWith("divine shield")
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

        element.draggable = canAttack;

        // Remove legacy inline highlighting
        element.style.boxShadow = "";
        element.style.borderRadius = "";

        // Dynamic visual states
        element.classList.toggle("is-ready", canAttack);
        element.classList.toggle("is-targetable", canBeTargeted);
        element.classList.toggle("is-sleeping", friendly && isSleeping);
        element.classList.toggle("has-stealth", hasStealth);
        element.classList.toggle("has-deathrattle", hasDeathrattle);
        element.classList.toggle("has-divine-shield", hasDivineShield);

        let shield = element.querySelector(".divine-shield");

        if (hasDivineShield && !shield) {
            shield = document.createElement("div");
            shield.className = "divine-shield";
            element.appendChild(shield);
        } else if (!hasDivineShield && shield) {
            shield.remove();
        }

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

        health?.classList.toggle(
            "is-damaged",
            card.hp < card.baseHP
        );
    }

    return {
        reconcile,
        updateStats,
        updateBoardCard
    };
})();