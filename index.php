<?php
    require_once("action/IndexAction.php");

    $action = new IndexAction();
    $data = $action->execute();

    require_once("partials/header.php");
?>
<body id="loginbody">
    <canvas id="snowCanvas"></canvas>
    <h1 id="title">Magix</h1>
    <h2 id="subtitleLogin">Totally not Hearthstone</h2>
    <div id="login">
        <h3 class="boxTitle">Login:</h3>
        <?php
            if(!empty($data["errorMessage"])){
                ?>
                <div class="error-message"><?= $data["errorMessage"] ?></div>
                <?php
            }
        ?>
        <form action="" method="post">
            <div>
                <input type="text" name="username" placeholder="Username" required>
            </div>
            <div>
                <input type="password" name="password" placeholder="Password" required>
            </div>
            <div>
                <button> Enter </button>
            </div>
        </form>
    </div>

    <script src="javascript/hoverEffect.js"></script>
    <script src="javascript/snowEffect.js"></script>

</body>

<?php
    require_once("partials/footer.php");