
const StateDiff = (() => {

    const shieldText = /^Divine Shield(?:\s*[x×]\s*([1-9]\d*))?$/i;
    const isConfusionStatus = text => /^Confus(?:ed|ion)$/i.test(text);
    const isConfused = card => isConfusionStatus(card.state) || (card.mechanics ?? []).some(isConfusionStatus);

    function countDivineShields(card) {
        return (card?.mechanics ?? []).reduce((count, mechanic) => {
            const match = mechanic.match(shieldText);
            const stacks = match ? Number(match[1] ?? 1) : 0;
            return count + (Number.isSafeInteger(stacks) ? stacks : 0);
        }, 0);
    }

    function formatDivineShields(mechanics, count) {
        const result = [];
        let inserted = false;
        const label = count === 1 ? "Divine Shield" : `Divine Shield ×${count}`;
        for (const mechanic of mechanics ?? []) {
            if (!shieldText.test(mechanic)) {
                result.push(mechanic);
            } else if (!inserted && count > 0) {
                result.push(label);
                inserted = true;
            }
        }
        if (!inserted && count > 0) result.push(label);
        return result;
    }

    function indexBoard(state) {
        const cards = new Map();

        for (const card of state.board) {
            cards.set(String(card.uid), {
                card,
                side: "friendly"
            });
        }

        for (const card of state.opponent.board) {
            cards.set(String(card.uid), {
                card,
                side: "enemy"
            });
        }

        return cards;
    }

    function compareValue(changes, property, before, after) {
        if (
            !Number.isFinite(before) ||
            !Number.isFinite(after) ||
            before === after
        ) {
            return;
        }

        changes[property] = {
            before,
            after,
            delta: after - before
        };
    }

    function compareMinion(before, after) {
        const changes = {};

        compareValue(
            changes, "attack",
            before.atk, after.atk
        );

        compareValue(
            changes, "health",
            before.hp, after.hp
        );

        compareValue(
            changes, "baseHealth",
            before.baseHP, after.baseHP
        );
        compareValue(changes, "divineShields", countDivineShields(before), countDivineShields(after));
        const confusedBefore = isConfused(before);
        const confusedAfter = isConfused(after);
        if (confusedBefore !== confusedAfter) {
            changes.confusion = { before: confusedBefore, after: confusedAfter };
        }

        const oldMechanics = new Set(
            before.mechanics ?? []
        );

        const newMechanics = new Set(
            after.mechanics ?? []
        );

        const gained = [...newMechanics].filter(
            mechanic => !oldMechanics.has(mechanic)
        );

        const lost = [...oldMechanics].filter(
            mechanic => !newMechanics.has(mechanic)
        );

        if (gained.length || lost.length) {
            changes.mechanics = { gained, lost };
        }

        if (before.id !== after.id) {
            changes.cardId = {
                before: before.id,
                after: after.id
            };
        }

        return changes;
    }

    function compareHero(before, after) {
        const changes = {};

        compareValue(
            changes, "health",
            before.hp, after.hp
        );

        compareValue(
            changes, "maxHealth",
            before.maxHp, after.maxHp
        );

        compareValue(
            changes, "mana",
            before.mp, after.mp
        );

        compareValue(
            changes, "maxMana",
            before.maxMp, after.maxMp
        );

        compareValue(
            changes, "deckSize",
            before.remainingCardsCount,
            after.remainingCardsCount
        );

        return changes;
    }

    function compareHand(before, after) {
        const oldCards = new Map(
            before.map(card => [String(card.uid), card])
        );

        const newCards = new Map(
            after.map(card => [String(card.uid), card])
        );

        const added = [];
        const removed = [];
        const modified = [];

        for (const [uid, card] of newCards) {
            const oldCard = oldCards.get(uid);

            if (!oldCard) {
                added.push(card);
                continue;
            }

            const changes = {};

            compareValue(
                changes, "cost",
                oldCard.cost, card.cost
            );

            if (Object.keys(changes).length) {
                modified.push({
                    uid: card.uid,
                    card,
                    changes
                });
            }
        }

        for (const [uid, card] of oldCards) {
            if (!newCards.has(uid)) {
                removed.push(card);
            }
        }

        return { added, removed, modified };
    }

    function compare(previous, current) {
        if (!previous || !current) return null;

        const result = {
            fromState: previous.stateCounter,
            toState: current.stateCounter,

            enteredBoard: [],
            leftBoard: [],
            modified: [],
            ownershipChanged: [],

            heroes: {
                friendly: compareHero(
                    previous, current
                ),

                enemy: compareHero(
                    previous.opponent,
                    current.opponent
                )
            },

            hands: {
                friendly: compareHand(
                    previous.hand,
                    current.hand
                ),

                enemy: {}
            },

            turnChanged:
                previous.yourTurn !== current.yourTurn
        };

        const oldBoard = indexBoard(previous);
        const newBoard = indexBoard(current);

        for (const [uid, entry] of newBoard) {
            const oldEntry = oldBoard.get(uid);

            if (!oldEntry) {
                result.enteredBoard.push(entry);
                continue;
            }

            if (oldEntry.side !== entry.side) {
                result.ownershipChanged.push({
                    uid: entry.card.uid,
                    card: entry.card,
                    from: oldEntry.side,
                    to: entry.side
                });
            }

            const changes = compareMinion(
                oldEntry.card,
                entry.card
            );

            if (Object.keys(changes).length) {
                result.modified.push({
                    uid: entry.card.uid,
                    side: entry.side,
                    before: oldEntry.card,
                    after: entry.card,
                    changes
                });
            }
        }

        for (const [uid, entry] of oldBoard) {
            if (!newBoard.has(uid)) {
                result.leftBoard.push(entry);
            }
        }

        compareValue(
            result.hands.enemy,
            "size",
            previous.opponent.handSize,
            current.opponent.handSize
        );

        return result;
    }

    function hasChanges(diff) {
        if (!diff) return false;

        return (
            diff.enteredBoard.length > 0 ||
            diff.leftBoard.length > 0 ||
            diff.modified.length > 0 ||
            diff.ownershipChanged.length > 0 ||
            Object.keys(diff.heroes.friendly).length > 0 ||
            Object.keys(diff.heroes.enemy).length > 0 ||
            diff.hands.friendly.added.length > 0 ||
            diff.hands.friendly.removed.length > 0 ||
            diff.hands.friendly.modified.length > 0 ||
            Object.keys(diff.hands.enemy).length > 0 ||
            diff.turnChanged
        );
    }

    return {
        countDivineShields,
        formatDivineShields,
        isConfusionStatus,
        isConfused,
        compare,
        hasChanges
    };

})();
