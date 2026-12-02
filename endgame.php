<?php
    require_once("action/EndGameAction.php");

    $action = new EndGameAction();
    $data = $action->execute();

    $won = ($_GET["result"] ?? "") === "won";

    require_once("partials/header.php");
?>

<body id="endgamebody" class="<?= $won ? 'victory' : 'defeat' ?>">

    <main class="endgame-panel">
        <h1><?= $won ? "Victory!" : "Defeat" ?></h1>

        <p>
            <?= $won
                ? "Well played! You won the match."
                : "Better luck next time!" ?>
        </p>

        <a href="menu.php" id="return-to-menu">
            Return to menu
        </a>
    </main>

</body>
</html>