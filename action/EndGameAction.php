<?php
    require_once("action/CommonAction.php");

    class EndGameAction extends CommonAction {

        public function __construct() {
            parent::__construct(CommonAction::$VISIBILITY_PUBLIC);
            
        }

        protected function executeAction() {
            $data = "";
            
            if(!empty($_SESSION["lastResult"])){
                $data = $_SESSION["lastResult"];
            }

            return compact("data");
        }
    }