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
        <div id="friendly-cards">

        </div>
    </div>
    <button type="button" id="surrender-button" onclick="surrender()")>Surrender </button>
    <button type="buton" id="end-turn-button" onclick="endTurn()")>End Turn </button>
    <div id="friendly-mana"></div>
    <div id="enemy-mana"></div>
    <div id="time-remaining"></div>
    <div id="friendly-hp"></div>
    <div id="enemy-hp"></div>
    <div id="hero-power"></div>
    <div id="error-message"></div>
</body>