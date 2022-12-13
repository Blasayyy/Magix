<?php
    require_once("action/MenuAction.php");

    $action = new MenuAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>

<body id="menubody">
    <h1 id="title">Magix</h1>
    <h2 id="subtitle">Totally not Hearthstone</h2>
    <div id="menu-container">
        <div id="menubox">
            <h3 class="boxTitle"> Menu: </h3>
            <button type="button" class="menuButton" onclick="startPvp()">Play</button>
            <button type="button" class="menuButton" onclick="startTraining()">Training</button>
            <a href="deck-builder.php"><button type="button" class="menuButton">Edit Deck</button></a>
            <button type="button" class="menuButton">Card Stats</button>
            <a href="logout.php"><button type="button" class="menuButton">Logout</button></a>
        </div>
        
        <iframe style="width:700px;height:240px;" onload="applyStyles(this)"
            src = <?= $data["chatURL"] ?>>
        </iframe>
    </div>

</body>


<?php
    require_once("partials/footer.php");