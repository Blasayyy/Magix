<?php    
	require_once("action/AjaxGameAction.php");
	$action = new AjaxGameAction();
	$data = $action->execute();

	if($data["result"] == "LAST_GAME_LOST"){
		$_SESSION["lastResult"] = "lost";
	}
	else if($data["result"] == "LAST_GAME_WON"){
		$_SESSION["lastResult"] = "won";
	}
    
	echo json_encode($data["result"]);