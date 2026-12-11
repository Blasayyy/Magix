const TurnDisplay = (() => {
    function create(board) {
        const button = board.querySelector("#end-turn-button");
        const buttonLabel = button.querySelector(".end-turn-label");
        const timer = board.querySelector("#time-remaining");
        const count = timer.querySelector(".turn-count");
        const banner = board.querySelector("#turn-banner");
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        let side;
        let duration;
        let bannerAnimation;
        let stopped = false;

        function hideBanner() {
            bannerAnimation?.cancel();
            bannerAnimation = null;
            banner.hidden = true;
        }

        function showBanner(friendly) {
            hideBanner();
            banner.textContent = friendly ? "Your Turn" : "Enemy Turn";
            banner.hidden = false;
            const frames = [
                { opacity: 0, scale: reducedMotion.matches ? 1 : 0.96 },
                { opacity: 1, scale: 1, offset: 0.2 },
                { opacity: 1, scale: 1, offset: 0.64 },
                { opacity: 0, scale: reducedMotion.matches ? 1 : 1.025 }
            ];
            const animation = banner.animate(frames, { duration: 1000, easing: "ease-in-out" });
            bannerAnimation = animation;
            animation.finished.catch(() => {}).finally(() => {
                if (bannerAnimation === animation) hideBanner();
            });
        }

        function render(snapshot) {
            if (stopped || typeof snapshot.yourTurn !== "boolean") return;
            const friendly = snapshot.yourTurn;
            const nextSide = friendly ? "friendly" : "enemy";
            const changed = side !== nextSide;
            const transitioned = side !== undefined && changed && !document.hidden;
            board.dataset.activeTurn = nextSide;
            side = nextSide;
            button.disabled = !friendly;
            buttonLabel.textContent = friendly ? "End Turn" : "Enemy Turn";

            const raw = snapshot.remainingTurnTime;
            const remaining = typeof raw === "number" || (typeof raw === "string" && raw.trim())
                ? Number(raw) : NaN;
            const seconds = Number.isFinite(remaining) ? Math.max(0, remaining) : null;
            if (changed) duration = transitioned ? seconds : null;
            if (duration != null && seconds != null) duration = Math.max(duration, seconds);
            const fraction = duration > 0 && seconds != null ? Math.min(1, seconds / duration) : null;
            count.textContent = seconds == null ? "–" : `${Math.ceil(seconds)}s`;
            timer.classList.toggle("has-progress", fraction != null);
            timer.style.setProperty("--turn-progress", fraction ?? 0);
            timer.dataset.urgency = friendly && seconds != null && seconds <= 10
                ? seconds <= 5 ? "critical" : "warning" : "normal";
            if (transitioned) showBanner(friendly);
        }

        function reset() {
            side = duration = undefined;
            hideBanner();
            timer.classList.remove("has-progress");
        }

        function stop() {
            stopped = true;
            reset();
            delete board.dataset.activeTurn;
            button.disabled = true;
            timer.hidden = true;
        }

        document.addEventListener("visibilitychange", reset);
        window.addEventListener("pagehide", reset);
        return { render, reset, stop };
    }

    return { create };
})();
