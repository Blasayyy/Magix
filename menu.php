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
            <div class="tavern-ambience" aria-hidden="true">
                <div class="tavern-fireplace"></div>
                <!-- Hanging lanterns and table lights -->
                <span class="tavern-light" style="--x:25.3%; --y:7.5%; --width:6cqw; --duration:3.9s; --phase:-1.7s"></span>
                <span class="tavern-light" style="--x:76.6%; --y:10.2%; --width:9cqw; --duration:5.3s; --phase:-.8s"></span>
                <span class="tavern-light" style="--x:42.5%; --y:32.1%; --width:4.7cqw; --duration:4.4s; --phase:-1.3s"></span>
                <span class="tavern-light" style="--x:62.9%; --y:15%; --width:6.3cqw; --duration:4.9s; --phase:-3.7s"></span>
                <span class="tavern-light" style="--x:73.8%; --y:67.1%; --width:9cqw; --ratio:1.15; --duration:4.6s; --phase:-3.3s"></span>
                <span class="tavern-light" style="--x:36.4%; --y:44%; --width:5cqw; --duration:4.2s; --phase:-2.3s"></span>
                <span class="tavern-light" style="--x:79.8%; --y:64.5%; --width:4.4cqw; --duration:3.2s; --phase:-2.4s"></span>
                <!-- Mantel candles, left to right -->
                <span class="tavern-light" style="--x:6.6%; --y:13.9%; --width:3.7cqw; --duration:2.9s; --phase:-.5s"></span>
                <span class="tavern-light" style="--x:8.6%; --y:12.4%; --width:4cqw; --duration:3.6s; --phase:-2s"></span>
                <span class="tavern-light" style="--x:10.1%; --y:15%; --width:2.5cqw; --duration:3.1s; --phase:-1.4s"></span>
                <span class="tavern-light" style="--x:20.1%; --y:22.8%; --width:2.8cqw; --duration:3.3s; --phase:-.4s"></span>
                <span class="tavern-light" style="--x:21.4%; --y:21.7%; --width:4cqw; --duration:3.7s; --phase:-2.8s"></span>
                <!-- Bar candles, left to right -->
                <span class="tavern-light" style="--x:61.8%; --y:41.1%; --width:2.8cqw; --duration:3.5s; --phase:-1.8s"></span>
                <span class="tavern-light" style="--x:63.5%; --y:38.7%; --width:4.3cqw; --duration:3.8s; --phase:-.9s"></span>
                <span class="tavern-light" style="--x:76.1%; --y:38.4%; --width:4.5cqw; --duration:4.1s; --phase:-3.2s"></span>
                <!-- Painted stars in the window panes -->
                <span class="tavern-star" style="--x:51.67%; --y:6.94%; --duration:9.3s; --phase:-3.2s"></span>
                <span class="tavern-star" style="--x:54.30%; --y:5.83%; --duration:12.7s; --phase:-8.4s"></span>
                <span class="tavern-star" style="--x:55.55%; --y:4.77%; --duration:10.8s; --phase:-6.1s"></span>
                <span class="tavern-star" style="--x:59.66%; --y:3.19%; --duration:14.2s; --phase:-2.6s"></span>
                <span class="tavern-star" style="--x:58.36%; --y:15.46%; --duration:11.5s; --phase:-9.1s"></span>
            </div>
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
            <script src="javascript/tavern-chat.js"></script>
            <section class="tavern-chat" aria-labelledby="tavern-chat-title">
                <h2 id="tavern-chat-title">Tavern Chat</h2>
                <iframe title="Tavern Chat"
                    src="https://magix.apps-de-cours.com/server/chat/<?= htmlspecialchars($data['key'] ?? 'missing-key') ?>">
                </iframe>
            </section>
        </div>
    </main>
    <script src="javascript/tavern-fireplace.js" defer></script>
</body>


<?php
    require_once("partials/footer.php");
?>

