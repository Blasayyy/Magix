(() => {
    const scene = document.querySelector(".tavern-scene");
    const fireplace = scene.querySelector(".tavern-fireplace");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const emberAnimations = [];
    const emberCount = 10;
    const driftingEmberCount = 7;

    const randomBetween = (min, max) => min + Math.random() * (max - min);

    function createEmber(index) {
        const ember = document.createElement("span");
        ember.className = "tavern-ember";
        fireplace.append(ember);

        const spark = index >= driftingEmberCount;
        const animation = ember.animate([], { duration: 1 });

        function launch(firstFlight) {
            const origin = randomBetween(-1.4, 1.4);
            const drift = spark ? randomBetween(3.3, 7.2) : randomBetween(-2.5, 3.2);
            const direction = spark && Math.random() < .35 ? -1 : 1;
            const rise = spark ? randomBetween(2.8, 7.3) : randomBetween(4.4, 8.6);
            const lift = spark ? randomBetween(.5, .9) : randomBetween(.05, .35);
            const duration = spark ? randomBetween(650, 1250) : randomBetween(1900, 3400);
            const brightness = randomBetween(.86, 1);
            const delay = spark
                ? randomBetween(950, 2700)
                : firstFlight ? -duration * index / driftingEmberCount : randomBetween(0, 240);

            ember.style.setProperty("--ember-size", `${randomBetween(.22, spark ? .43 : .36)}cqw`);
            ember.style.setProperty("--ember-color", Math.random() < .5 ? "#ffe39a" : "#ffab5e");

            // Fast initial lift eases into an outward glide without reversing at the top.
            const keyframes = Array.from({ length: 9 }, (_, step) => {
                const progress = step / 8;
                const fade = Math.min(progress / .12, 1, (1 - progress) / .45);
                const height = rise * progress * (1 + lift * (1 - progress));
                const distance = origin + direction * drift * progress;
                const scale = 1 - .65 * (1 - fade);

                return {
                    transform: `translate(${distance}cqw, ${-height}cqw) scale(${scale})`,
                    opacity: brightness * fade
                };
            });

            animation.currentTime = 0;
            animation.effect.setKeyframes(keyframes);
            animation.effect.updateTiming({ duration, delay });

            if (scene.classList.contains("is-ambient-active")) {
                animation.play();
            } else {
                animation.pause();
            }
        }

        animation.onfinish = () => launch(false);
        launch(true);
        return animation;
    }

    function syncMotion() {
        const active = !document.hidden && !reducedMotion.matches;
        scene.classList.toggle("is-ambient-active", active);

        if (active && emberAnimations.length === 0) {
            for (let index = 0; index < emberCount; index++) {
                emberAnimations.push(createEmber(index));
            }
        }

        for (const animation of emberAnimations) {
            if (active) {
                animation.play();
            } else {
                animation.pause();
            }
        }
    }

    document.addEventListener("visibilitychange", syncMotion);
    reducedMotion.addEventListener("change", syncMotion);
    syncMotion();
})();
