const AnimationEffects = (() => {

    function playExplosion(target) {
        if (!target?.isConnected) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const rect = target.getBoundingClientRect();

        const x = rect.left - boardRect.left + rect.width / 2;
        const y = rect.top - boardRect.top + rect.height / 2;

        const size = rect.width;

        // Initial explosive flash
        const flash = document.createElement("div");
        flash.className = "explosion-flash";

        flash.style.left = `${x}px`;
        flash.style.top = `${y}px`;
        flash.style.width = `${size * 1.6}px`;
        flash.style.height = `${size * 1.6}px`;

        container.appendChild(flash);

        const flashAnimation = flash.animate([
            {
                transform: "translate(-50%, -50%) scale(0.2)",
                opacity: 1,
                offset: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1.2)",
                opacity: 1,
                offset: 0.2
            },
            {
                transform: "translate(-50%, -50%) scale(1.6)",
                opacity: 0.4,
                offset: 0.5
            },
            {
                transform: "translate(-50%, -50%) scale(1.9)",
                opacity: 0,
                offset: 1
            }
        ], {
            duration: 300,
            easing: "ease-out"
        });

        flashAnimation.finished
            .catch(() => {})
            .finally(() => flash.remove());

        // Sparks bursting outward
        for (let i = 0; i < 22; i++) {
            const spark = document.createElement("div");
            spark.className = "explosion-spark";

            const angle = Math.random() * Math.PI * 2;
            const distance = size * (0.5 + Math.random() * 0.9);

            const dx = Math.cos(angle) * distance;
            const dy = Math.sin(angle) * distance;

            const sparkSize = size * (0.025 + Math.random() * 0.05);

            spark.style.left = `${x}px`;
            spark.style.top = `${y}px`;
            spark.style.width = `${sparkSize}px`;
            spark.style.height = `${sparkSize}px`;

            container.appendChild(spark);

            const animation = spark.animate([
                {
                    transform: "translate(-50%, -50%) scale(1.4)",
                    opacity: 1
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx * 0.7}px),
                        calc(-50% + ${dy * 0.7}px)
                    ) scale(0.8)`,
                    opacity: 0.9,
                    offset: 0.4
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx}px),
                        calc(-50% + ${dy}px)
                    ) scale(0.1)`,
                    opacity: 0
                }
            ], {
                duration: 300 + Math.random() * 250,
                easing: "cubic-bezier(0.1, 0.7, 0.3, 1)"
            });

            animation.finished
                .catch(() => {})
                .finally(() => spark.remove());
        }

        // Expanding smoke puffs
        for (let i = 0; i < 7; i++) {
            const smoke = document.createElement("div");
            smoke.className = "explosion-smoke";

            const angle = Math.random() * Math.PI * 2;
            const distance = size * (0.2 + Math.random() * 0.5);

            const dx = Math.cos(angle) * distance;
            const dy = Math.sin(angle) * distance;

            const smokeSize = size * (0.4 + Math.random() * 0.5);

            smoke.style.left = `${x}px`;
            smoke.style.top = `${y}px`;
            smoke.style.width = `${smokeSize}px`;
            smoke.style.height = `${smokeSize}px`;
            smoke.style.opacity = "0";

            container.appendChild(smoke);

            const animation = smoke.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.3)",
                    opacity: 0
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx * 0.5}px),
                        calc(-50% + ${dy * 0.5}px)
                    ) scale(1)`,
                    opacity: 0.8,
                    offset: 0.25
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx}px),
                        calc(-50% + ${dy}px)
                    ) scale(1.6)`,
                    opacity: 0
                }
            ], {
                duration: 500 + Math.random() * 100,
                delay: 60,
                easing: "ease-out"
            });

            animation.finished
                .catch(() => {})
                .finally(() => smoke.remove());
        }
    }

    async function playFireball(origin, target) {
        if (!origin || !target?.isConnected) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const rect = target.getBoundingClientRect();

        const endX = rect.left - boardRect.left + rect.width / 2;
        const endY = rect.top - boardRect.top + rect.height / 2;

        const dx = endX - origin.x;
        const dy = endY - origin.y;
        const heading = Math.atan2(dy, dx) * 180 / Math.PI + 7;

        const fireball = document.createElement("div");
        fireball.className = "deathrattle-fireball";

        fireball.style.left = `${origin.x}px`;
        fireball.style.top = `${origin.y}px`;
        fireball.style.setProperty("--fireball-heading", `${heading}deg`);

        container.appendChild(fireball);

        // Brief charge-up before launching.
        const charge = fireball.animate([
            {
                transform: "translate(-50%, -50%) scale(0.2)",
                opacity: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1.2)",
                opacity: 1
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 1
            }
        ], {
            duration: 200,
            fill: "forwards",
            easing: "ease-out"
        });

        const duration = 400;
        let trailTimer;

        try {
            await charge.finished;

            const startTime = performance.now();

            // Generate a trail behind the travelling fireball.
            trailTimer = setInterval(() => {
                const progress = Math.min(
                    (performance.now() - startTime) / duration,
                    1
                );

                const trail = document.createElement("div");
                trail.className = "fireball-trail";

                const size = 2 + Math.random() * 2;

                trail.style.width = `${size}cqh`;
                trail.style.height = `${size}cqh`;

                trail.style.left =
                    `${origin.x + dx * progress}px`;

                trail.style.top =
                    `${origin.y + dy * progress}px`;

                container.appendChild(trail);

                const animation = trail.animate([
                    {
                        transform: "translate(-50%, -50%) scale(1)",
                        opacity: 0.9
                    },
                    {
                        transform: "translate(-50%, -50%) scale(0.2)",
                        opacity: 0
                    }
                ], {
                    duration: 250,
                    easing: "ease-out"
                });

                animation.finished
                    .catch(() => {})
                    .finally(() => trail.remove());

            }, 20);

            const flight = fireball.animate([
                {
                    transform: "translate(-50%, -50%) scale(1)",
                    opacity: 1
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx}px),
                        calc(-50% + ${dy}px)
                    ) scale(1.3)`,
                    opacity: 1
                }
            ], {
                duration,
                easing: "linear",
                fill: "forwards"
            });

            await flight.finished;

        } finally {
            clearInterval(trailTimer);
            fireball.remove();
        }

        playExplosion(target);
    }

    async function playShamanLightning(source, target, onImpact) {
        const container = document.querySelector(".game-container");
        if (!container || !source?.isConnected || !target?.isConnected) {
            onImpact();
            return;
        }
        const board = container.getBoundingClientRect();
        const start = source.getBoundingClientRect();
        const end = target.getBoundingClientRect();
        const x = start.left + start.width / 2;
        const y = start.top + start.height / 2;
        const dx = end.left + end.width / 2 - x;
        const dy = end.top + end.height / 2 - y;
        const length = Math.hypot(dx, dy);
        if (length < 1) {
            onImpact();
            return;
        }
        const height = Math.min(board.height * 0.22, length * 0.48);
        const bolt = document.createElement("div");
        bolt.className = "shaman-lightning";
        bolt.style.left = `${x - board.left}px`;
        bolt.style.top = `${y - board.top - height / 2}px`;
        bolt.style.width = `${length}px`;
        bolt.style.height = `${height}px`;
        const rotation = `rotate(${Math.atan2(dy, dx)}rad)`;
        bolt.style.transform = rotation;
        bolt.style.setProperty("--lightning-skew", `${Math.atan2(height * 0.64, length)}rad`);
        container.appendChild(bolt);

        try {
            await bolt.animate([
                { transform: `${rotation} scale(0.15, 0.85)`, opacity: 0.3 },
                { transform: `${rotation} scale(1)`, opacity: 1 }
            ], { duration: 85, easing: "ease-out", fill: "forwards" }).finished;
            onImpact();
            await bolt.animate([
                { opacity: 1 },
                { opacity: 0.4, offset: 0.22 },
                { opacity: 0.85, offset: 0.4 },
                { opacity: 0 }
            ], { duration: 220, easing: "ease-out", fill: "forwards" }).finished;
        } finally {
            bolt.remove();
        }
    }

    async function playArcaneMissile(source, target, index, impact = true) {
        return playPowerProjectile(source, target, index, "arcane-missile", false, impact);
    }

    async function playFelBlade(source, target, index, converging, impact = true) {
        return playPowerProjectile(source, target, index, "fel-blade", converging, impact);
    }

    async function playPowerProjectile(source, target, index, style, converging = false, impact = true) {
        const container = document.querySelector(".game-container");
        if (!container || !source?.isConnected || !target?.isConnected) return;

        const board = container.getBoundingClientRect();
        const start = source.getBoundingClientRect();
        const end = target.getBoundingClientRect();
        const x = start.left + start.width / 2 - board.left;
        const y = start.top + start.height / 2 - board.top;
        const dx = end.left + end.width / 2 - board.left - x;
        const dy = end.top + end.height / 2 - board.top - y;
        const distance = Math.hypot(dx, dy) || 1;
        const fel = style === "fel-blade";
        const bend = board.height * (fel ? [0.13, -0.12] : [0.09, -0.075, 0.045])[index % (fel ? 2 : 3)];
        const curveX = -dy / distance * bend;
        const curveY = dx / distance * bend;
        const duration = fel ? 300 : 365;
        const heading = Math.atan2(dy, dx);
        const flank = index === 0 ? -1 : 1;
        const sweepX = board.height * 0.18 * flank;
        const artAngle = fel ? 9 : 14;

        function point(t) {
            let px = dx * t + curveX * 4 * t * (1 - t);
            let py = dy * t + curveY * 4 * t * (1 - t);
            let vx = dx + curveX * 4 * (1 - 2 * t);
            let vy = dy + curveY * 4 * (1 - 2 * t);
            if (converging) {
                // The last control point makes the two blades arrive from opposite
                // horizontal sides of the target, independent of button position.
                const a = 1 - t;
                const firstX = dx * 0.25 + sweepX;
                const firstY = dy * 0.3;
                const lastX = dx + sweepX;
                px = 3 * a * a * t * firstX + 3 * a * t * t * lastX + t * t * t * dx;
                py = 3 * a * a * t * firstY + 3 * a * t * t * dy + t * t * t * dy;
                vx = 3 * a * a * firstX + 6 * a * t * (lastX - firstX) + 3 * t * t * (dx - lastX);
                vy = 3 * a * a * firstY + 6 * a * t * (dy - firstY);
            }
            const tangent = Math.atan2(vy, vx);
            const turn = Math.atan2(Math.sin(tangent - heading), Math.cos(tangent - heading));
            return {
                x: px, y: py, angle: (heading + turn) * 180 / Math.PI + artAngle
            };
        }

        function addEffect(className, left, top) {
            const effect = document.createElement("div");
            effect.className = className;
            effect.style.left = `${left}px`;
            effect.style.top = `${top}px`;
            container.appendChild(effect);
            return effect;
        }

        const projectile = addEffect(style, x, y);
        const particles = [];
        try {
            const frames = Array.from({ length: 13 }, (_, step) => {
                const offset = step / 12;
                const frame = point(offset);
                return {
                    offset,
                    transform: `translate(${frame.x}px, ${frame.y}px) translate(-50%, -50%) rotate(${frame.angle}deg)`,
                    opacity: !impact && offset > 0.7 ? (1 - offset) / 0.3 : step === 0 ? 0.8 : 1
                };
            });
            for (let step = 1; step <= 8; step++) {
                const progress = step / 10;
                const frame = point(progress);
                const spark = addEffect(`${style}-spark`, x + frame.x, y + frame.y);
                particles.push(spark);
                spark.animate([
                    { transform: "translate(-50%, -50%) scale(1)", opacity: 0.85 },
                    { transform: "translate(-50%, -50%) scale(0.15)", opacity: 0 }
                ], { delay: duration * progress, duration: 150 })
                    .finished.catch(() => {}).finally(() => spark.remove());
            }
            await projectile.animate(frames, { duration, easing: "linear" }).finished;
            if (!impact) return;

            const flash = addEffect(converging && index === 1
                ? "fel-blade-flash fel-blade-flash--reverse" : `${style}-flash`, x + dx, y + dy);
            particles.push(flash);
            flash.animate([
                { transform: "translate(-50%, -50%) scale(0.25)", opacity: 1 },
                { transform: "translate(-50%, -50%) scale(1.2)", opacity: 0 }
            ], { duration: 255, easing: "ease-out" }).finished.catch(() => {}).finally(() => flash.remove());
            for (let step = 0; step < 5; step++) {
                const spark = addEffect(`${style}-spark`, x + dx, y + dy);
                particles.push(spark);
                const angle = (step * 2 * Math.PI / 5) + index;
                spark.animate([
                    { transform: "translate(-50%, -50%) scale(1.2)", opacity: 1 },
                    { transform: `translate(${Math.cos(angle) * 3}cqh, ${Math.sin(angle) * 3}cqh) scale(0.2)`, opacity: 0 }
                ], { duration: 230, easing: "ease-out" }).finished.catch(() => {}).finally(() => spark.remove());
            }
        } catch (error) {
            particles.forEach(particle => particle.remove());
            throw error;
        } finally {
            projectile.remove();
        }
    }

    function playHealingEffect(target) {
        if (!target?.isConnected) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const rect = target.getBoundingClientRect();

        const x = rect.left - boardRect.left + rect.width / 2;
        const y = rect.top - boardRect.top + rect.height / 2;

        const size = rect.width;

        // Soft green magical aura
        const aura = document.createElement("div");
        aura.className = "healing-aura";

        aura.style.left = `${x}px`;
        aura.style.top = `${y}px`;
        aura.style.width = `${rect.width * 1.8}px`;
        aura.style.height = `${rect.height * 1.8}px`;

        container.appendChild(aura);

        const auraAnimation = aura.animate([
            {
                transform: "translate(-50%, -50%) scale(0.7)",
                opacity: 0,
                offset: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 1,
                offset: 0.25
            },
            {
                transform: "translate(-50%, -50%) scale(1.1)",
                opacity: 0.8,
                offset: 0.6
            },
            {
                transform: "translate(-50%, -50%) scale(1.3)",
                opacity: 0,
                offset: 1
            }
        ], {
            duration: 1000,
            easing: "ease-out"
        });

        auraAnimation.finished
            .catch(() => {})
            .finally(() => aura.remove());

        // Expanding magical ring
        const ring = document.createElement("div");
        ring.className = "healing-ring";

        ring.style.left = `${x}px`;
        ring.style.top = `${y}px`;
        ring.style.width = `${rect.width}px`;
        ring.style.height = `${rect.height}px`;

        container.appendChild(ring);

        const ringAnimation = ring.animate([
            {
                transform: "translate(-50%, -50%) scale(0.65)",
                opacity: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 0.9,
                offset: 0.25
            },
            {
                transform: "translate(-50%, -50%) scale(1.5)",
                opacity: 0
            }
        ], {
            duration: 750,
            easing: "ease-out"
        });

        ringAnimation.finished
            .catch(() => {})
            .finally(() => ring.remove());

        // Rising magical particles
        for (let i = 0; i < 24; i++) {
            const particle = document.createElement("div");
            particle.className = "healing-particle";

            const angle = Math.random() * Math.PI * 2;
            const radius = size * (0.25 + Math.random() * 0.4);

            const startX = x + Math.cos(angle) * radius;
            const startY = y + Math.sin(angle) * radius * 0.7;

            const drift = (Math.random() - 0.5) * size * 0.5;
            const rise = size * (0.5 + Math.random() * 0.7);

            const particleSize = size * (
                0.04 + Math.random() * 0.09
            );

            particle.style.left = `${startX}px`;
            particle.style.top = `${startY}px`;
            particle.style.width = `${particleSize}px`;
            particle.style.height = `${particleSize}px`;
            particle.style.opacity = "0";

            container.appendChild(particle);

            const animation = particle.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.3)",
                    opacity: 0
                },
                {
                    transform: "translate(-50%, -50%) scale(1.2)",
                    opacity: 1,
                    offset: 0.2
                },
                {
                    transform: `translate(
                        calc(-50% + ${drift * 0.5}px),
                        calc(-50% - ${rise * 0.5}px)
                    ) scale(0.9)`,
                    opacity: 0.8,
                    offset: 0.6
                },
                {
                    transform: `translate(
                        calc(-50% + ${drift}px),
                        calc(-50% - ${rise}px)
                    ) scale(0.2)`,
                    opacity: 0
                }
            ], {
                duration: 650 + Math.random() * 450,
                delay: Math.random() * 250,
                easing: "ease-out"
            });

            animation.finished
                .catch(() => {})
                .finally(() => particle.remove());
        }
    }

    function playBuffPulse(target, variant) {
        if (!target?.isConnected) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const rect = target.getBoundingClientRect();

        const aura = document.createElement("div");
        aura.className = "buff-aura";
        if (variant) aura.classList.add(`buff-aura--${variant}`);

        aura.style.left =
            `${rect.left - boardRect.left + rect.width / 2}px`;

        aura.style.top =
            `${rect.top - boardRect.top + rect.height / 2}px`;

        aura.style.width = `${rect.width * 1.8}px`;
        aura.style.height = `${rect.height * 1.8}px`;

        container.appendChild(aura);

        const animation = aura.animate([
            {
                transform: "translate(-50%, -50%) scale(0.5)",
                opacity: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 1,
                offset: 0.25
            },
            {
                transform: "translate(-50%, -50%) scale(1.3)",
                opacity: 0
            }
        ], {
            duration: 650,
            easing: "ease-out"
        });

        animation.finished
            .catch(() => {})
            .finally(() => aura.remove());
    }

    async function playCardDraw(origin, slot, showFront, fromBoard = false, accent) {
        const container = document.querySelector(".game-container");
        if (!container || !origin?.isConnected || !slot?.isConnected) return;

        const board = container.getBoundingClientRect();
        const start = origin.getBoundingClientRect();
        const end = slot.getBoundingClientRect();
        if (!end.width || !end.height) return;

        const startX = start.left + start.width / 2 - end.width / 2;
        const startY = start.top + start.height / 2 - end.height / 2;
        const dx = end.left - startX;
        const dy = end.top - startY;
        const arc = board.height * (showFront ? -0.1 : 0.06);

        const flight = document.createElement("div");
        flight.className = "draw-flight";
        if (accent) flight.classList.add(`draw-flight--${accent}`);
        flight.setAttribute("aria-hidden", "true");
        flight.style.left = `${startX - board.left}px`;
        flight.style.top = `${startY - board.top}px`;
        flight.style.width = `${end.width}px`;
        flight.style.height = `${end.height}px`;

        const card = document.createElement("div");
        card.className = "draw-flight-card";
        const flips = showFront && !fromBoard;
        if (!showFront || flips) {
            const back = document.createElement("div");
            back.className = "cardback draw-flight-face";
            card.appendChild(back);
        }
        if (showFront) {
            const front = slot.cloneNode(true);
            front.removeAttribute("id");
            front.draggable = false;
            front.classList.remove("card-draw-pending");
            front.classList.add("draw-flight-face");
            if (flips) front.classList.add("draw-flight-front");
            front.style.margin = "0";
            card.appendChild(front);
        }
        flight.appendChild(card);
        container.appendChild(flight);

        try {
            const timing = { duration: 530, fill: "forwards", easing: "ease-out" };
            const initialScale = fromBoard ? Math.min(1, start.height / end.height) : 0.35;
            const movement = flight.animate([
                { transform: `translate(0, 0) rotate(12deg) scale(${initialScale})`, opacity: fromBoard ? 1 : 0 },
                { transform: `translate(${dx * 0.24}px, ${dy * 0.24 + arc}px) rotate(-9deg) scale(0.78)`, opacity: 1, offset: 0.36 },
                { transform: `translate(${dx * 0.86}px, ${dy * 0.86 + arc * 0.35}px) rotate(-4deg) scale(1.06)`, opacity: 1, offset: 0.8 },
                { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1 }
            ], timing);
            if (flips) {
                const flip = card.animate([
                    { transform: "rotateY(0deg)" },
                    { transform: "rotateY(0deg)", offset: 0.42 },
                    { transform: "rotateY(180deg)", offset: 0.82 },
                    { transform: "rotateY(180deg)" }
                ], timing);
                await Promise.all([movement.finished, flip.finished]);
            } else {
                await movement.finished;
            }
        } finally {
            flight.remove();
        }
    }

    function createCardEffectProxy(source) {
        const container = document.querySelector(".game-container");
        if (!container || !source?.isConnected) return null;

        const board = container.getBoundingClientRect();
        const rect = source.getBoundingClientRect();
        const proxy = source.cloneNode(true);
        proxy.removeAttribute("id");
        proxy.setAttribute("aria-hidden", "true");
        proxy.classList.remove(
            "is-ready", "is-targetable", "is-targeting", "targeting-hover",
            "drag-over", "animation-hidden", "control-transfer-pending", "card-draw-pending"
        );
        proxy.classList.add("card-effect-proxy");
        proxy.draggable = false;
        proxy.style.left = `${rect.left - board.left}px`;
        proxy.style.top = `${rect.top - board.top}px`;
        proxy.style.width = `${rect.width}px`;
        proxy.style.height = `${rect.height}px`;
        container.appendChild(proxy);
        return proxy;
    }

    function createMinionPullProxy(source) {
        if (!source?.classList.contains("minion") ||
            source.classList.contains("animation-pending-removal") ||
            source.classList.contains("summon-pending")) return null;
        const proxy = createCardEffectProxy(source);
        proxy?.classList.add("animation-minion", "control-transfer-proxy");
        return proxy;
    }

    function playCardDiscard(proxy, side) {
        const dy = side === "friendly" ? "-4cqh" : "4cqh";
        return proxy.animate([
            { transform: "scale(1)", opacity: 1 },
            { transform: `translateY(${dy}) rotate(-9deg) scale(1.06)`, filter: "brightness(1.65) sepia(0.45)", offset: 0.38 },
            { transform: `translate(5cqh, ${dy}) rotate(17deg) scale(0.4)`, filter: "brightness(0.65) sepia(0.8)", opacity: 0 }
        ], { duration: 550, easing: "ease-in-out", fill: "forwards" }).finished;
    }

    function playHandCostChange(element) {
        const gem = element.querySelector(".mana-cost");
        if (!gem) return;
        gem.animate([
            { scale: "1", color: "#fff" },
            { scale: "1.35", color: "#a1ffe9", offset: 0.28 },
            { scale: "1", color: "#fff" }
        ], { duration: 420, easing: "ease-out" }).finished.catch(() => {});
    }

    async function playMinionTransform(proxy, target) {
        if (!target?.isConnected) return;
        let replacement;
        try {
            await proxy.animate([
                { transform: "scale(1)", opacity: 1 },
                { transform: "scale(0.65, 1.12)", filter: "brightness(2) blur(0.35cqh)", opacity: 1, offset: 0.5 },
                { transform: "scale(0.12, 0.8)", opacity: 0 }
            ], { duration: 275, easing: "ease-in", fill: "forwards" }).finished;
            replacement = createCardEffectProxy(target);
            if (!replacement) return;
            replacement.classList.add("animation-minion");
            await replacement.animate([
                { transform: "scale(0.12, 0.8)", filter: "brightness(2)", opacity: 0 },
                { transform: "scale(1.1)", filter: "brightness(1.35)", opacity: 1, offset: 0.62 },
                { transform: "scale(1)", opacity: 1 }
            ], { duration: 285, easing: "ease-out", fill: "forwards" }).finished;
        } finally {
            replacement?.remove();
        }
    }

    async function playMinionPull(proxy, destination) {
        if (!proxy?.isConnected || !destination?.isConnected) return;
        const start = proxy.getBoundingClientRect();
        const end = destination.getBoundingClientRect();
        const dx = end.left + (end.width - start.width) / 2 - start.left;
        const dy = end.top + (end.height - start.height) / 2 - start.top;
        const arc = dx < 0 ? -18 : 18;

        await proxy.animate([
            { transform: "translate(0, 0) scale(1)" },
            { transform: `translate(${-dx * 0.04}px, ${-dy * 0.05}px) scale(1.06)`, offset: 0.18 },
            { transform: `translate(${dx * 0.63 + arc}px, ${dy * 0.63}px) rotate(-9deg) scale(0.74, 0.93)`, offset: 0.55 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.94)`, offset: 0.9 },
            { transform: `translate(${dx}px, ${dy}px) scale(1)` }
        ], { duration: 590, easing: "cubic-bezier(0.3, 0.05, 0.66, 1)", fill: "forwards" }).finished;
    }

    function playSilenceBurst(target) {
        const container = document.querySelector(".game-container");
        if (!target?.isConnected || !container) return;

        const board = container.getBoundingClientRect();
        const rect = target.getBoundingClientRect();
        const burst = document.createElement("div");
        burst.className = "silence-burst";
        burst.style.left = `${rect.left - board.left + rect.width / 2}px`;
        burst.style.top = `${rect.top - board.top + rect.height / 2}px`;
        burst.style.width = `${rect.width * 1.55}px`;
        burst.style.height = `${rect.height * 1.4}px`;
        container.appendChild(burst);

        try {
            const animation = burst.animate([
                { transform: "translate(-50%, -50%) scale(0.38)", opacity: 0 },
                { transform: "translate(-50%, -50%) scale(0.92)", opacity: 1, offset: 0.32 },
                { transform: "translate(-50%, -50%) scale(1.2)", opacity: 0 }
            ], { duration: 550, easing: "ease-out" });
            animation.finished.then(() => burst.remove(), () => burst.remove());
        } catch (error) {
            burst.remove();
            throw error;
        }
    }

    async function playBuffTransfer(
        source,
        target,
        particleClass = "buff-particle",
        destination
    ) {
        if (!source?.isConnected || !target?.isConnected) {
            return;
        }

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();

        const sourceRect = source.getBoundingClientRect();
        const targetRect = destination ?? target.getBoundingClientRect();

        const x = sourceRect.left - boardRect.left
            + sourceRect.width / 2;

        const y = sourceRect.top - boardRect.top
            + sourceRect.height / 2;

        const dx = targetRect.left + targetRect.width / 2
            - sourceRect.left - sourceRect.width / 2;

        const dy = targetRect.top + targetRect.height / 2
            - sourceRect.top - sourceRect.height / 2;

        const animations = [];

        const count = destination ? 12 : 18;
        for (let i = 0; i < count; i++) {
            const particle = document.createElement("div");
            particle.className = particleClass;

            const size = 0.8 + Math.random() * 1.5;
            const spread = (Math.random() - 0.5)
                * sourceRect.height * 0.7;

            particle.style.width = `${size}cqh`;
            particle.style.height = `${size}cqh`;
            particle.style.left = `${x}px`;
            particle.style.top = `${y}px`;
            particle.style.opacity = "0";

            container.appendChild(particle);

            const animation = particle.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.3)",
                    opacity: 0
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx * 0.2}px),
                        calc(-50% + ${dy * 0.2 + spread}px)
                    ) scale(1.2)`,
                    opacity: 1,
                    offset: 0.25
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx * 0.7}px),
                        calc(-50% + ${dy * 0.7 + spread}px)
                    ) scale(0.9)`,
                    opacity: 1,
                    offset: 0.7
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx}px),
                        calc(-50% + ${dy}px)
                    ) scale(0.3)`,
                    opacity: 0
                }
            ], {
                duration: (destination ? 270 : 400) + Math.random() * 100,
                delay: i * (destination ? 9 : 15),
                easing: "ease-in-out"
            });

            animations.push(
                animation.finished
                    .catch(() => {})
                    .finally(() => particle.remove())
            );
        }

        await Promise.all(animations);
    }

    async function playDestructionWave(source, variant) {
        if (!source?.isConnected) return;

        const container = document.querySelector(".game-container");
        if (!container) return;
        const boardRect = container.getBoundingClientRect();
        const rect = source.getBoundingClientRect();
        const fracture = variant === "fracture";
        const size = fracture ? Math.min(rect.height, boardRect.height * 0.15) : rect.height;
        if (size <= 0) return;

        const x = rect.left - boardRect.left + rect.width / 2;
        const y = rect.top - boardRect.top + rect.height / 2;

        const aura = document.createElement("div");
        aura.className = "destruction-aura";
        if (fracture) aura.classList.add("destruction-aura--fracture");

        aura.style.left = `${x}px`;
        aura.style.top = `${y}px`;
        aura.style.width = `${size * 2.5}px`;
        aura.style.height = `${size * 2.5}px`;

        container.appendChild(aura);

        try {
            await aura.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.2)",
                    opacity: 0
                },
                {
                    transform: "translate(-50%, -50%) scale(1.1)",
                    opacity: 1,
                    offset: 0.65
                },
                {
                    transform: "translate(-50%, -50%) scale(0.65)",
                    opacity: 1
                }
            ], {
                duration: fracture ? 480 : 700,
                easing: "ease-in-out",
                fill: "forwards"
            }).finished;
        } finally {
            aura.remove();
        }

        const wave = document.createElement("div");
        wave.className = "destruction-wave";
        if (fracture) wave.classList.add("destruction-wave--fracture");

        wave.style.left = `${x}px`;
        wave.style.top = `${y}px`;
        wave.style.width = `${size}px`;
        wave.style.height = `${size}px`;

        container.appendChild(wave);

        const expansion = Math.hypot(
            boardRect.width,
            boardRect.height
        ) * 2 / size;

        try {
            const animation = wave.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.2)",
                    opacity: 1
                },
                {
                    transform: `translate(-50%, -50%) scale(${expansion})`,
                    opacity: 0
                }
            ], {
                duration: fracture ? 750 : 650,
                easing: "ease-out"
            });
            animation.finished.then(() => wave.remove(), () => wave.remove());
        } catch (error) {
            wave.remove();
            throw error;
        }
    }

    function playFelWave(source, originRect) {
        const container = document.querySelector(".game-container");
        const rect = originRect ?? (source?.isConnected ? source.getBoundingClientRect() : null);
        if (!container || !rect) return;

        const board = container.getBoundingClientRect();
        const x = rect.left - board.left + rect.width / 2;
        const y = rect.top - board.top + rect.height / 2;
        const reach = Math.hypot(Math.max(x, board.width - x), Math.max(y, board.height - y));
        const initialSize = `${rect.height * 0.4}px`;
        const finalSize = `${reach * 2}px`;

        const wave = document.createElement("div");
        wave.className = "fel-wave";
        wave.style.left = `${x}px`;
        wave.style.top = `${y}px`;
        wave.style.width = initialSize;
        wave.style.height = initialSize;
        container.appendChild(wave);

        try {
            const animation = wave.animate([
                { width: initialSize, height: initialSize, opacity: 0.95 },
                {
                    width: `${reach * 1.15}px`,
                    height: `${reach * 1.15}px`,
                    opacity: 0.78,
                    offset: 0.5
                },
                { width: finalSize, height: finalSize, opacity: 0 }
            ], {
                duration: 720,
                easing: "ease-out"
            });
            animation.finished.then(() => wave.remove(), () => wave.remove());
        } catch (error) {
            wave.remove();
            throw error;
        }
    }

    async function playDisintegration(element, variant) {
        if (!element?.isConnected) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const rect = element.getBoundingClientRect();

        const x = rect.left - boardRect.left + rect.width / 2;
        const y = rect.top - boardRect.top + rect.height / 2;

        const animations = [];

        for (let i = 0; i < 12; i++) {
            const particle = document.createElement("div");
            particle.className = "destruction-particle";
            if (variant === "fracture") particle.classList.add("destruction-particle--fracture");
            if (variant === "shadow-destruction") particle.classList.add("destruction-particle--shadow");

            const size = 0.8 + Math.random() * 2;

            const angle = Math.random() * Math.PI * 2;

            const distance = rect.height *
                (0.4 + Math.random() * 0.8);

            const dx = Math.cos(angle) * distance;
            const dy = Math.sin(angle) * distance;

            particle.style.width = `${size}cqh`;
            particle.style.height = `${size}cqh`;

            particle.style.left = `${x}px`;
            particle.style.top = `${y}px`;

            container.appendChild(particle);

            const animation = particle.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.3)",
                    opacity: 0
                },
                {
                    transform: "translate(-50%, -50%) scale(1)",
                    opacity: 1,
                    offset: 0.15
                },
                {
                    transform: `translate(
                        calc(-50% + ${dx}px),
                        calc(-50% + ${dy}px)
                    ) rotate(${Math.random() * 360}deg) scale(0.2)`,
                    opacity: 0
                }
            ], {
                duration: 500 + Math.random() * 250,
                easing: "ease-out"
            });

            animations.push(
                animation.finished
                    .catch(() => {})
                    .finally(() => particle.remove())
            );
        }

        const destruction = element.animate([
            {
                opacity: 1,
                scale: "1",
                filter: "brightness(1)"
            },
            {
                opacity: 1,
                scale: "1.08",
                filter: variant === "shadow-destruction"
                    ? "brightness(0.33) saturate(0.65) drop-shadow(0 0 1cqh #8022b5)"
                    : "brightness(2) saturate(0.3)",
                offset: 0.25
            },
            {
                opacity: 0,
                scale: "0.45",
                filter: "brightness(0.2)"
            }
        ], {
            duration: 550,
            easing: "ease-in",
            fill: "forwards"
        });

        animations.push(
            destruction.finished.catch(() => {})
        );

        await Promise.all(animations);
    }

    function showDamage(
        target,
        amount,
        healing = false,
        buff = false,
        customLabel = null,
        variant
    ) {
        if (!target?.isConnected || !(amount > 0)) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();

        const indicator = document.createElement("div");

        indicator.className = "damage-indicator";

        if (buff) {
            indicator.classList.add("buff-indicator");
            if (variant) indicator.classList.add(`buff-indicator--${variant}`);
        } else if (healing) {
            indicator.classList.add("healing-indicator");
        }

        indicator.textContent = customLabel ?? (buff
            ? `+${amount} HP`
            : `${healing ? "+" : "-"}${amount}`);

        indicator.style.left = `${
            targetRect.left - boardRect.left + targetRect.width / 2
        }px`;

        indicator.style.top = `${
            targetRect.top - boardRect.top + targetRect.height / 2
        }px`;

        container.appendChild(indicator);

        const animation = indicator.animate([
            {
                transform: "translate(-50%, -50%) scale(0.4)",
                opacity: 0,
                offset: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1.3)",
                opacity: 1,
                offset: 0.15
            },
            {
                transform: "translate(-50%, -65%) scale(1)",
                opacity: 1,
                offset: 0.35
            },
            {
                transform: "translate(-50%, -100%) scale(1)",
                opacity: 1,
                offset: 0.65
            },
            {
                transform: "translate(-50%, -160%) scale(0.9)",
                opacity: 0,
                offset: 1
            }
        ], {
            duration: 900,
            easing: "ease-out"
        });

        animation.finished
            .catch(() => {})
            .finally(() => indicator.remove());
    }

    function playImpact(target, dx, dy) {
        if (!target?.isConnected) return;

        const distance = Math.hypot(dx, dy) || 1;
        const recoil = target.getBoundingClientRect().height * 0.08;

        const recoilX = (dx / distance) * recoil;
        const recoilY = (dy / distance) * recoil;

        target.animate([
            {
                translate: "0px 0px"
            },
            {
                translate: `${recoilX}px ${recoilY}px`,
                offset: 0.25
            },
            {
                translate: `${-recoilX * 0.3}px ${-recoilY * 0.3}px`,
                offset: 0.6
            },
            {
                translate: "0px 0px"
            }
        ], {
            duration: 250,
            easing: "ease-out"
        });

        target.animate([
            {
                filter: "brightness(1)"
            },
            {
                filter: "brightness(1.8)",
                offset: 0.15
            },
            {
                filter: "brightness(1.3)",
                offset: 0.4
            },
            {
                filter: "brightness(1)"
            }
        ], {
            duration: 200,
            easing: "ease-out"
        });
    }

    function playShieldBreak(element) {
        if (!element?.isConnected) return;

        const shield = element.querySelector(".divine-shield");

        if (!shield) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const shieldRect = shield.getBoundingClientRect();

        const effect = shield.cloneNode(true);

        effect.classList.add("shield-break-effect");

        effect.style.left = `${shieldRect.left - boardRect.left}px`;
        effect.style.top = `${shieldRect.top - boardRect.top}px`;
        effect.style.width = `${shieldRect.width}px`;
        effect.style.height = `${shieldRect.height}px`;

        container.appendChild(effect);

        const animation = effect.animate([
            {
                transform: "scale(1)",
                opacity: 1,
                filter: "var(--shield-color-filter, brightness(1)) brightness(1.5)",
                offset: 0
            },
            {
                transform: "scale(1.15)",
                opacity: 1,
                filter: "var(--shield-color-filter, brightness(1)) brightness(3)",
                offset: 0.2
            },
            {
                transform: "scale(1.4)",
                opacity: 0.6,
                filter: "var(--shield-color-filter, brightness(1)) brightness(2)",
                offset: 0.5
            },
            {
                transform: "scale(1.7)",
                opacity: 0,
                filter: "var(--shield-color-filter, brightness(1)) brightness(1.5)",
                offset: 1
            }
        ], {
            duration: 400,
            easing: "ease-out"
        });

        animation.finished
            .catch(() => {})
            .finally(() => effect.remove());
    }

    function removeShield(element) {
        if (!element) return;

        element.classList.remove("has-divine-shield");
        element.querySelector(".divine-shield")?.remove();
    }

    function playFireEffect(element) {
        if (!element?.isConnected) return;

        const container = document.querySelector(".game-container");
        const boardRect = container.getBoundingClientRect();
        const rect = element.getBoundingClientRect();

        const x = rect.left - boardRect.left + rect.width / 2;
        const y = rect.top - boardRect.top + rect.height / 2;

        // Orange glow surrounding the minion
        const glow = document.createElement("div");
        glow.className = "fire-glow";

        glow.style.left = `${x}px`;
        glow.style.top = `${y}px`;
        glow.style.width = `${rect.width * 1.8}px`;
        glow.style.height = `${rect.height * 1.6}px`;

        container.appendChild(glow);

        const glowAnimation = glow.animate([
            {
                transform: "translate(-50%, -50%) scale(0.6)",
                opacity: 0
            },
            {
                transform: "translate(-50%, -50%) scale(1)",
                opacity: 1,
                offset: 0.2
            },
            {
                transform: "translate(-50%, -50%) scale(1.2)",
                opacity: 0
            }
        ], {
            duration: 900,
            easing: "ease-out"
        });

        glowAnimation.finished
            .catch(() => {})
            .finally(() => glow.remove());

        // Rising flames
        for (let i = 0; i < 14; i++) {
            const flame = document.createElement("div");
            flame.className = "fire-flame";

            const width = rect.width * (0.3 + Math.random() * 0.4);
            const height = rect.height * (0.5 + Math.random() * 0.6);

            const offsetX = (Math.random() - 0.5) * rect.width;
            const offsetY = rect.height * (0.1 + Math.random() * 0.3);

            flame.style.left = `${x + offsetX}px`;
            flame.style.top = `${y + offsetY}px`;
            flame.style.width = `${width}px`;
            flame.style.height = `${height}px`;
            flame.style.opacity = "0";

            container.appendChild(flame);

            const drift = (Math.random() - 0.5) * rect.width * 0.5;
            const rise = rect.height * (0.6 + Math.random() * 0.5);

            const animation = flame.animate([
                {
                    transform: "translate(-50%, -100%) scale(0.3)",
                    opacity: 0
                },
                {
                    transform: "translate(-50%, -100%) scale(1)",
                    opacity: 0.95,
                    offset: 0.25
                },
                {
                    transform: `translate(calc(-50% + ${drift}px),
                        calc(-100% - ${rise * 0.5}px)) scale(0.8, 1.2)`,
                    opacity: 0.7,
                    offset: 0.6
                },
                {
                    transform: `translate(calc(-50% + ${drift}px),
                        calc(-100% - ${rise}px)) scale(0.2)`,
                    opacity: 0
                }
            ], {
                duration: 500 + Math.random() * 300,
                delay: Math.random() * 200,
                easing: "ease-out"
            });

            animation.finished
                .catch(() => {})
                .finally(() => flame.remove());
        }

        // Floating embers
        for (let i = 0; i < 12; i++) {
            const ember = document.createElement("div");
            ember.className = "fire-ember";

            const size = rect.width * (0.02 + Math.random() * 0.04);

            ember.style.left =
                `${x + (Math.random() - 0.5) * rect.width}px`;

            ember.style.top =
                `${y + Math.random() * rect.height * 0.4}px`;

            ember.style.width = `${size}px`;
            ember.style.height = `${size}px`;
            ember.style.opacity = "0";

            container.appendChild(ember);

            const dx = (Math.random() - 0.5) * rect.width * 1.4;
            const dy = -rect.height * (0.7 + Math.random());

            const animation = ember.animate([
                {
                    transform: "translate(0, 0) scale(0.5)",
                    opacity: 0
                },
                {
                    opacity: 1,
                    offset: 0.15
                },
                {
                    transform: `translate(${dx}px, ${dy}px) scale(0.2)`,
                    opacity: 0
                }
            ], {
                duration: 700 + Math.random() * 400,
                delay: Math.random() * 150,
                easing: "ease-out"
            });

            animation.finished
                .catch(() => {})
                .finally(() => ember.remove());
        }
    }

    function playSummonEffects(element, variant) {
        const container = document.querySelector(".game-container");

        if (!container || !element.isConnected) return;

        const boardRect = container.getBoundingClientRect();
        const rect = element.getBoundingClientRect();

        const x = rect.left - boardRect.left + rect.width / 2;
        const y = rect.top - boardRect.top + rect.height / 2;

        // Summoning glow
        const glow = document.createElement("div");

        glow.className = "summon-glow";
        if (variant) glow.classList.add(variant);
        glow.style.left = `${x}px`;
        glow.style.top = `${y}px`;
        glow.style.width = `${rect.width * 1.8}px`;
        glow.style.height = `${rect.height * 1.8}px`;

        container.appendChild(glow);

        const glowAnimation = glow.animate([
            {
                transform: "translate(-50%, -50%) scale(0.3)",
                opacity: 0
            },
            {
                transform: "translate(-50%, -50%) scale(0.85)",
                opacity: 1,
                offset: 0.3
            },
            {
                transform: "translate(-50%, -50%) scale(1.3)",
                opacity: 0
            }
        ], {
            duration: 600,
            easing: "ease-out"
        });

        glowAnimation.finished
            .catch(() => {})
            .finally(() => glow.remove());

        // Summoning particles
        for (let i = 0; i < 14; i++) {
            const particle = document.createElement("div");

            particle.className = "summon-particle";
            if (variant) particle.classList.add(variant);

            const angle = Math.random() * Math.PI * 2;
            const distance = rect.width * (0.4 + Math.random() * 0.7);

            const dx = Math.cos(angle) * distance;
            const dy = Math.sin(angle) * distance;

            const size = rect.width * (0.02 + Math.random() * 0.04);

            particle.style.left = `${x}px`;
            particle.style.top = `${y}px`;
            particle.style.width = `${size}px`;
            particle.style.height = `${size}px`;

            container.appendChild(particle);

            const animation = particle.animate([
                {
                    transform: "translate(-50%, -50%) scale(0.5)",
                    opacity: 0
                },
                {
                    opacity: 1,
                    offset: 0.15
                },
                {
                    transform: `translate(${dx}px, ${dy}px) scale(0.2)`,
                    opacity: 0
                }
            ], {
                duration: 400 + Math.random() * 250,
                easing: "ease-out"
            });

            animation.finished
                .catch(() => {})
                .finally(() => particle.remove());
        }
    }

    return {
        playShamanLightning,
        playArcaneMissile,
        playFelBlade,
        playFireball,
        playHealingEffect,
        playBuffPulse,
        playSilenceBurst,
        playCardDraw,
        createMinionPullProxy,
        createCardEffectProxy,
        playCardDiscard,
        playHandCostChange,
        playMinionTransform,
        playMinionPull,
        playBuffTransfer,
        playDestructionWave,
        playFelWave,
        playDisintegration,
        showDamage,
        playImpact,
        playShieldBreak,
        removeShield,
        playFireEffect,
        playSummonEffects
    };
})();
