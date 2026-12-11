const CardArt = (() => {

    const BASE_PATH = "images/cards/";

    // Unique artwork assigned to card definition IDs
    const uniqueArtwork = {
        2: "images/cards/card-2.webp",
        3: "images/cards/card-3.webp",
        4: "images/cards/card-4.webp",
        5: "images/cards/card-5.webp",
        6: "images/cards/card-6.webp",
        7: "images/cards/card-7.webp",
        8: "images/cards/card-8.webp",
        9: "images/cards/card-9.webp",
        10: "images/cards/card-10.webp",
        11: "images/cards/card-11.webp",
        12: "images/cards/card-12.webp",
        13: "images/cards/card-13.webp",
        14: "images/cards/card-14.webp",
        15: "images/cards/card-15.webp",
        16: "images/cards/card-16.webp",
        18: "images/cards/card-18.webp",
        19: "images/cards/card-19.webp",
        20: "images/cards/card-20.webp",
        24: "images/AdrienPally.PNG",
        27: "images/cards/card-27.webp",
        34: "images/cards/card-34.webp",
        36: "images/cards/card-36.webp",
        37: "images/cards/card-37.webp",
        40: "images/anthonyDH.jpg",
        41: "images/BilieCowgirl.png",
        44: "images/cards/card-44.webp",
        48: "images/cards/card-48.webp",
        49: "images/zalezdruid.jpg",
        50: "images/67rabbit.jpg",
        51: "images/cards/card-51.webp",
        52: "images/cards/card-52.webp",
        54: "images/daddyranch.jpg",
        55: "images/cards/card-55.webp",
        56: "images/cards/card-56.webp",
        59: "images/cards/card-59.webp",
        60: "images/cards/card-60.webp",
        61: "images/cards/card-61.webp",
        63: "images/cards/card-63.webp",
        66: "images/cards/card-66.webp",
        67: "images/cards/card-67.webp",
        71: "images/cards/card-71.webp",
        73: "images/cards/card-73.webp",
        74: "images/cards/card-74.webp",
        75: "images/cards/card-75.webp",
        77: "images/cards/card-77.webp",
        78: "images/cards/card-78.webp",
        79: "images/cards/card-79.webp",
        80: "images/cards/card-80.webp",
        81: "images/cards/card-81.webp",
        82: "images/cards/card-82.webp",
        83: "images/cards/card-83.webp",
        84: "images/cards/card-84.webp",
        85: "images/cards/card-85.webp",
        87: "images/cards/card-87.webp",
        88: "images/cards/card-88.webp",
        90: "images/cards/card-90.webp",
        91: "images/cards/card-91.webp",
        95: "images/cards/card-95.webp",
        96: "images/cards/card-96.webp",
        97: "images/louiscannabis.jpg",
        101: "images/cards/card-101.webp",
        105: "images/cards/card-105.webp",
        106: "images/cards/card-106.webp",
        107: "images/cards/card-107.webp",
        108: "images/cards/card-108.webp",
        109: "images/cards/card-109.webp",
        110: "images/cards/card-110.webp",
        111: "images/cards/card-111.webp",
        // 1: "images/cards/portraits/1.webp",
    };

    const portraitPositions = {
        50: "75% center"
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
        element.style.setProperty("--card-portrait-position",
            portraitPositions[card?.id] ?? signature?.portraitPosition ?? "center");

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
