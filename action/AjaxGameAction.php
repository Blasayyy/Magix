<?php
	require_once("action/CommonAction.php");

	class AjaxGameAction extends CommonAction {

		public function __construct() {
			parent::__construct(CommonAction::$VISIBILITY_MEMBER);
		}

		protected function executeAction() {
            $data = [];
            $data["type"] = $_POST["type"];
        
			if($_POST["type"] == "PLAY"){
				$data["key"] = $_SESSION["key"];
				$data["uid"] = $_POST["uid"];
				$result = parent::callAPI("games/action", $data);
			}
			else if($_POST["type"] == "ATTACK"){
				$data["key"] = $_SESSION["key"];
				$data["uid"] = $_POST["uid"];
				$data["targetuid"] = $_POST["targetuid"];
				$result = parent::callAPI("games/action", $data);
			}
			else if($_POST["type"] == "END_TURN"){
				$data["key"] = $_SESSION["key"];
				$result = parent::callAPI("games/action", $data);
			}
			else if($_POST["type"] == "HERO_POWER"){
				$data["key"] = $_SESSION["key"];
				$result = parent::callAPI("games/action", $data);
			}
			else if($_POST["type"] == "SURRENDER"){
				$data["key"] = $_SESSION["key"];
				$result = parent::callAPI("games/action", $data);
			}
            
        
            return compact("result");
		}
	}
