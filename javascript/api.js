const GameAPI = (() => {
    const ACTION_COOLDOWN = 300;

    let actionInProgress = false;
    let lastActionTime = -Infinity;

    async function sendAction(type, parameters = {}) {
        const now = performance.now();

        if (
            actionInProgress ||
            now - lastActionTime < ACTION_COOLDOWN
        ) {
            return "TOO_MANY_ACTIONS";
        }

        actionInProgress = true;
        lastActionTime = now;
        const previousState = GameState.getCurrent();

        try {
            const formData = new FormData();

            formData.append("type", type);

            for (const [key, value] of Object.entries(parameters)) {
                formData.append(key, value);
            }

            const response = await fetch("ajax-game.php", {
                method: "POST",
                body: formData
            });

            if (!response.ok) {
                throw new Error(`HTTP error: ${response.status}`);
            }

            const result = await response.json();

            console.debug(`[GameAPI] ${type}:`, result);

            // Immediately synchronize the updated game state
            if (GameState.isValid(result)) {

                const isLethalAttack =
                    type === "ATTACK" &&
                    Number(parameters.targetuid) === 0 &&
                    previousState?.opponent.hp > 0 &&
                    result.opponent.hp <= 0;

                if (isLethalAttack) {
                    const previousActionIDs = new Set(
                        (previousState.latestActions ?? [])
                            .map(event => event.id)
                    );

                    const hasAttackEvent = (result.latestActions ?? []).some(
                        event =>
                            !previousActionIDs.has(event.id) &&
                            event.action.type === "ATTACK" &&
                            Number(event.action.uid) === Number(parameters.uid) &&
                            Number(event.action.targetuid) === 0
                    );

                    if (!hasAttackEvent) {
                        GameAnimations.process({
                            action: {
                                type: "ATTACK",
                                uid: parameters.uid,
                                targetuid: 0
                            }
                        }, result, previousState);
                    }
                }

                GameState.update(result);
            }

            return result;

        } catch (error) {
            console.error(`[GameAPI] ${type} failed:`, error);

            return "NETWORK_ERROR";

        } finally {
            actionInProgress = false;
        }
    }

    return {
        sendAction
    };
})();