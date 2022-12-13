<?php
    require_once("action/MenuAction.php");

    $action = new MenuAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>

<body id="deck-body">

    <iframe style="width:100vw;height:100vh;"
        src = <?= $data["deckURL"] ?>>
    </iframe>

</body>