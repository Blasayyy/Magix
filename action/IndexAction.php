<?php
    require_once("action/CommonAction.php");

    class IndexAction extends CommonAction {

        public function __construct() {
            parent::__construct(CommonAction::$VISIBILITY_PUBLIC);
            
        }

        protected function executeAction() {
            $successMessage = "";
            $errorMessage = "";

            if (!empty($_POST["username"]) && !empty($_POST["password"])) {
                $data = [];
                $data["username"] = $_POST["username"];
                $data["password"] = $_POST["password"];

                $result = parent::callAPI("signin", $data);

                if ($result == "INVALID_USERNAME_PASSWORD") {
                    $errorMessage = "Invalid username or password";
                    
                }
                else {
                    // Pour voir les informations retournées : var_dump($result);exit;
                    $key = $result->key;
                    $chatURL = "https://magix.apps-de-cours.com/server/#/chat/$key";
                    $deckURL = "https://magix.apps-de-cours.com/server/#/deck/$key";
                    $_SESSION["key"] = $key;
                    $_SESSION["chatURL"] = $chatURL;
                    $_SESSION["deckURL"] = $deckURL;
                    $_SESSION["visibility"] = CommonAction::$VISIBILITY_MEMBER;
                    
                    header("Location: menu.php");
                }

            }

            return compact("successMessage", "errorMessage");
        }
    }