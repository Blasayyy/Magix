const GameAPI = (() => {
    const ACTION_COOLDOWN = 300;

    let actionInProgress = null;
    let lastActionTime = -Infinity;
    let pendingHeroPower = null;

    async function sendAction(type, parameters = {}) {
        if (type === "HERO_POWER" && pendingHeroPower) return pendingHeroPower;
        if (actionInProgress || performance.now() - lastActionTime < ACTION_COOLDOWN) {
            if (type !== "HERO_POWER") return "TOO_MANY_ACTIONS";
            pendingHeroPower = sendWhenReady(type, parameters).finally(() => { pendingHeroPower = null; });
            return pendingHeroPower;
        }
        return dispatch(type, parameters);
    }

    async function sendWhenReady(type, parameters) {
        while (true) {
            if (actionInProgress) {
                await actionInProgress;
                continue;
            }
            const remaining = ACTION_COOLDOWN - (performance.now() - lastActionTime);
            if (remaining > 0) {
                await new Promise(resolve => setTimeout(resolve, Math.ceil(remaining)));
                continue;
            }
            const snapshot = GameState.getCurrent();
            if (snapshot?.yourTurn !== true || snapshot.heroPowerAlreadyUsed === true ||
                snapshot.hp <= 0 || snapshot.opponent.hp <= 0) return null;
            return dispatch(type, parameters);
        }
    }

    async function dispatch(type, parameters) {
        let finish;
        actionInProgress = new Promise(resolve => { finish = resolve; });
        lastActionTime = performance.now();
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
            try {
                if (typeof GameAnimations !== "undefined") {
                    GameAnimations.prepareLocalResult?.(type, parameters, result, previousState);
                }
            } catch (error) {
                console.warn("[GameAPI] Action presentation failed:", error);
            }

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
            actionInProgress = null;
            finish();
        }
    }

    return {
        sendAction,
        waitForAction: () => actionInProgress
    };
})();
