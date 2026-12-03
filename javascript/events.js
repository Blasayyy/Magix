const GameEvents = (() => {
    const processedActions = new Set();
    const listeners = new Set();

    let initialized = false;

    function process(current, previous) {
        const actions = Array.isArray(current.latestActions)
            ? current.latestActions
            : [];

        const sortedActions = [...actions].sort(
            (a, b) => a.id - b.id
        );

        // Establish a baseline when entering a match
        if (!initialized) {
            for (const event of sortedActions) {
                processedActions.add(event.id);
            }

            initialized = true;
            return;
        }

        for (const event of sortedActions) {
            if (processedActions.has(event.id)) {
                continue;
            }

            processedActions.add(event.id);

            for (const listener of listeners) {
                try {
                    listener(event, current, previous);
                } catch (error) {
                    console.error("[GameEvents] Listener failed:", error);
                }
            }
        }
    }

    function subscribe(listener) {
        listeners.add(listener);

        return () => listeners.delete(listener);
    }

    function reset() {
        processedActions.clear();
        initialized = false;
    }

    return {
        process,
        subscribe,
        reset
    };
})();