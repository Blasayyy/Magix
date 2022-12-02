<?php
    require_once("action/LogoutAction.php");

    $action = new LogoutAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>