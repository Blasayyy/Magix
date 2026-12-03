const GameState = (() => {
    let current = null;
    let previous = null;

    const listeners = new Set();

    function isValid(data) {
        return (
            data !== null &&
            typeof data === "object" &&
            Number.isFinite(data.stateCounter) &&
            Array.isArray(data.hand) &&
            Array.isArray(data.board) &&
            Array.isArray(data.opponent?.board)
        );
    }

    function update(data) {
        if (!isValid(data)) {
            return false;
        }

        // Ignore duplicate or outdated snapshots
        if (
            current !== null &&
            data.stateCounter <= current.stateCounter
        ) {
            return false;
        }

        previous = current;
        current = data;

        for (const listener of listeners) {
            try {
                listener(current, previous);
            } catch (error) {
                console.error("[GameState] Listener failed:", error);
            }
        }

        return true;
    }

    function subscribe(listener) {
        listeners.add(listener);

        return () => listeners.delete(listener);
    }

    function reset() {
        current = null;
        previous = null;
    }

    return {
        update,
        subscribe,
        reset,
        isValid,
        getCurrent: () => current,
        getPrevious: () => previous
    };
})();