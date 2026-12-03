const CardDefinitions = (() => {

    const definitions = new Map();

    function register(card) {
        if (!card || card.id == null) return;

        if (!definitions.has(card.id)) {
            definitions.set(card.id, {
                id: card.id,
                mechanics: [...(card.mechanics ?? [])]
            });
        }
    }

    function capture(data) {
        for (const card of [
            ...data.hand,
            ...data.board,
            ...data.opponent.board
        ]) {
            register(card);
        }
    }

    function get(card) {
        if (!card) return null;

        register(card);

        return definitions.get(card.id);
    }

    return {
        capture,
        get
    };
})();