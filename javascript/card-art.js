const CardArt = (() => {

    const BASE_PATH = "images/cards/";

    // Unique artwork assigned to card definition IDs
    const uniqueArtwork = {
        24: "images/AdrienPally.PNG",
        40: "images/anthonyDH.jpg",
        41: "images/BilieCowgirl.png",
        49: "images/zalezdruid.jpg",
        54: "images/daddyranch.jpg",
        97: "images/louiscannabis.jpg",
        // 1: "images/cards/portraits/1.webp",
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
            return uniqueArtwork[card.id];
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
        if (typeof SignatureCards !== "undefined") SignatureCards.updatePortrait(element, card);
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
        const signature = typeof SignatureCards === "undefined" ? null : SignatureCards.get(card);
        element.style.setProperty("--card-portrait-position", signature?.portraitPosition ?? "center");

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
