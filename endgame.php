<?php
    require_once("action/EndGameAction.php");
    $action = new EndGameAction();
    $data = $action->execute();
    require_once("partials/header.php");
?>

<body id="endgamebody">
    <button id="return-to-menu" onload="setBackgroundEG()"> Return to menu </button>
</body>