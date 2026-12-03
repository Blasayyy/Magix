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