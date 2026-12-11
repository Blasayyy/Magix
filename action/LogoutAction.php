<?php
    require_once("action/CommonAction.php");

    class LogoutAction extends CommonAction {

        public function __construct() {
            parent::__construct(CommonAction::$VISIBILITY_MEMBER);
        }

        protected function executeAction() {
            $data = [];
            $data["key"] = $_SESSION["key"];
            $result = $this->callAPI("signout", $data);
            if ($result === "SIGNED_OUT" || $result === "INVALID_KEY") {
                unset($_SESSION["username"]);
                $_SESSION["visibility"] = CommonAction::$VISIBILITY_PUBLIC;
                header("Location: menu.php");
            }
            
        }
    }
