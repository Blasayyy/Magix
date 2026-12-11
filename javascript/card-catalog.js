const CardCatalog = (() => {

    // Unique card identities, indexed by definition ID
    const cards = {
        2: { name: "Ironforge Recruit" },
        3: { name: "Lightbound Wisp" },
        4: { name: "Reckless Cutthroat" },
        5: { name: "Sunforged Sentinel" },
        6: { name: "Kobold Packmaster" },
        7: { name: "Frosthide Grizzly" },
        8: { name: "Murloc Marauder" },
        9: { name: "Bloodfang Bat" },
        10: { name: "Arcane Scholar" },
        11: { name: "Thunderhorn Vanguard" },
        12: { name: "Radiant Lancer" },
        13: { name: "Ancient Stonewarden" },
        14: { name: "Dawnlight Priestess" },
        15: { name: "Flamecaller" },
        16: { name: "Argent Crusader" },
        17: { name: "Ashwing Drake" },
        18: { name: "Warsong Drummer" },
        19: { name: "Aegis Weaver" },
        20: { name: "Bloodmoon Sorceress" },
        21: { name: "Mountainbreaker" },
        22: { name: "Abyssal Guardian" },
        23: { name: "Brood Queen" },
        24: { name: "Adrian the Lightbringer" },
        25: { name: "Heaven's Wrath" },
        26: { name: "Runestone Colossus" },
        27: { name: "Sapphire Protector" },
        28: { name: "Keeper of Eternity" },
        29: { name: "Frostbound Behemoth" },
        30: { name: "The Black Knight" },
        31: { name: "Atlas, the Worldkeeper" },
        32: { name: "Galakrond, the Devourer" },
        33: { name: "Deathwing, the Destroyer" },
        34: { name: "Verdant Lifebinder" },
        35: { name: "Arbiter of Balance" },
        36: { name: "Battlehorn Berserker" },
        37: { name: "Infernal Tormentor" },
        38: { name: "Hellfire Incarnate" },
        39: { name: "Thunderlord" },
        40: { name: "Anthony the Devourer" },
        41: { name: "Sheriff Bilie" },
        42: { name: "Grand Arcanist" },
        43: { name: "Devourer of Worlds" },
        44: { name: "Unstable Pyromancer" },
        45: { name: "Felbound Warlock" },
        46: { name: "Mindflayer" },
        47: { name: "The Puppetmaster" },
        48: { name: "Royal Guard Captain" },
        49: { name: "Tonton Cristou" },
        50: { name: "67 time" },
        51: { name: "Guardian of Renewal" },
        52: { name: "Swarm Commander" },
        53: { name: "Warlord of the Horde" },
        54: { name: "Daddy Ranch" },
        55: { name: "Shieldguard Commander" },
        56: { name: "Wolfpack Warlord" },
        57: { name: "Hellfire Dragon" },
        58: { name: "Bloodhorn General" },
        59: { name: "Runic Enchanter" },
        60: { name: "Stormbound Elemental" },
        61: { name: "Sanguine Warlock" },
        62: { name: "Ragnaros, the Firelord" },
        63: { name: "Forgotten Archivist" },
        64: { name: "Ner'zhul, the Soulbinder" },
        65: { name: "Soulreaper" },
        66: { name: "Fallen Beastmaster" },
        67: { name: "Ancestral Chieftain" },
        68: { name: "Doomshell" },
        69: { name: "Spirit of Rebirth" },
        70: { name: "Siege Juggernaut" },
        71: { name: "Ember Imp" },
        72: { name: "Twinfang Matriarch" },
        73: { name: "Crystal Prospector" },
        74: { name: "Cursed Physician" },
        75: { name: "Clumsy Apothecary" },
        76: { name: "Corrupted Lifebringer" },
        77: { name: "Lifebloom Sprout" },
        78: { name: "The Spellbreaker" },
        79: { name: "Pebble Guardian" },
        80: { name: "Ironforge Armorsmith" },
        81: { name: "Plaguebound Mystic" },
        82: { name: "Shadowbloom Stalker" },
        83: { name: "Frostveil Wraith" },
        84: { name: "Shadowweaver" },
        85: { name: "Hidden Grovekeeper" },
        86: { name: "Void Predator" },
        87: { name: "Crimson Stalker" },
        88: { name: "Veiled Assassin" },
        89: { name: "Phantom Sabertooth" },
        90: { name: "Moonblade Assassin" },
        91: { name: "Wandering Champion" },
        92: { name: "Archmage of the Infinite" },
        93: { name: "Lord of the Plague" },
        94: { name: "King of the Pride" },
        95: { name: "Goblin Pickpocket" },
        96: { name: "Harbinger of Decay" },
        97: { name: "Louis Cannabis" },
        98: { name: "Illidan Stormrage" },
        99: { name: "Madness Incarnate" },
        100: { name: "Nightmare Weaver" },
        101: { name: "Rift Trickster" },
        102: { name: "Veilkeeper" },
        103: { name: "Alexstrasza, the Life-Binder" },
        104: { name: "Keeper of Forbidden Knowledge" },
        105: { name: "Infernal Broodmother" },
        106: { name: "Chronomancer" },
        107: { name: "Dawnblade Zealot" },
        108: { name: "Celestial Ascendant" },
        109: { name: "Sanguine Parasite" },
        110: { name: "Radiant Cavalier" },
        111: { name: "Obsidian Bulwark" },
        112: { name: "The Last Bastion" },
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
