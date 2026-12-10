
const AnimationOverrides = (() => {
    const attackOverrides = new Map();
    const healthOverrides = new Map();
    const mechanicOverrides = new Map();

    function holdMechanic(uid, mechanic, before) {
        const key = `${uid}:${mechanic}`;
        const entry = { before };
        if (!mechanicOverrides.has(key)) mechanicOverrides.set(key, []);
        mechanicOverrides.get(key).push(entry);
        return { key, entry };
    }

    function holdShield(uid, before = 1) {
        return holdMechanic(uid, "Divine Shield", before);
    }

    function releaseMechanic({ key, entry }) {
        const pending = mechanicOverrides.get(key);
        if (!pending) return;
        const index = pending.indexOf(entry);
        if (index !== -1) pending.splice(index, 1);
        if (!pending.length) mechanicOverrides.delete(key);
    }

    function releaseShield(hold) {
        if (typeof hold === "object" && hold !== null) {
            releaseMechanic(hold);
        } else {
            const key = `${hold}:Divine Shield`;
            const entry = mechanicOverrides.get(key)?.find(entry => entry.before);
            if (entry) releaseMechanic({ key, entry });
        }
    }

    function getDisplayedMechanic(uid, mechanic, actual) {
        return mechanicOverrides.get(`${uid}:${mechanic}`)?.[0]?.before ?? actual;
    }

    function getDisplayedShield(uid, actualShield) {
        return getDisplayedShieldCount(uid, actualShield) > 0;
    }

    function getDisplayedShieldCount(uid, actualCount) {
        return Number(getDisplayedMechanic(uid, "Divine Shield", actualCount));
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
        getDisplayedShieldCount,
        getDisplayedHealth,
        getPendingHealth,
        holdMechanic,
        releaseMechanic,
        getDisplayedMechanic,
        holdHealth,
        releaseHealth
    };
})();
