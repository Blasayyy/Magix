<?php
    require_once("action/MenuAction.php");

    $action = new MenuAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>

<body id="menubody">
    <div id="titleContainer">
        <h1 id="title">Magix</h1>
        <h2 id="subtitle">Totally not Hearthstone</h2>
    </div>
    <div id="menu-container">
        <div id="menubox">
            <button type="button" class="menuButton" id="playButton" onclick="startPvp()">Play</button>
            <button type="button" class="menuButton" id="trainingButton" onclick="startTraining()">Play vs AI</button>
            <a href="deck-builder.php" id="editButton"><button type="button" class="menuButton" >Edit Deck</button></a>
            <a href="logout.php" id="logoutButton"><button type="button" class="menuButton" >Logout</button></a>
        </div>
        <div id="chatBoxContainer">
            <iframe style="width:700px;height:240px;" 
                src="https://magix.apps-de-cours.com/server/chat/<?= htmlspecialchars($data['key'] ?? 'missing-key') ?>">
            </iframe>
        </div>

    </div>
    
    <script src="javascript/hoverEffect.js"></script>

</body>


<?php
    require_once("partials/footer.php");
?>

