const CardPreview = (() => {

    const HOVER_DELAY = 300;

    let timer = null;
    let preview = null;
    let activeMinion = null;

    function createElement(className, text) {
        const element = document.createElement("div");
        element.className = className;

        if (text !== undefined) {
            element.textContent = text;
        }

        return element;
    }

    function show(minion, card) {
        hide();

        const container = document.querySelector(".game-container");

        if (!container || !card || !minion.isConnected) return;

        activeMinion = minion;

        preview = createElement("card card-preview");

        CardArt.applyArtwork(preview, card);

        // Mana cost
        preview.appendChild(
            createElement("mana-cost", card.cost)
        );

        // Name
        const name = createElement("card-name");
        CardCatalog.applyName(name, card);
        preview.appendChild(name);

        // Original abilities
        const description = createElement("card-desc");
        const definition = CardDefinitions.get(card);

        for (const mechanic of definition.mechanics) {
            description.appendChild(
                createElement("card-ability", mechanic)
            );
        }

        preview.appendChild(description);

        // Current stats
        const stats = createElement("stats-div");

        stats.appendChild(
            createElement("card-attack", card.atk)
        );

        stats.appendChild(
            createElement("card-hp", card.hp)
        );

        preview.appendChild(stats);

        container.appendChild(preview);

        position(minion, container);
    }

    function position(minion, container) {
        const boardRect = container.getBoundingClientRect();
        const minionRect = minion.getBoundingClientRect();
        const previewRect = preview.getBoundingClientRect();

        const gap = boardRect.height * 0.02;

        let x = minionRect.right - boardRect.left + gap;

        let y = minionRect.top - boardRect.top
            + (minionRect.height - previewRect.height) / 2;

        // Switch sides if there isn't enough room
        if (x + previewRect.width > boardRect.width - gap) {
            x = minionRect.left - boardRect.left
                - previewRect.width - gap;
        }

        // Keep the preview inside the board
        x = Math.max(gap, Math.min(
            x,
            boardRect.width - previewRect.width - gap
        ));

        y = Math.max(gap, Math.min(
            y,
            boardRect.height - previewRect.height - gap
        ));

        preview.style.left = `${x}px`;
        preview.style.top = `${y}px`;
    }

    function hide() {
        clearTimeout(timer);
        timer = null;

        preview?.remove();
        preview = null;
        activeMinion = null;
    }

    function attach(minion, getCard) {
        minion.addEventListener("mouseenter", () => {
            hide();

            timer = setTimeout(() => {
                show(minion, getCard());
            }, HOVER_DELAY);
        });

        minion.addEventListener("mouseleave", hide);
        minion.addEventListener("dragstart", hide);
        minion.addEventListener("mousedown", hide);
    }

    function update() {
        if (activeMinion && !activeMinion.isConnected) {
            hide();
        }
    }

    window.addEventListener("resize", hide);

    return {
        attach,
        hide,
        update
    };
})();