<?php
    require_once("action/CommonAction.php");

    class LogoutAction extends CommonAction {

        public function __construct() {
            parent::__construct(CommonAction::$VISIBILITY_MEMBER);
        }

        protected function executeAction() {
            $data = [];
            $data["key"] = $_SESSION["key"];
            $result = parent::callAPI("signout", $data);
            if($result == "SIGNED_OUT"){
                $_SESSION["visibility"] = CommonAction::$VISIBILITY_PUBLIC;
                header("Location: menu.php");
            }
            else if($result == "INVALID_KEY"){
                $_SESSION["visibility"] = CommonAction::$VISIBILITY_PUBLIC;
                header("Location: menu.php");
            }
            
        }
    }