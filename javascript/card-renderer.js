const CardRenderer = (() => {

    function createElement(className, text) {
        const element = document.createElement("div");
        element.className = className;

        if (text !== undefined) {
            element.textContent = text;
        }

        return element;
    }

    function create(card) {
        const element = createElement("card");

        CardArt.applyArtwork(element, card);

        // Mana cost
        element.appendChild(
            createElement("mana-cost", card.cost)
        );

        // Name
        const name = createElement("card-name");
        CardCatalog.applyName(name, card);
        element.appendChild(name);

        // Original abilities
        const description = createElement("card-desc");
        const definition = CardDefinitions.get(card);

        for (const mechanic of definition.mechanics) {
            description.appendChild(
                createElement("card-ability", mechanic)
            );
        }

        element.appendChild(description);

        // Current stats
        const stats = createElement("stats-div");

        stats.appendChild(
            createElement("card-attack", card.atk)
        );

        stats.appendChild(
            createElement("card-hp", card.hp)
        );

        element.appendChild(stats);

        return element;
    }

    return {
        create
    };

})();