
const AnimationOverrides = (() => {
    const healthOverrides = new Map();
    const shieldOverrides = new Map();

    function holdShield(uid) {
        const key = String(uid);

        shieldOverrides.set(
            key,
            (shieldOverrides.get(key) ?? 0) + 1
        );
    }

    function releaseShield(uid) {
        const key = String(uid);
        const count = shieldOverrides.get(key) ?? 0;

        if (count <= 1) {
            shieldOverrides.delete(key);
        } else {
            shieldOverrides.set(key, count - 1);
        }
    }

    function getDisplayedShield(uid, actualShield) {
        return shieldOverrides.has(String(uid)) || actualShield;
    }

    function getDisplayedHealth(key, actualHealth) {
        const pending = healthOverrides.get(String(key));

        return pending?.[0]?.before ?? actualHealth;
    }

    function getPendingHealth(key, actualHealth) {
        const pending = healthOverrides.get(String(key));

        return pending?.length
            ? pending[pending.length - 1].after
            : actualHealth;
    }

    function holdHealth(key, before, after) {
        key = String(key);

        if (!healthOverrides.has(key)) {
            healthOverrides.set(key, []);
        }

        const entry = { before, after };

        healthOverrides.get(key).push(entry);

        return { key, entry };
    }

    function releaseHealth(hold) {
        const pending = healthOverrides.get(hold.key);

        if (!pending) return;

        const index = pending.indexOf(hold.entry);

        if (index !== -1) {
            pending.splice(index, 1);
        }

        if (pending.length === 0) {
            healthOverrides.delete(hold.key);
        }
    }

    return {
        holdShield,
        releaseShield,
        getDisplayedShield,
        getDisplayedHealth,
        getPendingHealth,
        holdHealth,
        releaseHealth
    };
})();
