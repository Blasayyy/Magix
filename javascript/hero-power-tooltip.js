const HeroClasses = (() => {
    const classes = new Map([
        ["DeathKnight", { name: "Death Knight", portrait: false }],
        ["DemonHunter", { name: "Demon Hunter" }],
        ["Druid", {}],
        ["Hunter", {}],
        ["Mage", { description: "Randomly deal 3 HP to enemies" }],
        ["Paladin", { description: "Summon a 1/1 minion with Divine Shield." }],
        ["Priest", {}],
        ["Rogue", { description: "Summon a minion with Charge and Stealth." }],
        ["Shaman", {}],
        ["Warlock", {}],
        ["Warrior", {}]
    ].map(([key, { name = key, description, portrait = true }]) => {
        const stem = key.toLowerCase();
        return [key, {
            name,
            description,
            icon: `images/${stem}icon.png`,
            portrait: portrait ? `images/${stem}.png` : null
        }];
    }));

    return { get: key => classes.get(key) };
})();

const HeroPowerTooltip = (() => {
    const hoverDelay = 225;
    const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

    function create(board) {
        const tooltip = board.querySelector("#hero-power-tooltip");
        const icon = tooltip.querySelector(".hero-power-tooltip__icon");
        const name = tooltip.querySelector(".hero-power-tooltip__class");
        const description = tooltip.querySelector(".hero-power-tooltip__description");
        const anchors = new Map([
            [board.querySelector("#hero-power"), { placement: "above" }],
            [board.querySelector("#enemy-hero-power"), { placement: "below" }]
        ]);
        const listeners = new AbortController();
        const options = { signal: listeners.signal };
        let activeAnchor = null;
        let timer = null;

        function hide() {
            clearTimeout(timer);
            timer = null;
            activeAnchor?.removeAttribute("aria-describedby");
            activeAnchor = null;
            tooltip.classList.remove("is-visible");
            tooltip.setAttribute("aria-hidden", "true");
        }

        function position() {
            const button = activeAnchor.getBoundingClientRect();
            const bounds = board.getBoundingClientRect();
            const width = tooltip.offsetWidth;
            const height = tooltip.offsetHeight;
            const edge = 7;
            const gap = Math.max(7, bounds.height * 0.011);
            const anchorX = button.left + button.width / 2 - bounds.left;
            const left = clamp(anchorX - width / 2, edge, bounds.width - width - edge);
            const top = tooltip.dataset.placement === "above"
                ? button.top - bounds.top - height - gap
                : button.bottom - bounds.top + gap;
            tooltip.style.left = `${left}px`;
            tooltip.style.top = `${clamp(top, edge, bounds.height - height - edge)}px`;
            tooltip.style.setProperty("--tooltip-pointer-x", `${clamp(anchorX - left, 10, width - 10)}px`);
        }

        function show() {
            const anchor = activeAnchor;
            if (!anchor?.isConnected || !tooltip.isConnected) {
                hide();
                return;
            }
            const { heroClass, placement } = anchors.get(anchor);
            const detail = HeroClasses.get(heroClass);
            icon.hidden = !detail;
            if (detail) icon.src = detail.icon;
            name.textContent = detail?.name ?? "Unknown class";
            description.textContent = detail?.description ?? "Description unavailable.";
            tooltip.dataset.placement = placement;
            position();
            tooltip.setAttribute("aria-hidden", "false");
            anchor.setAttribute("aria-describedby", tooltip.id);
            tooltip.classList.add("is-visible");
        }

        function schedule(anchor) {
            hide();
            activeAnchor = anchor;
            timer = setTimeout(() => {
                timer = null;
                show();
            }, hoverDelay);
        }

        for (const anchor of anchors.keys()) {
            anchor.addEventListener("pointerenter", event => {
                if (event.pointerType !== "touch" && !event.buttons) schedule(anchor);
            }, options);
            anchor.addEventListener("focus", () => {
                if (anchor.matches(":focus-visible")) schedule(anchor);
            }, options);
            for (const event of ["pointerleave", "blur", "pointercancel"]) {
                anchor.addEventListener(event, () => {
                    if (activeAnchor === anchor) hide();
                }, options);
            }
        }
        document.addEventListener("pointerdown", hide, { ...options, capture: true });
        document.addEventListener("dragstart", hide, { ...options, capture: true });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape") hide();
        }, options);
        window.addEventListener("blur", hide, options);
        window.addEventListener("pagehide", hide, options);
        window.addEventListener("resize", () => {
            if (activeAnchor && timer === null) position();
        }, options);

        const observer = new MutationObserver(() => {
            if (!board.isConnected) stop();
            else if (activeAnchor && (!activeAnchor.isConnected || !tooltip.isConnected)) hide();
        });
        observer.observe(board, { childList: true });
        observer.observe(board.parentNode, { childList: true });

        function update({ heroClass, opponent }) {
            for (const [anchor, view] of anchors) {
                const nextClass = view.placement === "above" ? heroClass : opponent.heroClass;
                if (view.heroClass === nextClass) continue;
                view.heroClass = nextClass;
                if (activeAnchor === anchor && timer === null) show();
            }
        }

        function stop() {
            hide();
            observer.disconnect();
            listeners.abort();
        }

        return { update, stop };
    }

    return { create };
})();
