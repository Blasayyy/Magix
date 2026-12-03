const Targeting = (() => {

    const SVG_NS = "http://www.w3.org/2000/svg";

    let container = null;
    let overlay = null;
    let arrow = null;
    let outline = null;
    let attacker = null;
    let hoveredTarget = null;

    function init() {
        container = document.querySelector(".game-container");

        overlay = document.createElementNS(SVG_NS, "svg");
        overlay.classList.add("targeting-overlay");

        overlay.innerHTML = `
            <defs>
                <marker
                    id="targeting-arrowhead"
                    markerWidth="3"
                    markerHeight="3"
                    refX="2.5"
                    refY="1.5"
                    orient="auto"
                    markerUnits="strokeWidth">
                    <path
                        d="M 0 0 L 3 1.5 L 0 3 Z"
                        fill="#ff5533"
                    />
                </marker>
            </defs>

            <path class="targeting-outline" />

            <path
                class="targeting-arrow"
                marker-end="url(#targeting-arrowhead)"
            />
        `;

        arrow = overlay.querySelector(".targeting-arrow");
        outline = overlay.querySelector(".targeting-outline");

        overlay.style.display = "none";

        container.appendChild(overlay);

        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", release);
        document.addEventListener("pointercancel", cancel);

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                cancel();
            }
        });

        window.addEventListener("blur", cancel);
        window.addEventListener("resize", cancel);
    }

    function start(event, element) {
        if (event.button !== 0) return;

        if (!element.classList.contains("is-ready")) {
            return;
        }

        event.preventDefault();

        CardPreview.hide();

        attacker = element;

        attacker.classList.add("is-targeting");

        overlay.style.display = "block";

        move(event);
    }

    function move(event) {
        if (!attacker) return;

        if (
            !attacker.isConnected ||
            !attacker.classList.contains("is-ready")
        ) {
            cancel();
            return;
        }

        const boardRect = container.getBoundingClientRect();
        const attackerRect = attacker.getBoundingClientRect();

        const startX =
            attackerRect.left +
            attackerRect.width / 2 -
            boardRect.left;

        const startY =
            attackerRect.top +
            attackerRect.height / 2 -
            boardRect.top;

        const endX = event.clientX - boardRect.left;
        const endY = event.clientY - boardRect.top;

        const controlX = startX;
        const controlY = startY + (endY - startY) * 0.65;

        const path = `
            M ${startX} ${startY}
            Q ${controlX} ${controlY}
              ${endX} ${endY}
        `;

        arrow.setAttribute("d", path);
        outline.setAttribute("d", path);
        updateHoveredTarget(event);
    }

    function getValidTarget(event) {
    const state = GameState.getCurrent();

    if (!state?.yourTurn) return null;

    const element = document.elementFromPoint(
        event.clientX,
        event.clientY
    );

    if (!element) return null;

    // Enemy minion
    const minion = element.closest(
        "#enemy-board .minion.is-targetable"
    );

    if (minion) {
        return {
            element: minion,
            uid: Number(minion.id)
        };
    }

    // Enemy hero
    const hero = element.closest("#enemy-hero");

    if (hero && !enemyHasTaunt) {
        return {
            element: hero,
            uid: 0
        };
    }

    return null;
    }

    function updateHoveredTarget(event) {
        const target = getValidTarget(event);
        const nextElement = target?.element ?? null;

        if (hoveredTarget === nextElement) return;

        hoveredTarget?.classList.remove("targeting-hover");

        hoveredTarget = nextElement;

        hoveredTarget?.classList.add("targeting-hover");
    }

    function release(event) {
        if (!attacker || event.button !== 0) return;

        const target = getValidTarget(event);
        const attackerUID = Number(attacker.id);

        const canAttack =
            attacker.isConnected &&
            attacker.classList.contains("is-ready") &&
            GameState.getCurrent()?.yourTurn === true;

        cancel();

        if (canAttack && target) {
            attack(attackerUID, target.uid);
        }
    }

    function cancel() {
        attacker?.classList.remove("is-targeting");
        hoveredTarget?.classList.remove("targeting-hover");

        attacker = null;
        hoveredTarget = null;

        if (overlay) {
            overlay.style.display = "none";
        }
    }

    function attach(element) {
        element.addEventListener("pointerdown", event => {
            start(event, element);
        });
    }

    return {
        init,
        attach,
        cancel
    };

})();