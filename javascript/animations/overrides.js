
const AnimationOverrides = (() => {
    const attackOverrides = new Map();
    const healthOverrides = new Map();
    const shieldOverrides = new Map();

    function holdShield(uid, before = true) {
        const key = String(uid);
        const entry = { before };
        if (!shieldOverrides.has(key)) shieldOverrides.set(key, []);
        shieldOverrides.get(key).push(entry);
        return { key, entry };
    }

    function releaseShield(hold) {
        const isHandle = typeof hold === "object" && hold !== null;
        const key = isHandle ? hold.key : String(hold);
        const pending = shieldOverrides.get(key);
        if (!pending) return;

        const index = isHandle
            ? pending.indexOf(hold.entry)
            : pending.findIndex(entry => entry.before);
        if (index !== -1) pending.splice(index, 1);
        if (!pending.length) shieldOverrides.delete(key);
    }

    function getDisplayedShield(uid, actualShield) {
        return shieldOverrides.get(String(uid))?.[0]?.before ?? actualShield;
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

    function getDisplayedAttack(key, actualAttack) {
        const pending = attackOverrides.get(String(key));

        return pending?.[0]?.before ?? actualAttack;
    }

    function getPendingAttack(key, actualAttack) {
        const pending = attackOverrides.get(String(key));

        return pending?.length
            ? pending[pending.length - 1].after
            : actualAttack;
    }

    function holdAttack(key, before, after) {
        key = String(key);

        if (!attackOverrides.has(key)) {
            attackOverrides.set(key, []);
        }

        const entry = { before, after };

        attackOverrides.get(key).push(entry);

        return { key, entry };
    }

    function releaseAttack(hold) {
        const pending = attackOverrides.get(hold.key);

        if (!pending) return;

        const index = pending.indexOf(hold.entry);

        if (index !== -1) {
            pending.splice(index, 1);
        }

        if (pending.length === 0) {
            attackOverrides.delete(hold.key);
        }
    }

    return {
        getDisplayedAttack,
        holdAttack,
        releaseAttack,
        holdShield,
        releaseShield,
        getDisplayedShield,
        getDisplayedHealth,
        getPendingHealth,
        holdHealth,
        releaseHealth
    };
})();
