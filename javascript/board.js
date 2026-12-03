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
        const hasStealth = mechanics.includes("Stealth");

        const canAttack =
            friendly &&
            yourTurn &&
            card.state !== "SLEEP";

        const canBeTargeted =
            !friendly &&
            yourTurn &&
            !hasStealth &&
            (!enemyHasTaunt || hasTaunt);

        element.draggable = canAttack;

        // Reset previous visual properties
        element.style.boxShadow = "";
        element.style.borderRadius = "";

        if (canAttack) {
            element.style.boxShadow = "0px 0px 10px green";
        }

        if (canBeTargeted) {
            element.style.boxShadow = "0px 0px 10px yellow";
        }

        if (hasStealth) {
            element.style.boxShadow = "0px 0px 20px black";
            element.style.borderRadius = "20px";
        }
    }

    return {
        reconcile,
        updateStats,
        updateBoardCard
    };
})();