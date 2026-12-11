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
        17: "images/cards/card-17.webp",
        18: "images/cards/card-18.webp",
        19: "images/cards/card-19.webp",
        20: "images/cards/card-20.webp",
        21: "images/cards/card-21.webp",
        22: "images/cards/card-22.webp",
        23: "images/cards/card-23.webp",
        24: "images/AdrienPally.PNG",
        25: "images/cards/card-25.webp",
        26: "images/cards/card-26.webp",
        27: "images/cards/card-27.webp",
        28: "images/cards/card-28.webp",
        29: "images/cards/card-29.webp",
        30: "images/cards/card-30.webp",
        31: "images/cards/card-31.webp",
        32: "images/cards/card-32.webp",
        33: "images/cards/card-33.webp",
        34: "images/cards/card-34.webp",
        35: "images/cards/card-35.webp",
        36: "images/cards/card-36.webp",
        37: "images/cards/card-37.webp",
        38: "images/cards/card-38.webp",
        39: "images/cards/card-39.webp",
        40: "images/anthonyDH.jpg",
        41: "images/BilieCowgirl.png",
        42: "images/cards/card-42.webp",
        43: "images/cards/card-43.webp",
        44: "images/cards/card-44.webp",
        45: "images/cards/card-45.webp",
        46: "images/cards/card-46.webp",
        47: "images/cards/card-47.webp",
        48: "images/cards/card-48.webp",
        49: "images/zalezdruid.jpg",
        50: "images/67rabbit.jpg",
        51: "images/cards/card-51.webp",
        52: "images/cards/card-52.webp",
        53: "images/cards/card-53.webp",
        54: "images/daddyranch.jpg",
        55: "images/cards/card-55.webp",
        56: "images/cards/card-56.webp",
        57: "images/cards/card-57.webp",
        58: "images/cards/card-58.webp",
        59: "images/cards/card-59.webp",
        60: "images/cards/card-60.webp",
        61: "images/cards/card-61.webp",
        62: "images/cards/card-62.webp",
        63: "images/cards/card-63.webp",
        64: "images/cards/card-64.webp",
        65: "images/cards/card-65.webp",
        66: "images/cards/card-66.webp",
        67: "images/cards/card-67.webp",
        68: "images/cards/card-68.webp",
        69: "images/cards/card-69.webp",
        70: "images/cards/card-70.webp",
        71: "images/cards/card-71.webp",
        72: "images/cards/card-72.webp",
        73: "images/cards/card-73.webp",
        74: "images/cards/card-74.webp",
        75: "images/cards/card-75.webp",
        76: "images/cards/card-76.webp",
        77: "images/cards/card-77.webp",
        78: "images/cards/card-78.webp",
        79: "images/cards/card-79.webp",
        80: "images/cards/card-80.webp",
        81: "images/cards/card-81.webp",
        82: "images/cards/card-82.webp",
        83: "images/cards/card-83.webp",
        84: "images/cards/card-84.webp",
        85: "images/cards/card-85.webp",
        86: "images/cards/card-86.webp",
        87: "images/cards/card-87.webp",
        88: "images/cards/card-88.webp",
        89: "images/cards/card-89.webp",
        90: "images/cards/card-90.webp",
        91: "images/cards/card-91.webp",
        92: "images/cards/card-92.webp",
        93: "images/cards/card-93.webp",
        94: "images/cards/card-94.webp",
        95: "images/cards/card-95.webp",
        96: "images/cards/card-96.webp",
        97: "images/louiscannabis.jpg",
        98: "images/cards/card-98.webp",
        99: "images/cards/card-99.webp",
        100: "images/cards/card-100.webp",
        101: "images/cards/card-101.webp",
        102: "images/cards/card-102.webp",
        103: "images/cards/card-103.webp",
        104: "images/cards/card-104.webp",
        105: "images/cards/card-105.webp",
        106: "images/cards/card-106.webp",
        107: "images/cards/card-107.webp",
        108: "images/cards/card-108.webp",
        109: "images/cards/card-109.webp",
        110: "images/cards/card-110.webp",
        111: "images/cards/card-111.webp",
        112: "images/cards/card-112.webp",
        // 1: "images/cards/portraits/1.webp",
    };

    const portraitPositions = {
        26: "right center",
        32: "75% center",
        47: "center top",
        50: "75% center",
        68: "87% center",
        72: "75% center",
        93: "75% center",
        94: "45% center"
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
        element.style.setProperty("--card-portrait-size", Number(card?.id) === 47 ? "auto 125%" : "cover");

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
