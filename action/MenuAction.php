<?php
    require_once("action/CommonAction.php");

    class MenuAction extends CommonAction {

        public function __construct() {
            parent::__construct(CommonAction::$VISIBILITY_MEMBER);
        }

        protected function executeAction() {
            $chatURL = "";
            $deckURL = "";

            if(!empty($_SESSION["chatURL"])){
                $chatURL = $_SESSION["chatURL"];
            }
            if(!empty($_SESSION["deckURL"])){
                $deckURL = $_SESSION["deckURL"];
            }


            $key = $_SESSION["key"];
            
            

            return compact("chatURL", "key", "deckURL");
        }
    }