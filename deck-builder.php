<?php
    require_once("action/MenuAction.php");

    $action = new MenuAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>

<body id="deck-body">

    <a href="menu.php"><button type="button" id="editDeckBackButton"> &#x2039;</button> </a>
    <iframe src="https://magix.apps-de-cours.com/server/deck/<?= htmlspecialchars($data['key'] ?? 'missing-key') ?>" id="editDeckFrame">
    </iframe>

</body>