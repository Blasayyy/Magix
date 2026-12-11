const ManaDisplay = (() => {
    function renderPlayer(id, player) {
        const current = AnimationOverrides.getDisplayedMechanic(id, "Mana", player.mp);
        const maximum = AnimationOverrides.getDisplayedMechanic(id, "Max Mana", player.maxMp);
        const knownMaximum = Number.isSafeInteger(maximum) && maximum >= 0;
        const label = knownMaximum ? `${current}/${maximum}` : String(current ?? "");
        const counter = document.getElementById(id);
        if (counter && counter.textContent !== label) counter.textContent = label;
        return { available: current, slots: knownMaximum ? maximum : 0 };
    }

    function renderCrystals({ available, slots }) {
        const tray = document.getElementById("friendly-mana-crystals");
        if (!tray) return;

        const availableSlots = Math.min(slots, Math.max(0, Math.trunc(available) || 0));
        if (tray.children.length === slots && tray.dataset.available === String(availableSlots)) return;

        const animateGain = tray.dataset.available !== undefined;
        while (tray.children.length > slots) tray.lastElementChild.remove();
        while (tray.children.length < slots) {
            const crystal = document.createElement("span");
            crystal.className = animateGain ? "mana-crystal is-new" : "mana-crystal";
            if (animateGain) {
                crystal.addEventListener("animationend", () => crystal.classList.remove("is-new"), { once: true });
            }
            tray.appendChild(crystal);
        }
        Array.from(tray.children).forEach((crystal, index) => {
            crystal.classList.toggle("is-available", index < availableSlots);
        });
        tray.dataset.available = String(availableSlots);
    }

    function render(snapshot) {
        renderCrystals(renderPlayer("friendly-mana", snapshot));
        renderPlayer("enemy-mana", snapshot.opponent);
    }

    return { render };
})();
