const SignatureCards = (() => {
    const cards = new Map([
        [24, { portraitClass: "signature-portrait--lightbringer", blessing: playBlessing, shieldBuff: { attack: 3, health: 3 } }],
        [40, {
            portraitClass: "signature-portrait--devourer",
            portraitPosition: "center top",
            entrance: playFelAwakening,
            attack: startFelStrike,
            killBuff: { attack: 1, health: 2 },
            consume: playSoulDevour
        }],
        [41, {
            portraitClass: "signature-portrait--sheriff",
            portraitPosition: "center 19%",
            entrance: playHighNoon,
            destruction: playWanted
        }],
        [49, {
            portraitClass: "signature-portrait--grove",
            portraitPosition: "center 8%",
            entrance: playGroveAwakening,
            turnSummon: playCallOfTheWild
        }],
        [54, { portraitClass: "signature-portrait--phoenix", destruction: playPhoenix, terminalSacrifice: 2 }],
        [97, {
            portraitClass: "signature-portrait--herbalist",
            portraitPosition: "center 12%",
            entrance: playHerbalAwakening,
            confusion: playHotbox
        }]
    ]);

    function get(card) {
        return cards.get(Number(card?.id));
    }

    function updatePortrait(element, card) {
        const portraitClass = get(card)?.portraitClass;
        const existing = element.querySelector(".signature-portrait");
        if (portraitClass && existing?.classList.contains(portraitClass)) return;
        existing?.remove();
        if (!portraitClass) return;

        const portrait = document.createElement("span");
        portrait.className = `signature-portrait ${portraitClass}`;
        portrait.setAttribute("aria-hidden", "true");
        element.prepend(portrait);
    }

    function createStage(board, theme) {
        const bounds = board.getBoundingClientRect();
        const center = element => {
            const box = element.getBoundingClientRect();
            return { x: box.left - bounds.left + box.width / 2, y: box.top - bounds.top + box.height / 2 };
        };
        const layer = document.createElement("div");
        layer.className = `signature-effects ${theme}`;
        layer.setAttribute("aria-hidden", "true");
        board.append(layer);
        const animations = [];

        function add(className, point, width, height = width) {
            const element = document.createElement("div");
            element.className = className;
            Object.assign(element.style, {
                left: `${point.x}px`, top: `${point.y}px`,
                width: `${width}px`, height: `${height}px`
            });
            layer.append(element);
            return element;
        }

        function animate(element, frames, duration, delay = 0) {
            const animation = element.animate(frames, { duration, delay, easing: "ease-out", fill: "forwards" });
            animations.push(animation);
            const completion = animation.finished;
            completion.catch(() => {});
            return completion;
        }

        function cleanup() {
            for (const animation of animations.splice(0)) animation.cancel();
            layer.remove();
        }

        return { bounds, center, layer, add, animate, cleanup };
    }

    async function playPhoenix(source, targetRow, targets, _cards, terminalWave) {
        const board = document.querySelector(".game-container");
        if (!board || !source?.isConnected) return null;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return { reducedMotion: true };

        const { bounds, center, layer, add, animate, cleanup } = createStage(board, "phoenix-effects");
        const origin = center(source);
        const destination = targetRow ? center(targetRow) : origin;
        const size = Math.max(source.getBoundingClientRect().height, bounds.height * .12);

        function sparks(point, count, spread) {
            return Promise.all(Array.from({ length: count }, () => {
                const ember = add("phoenix-spark", point, size * (.022 + Math.random() * .037));
                const x = (Math.random() - .5) * spread;
                const y = -size * (.3 + Math.random() * 1.5);
                return animate(ember, [
                    { transform: "translate(0, 0) scale(.4)", opacity: 0 },
                    { opacity: 1, offset: .18 },
                    { transform: `translate(${x}px, ${y}px) scale(.2)`, opacity: 0 }
                ], 390 + Math.random() * 180);
            }));
        }

        try {
            const aura = add("phoenix-aura", origin, size * 3);
            await Promise.all([
                animate(layer, [{ backgroundColor: "transparent" }, { backgroundColor: "#170704a3" }], 540),
                animate(aura, [
                    { transform: "translate(-50%, -50%) scale(.3)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scale(1)", opacity: .95 }
                ], 540),
                sparks(origin, 9, size * 1.5)
            ]);

            const wings = add("phoenix-wings", origin, size * 4.8, size * 2.45);
            for (const side of ["left", "right"]) {
                const wing = document.createElement("div");
                wing.className = `phoenix-wing phoenix-wing--${side}`;
                wings.append(wing);
            }
            await Promise.all([
                animate(wings, [
                    { transform: "translate(-50%, -62%) scale(.13,.36)", opacity: 0 },
                    { transform: "translate(-50%, -69%) scale(1.05,1)", opacity: 1, offset: .6 },
                    { transform: "translate(-50%, -70%) scale(1.13,1.04)", opacity: .45 }
                ], 540),
                sparks(origin, 12, size * 5)
            ]);

            if (targets.length || terminalWave) {
                const rowWidth = Math.min(bounds.width * .58, Math.max(size * 3, targetRow?.getBoundingClientRect().width ?? 0));
                const wave = add("phoenix-wave", origin, rowWidth, size * 1.75);
                const dx = destination.x - origin.x;
                const dy = destination.y - origin.y;
                const swept = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
                await animate(wave, [
                    { transform: "translate(-50%, -50%) scale(.15,.5)", opacity: .4 },
                    { transform: `${swept} scale(1,1)`, opacity: 1 }
                ], 270);

                await Promise.all([
                    animate(board, [{ translate: "0" }, { translate: "-3px 1px" },
                        { translate: "3px -1px" }, { translate: "-2px 0" }, { translate: "0" }], 185),
                    animate(wave, [{ opacity: 1 }, { opacity: 0 }], 185),
                    ...targets.filter(element => element.isConnected).map(element => {
                        const flame = add("phoenix-aura", center(element), size * 1.75);
                        return animate(flame, [
                            { transform: "translate(-50%, -50%) scale(.68)", opacity: .75 },
                            { transform: "translate(-50%, -65%) scale(1.2)", opacity: 0 }
                        ], 185);
                    })
                ]);
            }

            return {
                sacrificeOrigin: destination,
                async finish() {
                    try {
                        await animate(layer, [{ opacity: 1 }, { opacity: 0 }], 170);
                    } catch {
                        // The shared queue still needs to resolve Deathrattles.
                    } finally {
                        cleanup();
                    }
                },
                cleanup
            };
        } catch (error) {
            cleanup();
            throw error;
        }
    }

    async function playBlessing(source, reveal, targets) {
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for signature blessing");
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            reveal();
            targets.forEach(target => target.impact());
            return;
        }

        const { bounds, center, layer, add, animate, cleanup } = createStage(board, "lightbringer-effects");
        const origin = center(source);
        const size = source.getBoundingClientRect().height;
        const feet = { x: origin.x, y: origin.y + size * .37 };

        function motes(point, count, spiral = false) {
            return Promise.all(Array.from({ length: count }, (_, index) => {
                const mote = add(`lightbringer-mote${index % 2 ? " lightbringer-mote--blue" : ""}`,
                    point, size * (.025 + index % 3 * .013));
                const angle = index * Math.PI * 2 / count;
                const radius = size * (spiral ? .53 : .36);
                const path = Array.from({ length: 7 }, (_, step) => {
                    const t = step / 6;
                    const heading = angle + t * (spiral ? Math.PI * 1.2 : .45);
                    const x = Math.cos(heading) * radius * (.55 + t * .6);
                    const y = Math.sin(heading) * radius * .39 - t * size * .72;
                    return { transform: `translate(${x}px, ${y}px)`, opacity: Math.sin(t * Math.PI) };
                });
                return animate(mote, path, spiral ? 590 : 360, index % 4 * 25);
            }));
        }

        function flashShield(element) {
            const shield = element.querySelector(".divine-shield");
            return shield ? animate(shield, [
                { filter: "brightness(1)" }, { filter: "brightness(1.85)", offset: .28 },
                { filter: "none" }
            ], 340) : Promise.resolve();
        }

        try {
            const pillar = add("lightbringer-pillar", feet, size * 1.45, feet.y + size * .25);
            const arrival = Promise.all([
                animate(pillar, [
                    { clipPath: "inset(0 0 100% 0)", opacity: 0 },
                    { clipPath: "inset(0 0 0 0)", opacity: 1, offset: .7 },
                    { clipPath: "inset(0 0 0 0)", opacity: .9 }
                ], 410),
                animate(layer, [{ backgroundColor: "transparent" }, { backgroundColor: "#10152d74" }], 410)
            ]);
            await arrival;
            reveal();

            const circle = add("lightbringer-circle", feet, size * 2.05);
            for (let index = 0; index < 12; index++) {
                const rune = document.createElement("span");
                rune.textContent = ["◇", "✦", "⋮"][index % 3];
                rune.style.setProperty("--rune-angle", `${index * 30}deg`);
                circle.append(rune);
            }
            const row = source.closest("#friendly-board, #enemy-board");
            const rowCenter = row ? center(row) : origin;
            const wave = add("lightbringer-wave", origin, Math.min(bounds.width * .62,
                Math.max(size * 2.5, row?.getBoundingClientRect().width ?? 0)), size * 1.2);
            const rowOffset = rowCenter.x - origin.x;

            await Promise.all([
                animate(pillar, [{ opacity: .9 }, { opacity: 0 }], 520),
                animate(circle, [
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(-35deg) scale(.36)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(18deg) scale(1)", opacity: 1, offset: .56 },
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(31deg) scale(1.15)", opacity: .72 }
                ], 830),
                motes(origin, 10, true),
                flashShield(source),
                animate(wave, [
                    { transform: "translate(-50%, -50%) scaleX(.05)", opacity: 0 },
                    { transform: `translate(calc(-50% + ${rowOffset * .45}px), -50%) scaleX(.55)`, opacity: .85, offset: .38 },
                    { transform: `translate(calc(-50% + ${rowOffset}px), -50%) scaleX(1.1)`, opacity: 0 }
                ], 750, 250),
                ...targets.map(async ({ element, impact }) => {
                    if (!element?.isConnected) {
                        impact();
                        return;
                    }
                    const point = center(element);
                    const delay = 380 + Math.min(390, Math.abs(point.x - origin.x) * 1.15);
                    const rays = add("lightbringer-rays", point, size * 1.12, size * 1.6);
                    await animate(rays, [{ opacity: 0 }, { opacity: .92 }], 110, delay);
                    impact();
                    await Promise.all([
                        animate(rays, [{ opacity: .92 }, { opacity: 0 }], 385),
                        flashShield(element),
                        motes(point, 5)
                    ]);
                })
            ]);
            await animate(layer, [{ opacity: 1 }, { opacity: 0 }], 320);
        } finally {
            cleanup();
        }
    }

    function felParticles(stage, point, size, count, smoke = false) {
        const { add, animate } = stage;
        return Promise.all(Array.from({ length: count }, (_, index) => {
            const spread = (Math.random() - .5) * size * 1.8;
            const rise = size * (.3 + Math.random() * .65);
            const width = size * (smoke ? .45 + index * .07 : .025 + index % 3 * .018);
            const particle = add(smoke ? "devourer-smoke" : "devourer-spark", point, width);
            return animate(particle, [
                { transform: "translate(-50%, -50%) scale(.3)", opacity: 0 },
                { opacity: smoke ? .82 : 1, offset: .2 },
                { transform: `translate(calc(-50% + ${spread}px), calc(-50% - ${rise}px)) scale(${smoke ? 1.9 : .25})`, opacity: 0 }
            ], (smoke ? 510 : 310) + index * 15);
        }));
    }

    async function playFelAwakening(source, reveal) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            reveal();
            return;
        }
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for fel awakening");
        const stage = createStage(board, "devourer-effects");
        const { center, add, animate, cleanup, layer } = stage;
        try {
            const point = center(source);
            const size = source.getBoundingClientRect().height;
            const feet = { x: point.x, y: point.y + size * .35 };
            const portal = add("devourer-portal", feet, size * 2.35);
            const flame = add("devourer-flame", feet, size * 1.4, size * 1.3);
            await Promise.all([
                animate(layer, [{ backgroundColor: "transparent" }, { backgroundColor: "#130a2396" }], 390),
                animate(portal, [
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(-50deg) scale(.1)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(15deg) scale(1)", opacity: 1 }
                ], 470)
            ]);
            const risingSmoke = felParticles(stage, feet, size, 5, true);
            const risingFlame = animate(flame, [
                { transform: "translate(-50%, -75%) scale(.35)", opacity: 0 },
                { transform: "translate(-50%, -85%) scale(1)", opacity: 1, offset: .38 },
                { transform: "translate(-50%, -90%) scale(1.2)", opacity: 0 }
            ], 560);
            const materialize = animate(portal, [
                { transform: "translate(-50%, -50%) scaleY(.42) rotate(15deg)" },
                { transform: "translate(-50%, -50%) scaleY(.42) rotate(52deg) scale(1.05)" }
            ], 180);
            const crossedBlades = materialize.then(() => {
                reveal();
                const blades = [-1, 1].map(side => {
                    const blade = add("devourer-blade", point, size * 1.65);
                    return animate(blade, [
                        { transform: `translate(calc(-50% + ${side * size}px), -75%) rotate(${side * 54}deg) scale(.6)`, opacity: 0 },
                        { transform: `translate(-50%, -50%) rotate(${side * 42}deg)`, opacity: 1, offset: .49 },
                        { transform: `translate(calc(-50% - ${side * size * .38}px), -35%) rotate(${side * 29}deg) scale(1.15)`, opacity: 0 }
                    ], 420);
                });
                return Promise.all([...blades, felParticles(stage, point, size, 8)]);
            });
            await Promise.all([risingSmoke, risingFlame, crossedBlades]);
            await Promise.all([
                animate(portal, [
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(52deg) scale(1.05)", opacity: 1 },
                    { transform: "translate(-50%, -50%) scaleY(.42) rotate(112deg) scale(.12)", opacity: 0 }
                ], 310),
                animate(layer, [{ opacity: 1 }, { opacity: 0 }], 330)
            ]);
        } finally {
            cleanup();
        }
    }

    function startFelStrike(board, clone, target, dx, dy) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
        const stage = createStage(board, "devourer-effects");
        const { center, add, animate, cleanup } = stage;
        const victim = center(target);
        const size = clone.getBoundingClientRect().height;
        const length = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        const trail = add("devourer-trail", { x: victim.x - dx / 2, y: victim.y - dy / 2 }, length, size * .3);
        const trailStyle = `translate(-50%, -50%) rotate(${angle}deg)`;
        try {
            animate(trail, [
                { transform: `${trailStyle} scaleX(.15)`, opacity: 0 },
                { transform: `${trailStyle} scaleX(1)`, opacity: .9, offset: .56 },
                { transform: `${trailStyle} scaleX(.85)`, opacity: 0 }
            ], 270, 130);
        } catch (error) {
            cleanup();
            throw error;
        }
        return {
            impact() {
                const blade = add("devourer-blade", victim, size * 1.55);
                animate(blade, [
                    { transform: `translate(-50%, -50%) rotate(${angle - 55}deg) scale(.65)`, opacity: 1 },
                    { transform: `translate(-50%, -50%) rotate(${angle + 65}deg) scale(1.18)`, opacity: 0 }
                ], 230).catch(() => {});
                felParticles(stage, victim, size * .64, 6).catch(() => {});
                felParticles(stage, victim, size * .56, 2, true).catch(() => {});
            },
            cleanup
        };
    }

    async function playSoulDevour(source, origin, impact) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches || !source.isConnected) {
            impact();
            return;
        }
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for soul devour");
        const stage = createStage(board, "devourer-effects");
        const { center, add, animate, cleanup } = stage;
        try {
            const size = source.getBoundingClientRect().height;
            const destination = center(source);
            const soul = add("devourer-soul", origin, size * .57);
            const lift = size * .6;
            await Promise.all([
                animate(soul, [
                    { transform: "translate(-50%, -50%) scale(.16)", opacity: 0 },
                    { transform: `translate(-50%, calc(-50% - ${lift}px)) scale(1)`, opacity: 1 }
                ], 240),
                felParticles(stage, origin, size * .5, 4)
            ]);

            const dx = destination.x - origin.x;
            const dy = destination.y - origin.y;
            const flight = Array.from({ length: 12 }, (_, index) => {
                const t = index / 11;
                const x = dx * t + Math.sin(Math.PI * t) * size * .58;
                const y = -lift + (dy + lift) * t - Math.sin(Math.PI * t) * size * .65;
                return {
                    transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${1 - t * .57})`,
                    opacity: 1
                };
            });
            const wisps = [1, 2, 3].map(index => {
                const wisp = add("devourer-wisp", origin, size * (.36 - index * .06));
                return animate(wisp, flight.map((frame, i) => ({
                    ...frame, opacity: i === 0 || i === flight.length - 1 ? 0 : .8 - index * .17
                })), 360, index * 35);
            });
            const absorption = animate(soul, flight, 360).then(() => {
                impact();
                const burst = add("devourer-absorb", destination, size * 2);
                return Promise.all([
                    animate(soul, [{ opacity: 1 }, { opacity: 0 }], 100),
                    animate(burst, [
                        { transform: "translate(-50%, -50%) scale(.25)", opacity: 1 },
                        { transform: "translate(-50%, -50%) scale(1.15)", opacity: 0 }
                    ], 280),
                    animate(source, [{ scale: "1" }, { scale: "1.07", offset: .28 }, { scale: "1" }], 270),
                    felParticles(stage, destination, size * .75, 7)
                ]);
            });
            await Promise.all([absorption, ...wisps]);
        } finally {
            cleanup();
        }
    }

    function herbalWisps(stage, point, size, duration) {
        const { add, animate } = stage;
        return Promise.all(Array.from({ length: 7 }, (_, index) => {
            const angle = index * Math.PI * 2 / 7;
            const isLeaf = index % 2 === 0;
            const element = add(isLeaf ? "herbal-leaf" : "herbal-smoke", point, size * (isLeaf ? .14 : .82));
            const x = Math.cos(angle) * size * (.37 + index % 3 * .23);
            const y = -size * (.42 + index % 3 * .2);
            return animate(element, [
                { transform: "translate(-50%, -50%) scale(.4)", opacity: 0 },
                { transform: `translate(calc(-50% + ${x * .38}px), -95%) rotate(${index * 32}deg) scale(.9)`, opacity: .8, offset: .34 },
                { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${index * 64 + 60}deg) scale(${isLeaf ? .55 : 1.35})`, opacity: 0 }
            ], duration, index * 22);
        }));
    }

    async function playHerbalAwakening(source, reveal) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            reveal();
            return;
        }
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for herbal awakening");
        const stage = createStage(board, "herbal-effects");
        const { center, add, animate, cleanup } = stage;
        try {
            const point = center(source);
            const size = source.getBoundingClientRect().height;
            const feet = { x: point.x, y: point.y + size * .32 };
            const ring = add("herbal-runes", feet, size * 1.65);
            const leaf = add("herbal-leaf", feet, size * .63);
            const smoke = add("herbal-smoke", point, size * 1.85, size * 1.35);
            for (const [index, rune] of ["☽", "✧", "☾", "✦", "☽", "✧", "☾", "✦"].entries()) {
                const mark = document.createElement("span");
                mark.textContent = rune;
                mark.style.setProperty("--rune-angle", `${index * 45}deg`);
                ring.append(mark);
            }
            const unveil = animate(smoke, [
                { transform: "translate(-50%, -37%) scale(.25)", opacity: 0 },
                { transform: "translate(-50%, -48%) scale(.9)", opacity: .92 }
            ], 475);
            await Promise.all([
                animate(ring, [
                    { transform: "translate(-50%, -50%) scaleY(.52) rotate(-25deg) scale(.65)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scaleY(.52) rotate(26deg) scale(1.03)", opacity: .9, offset: .48 },
                    { transform: "translate(-50%, -50%) scaleY(.52) rotate(52deg) scale(1.1)", opacity: 0 }
                ], 950),
                animate(leaf, [
                    { transform: "translate(-50%, -50%) scale(.45)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scaleY(.65) scale(1)", opacity: .9, offset: .43 },
                    { transform: "translate(-50%, -50%) scaleY(.65) scale(1.16)", opacity: 0 }
                ], 840),
                herbalWisps(stage, point, size, 690),
                unveil.then(() => {
                    reveal();
                    return animate(smoke, [
                        { transform: "translate(-50%, -48%) scale(.9)", opacity: .92 },
                        { transform: "translate(-50%, -65%) scale(1.27)", opacity: 0 }
                    ], 475);
                })
            ]);
        } finally {
            cleanup();
        }
    }

    async function playHotbox(source, target, impact) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            impact();
            return;
        }
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for Hotbox");
        const stage = createStage(board, "herbal-effects");
        const { center, add, animate, cleanup } = stage;
        try {
            const origin = center(source);
            const destination = center(target);
            const size = source.getBoundingClientRect().height;
            const dx = destination.x - origin.x;
            const dy = destination.y - origin.y;
            const cloud = add("herbal-smoke herbal-rolling-cloud", origin, size * 1.72, size * 1.28);
            for (let index = 0; index < 3; index++) {
                const mote = document.createElement("span");
                mote.className = "herbal-leaf";
                cloud.append(mote);
                mote.style.setProperty("--leaf-index", index);
            }
            await Promise.all([
                animate(source, [{ scale: "1" }, { scale: "1.04", offset: .42 }, { scale: "1" }], 290),
                animate(cloud, [
                    { transform: "translate(-50%, -50%) scale(.2)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scale(.84)", opacity: .9 }
                ], 290)
            ]);
            const path = Array.from({ length: 9 }, (_, index) => {
                const t = index / 8;
                const offset = Math.sin(t * Math.PI);
                const x = t * dx + offset * size * .42;
                const y = t * dy - offset * size * .25;
                return `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
            });
            await animate(cloud, path.map((position, index) => ({
                transform: `${position} rotate(${index * 5}deg) scale(${.84 + index * .029})`
            })), 510);
            impact();

            const haze = add("herbal-confusion-haze", destination, size * 1.35, size * 1.24);
            const cloudAtTarget = path.at(-1);
            await Promise.all([
                animate(cloud, [
                    { transform: `${cloudAtTarget} rotate(40deg) scale(1.07)`, opacity: .94 },
                    { transform: `${cloudAtTarget} rotate(64deg) scale(1.49)`, opacity: 0 }
                ], 620),
                animate(haze, [{ opacity: 0 }, { opacity: .94, offset: .29 }, { opacity: 0 }], 490),
                animate(target, [
                    { rotate: "0deg" }, { rotate: "-7deg" }, { rotate: "6deg" },
                    { rotate: "-4deg" }, { rotate: "0deg" }
                ], 480),
                ...["✦", "?", "★", "?"].map((symbol, index) => {
                    const mark = add("herbal-dizzy", {
                        x: destination.x, y: destination.y - size * .34
                    }, size * .24);
                    mark.textContent = symbol;
                    const flight = Array.from({ length: 9 }, (_, step) => {
                        const t = step / 8;
                        const angle = index * Math.PI / 2 + t * Math.PI * 1.5;
                        const x = Math.cos(angle) * size * .55;
                        const y = Math.sin(angle) * size * .17 - t * size * .12;
                        return {
                            transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`,
                            opacity: Math.min(1, t * 7, (1 - t) * 4)
                        };
                    });
                    return animate(mark, flight, 620);
                })
            ]);
        } finally {
            cleanup();
        }
    }

    function groveMotes(stage, point, size, count) {
        return Promise.all(Array.from({ length: count }, (_, index) => {
            const leaf = index % 3 === 0;
            const mote = stage.add(leaf ? "grove-leaf" : "grove-firefly", point, size * (leaf ? .13 : .036));
            const angle = index / count * Math.PI * 2;
            const path = Array.from({ length: 7 }, (_, step) => {
                const t = step / 6;
                const heading = angle + t * 2.1;
                const radius = size * (.24 + t * .59);
                const x = Math.cos(heading) * radius;
                const y = Math.sin(heading) * radius * .38 - t * size * .67;
                return {
                    opacity: Math.sin(Math.PI * t),
                    transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${heading}rad) scale(${1 - t * .47})`
                };
            });
            return stage.animate(mote, path, 455 + index % 4 * 62, index % 5 * 23);
        }));
    }

    function grovePortal(stage, point, size, duration) {
        const roots = stage.add("grove-roots", point, size * 2.5, size * 1.03);
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 200 78");
        const branches = [
            "M100 36Q82 34 60 48T4 56 M73 42Q45 38 34 22 M54 50Q38 63 19 67",
            "M100 36Q120 33 139 47T196 53 M126 41Q152 34 170 21 M147 50Q168 67 187 69",
            "M100 36Q96 58 66 73 M100 37Q106 62 138 73 M97 35Q79 19 58 14 M104 35Q124 15 148 12"
        ];
        const growth = branches.map(d => {
            const branch = document.createElementNS(ns, "path");
            branch.setAttribute("d", d);
            branch.setAttribute("pathLength", "1");
            svg.append(branch);
            return stage.animate(branch, [
                { strokeDashoffset: "1", opacity: 0 },
                { strokeDashoffset: "0", opacity: .94, offset: .57 },
                { strokeDashoffset: "0", opacity: 0 }
            ], duration);
        });
        roots.append(svg);
        const ring = stage.add("grove-ring", point, size * 1.65);
        return Promise.all([...growth, stage.animate(ring, [
            { transform: "translate(-50%, -50%) scaleY(.4) rotate(-28deg) scale(.44)", opacity: 0 },
            { transform: "translate(-50%, -50%) scaleY(.4) rotate(18deg) scale(1)", opacity: 1, offset: .51 },
            { transform: "translate(-50%, -50%) scaleY(.4) rotate(38deg) scale(1.2)", opacity: 0 }
        ], duration)]);
    }

    function groveMoon(stage, point, size, duration) {
        const moon = stage.add("grove-moon", { x: point.x, y: point.y - size * .52 }, size * .36);
        return stage.animate(moon, [
            { transform: "translate(-50%, -35%) rotate(-30deg) scale(.45)", opacity: 0 },
            { transform: "translate(-50%, -55%) rotate(-17deg) scale(1)", opacity: 1, offset: .47 },
            { transform: "translate(-50%, -75%) rotate(-10deg) scale(.92)", opacity: 0 }
        ], duration);
    }

    function groveBloom(stage, point, size) {
        const bloom = stage.add("grove-bloom", point, size * 2.6);
        return stage.animate(bloom, [
            { transform: "translate(-50%, -50%) scale(.32)", opacity: .9 },
            { transform: "translate(-50%, -50%) scale(1.14)", opacity: 0 }
        ], 540);
    }

    function groveSpirits(stage, point, size) {
        const silhouettes = [
            "M50 35 43 26 39 29 33 25 26 33 4 15 12 39 23 52 36 57 47 72 52 63 57 72 68 57 80 51 90 36 96 15 73 33 66 25 60 29 57 26Z",
            "M50 72 39 66 34 52 21 46 24 40 36 41 41 44 43 35 30 27 28 11 34 19 35 25 43 29 45 17 40 9 45 5 49 17 51 34 57 33 59 23 65 7 69 8 64 21 78 15 79 20 66 30 60 35 62 43 69 40 80 41 83 46 69 53 64 66Z"
        ];
        return Promise.all(silhouettes.map((shape, index) => {
            const direction = index ? 1 : -1;
            const spirit = stage.add("grove-spirit", {
                x: point.x + direction * size * .82, y: point.y - size * .12
            }, size * .8);
            const ns = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(ns, "svg");
            svg.setAttribute("viewBox", "0 0 100 80");
            const path = document.createElementNS(ns, "path");
            path.setAttribute("d", shape);
            svg.append(path);
            spirit.append(svg);
            return stage.animate(spirit, [
                { transform: "translate(-50%, -40%) scale(.55)", opacity: 0 },
                { transform: "translate(-50%, -56%) scale(.98)", opacity: .52, offset: .44 },
                { transform: "translate(-50%, -75%) scale(1.12)", opacity: 0 }
            ], 660);
        }));
    }

    async function playGroveAwakening(source, reveal) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            reveal();
            return;
        }
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for grove awakening");
        const stage = createStage(board, "grove-effects");
        const { center, add, animate, cleanup } = stage;
        try {
            const point = center(source);
            const size = source.getBoundingClientRect().height;
            const feet = { x: point.x, y: point.y + size * .36 };
            const veil = add("grove-bloom", point, size * 1.95, size * 1.54);
            const arrival = animate(veil, [
                { transform: "translate(-50%, -42%) scale(.32)", opacity: 0 },
                { transform: "translate(-50%, -50%) scale(.83)", opacity: .87 }
            ], 760).then(() => {
                reveal();
                return Promise.all([
                    animate(veil, [{ opacity: .87 }, { opacity: 0 }], 450),
                    groveBloom(stage, point, size),
                    groveMotes(stage, point, size, 12),
                    groveSpirits(stage, point, size)
                ]);
            });
            await Promise.all([grovePortal(stage, feet, size, 1210), groveMoon(stage, point, size, 1170), arrival]);
        } finally {
            cleanup();
        }
    }

    async function playCallOfTheWild(source, destinationRect, reveal) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            await reveal();
            return;
        }
        const board = source.closest(".game-container");
        if (!board || !destinationRect.width) throw new Error("Missing guardian summon position");
        const stage = createStage(board, "grove-effects");
        const { bounds, center, add, animate, cleanup } = stage;
        try {
            const origin = center(source);
            const size = destinationRect.height;
            const destination = {
                x: destinationRect.left - bounds.left + destinationRect.width / 2,
                y: destinationRect.top - bounds.top + size / 2
            };
            const sourceRoots = grovePortal(stage, { x: origin.x, y: origin.y + size * .33 }, size * .66, 660);
            const moon = groveMoon(stage, origin, size, 710);
            const openingMotes = groveMotes(stage, origin, size * .71, 8);
            const stream = [0, 1, 2, 3, 4].map(index => {
                const mote = add(index % 2 ? "grove-leaf" : "grove-stream", origin, size * (index % 2 ? .16 : .44));
                const path = Array.from({ length: 9 }, (_, step) => {
                    const t = step / 8;
                    const x = (destination.x - origin.x) * t;
                    const y = (destination.y - origin.y) * t - Math.sin(t * Math.PI) * size * (.65 + index * .08);
                    return {
                        transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${t * 130}deg) scale(${1 - t * .29})`,
                        opacity: Math.min(1, t * 6, (1 - t) * 7)
                    };
                });
                return animate(mote, path, 350, 150 + index * 34);
            });
            const landing = stream[0].then(() => {
                const feet = { x: destination.x, y: destination.y + size * .34 };
                const roots = grovePortal(stage, feet, size, 720);
                const cue = add("grove-stream", feet, size * 1.05);
                const emergence = animate(cue, [
                    { transform: "translate(-50%, -50%) scale(.32)", opacity: 0 },
                    { transform: "translate(-50%, -60%) scale(.94)", opacity: 1 }
                ], 205).then(() => Promise.all([
                    reveal("signature-grove"),
                    animate(cue, [{ opacity: 1 }, { opacity: 0 }], 390),
                    groveBloom(stage, destination, size),
                    groveMotes(stage, destination, size, 12)
                ]));
                return Promise.all([roots, emergence]);
            });
            await Promise.all([sourceRoots, moon, openingMotes, landing, ...stream]);
        } finally {
            cleanup();
        }
    }

    function sheriffDust(stage, point, size, count, direction = 1) {
        return Promise.all(Array.from({ length: count }, (_, index) => {
            const dust = stage.add(index % 3 ? "sheriff-dust" : "sheriff-spark", point,
                size * (index % 3 ? .36 + index % 4 * .1 : .035));
            const dx = size * direction * (.16 + index % 5 * .28);
            const dy = size * (-.38 + index % 4 * .19);
            return stage.animate(dust, [
                { transform: "translate(-50%, -50%) scale(.4)", opacity: 0 },
                { opacity: .85, offset: .24 },
                { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.35)`, opacity: 0 }
            ], 315 + index % 4 * 65, index * 15);
        }));
    }

    async function playHighNoon(source, reveal) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            reveal();
            return;
        }
        const board = source.closest(".game-container");
        if (!board) throw new Error("Missing board for High Noon");
        const stage = createStage(board, "sheriff-effects");
        const { bounds, center, add, layer, animate, cleanup } = stage;
        try {
            const point = center(source);
            const size = source.getBoundingClientRect().height;
            const wind = add("sheriff-wind", { x: 0, y: point.y + size * .32 }, bounds.width * .73, size * .7);
            const weed = add("sheriff-tumbleweed", { x: 0, y: point.y + size * .44 }, size * .39);
            const cloud = add("sheriff-dust", point, size * 1.68, size * 1.3);
            const revealCue = animate(cloud, [
                { transform: "translate(-50%, -30%) scale(.35)", opacity: 0 },
                { transform: "translate(-50%, -49%) scale(1)", opacity: .92 }
            ], 440).then(() => {
                reveal();
                const badge = add("sheriff-star", { x: point.x, y: point.y - size * .55 }, size * .43);
                return Promise.all([
                    animate(badge, [
                        { transform: "translate(-50%, -36%) rotate(-24deg) scale(.3)", opacity: 0 },
                        { transform: "translate(-50%, -50%) rotate(9deg) scale(1)", opacity: 1, offset: .43 },
                        { transform: "translate(-50%, -67%) rotate(16deg) scale(.92)", opacity: 0 }
                    ], 620),
                    animate(cloud, [
                        { transform: "translate(-50%, -49%) scale(1)", opacity: .92 },
                        { transform: "translate(-33%, -67%) scale(1.23)", opacity: 0 }
                    ], 550),
                    sheriffDust(stage, point, size, 7)
                ]);
            });
            await Promise.all([
                animate(layer, [
                    { backgroundColor: "transparent" },
                    { backgroundColor: "#a372363d", offset: .43 },
                    { backgroundColor: "transparent" }
                ], 1060),
                animate(wind, [
                    { transform: "translate(-90%, -50%)", opacity: 0 },
                    { opacity: .72, offset: .43 },
                    { transform: `translate(${bounds.width * .85}px, -90%)`, opacity: 0 }
                ], 840),
                animate(weed, [
                    { transform: "translate(-100%, -40%) rotate(0deg)", opacity: .1 },
                    { transform: `translate(${bounds.width * .45}px, -60%) rotate(390deg)`, opacity: .86, offset: .53 },
                    { transform: `translate(${bounds.width}px, -40%) rotate(760deg)`, opacity: .5 }
                ], 1040),
                revealCue
            ]);
        } finally {
            cleanup();
        }
    }

    async function playWanted(source, _row, targets, cards) {
        const [victim] = targets;
        if (!source?.classList.contains("minion") || !source.isConnected || !victim?.isConnected || targets.length !== 1) return null;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return { reducedMotion: true };
        const card = cards.find(entry => String(entry.uid) === victim.id);
        const board = source.closest(".game-container");
        if (!board || !card) return null;

        const stage = createStage(board, "sheriff-effects");
        const { bounds, center, add, layer, animate, cleanup } = stage;
        function text(parent, tag, value, className) {
            const element = document.createElement(tag);
            element.textContent = value;
            if (className) element.className = className;
            parent.append(element);
            return element;
        }

        try {
            const from = center(source);
            const to = center(victim);
            const size = source.getBoundingClientRect().height;
            const spotlight = add("sheriff-spotlights", { x: 0, y: 0 }, bounds.width, bounds.height);
            spotlight.style.setProperty("--sheriff-x", `${from.x}px`);
            spotlight.style.setProperty("--sheriff-y", `${from.y}px`);
            spotlight.style.setProperty("--outlaw-x", `${to.x}px`);
            spotlight.style.setProperty("--outlaw-y", `${to.y}px`);
            spotlight.style.setProperty("--spot-radius", `${size * .6}px`);

            const poster = add("sheriff-poster", {
                x: (from.x + to.x) / 2 < bounds.width * .62 ? bounds.width * .77 : bounds.width * .24,
                y: bounds.height * .44
            }, size * 1.46, size * 1.9);
            text(poster, "strong", "WANTED", "sheriff-poster-title");
            const portrait = document.createElement("img");
            portrait.src = CardArt.getPortrait(card);
            portrait.alt = "";
            portrait.style.objectPosition = get(card)?.portraitPosition ?? "center";
            poster.append(portrait);
            text(poster, "span", CardCatalog.getName(card), "sheriff-outlaw-name");
            const stamp = text(poster, "b", "DEAD OR ALIVE", "sheriff-stamp");
            const crosshair = add("sheriff-crosshair", to, size * 1.02);
            await Promise.all([
                animate(spotlight, [{ opacity: 0 }, { opacity: .8 }], 340),
                animate(poster, [
                    { transform: "translate(-50%, -60%) rotate(-8deg) scale(.83)", opacity: 0 },
                    { transform: "translate(-50%, -50%) rotate(-3deg) scale(1)", opacity: 1 }
                ], 320),
                animate(stamp, [
                    { transform: "rotate(-8deg) scale(1.65)", opacity: 0 },
                    { transform: "rotate(-8deg) scale(1)", opacity: 1 }
                ], 150, 280),
                animate(crosshair, [
                    { transform: "translate(-50%, -50%) scale(1.55)", opacity: 0 },
                    { transform: "translate(-50%, -50%) scale(1)", opacity: .9 }
                ], 250, 240)
            ]);

            const muzzle = { x: from.x + (to.x >= from.x ? 1 : -1) * size * .25, y: from.y };
            const dx = to.x - muzzle.x, dy = to.y - muzzle.y;
            const angle = Math.atan2(dy, dx);
            const streak = add("sheriff-shot", muzzle, Math.hypot(dx, dy), Math.max(2, size * .028));
            const flash = add("sheriff-muzzle", muzzle, size * .54);
            const muzzleDust = sheriffDust(stage, muzzle, size * .55, 4, dx < 0 ? -1 : 1);
            const muzzleFlash = animate(flash, [
                { transform: `rotate(${angle}rad) scale(.4)`, opacity: 1 },
                { transform: `rotate(${angle}rad) scale(1.2)`, opacity: 0 }
            ], 120);
            const shot = animate(streak, [
                { transform: `rotate(${angle}rad) scaleX(.04)`, opacity: 1 },
                { transform: `rotate(${angle}rad) scaleX(1)`, opacity: 1 }
            ], 95);
            const hit = shot.then(() => Promise.all([
                animate(streak, [{ opacity: 1 }, { opacity: 0 }], 90),
                animate(crosshair, [{ opacity: .9 }, { opacity: 0 }], 110),
                animate(victim, [
                    { opacity: 1, translate: "0" },
                    { opacity: 1, translate: "3px -1px", offset: .24 },
                    { opacity: .85, translate: "-2px 1px", offset: .48 },
                    { opacity: 0, translate: "0" }
                ], 270),
                sheriffDust(stage, to, size * .9, 8, dx < 0 ? -1 : 1)
            ]));
            await Promise.all([hit, muzzleDust, muzzleFlash]);
            return {
                skipDisintegration: true,
                async finish() {
                    try {
                        stamp.textContent = "BOUNTY CLAIMED";
                        stamp.classList.add("sheriff-stamp--claimed");
                        const badge = add("sheriff-star", from, size * .43);
                        await Promise.all([
                            animate(stamp, [
                                { transform: "rotate(-8deg) scale(1.8)", opacity: .35 },
                                { transform: "rotate(-8deg) scale(1)", opacity: 1 }
                            ], 160),
                            animate(badge, [
                                { transform: "translate(-50%, -50%) scale(.7)", opacity: .2 },
                                { transform: "translate(-50%, -60%) scale(1.06)", opacity: 1, offset: .3 },
                                { transform: "translate(-50%, -71%) scale(1.12)", opacity: 0 }
                            ], 405),
                            animate(layer, [{ opacity: 1 }, { opacity: 0 }], 265, 170)
                        ]);
                    } catch {
                        // The destruction queue can still resolve Deathrattles.
                    } finally {
                        cleanup();
                    }
                },
                cleanup
            };
        } catch (error) {
            cleanup();
            throw error;
        }
    }

    return { get, updatePortrait };
})();
