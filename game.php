<?php
    require_once("action/GameAction.php");

    $action = new GameAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>

<body id="gamebody">
    <div class="game-container">
        <div id="enemy-nameplate" hidden></div>
        <div id="enemy-cards"></div>
        <div id="enemy-hero"></div>
        <div id="enemy-board"></div>
        <div id="friendly-board"></div>
        <div id="friendly-hero"></div>
        <div id="friendly-cards"></div>
    
        <button type="button" id="surrender-button" onclick="surrender()">Surrender </button>
        <button type="button" id="end-turn-button" onclick="endTurn()" disabled>
            <svg class="end-turn-art" viewBox="0 0 160 92" aria-hidden="true" focusable="false">
                <defs>
                    <path id="end-turn-socket-shape" d="M76 2 C104 1 139 7 151 15 C156 18 157 22 157 29 L157 61 C157 68 154 72 147 75 C128 84 100 88 79 88 C53 88 19 80 7 72 C2 69 1 65 1 61 L1 25 C1 21 3 17 8 15 C22 8 49 1 76 2 Z"/>
                    <linearGradient id="end-turn-rim" x2="0%" y2="100%">
                        <stop offset="0" stop-color="var(--turn-rim-light)"/>
                        <stop offset=".34" stop-color="var(--turn-rim-mid)"/>
                        <stop offset=".72" stop-color="var(--turn-rim-dark)"/>
                        <stop offset="1" stop-color="var(--turn-rim-light)"/>
                    </linearGradient>
                    <linearGradient id="end-turn-metal" x2="0%" y2="100%">
                        <stop offset="0" stop-color="var(--turn-metal-top)"/>
                        <stop offset=".18" stop-color="var(--turn-metal-light)"/>
                        <stop offset=".56" stop-color="var(--turn-metal-mid)"/>
                        <stop offset="1" stop-color="var(--turn-metal-dark)"/>
                    </linearGradient>
                    <radialGradient id="end-turn-illumination" cy="24%" r="67%">
                        <stop offset="0" stop-color="#ffe7a0" stop-opacity=".38"/>
                        <stop offset="1" stop-color="#ffd472" stop-opacity="0"/>
                    </radialGradient>
                </defs>
                <g transform="translate(80 46) scale(.95) translate(-80 -46)">
                    <use href="#end-turn-socket-shape" fill="url(#end-turn-rim)" stroke="var(--turn-rim-stroke)" stroke-width="1.1"/>
                    <use href="#end-turn-socket-shape" transform="translate(80 46) scale(.94 .9) translate(-80 -46)"
                        fill="url(#end-turn-metal)" stroke="var(--turn-inlay)" stroke-width="1"/>
                    <use class="end-turn-illumination" href="#end-turn-socket-shape"
                        transform="translate(80 46) scale(.92 .88) translate(-80 -46)" fill="url(#end-turn-illumination)"/>
                </g>
            </svg>
            <span class="end-turn-label">Enemy Turn</span>
        </button>
        <button type="button" id="chat-button" onclick="toggleChat()">Chat </button>
        <div id="friendly-mana"></div>
        <div id="friendly-mana-crystals" aria-hidden="true"></div>
        <div id="enemy-mana"></div>
        <div id="time-remaining" role="timer" aria-label="Turn countdown">
            <span class="turn-track" aria-hidden="true"><span class="turn-fill"></span></span>
            <span class="turn-count">–</span>
        </div>
        <div id="turn-banner" aria-hidden="true" hidden></div>
        <div id="card-left-friendly"></div>
        <div id="card-left-enemy"></div>
        <div id="friendly-hp"></div>
        <div id="enemy-hp"></div>
        <button type="button" class="hero-power-button" id="hero-power" aria-label="Your Hero Power" onclick="heroPower()"></button>
        <button type="button" class="hero-power-button" id="enemy-hero-power" aria-label="Inspect enemy Hero Power"></button>
        <div id="hero-power-tooltip" class="hero-power-tooltip" role="tooltip" aria-hidden="true">
            <div class="hero-power-tooltip__header">
                <img class="hero-power-tooltip__icon" alt="" hidden>
                <div>
                    <div class="hero-power-tooltip__class"></div>
                    <div class="hero-power-tooltip__subtitle">Hero Power</div>
                </div>
            </div>
            <p class="hero-power-tooltip__description"></p>
        </div>
        <div id="error-message"></div>
        <iframe id="chat-div" style="width:700px;height:240px;" onload="applyStyles(this)"
            src = <?= $data["chatURL"] ?>>
        </iframe>
    </div>
</body>
