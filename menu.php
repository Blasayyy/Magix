<?php
    require_once("action/MenuAction.php");

    $action = new MenuAction();
    $data = $action->execute();
    $username = htmlspecialchars($data["username"], ENT_QUOTES, "UTF-8");

    $isTavernMenu = true;
    require_once("partials/header.php");
?>

<body class="tavern-menu">
    <main class="tavern-layout">
        <div class="tavern-scene">
            <div class="tavern-profile" title="<?= $username ?>"><?= $username ?></div>
            <header class="tavern-title">
                <h1 class="tavern-wordmark">Magix</h1>
                <p>Totally not Hearthstone</p>
            </header>
            <nav class="tavern-actions" aria-label="Main menu">
                <button type="button" class="tavern-play" id="playButton" onclick="startPvp()">Play</button>
                <button type="button" id="trainingButton" onclick="startTraining()">Play vs AI</button>
                <a href="deck-builder.php" id="editButton">Edit Deck</a>
            </nav>
            <a class="tavern-logout" href="logout.php" id="logoutButton">Logout</a>
        </div>
        <div class="tavern-chat">
            <iframe title="Tavern Chat" width="700" height="240"
                src="https://magix.apps-de-cours.com/server/chat/<?= htmlspecialchars($data['key'] ?? 'missing-key') ?>">
            </iframe>
        </div>
    </main>
</body>


<?php
    require_once("partials/footer.php");
?>

