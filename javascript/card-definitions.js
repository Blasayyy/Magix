const CardDefinitions = (() => {

    const definitions = new Map();

    function register(card) {
        if (!card || card.uid == null) return;

        if (!definitions.has(card.uid)) {
            definitions.set(card.uid, {
                id: card.id,
                uid: card.uid,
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

        return definitions.get(card.uid);
    }

    return {
        capture,
        get
    };
})();