
const AnimationQueue = (() => {
    const queue = [];
    const handlers = new Map();

    let playing = false;

    function register(type, handler) {
        handlers.set(type, handler);
    }

    function enqueue(type, data) {
        queue.push({
            type,
            data
        });

        console.log("[Animation] Queued", {
            type: type,
            pending: queue.length,
            playing: playing
        });

        playQueue();
    }

    async function playQueue() {
        if (playing) return;

        playing = true;

        try {
            while (queue.length > 0) {
                const animation = queue.shift();

                try {
                    const handler = handlers.get(
                        animation.type
                    );

                    if (handler) {
                        await handler(animation.data);
                    } else {
                        console.warn(
                            "[GameAnimations] Unknown animation type:",
                            animation.type
                        );
                    }

                } catch (error) {
                    console.error(
                        `[GameAnimations] ${animation.type} failed:`,
                        error
                    );
                }
            }
        } finally {
            playing = false;
        }
    }

    async function waitUntilIdle() {
        while (playing || queue.length > 0) {
            await new Promise(
                resolve => setTimeout(resolve, 50)
            );
        }
    }

    return {
        register,
        enqueue,
        waitUntilIdle
    };
})();
