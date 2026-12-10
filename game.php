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
        <div id="hero-power" onclick="heroPower()" onmouseover="displayTooltip()" onmouseout="hideTooltip()"></div>
        <div id="tooltip">
            <div id="tooltipIcon"></div>
            <div id="tooltipText"></div>
        </div>
        <div id="error-message"></div>
        <iframe id="chat-div" style="width:700px;height:240px;" onload="applyStyles(this)"
            src = <?= $data["chatURL"] ?>>
        </iframe>
    </div>
</body>
