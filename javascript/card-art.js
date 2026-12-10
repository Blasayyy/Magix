const CardArt = (() => {

    const BASE_PATH = "images/cards/";

    // Unique artwork assigned to card definition IDs
    const uniqueArtwork = {
        // 1: "portraits/1.webp",
        // 79: "portraits/79.webp",
    };

    // Generic artwork in order of priority
    const mechanicArtwork = [
        ["Taunt", "fallbacks/taunt.webp"],
        ["Charge", "fallbacks/charge.webp"],
        ["Stealth", "fallbacks/stealth.webp"],
        ["Deathrattle", "fallbacks/deathrattle.webp"],
        ["Battlecry", "fallbacks/battlecry.webp"]
    ];

    const defaultArtwork = "fallbacks/default.webp";

    function getPortrait(card) {
        if (!card) {
            return BASE_PATH + defaultArtwork;
        }

        // Priority 1: Unique card artwork
        if (Object.hasOwn(uniqueArtwork, card.id)) {
            return BASE_PATH + uniqueArtwork[card.id];
        }

        const definition = CardDefinitions.get(card);

        const mechanics = (definition.mechanics ?? [])
            .map(mechanic => mechanic.toLowerCase());

        // Priority 2: Mechanic-specific artwork
        for (const [mechanic, path] of mechanicArtwork) {
            const matches = mechanics.some(value =>
                value.startsWith(mechanic.toLowerCase())
            );

            if (matches) {
                return BASE_PATH + path;
            }
        }

        // Priority 3: Default artwork
        return BASE_PATH + defaultArtwork;
    }

    function getFrame() {
        return BASE_PATH + "frames/standard.png";
    }

    function updateMinionFrame(element, card) {
        const hasTaunt = AnimationOverrides.getDisplayedMechanic(
            card.uid, "Taunt",
            (card.mechanics ?? []).some(mechanic => mechanic.toLowerCase().startsWith("taunt"))
        );
        const frame = hasTaunt
            ? "images/minions/frames/taunt.webp"
            : "images/minions/frames/standard.webp";
        element.style.backgroundImage = `url("${frame}")`;
        element.classList.toggle("has-taunt", hasTaunt);
    }

    function applyArtwork(element, card) {
        const portrait = getPortrait(card);
        const portraitURL = new URL(
            portrait,
            document.baseURI
        ).href;

        element.style.setProperty(
            "--card-portrait",
            `url("${portraitURL}")`
        );

        if (element.classList.contains("minion")) {
            updateMinionFrame(element, card);
        } else {
            const frameURL = new URL(getFrame(), document.baseURI).href;
            element.style.setProperty("--card-frame", `url("${frameURL}")`);
        }
    }

    return {
        getPortrait,
        getFrame,
        updateMinionFrame,
        applyArtwork
    };
})();
