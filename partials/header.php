<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta http-equiv="X-UA-Compatible" content="IE=edge">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Magix</title>
        <link rel="stylesheet" href="css/global.css">
        <?php if (!empty($isResultScreen)): ?>
            <link rel="stylesheet" href="css/result-screen.css">
        <?php elseif (!empty($isTavernMenu)): ?>
            <link rel="stylesheet" href="css/tavern-menu.css">
        <?php else: ?>
            <link rel="stylesheet" href="css/board.css">
        <?php endif; ?>
        <link rel="icon" type="image/x-icon" href="images/logo.ico">
        <?php if (empty($isResultScreen)): ?>
        <script src="javascript/javascript.js"></script>
        <?php endif; ?>
        <?php if (empty($isTavernMenu) && empty($isResultScreen)): ?>
        <script src="javascript/api.js"></script>
        <script src="javascript/state.js"></script>
        <script src="javascript/state-diff.js"></script>
        <script src="javascript/ability-interpreter.js"></script>
        <script src="javascript/events.js"></script>
        <script src="javascript/card-definitions.js"></script>
        <script src="javascript/card-catalog.js"></script>
        <script src="javascript/card-art.js"></script>
        <script src="javascript/card-renderer.js"></script>
        <script src="javascript/card-preview.js"></script>
        <script src="javascript/board.js"></script>
        <script src="javascript/targeting.js"></script>
        <script src="javascript/animations/overrides.js"></script>
        <script src="javascript/mana-display.js"></script>
        <script src="javascript/animations/queue.js"></script>
        <script src="javascript/animations/effects.js"></script>
        <script src="javascript/animations/signature-cards.js"></script>
        <script src="javascript/animations/combat.js"></script>
        <script src="javascript/animations.js"></script>
        <script src="javascript/hero-power-tooltip.js"></script>
        <script src="javascript/turn-display.js"></script>
        <script src="javascript/game-js.js"></script>
        <?php endif; ?>
        
    </head>
