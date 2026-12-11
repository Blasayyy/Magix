let initialParamsSet = false;
let currentBoardSizeFriendly = -1;
let currentHand = [];
let currentBoard = [];
let currentBoardEnemy = [];
let currentBoardEnemyLink = [];
let currentEnergy = 0;
let currentBoardSize = -1;
let isYourTurn = false;
let enemyHasTaunt = false;
let chatOn = false;
let heroPowerTooltip;
let turnDisplay;

window.addEventListener("load", () => {
    const page = window.location.pathname.split("/").pop();

    if (page !== "game.php") {
        return;
    }

    const chat = document.getElementById("chat-div");
    chat.classList.add("hidden");

    const friendlyBoard = document.getElementById("friendly-board");
    friendlyBoard.addEventListener("dragenter", dragEnter);
    friendlyBoard.addEventListener("dragover", dragOver);
    friendlyBoard.addEventListener("dragleave", dragLeave);
    friendlyBoard.addEventListener("drop", dragDrop);

    Targeting.init();
    const board = document.querySelector(".game-container");
    heroPowerTooltip = HeroPowerTooltip.create(board);
    turnDisplay = TurnDisplay.create(board);

    GameEvents.subscribe(GameAnimations.process);

    GameState.subscribe(GameEvents.process);
    GameState.subscribe(GameAnimations.prepareTurnDraws);
    GameState.subscribe(renderGameState);

    setTimeout(state, 1000);   
});

const state = async () => {
    let shouldContinue = true;
    let nextPollDelay = 1000;

    try {
        const response = await fetch("ajax-state.php", {
            method: "POST"
        });

        if (!response.ok) {
            throw new Error(`HTTP error: ${response.status}`);
        }

        const data = await response.json();


        // Handle completed matches
        if (data === "LAST_GAME_WON" || data === "LAST_GAME_LOST") {
            shouldContinue = false;
            await endGame(data);
            return;
        }

        // Handle expired sessions
        if (data === "INVALID_KEY") {
            shouldContinue = false;
            window.location.href = "index.php";
            return;
        }

        // Wait for the match to begin
        if (data === "WAITING") {
            turnDisplay?.reset();
            return;
        }

        // Validate the game state
        if (!GameState.isValid(data)) {
        throw new Error("Unexpected game state response");
    }

        if (!GameState.update(data)) {
            const current = GameState.getCurrent();
            if (current?.stateCounter === data.stateCounter && current.yourTurn === data.yourTurn) {
                turnDisplay?.render(data);
            }
        }

    } catch (error) {
        turnDisplay?.reset();
        console.error("Game state update failed:", error);
        nextPollDelay = 3000;

    } finally {
        if (shouldContinue) {
            setTimeout(state, nextPollDelay);
        }
    }
};

const renderGameState = (data) => {
    CardDefinitions.capture(data);

    // Update legacy variables
    currentHand = data.hand;
    currentEnergy = data.mp;
    currentBoardSize = data.board.length;
    currentBoard = data.board;
    currentBoardEnemy = data.opponent.board;

    // Render the game
    isYourTurn = data.yourTurn === true;
    turnDisplay?.render(data);
    displayEnemyCards(data.opponent.handSize);
    displayFriendlyHand(data.hand);
    displayBoard(data.board, data.opponent.board);
    CardPreview.update();
    setCardFaces(data);
    setMana(data);
    setCardsLeft(data);
    setHP(data);
    setOpponentName(data.opponent.username);

    heroPowerTooltip?.update(data);

    // Initialize hero portraits once
    if (!initialParamsSet) {
        setHeroPortraits(data);
        initialParamsSet = true;
    }

    gameIsConnect = true;
};

const setOpponentName = username => {
    const plate = document.getElementById("enemy-nameplate");
    const name = typeof username === "string" ? username.trim() : "";
    if (plate.textContent !== name) plate.textContent = name;
    plate.hidden = !name;
};


const displayEnemyCards = numCards => {
    const container = document.getElementById("enemy-cards");
    const count = Number(numCards);
    const handSize = Number.isSafeInteger(count) && count > 0 ? count : 0;
    if (container.children.length !== handSize) {
        container.style.setProperty("--enemy-hand-size", handSize);
    }
    while (container.children.length > handSize) container.lastElementChild.remove();
    while (container.children.length < handSize) {
        const card = document.createElement("div");
        card.className = "cardback";
        container.appendChild(card);
    }
    Array.from(container.children).forEach((card, index) => {
        card.classList.toggle("card-draw-pending", GameAnimations.isCardDrawPending("enemy", index));
    });
}

const displayFriendlyHand = hand => {
    const container = document.getElementById("friendly-cards");

    BoardRenderer.reconcile(
        container,
        hand,

        // Create new cards
        card => createCardDivHand(card.uid, "hand"),

        // Update existing cards
        (element, card) => {
            BoardRenderer.updateStats(element, card);
            element.classList.toggle("card-draw-pending", GameAnimations.isCardDrawPending("friendly", String(card.uid)));

            element.style.margin = hand.length >= 7
                ? "0 -2cqh"
                : "";
        }
    );
};

const displayBoard = (board, enemyBoard) => {
    const friendlyContainer =
        document.getElementById("friendly-board");

    const enemyContainer =
        document.getElementById("enemy-board");

    enemyHasTaunt = enemyBoard.some(card =>
        card.mechanics?.includes("Taunt")
    );

    // Friendly minions
    BoardRenderer.reconcile(
        friendlyContainer,
        board,

        card => createCardDivBoard(
            card.uid, "fboard", board
        ),

        (element, card) => {
            BoardRenderer.updateStats(element, card);
            BoardRenderer.updateBoardCard(element, card, true);
        }
    );

    // Enemy minions
    BoardRenderer.reconcile(
        enemyContainer,
        enemyBoard,

        card => createCardDivBoard(
            card.uid, "eboard", enemyBoard
        ),

        (element, card) => {
            BoardRenderer.updateStats(element, card);
            BoardRenderer.updateBoardCard(element, card, false);
        }
    );
};

const createCardDivHand = (id, location) =>{
    //creation de la carte
    let cardDiv = document.createElement("div");
    cardDiv.className = "card";
    if(location == "fboard"){
        cardDiv.id = id;
    }
    else if(location == "hand"){
        cardDiv.id = id;
    }
    else if(location == "eboard"){
        cardDiv.id = id;
    }
    
    cardDiv.setAttribute('draggable', true);
    cardDiv.addEventListener('dragstart', dragStart);
    cardDiv.addEventListener('dragend', dragEnd);

    //creation du mana cost
    let manaCost = document.createElement("div"); 
    manaCost.innerHTML = getCardFromUID(id)["cost"];
    manaCost.className = "mana-cost";
    cardDiv.appendChild(manaCost);

    //creation du nom
    let cardName = document.createElement("div");
    cardName.className = "card-name";
    CardCatalog.applyName(cardName, getCardFromUID(id));
    cardDiv.appendChild(cardName);

    //creation de la description
    let cardDesc = document.createElement("div");
    cardDesc.className = "card-desc";
    for(let i = 0; i < getCardFromUID(id)["mechanics"].length; i++){
        let ability = document.createElement("div");
        ability.className = "card-ability";
        ability.innerHTML = getCardFromUID(id)["mechanics"][i];
        cardDesc.appendChild(ability);
    }
    cardDiv.appendChild(cardDesc);

    //creation du attack power et hp
    let statsDiv = document.createElement("div");
    statsDiv.className = "stats-div";
    //atk
    let cardAttack = document.createElement("div");
    cardAttack.className = "card-attack";
    cardAttack.innerHTML = getCardFromUID(id)["atk"];
    statsDiv.appendChild(cardAttack);
    //hp
    let cardHp = document.createElement("div");
    cardHp.className = "card-hp";
    cardHp.innerHTML = getCardFromUID(id)["hp"];
    statsDiv.appendChild(cardHp);

    cardDiv.appendChild(statsDiv);
    

    return cardDiv;
}

const createCardDivBoard = (id, location, board, hasTaunt) =>{
    //creation de la carte
    let cardDiv = document.createElement("div");
    cardDiv.className = "card minion";
    if (location === "fboard") {
        cardDiv.id = id;
        cardDiv.draggable = false;

        Targeting.attach(cardDiv);
    }
    else if (location === "eboard") {
        cardDiv.id = id;
    }
    
    //creation du mana cost
    let manaCost = document.createElement("div");
    manaCost.innerHTML = getCardFromUID(id)["cost"];
    manaCost.className = "mana-cost";
    cardDiv.appendChild(manaCost);

    //creation du nom
    let cardName = document.createElement("div");
    cardName.className = "card-name";
    CardCatalog.applyName(cardName, getCardFromUID(id));
    cardDiv.appendChild(cardName);

    //creation de la description
    let cardDesc = document.createElement("div");
    cardDesc.className = "card-desc";
    for(let i = 0; i < getCardFromUID(id)["mechanics"].length; i++){
        let ability = document.createElement("div");
        ability.className = "card-ability";
        ability.innerHTML = getCardFromUID(id)["mechanics"][i];
        cardDesc.appendChild(ability);
    }
    cardDiv.appendChild(cardDesc);

    //creation du attack power et hp
    let statsDiv = document.createElement("div");
    statsDiv.className = "stats-div";
    //atk
    let cardAttack = document.createElement("div");
    cardAttack.className = "card-attack";
    cardAttack.innerHTML = getCardFromUID(id)["atk"];
    statsDiv.appendChild(cardAttack);
    //hp
    let cardHp = document.createElement("div");
    cardHp.className = "card-hp";
    cardHp.innerHTML = getCardFromUID(id)["hp"];
    statsDiv.appendChild(cardHp);


    cardDiv.appendChild(statsDiv);
    
    CardPreview.attach(cardDiv, () => getCardFromUID(id));

    return cardDiv;
}

const getCardFromUID = uid =>{
    for(let i = 0; i < currentBoard.length; i++){
        if(currentBoard[i]["uid"] == uid){
            return currentBoard[i];
        }
    }
    for(let i = 0; i < currentBoardEnemy.length; i++){
        if(currentBoardEnemy[i]["uid"] == uid){
            return currentBoardEnemy[i];
        }
    }
    for(let i = 0; i < currentHand.length; i++){
        if(currentHand[i]["uid"] == uid){
            return currentHand[i];
        }
    }
}

const setHeroPortraits = data =>{
    let enemyPortrait = document.getElementById("enemy-hero");
    let friendlyPortrait = document.getElementById("friendly-hero");

    const enemyClass = HeroClasses.get(data.opponent.heroClass);
    const friendlyClass = HeroClasses.get(data.heroClass);
    enemyPortrait.style.backgroundImage = enemyClass?.portrait ? `url(${enemyClass.portrait})` : "";
    friendlyPortrait.style.backgroundImage = friendlyClass?.portrait ? `url(${friendlyClass.portrait})` : "";

    if(!enemyHasTaunt){
        enemyPortrait.style.boxShadow = ("0x 0px 10px yellow");
    }
    
}

const renderedCardIDs = new WeakMap();

const setCardFaces = data => {
    const visibleCards = [
        ...data.hand,
        ...data.board,
        ...data.opponent.board
    ];

    for (const card of visibleCards) {
        const element = document.getElementById(card.uid);

        if (element) {
            if (renderedCardIDs.has(element) && renderedCardIDs.get(element) !== card.id) {
                const name = element.querySelector(".card-name");
                if (name) CardCatalog.applyName(name, card);
            }
            renderedCardIDs.set(element, card.id);
            CardArt.applyArtwork(element, card);
        }
    }
};

const setMana = data => GameAnimations.renderMana(data);

const setCardsLeft = data =>{
    let container = document.getElementById("card-left-friendly");
    let container2 = document.getElementById("card-left-enemy");

    container.innerHTML = data["remainingCardsCount"];
    container2.innerHTML = data["opponent"]["remainingCardsCount"];
}

const setHP = data => {
    const hpfriendly = document.getElementById("friendly-hp");
    const hpenemy = document.getElementById("enemy-hp");

    hpfriendly.textContent = GameAnimations.getDisplayedHealth(
        "friendly-hp",
        data.hp
    );

    hpenemy.textContent = GameAnimations.getDisplayedHealth(
        "enemy-hp",
        data.opponent.hp
    );
};

const toggleChat = () =>{
    let elem = document.getElementById("chat-div");
    elem.classList.add("hidden");
    if(!chatOn){
        elem.classList.remove("hidden");
        chatOn = true;
    }
    else{
        elem.classList.add("hidden");
        chatOn = false;
    }
}

const surrender = async () => {
    const result = await GameAPI.sendAction("SURRENDER");

    if (
        result === "NETWORK_ERROR" ||
        result === "TOO_MANY_ACTIONS" ||
        result === "INVALID_KEY" ||
        result == null
    ) {
        return;
    }

    window.location.href = "menu.php";
};

const endTurn = () => {
    if (!isYourTurn || endingGame) return;
    const elem = document.getElementById("error-message");
    elem.style.opacity = "0";

    return GameAPI.sendAction("END_TURN");
};

let endingGame = false;

const endGame = async (result) => {
    if (endingGame) return;

    endingGame = true;
    heroPowerTooltip?.stop();
    turnDisplay?.stop();

    const won = result === "LAST_GAME_WON";

    if (typeof GameAPI !== "undefined") await GameAPI.waitForAction?.();

    if (!won) {
        try {
            GameAnimations.queueOpponentFinisher(GameState.getCurrent());
        } catch (error) {
            console.error("[Endgame] Finishing attack animation failed:", error);
        }
    }

    try {
        await GameAnimations.waitUntilIdle();

        await GameAnimations.playHeroDestruction(!won);

    } catch (error) {
        console.error("[Endgame] Animation failed:", error);
    }

    const outcome = won ? "won" : "lost";

    window.location.href = `endgame.php?result=${outcome}`;
};

const playCard = (cardID) => {
    return GameAPI.sendAction("PLAY", {
        uid: cardID
    });
};

const heroPower = () => {
    return GameAPI.sendAction("HERO_POWER");
};

const attack = (cardID, targetUID) => {
    return GameAPI.sendAction("ATTACK", {
        uid: cardID,
        targetuid: targetUID
    });
};

const dragStart = event => {
    const card = event.currentTarget;

    event.dataTransfer.setData("text/plain", card.id);
    event.dataTransfer.effectAllowed = "move";

    const node = document.getElementById("error-message");
    node.textContent = "";
    node.style.opacity = "0";

    card.style.opacity = "0.5";
};

const dragEnd = event => {
    event.currentTarget.style.opacity = "";

    document.querySelectorAll(".drag-over").forEach(element => {
        element.classList.remove("drag-over");
    });
};

const dragEnter = event => {
    event.preventDefault();
    event.currentTarget.classList.add("drag-over");
};

const dragOver = event => {
    event.preventDefault();
    event.currentTarget.classList.add("drag-over");
};

const dragLeave = event => {
    event.currentTarget.classList.remove("drag-over");
};

const dragDrop = event =>{
    let errorMessage="none";
    const id = event.dataTransfer.getData('text/plain');
    const draggable = document.getElementById(id);
    // console.log("dragging :" + id);
    // console.log("to: " + event.target.id);
    if(isYourTurn){
        if(event.target.id == "friendly-board"){
            if(getCardFromUID(id)["cost"] <= currentEnergy){
                if(currentBoardSize < 7){
                    playCard(id);
                }
                else{
                    errorMessage = "Not enough space on the board!";
                }
            }
            else{
                errorMessage = "Not enough Mana!";
            }
        }
        else if(event.target.id == "enemy-hero"){
            attack(id, 0);
        }
        else{
            for(let i = 0; i < currentBoardEnemy.length; i++){
                if(currentBoardEnemy[i]["uid"] == event.target.id){
                    // console.log("attempting to attack enemy card");
                    let enemyId = event.target.id
                    if(getCardFromUID(enemyId)["state"] != "STEALTH"){
                        attack(id, enemyId);
                    }
                    else{
                        errorMessage = "Can't attack a stealthed target";
                    }
                }
            }
        }
    }
    else{
        errorMessage = "It's not your turn!";
    }
    
    if(errorMessage != "none"){
        let node = document.getElementById("error-message");
        node.innerHTML = errorMessage;
        node.style.opacity = "1.0";
    }
    draggable.style.opacity = "1.0";
    event.currentTarget.classList.remove("drag-over");
}
