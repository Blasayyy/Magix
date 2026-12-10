<?php
    require_once("action/GameAction.php");

    $action = new GameAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>

<body id="gamebody">
    <div class="game-container">
        <div id="enemy-cards"></div>
        <div id="enemy-hero"></div>
        <div id="enemy-board"></div>
        <div id="friendly-board"></div>
        <div id="friendly-hero"></div>
        <div id="friendly-cards"></div>
    
        <button type="button" id="surrender-button" onclick="surrender()">Surrender </button>
        <button type="button" id="end-turn-button" onclick="endTurn()">End Turn </button>
        <button type="button" id="chat-button" onclick="toggleChat()">Chat </button>
        <div id="friendly-mana"></div>
        <div id="friendly-mana-crystals" aria-hidden="true"></div>
        <div id="enemy-mana"></div>
        <div id="time-remaining"></div>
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
