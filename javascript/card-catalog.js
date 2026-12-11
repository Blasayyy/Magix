const CardCatalog = (() => {

    // Unique card identities, indexed by definition ID
    const cards = {
        24: { name: "Adrian the Lightbringer" },
        40: { name: "Anthony the Devourer" },
        41: { name: "Sheriff Bilie" },
        49: { name: "Tonton Cristou" },
        54: { name: "Daddy Ranch" },
        97: { name: "Louis Cannabis" },
        // 1: { name: "Ironshield Vanguard" },
        // 79: { name: "Arcane Conjurer" }
    };

    const fallbackNames = [
        ["Taunt", "Ironshield Guardian"],
        ["Charge", "Bloodfang Berserker"],
        ["Stealth", "Shadowblade Assassin"],
        ["Deathrattle", "Fallen Revenant"],
        ["Battlecry", "Arcane Invoker"]
    ];

    function getName(card) {
        if (!card) {
            return "Unknown";
        }

        const uniqueName = cards[card.id]?.name;

        if (uniqueName) {
            return uniqueName;
        }

        const definition = CardDefinitions.get(card);

        const mechanics = (definition.mechanics ?? [])
            .map(mechanic => mechanic.toLowerCase());

        for (const [mechanic, name] of fallbackNames) {
            if (mechanics.some(value =>
                value.startsWith(mechanic.toLowerCase())
            )) {
                return name;
            }
        }

        return "Wandering Adventurer";
    }

    function applyName(element, card) {
        const name = getName(card);

        element.textContent = name;

        const fontSize = Math.min(10, 140 / name.length);

        element.style.fontSize = `${fontSize}cqw`;
    }

    return {
        getName,
        applyName
    };
})();
