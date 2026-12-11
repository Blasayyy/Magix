const CardPreview = (() => {

    const HOVER_DELAY = 300;

    let timer = null;
    let preview = null;
    let activeMinion = null;
    let activeCard = null;

    function show(minion, getCard) {
        hide();

        const card = getCard();
        const container = document.querySelector(".game-container");

        if (!container || !card || !minion.isConnected) return;

        activeMinion = minion;
        activeCard = getCard;

        preview = CardRenderer.create(card);
        preview.classList.add("card-preview");
        updateDescription(card);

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
        activeCard = null;
    }

    function attach(minion, getCard) {
        minion.addEventListener("mouseenter", () => {
            hide();

            timer = setTimeout(() => {
                show(minion, getCard);
            }, HOVER_DELAY);
        });

        minion.addEventListener("mouseleave", hide);
        minion.addEventListener("dragstart", hide);
        minion.addEventListener("mousedown", hide);
    }

    function update() {
        if (!activeMinion) return;
        const card = activeMinion.isConnected && activeCard();
        if (!card) hide();
        else updateDescription(card);
    }

    function updateDescription(card) {
        const silenced = BoardRenderer.isSilenced(activeMinion, card);
        preview.classList.toggle("is-silenced", silenced);
        const mechanics = silenced ? (card.mechanics ?? []) : CardDefinitions.get(card).mechanics;
        const labels = silenced && !mechanics.includes("Silenced") ? [...mechanics, "Silenced"] : mechanics;
        BoardRenderer.updateDescription(preview, card, labels);
    }

    window.addEventListener("resize", hide);

    return {
        attach,
        hide,
        update
    };
})();
