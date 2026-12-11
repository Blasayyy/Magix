<?php
    require_once("action/EndGameAction.php");

    $action = new EndGameAction();
    $data = $action->execute();

    $won = ($_GET["result"] ?? "") === "won";

    $isResultScreen = true;
    $art = $won ? "victoryscreen.webp" : "defeatscreen.webp";
    $artWidth = $won ? 1672 : 1671;
    require_once("partials/header.php");
?>

<body id="endgamebody" class="<?= $won ? 'victory' : 'defeat' ?>">

    <main class="result-scene" style="--art-width: <?= $artWidth ?>">
        <img class="result-art" src="images/<?= $art ?>" width="<?= $artWidth ?>" height="941"
            alt="<?= $won ? 'Victory' : '' ?>" fetchpriority="high">
        <div class="result-atmosphere" aria-hidden="true">
            <span class="result-crystal"></span>
            <span class="result-firelight"></span>
            <?php if ($won): ?>
                <?php for ($i = 0; $i < 3; $i++): ?>
                    <span class="result-sparkle"></span>
                <?php endfor; ?>
            <?php endif; ?>
            <?php for ($i = 0; $i < ($won ? 5 : 3); $i++): ?>
                <span class="result-particle"></span>
            <?php endfor; ?>
        </div>
        <?php if (!$won): ?>
            <h1 class="result-title">DEFEAT</h1>
        <?php endif; ?>
        <div class="result-controls">
            <p><?= $won ? "Well played, champion!" : "Even legends fall." ?></p>
            <a href="menu.php" class="result-return">Return to Tavern</a>
        </div>
    </main>

</body>
</html>