let initialParamsSet = false;
let currentHandSizeEnemy = -1;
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
let playerHero = "";
let enemyHero = "";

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

    GameEvents.subscribe((event, current, previous) => {
        console.log(
            `[GameEvents] #${event.id} | ${event.from} | ${event.action.type}`,
            event.action
        );
    });

    GameState.subscribe(GameEvents.process);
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
            endGame(data);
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
            return;
        }

        // Validate the game state
        if (!GameState.isValid(data)) {
        throw new Error("Unexpected game state response");
    }

    GameState.update(data);

    } catch (error) {
        console.error("Game state update failed:", error);
        nextPollDelay = 3000;

    } finally {
        if (shouldContinue) {
            setTimeout(state, nextPollDelay);
        }
    }
};

const renderGameState = (data) => {
    // Update legacy variables
    currentHand = data.hand;
    currentEnergy = data.mp;
    currentBoardSize = data.board.length;
    currentBoard = data.board;
    currentBoardEnemy = data.opponent.board;

    // Render the game
    setTurn(data);
    displayEnemyCards(data.opponent.handSize);
    displayFriendlyHand(data.hand);
    displayBoard(data.board, data.opponent.board);
    setCardFaces(data);
    setMana(data);
    setCardsLeft(data);
    setTimeLeft(data);
    setHP(data);

    // Initialize heroes once
    if (!initialParamsSet) {
        setHeroPortraits(data);
        setHeroes(data);
        initialParamsSet = true;
    }

    gameIsConnect = true;
};


const displayEnemyCards = numCards => {
    let container = document.getElementById("enemy-cards");
    if(currentHandSizeEnemy != numCards){
        while(container.firstChild){
            container.removeChild(container.lastChild);
        }

        for(let i = 0; i < numCards; i++){
            let cardDiv = document.createElement("div");
            cardDiv.className = "cardback";
            container.appendChild(cardDiv);
        }
        currentHandSizeEnemy = numCards;
    }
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

            element.style.margin = hand.length >= 7
                ? "0vh -2vh 0 -2vh"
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
    if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Taunt")){
        cardName.innerHTML = "Alain";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Charge")){
        cardName.innerHTML = "Blasayy";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Deathrattle")){
        cardName.innerHTML = "Gab";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Stealth")){
        cardName.innerHTML = "Emile";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Battlecry")){
        cardName.innerHTML = "Rob";
    }
    else{
        cardName.innerHTML = "Zalez";
    }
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
    cardDiv.className = "card";
    if (location === "fboard") {
        cardDiv.id = id;
        cardDiv.draggable = false;

        cardDiv.addEventListener("dragstart", dragStart);
        cardDiv.addEventListener("dragend", dragEnd);
    }
    else if(location == "eboard"){
        cardDiv.id = id;
        cardDiv.addEventListener('dragover', dragOver);
        cardDiv.addEventListener('drop', dragDrop);
    }
    
    //creation du mana cost
    let manaCost = document.createElement("div");
    manaCost.innerHTML = getCardFromUID(id)["cost"];
    manaCost.className = "mana-cost";
    cardDiv.appendChild(manaCost);

    //creation du nom
    let cardName = document.createElement("div");
    cardName.className = "card-name";
    if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Taunt")){
        cardName.innerHTML = "Alain";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Charge")){
        cardName.innerHTML = "Blasayy";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Deathrattle")){
        cardName.innerHTML = "Gab";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Stealth")){
        cardName.innerHTML = "Emile";
    }
    else if((getCardFromUID(id)?.mechanics?.[0] ?? "").includes("Battlecry")){
        cardName.innerHTML = "Rob";
    }
    else{
        cardName.innerHTML = "Zalez";
    }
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

    let enemyPortraitImage = "";
    let friendlyPortraitImage = "";

    switch(data["opponent"]["heroClass"]){
        case 'Rogue': enemyPortraitImage = "images/rogue.png"; break;
        case 'DemonHunter': enemyPortraitImage = "images/demonhunter.png"; break;
        case 'Druid': enemyPortraitImage = "images/druid.png"; break;
        case 'Hunter': enemyPortraitImage = "images/hunter.png"; break;
        case 'Mage': enemyPortraitImage = "images/mage.png"; break;
        case 'Paladin': enemyPortraitImage = "images/paladin.png"; break;
        case 'Priest': enemyPortraitImage = "images/priest.png"; break;
        case 'Shaman': enemyPortraitImage = "images/shaman.png"; break;
        case 'Warlock': enemyPortraitImage = "images/warlock.png"; break;
        case 'Warrior': enemyPortraitImage = "images/warrior.png"; break;
    }
    switch(data["heroClass"]){
        case 'Rogue': friendlyPortraitImage = "images/rogue.png"; break;
        case 'DemonHunter': friendlyPortraitImage = "images/demonhunter.png"; break;
        case 'Druid': friendlyPortraitImage = "images/druid.png"; break;
        case 'Hunter': friendlyPortraitImage = "images/hunter.png"; break;
        case 'Mage': friendlyPortraitImage = "images/mage.png"; break;
        case 'Paladin': friendlyPortraitImage = "images/paladin.png"; break;
        case 'Priest': friendlyPortraitImage = "images/priest.png"; break;
        case 'Shaman': friendlyPortraitImage = "images/shaman.png"; break;
        case 'Warlock': friendlyPortraitImage = "images/warlock.png"; break;
        case 'Warrior': friendlyPortraitImage = "images/warrior.png"; break;
    }

    enemyPortrait.style.backgroundImage = "url("+ enemyPortraitImage + ")";
    friendlyPortrait.style.backgroundImage = "url(" + friendlyPortraitImage + ")";
    enemyPortrait.addEventListener('dragover', dragOver);
    enemyPortrait.addEventListener("drop", dragDrop);

    if(!enemyHasTaunt){
        enemyPortrait.style.boxShadow = ("0x 0px 10px yellow");
    }
    
}

const setCardFaces = data =>{
    let img = "";
    currentBoard = data["board"];
    for(let i = 0; i < currentHand.length; i++){
        let card = document.getElementById(currentHand[i]["uid"]);
        
        if(card != undefined){
            const mechanic = (getCardFromUID(card.id)?.mechanics?.[0] ?? "");

            if (mechanic.includes("Taunt")) {
                img = "images/alaincard.png";
            } else if (mechanic.includes("Charge")) {
                img = "images/mateicard.png";
            } else if (mechanic.includes("Battlecry")) {
                img = "images/robcard.png";
            } else if (mechanic.includes("Deathrattle")) {
                img = "images/gabcard.png";
            } else if (mechanic.includes("Stealth")) {
                img = "images/emilcard.png";
            } else {
                img = "images/zalezcard.png";
            }
            card.style.backgroundImage = "url(" + img + ")";
        }
    }

    for(let i = 0; i < currentBoard.length; i++){
        let card = document.getElementById(currentBoard[i]["uid"]);
        // console.log(currentBoard);
        // console.log(card);
        if(card != undefined){
            const mechanic = (getCardFromUID(card.id)?.mechanics?.[0] ?? "");

            if (mechanic.includes("Taunt")) {
                img = "images/alaincard.png";
            } else if (mechanic.includes("Charge")) {
                img = "images/mateicard.png";
            } else if (mechanic.includes("Battlecry")) {
                img = "images/robcard.png";
            } else if (mechanic.includes("Deathrattle")) {
                img = "images/gabcard.png";
            } else if (mechanic.includes("Stealth")) {
                img = "images/emilcard.png";
            } else {
                img = "images/zalezcard.png";
            }
            card.style.backgroundImage = "url(" + img + ")";
        }
    }

    for(let i = 0; i < currentBoardEnemy.length; i++){
        let card = document.getElementById(currentBoardEnemy[i]["uid"]);

        if(card != undefined){
            const mechanic = (getCardFromUID(card.id)?.mechanics?.[0] ?? "");

            if (mechanic.includes("Taunt")) {
                img = "images/alaincard.png";
            } else if (mechanic.includes("Charge")) {
                img = "images/mateicard.png";
            } else if (mechanic.includes("Battlecry")) {
                img = "images/robcard.png";
            } else if (mechanic.includes("Deathrattle")) {
                img = "images/gabcard.png";
            } else if (mechanic.includes("Stealth")) {
                img = "images/emilcard.png";
            } else {
                img = "images/zalezcard.png";
            }
            card.style.backgroundImage = "url(" + img + ")";
        }
    }
}

const setMana = data =>{
    let container = document.getElementById("friendly-mana");
    container.innerHTML = data["mp"];

    let container2 = document.getElementById("enemy-mana");
    container2.innerHTML = data["opponent"]["mp"]; 
}

const setCardsLeft = data =>{
    let container = document.getElementById("card-left-friendly");
    let container2 = document.getElementById("card-left-enemy");

    container.innerHTML = data["remainingCardsCount"];
    container2.innerHTML = data["opponent"]["remainingCardsCount"];
}

const setTurn = data =>{
    let container = document.getElementById("friendly-board");
    let container2 = document.getElementById("enemy-board");
    let endTurnButton = document.getElementById("end-turn-button");

    if(data["yourTurn"] == true){
        container.style.boxShadow = ("0px 0px 5px yellow");
        container2.style.boxShadow = ("0px 0px 0px yellow");
        endTurnButton.style.opacity = "100";
        isYourTurn = true;
    }
    else{
        container.style.boxShadow = ("0px 0px 0px yellow");
        container2.style.boxShadow = ("0px 0px 5px yellow");
        endTurnButton.style.opacity = "0";
        isYourTurn = false;
    }
    
}

const setTimeLeft = data =>{
    let div = document.getElementById("time-remaining");
    let timeLeft = "Time left: " + data["remainingTurnTime"];
    div.innerHTML = timeLeft;
}

const setHP = data =>{
    let hpfriendly = document.getElementById("friendly-hp");
    let hpenemy = document.getElementById("enemy-hp");

    hpfriendly.innerHTML = data["hp"];
    hpenemy.innerHTML = data["opponent"]["hp"];
}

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
    const elem = document.getElementById("error-message");
    elem.style.opacity = "0";

    return GameAPI.sendAction("END_TURN");
};

const endGame = (result) => {
    const outcome = result === "LAST_GAME_WON" ? "won" : "lost";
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
    event.currentTarget.style.opacity = "1";
};

const dragEnter = event =>{
    event.preventDefault();
    event.target.style.boxShadow = "0px 0px 10px yellow";
}

const dragOver = event =>{
    event.preventDefault();
    event.target.style.boxShadow = "0px 0px 10px yellow";
}

const dragLeave = event =>{
    event.target.style.boxShadow = "0px 0px 0px yellow";
}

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
    event.target.style.boxShadow = "0px 0px 0px yellow";
}

const displayTooltip = () =>{
    const tooltip = document.getElementById("tooltip");
    const heroPower = document.getElementById("hero-power");
    const tooltipIcon = document.getElementById("tooltipIcon");
    const tooltipText = document.getElementById("tooltipText");
        
    // Position the tooltip near the hero-power div
    const rect = heroPower.getBoundingClientRect();
    tooltip.style.left = `${rect.right + window.scrollX + 30}px`;
    tooltip.style.top = `${rect.top + window.scrollY - 30}px`;
    
    // Show the tooltip
    tooltip.style.display = "flex";

    switch(playerHero){
        case 'Rogue': tooltipIcon.style.backgroundImage = "url('images/rogueicon.png')"; tooltipText.innerHTML = "Randomly deal 3 HP to enemies"; break;
        case 'DemonHunter': tooltipIcon.style.backgroundImage = "url('images/demonhuntericon.png')"; break;
        case 'Druid': tooltipIcon.style.backgroundImage = "url('images/druidicon.png')"; break;
        case 'Hunter': tooltipIcon.style.backgroundImage = "url('images/huntericon.png')"; break;
        case 'Mage': tooltipIcon.style.backgroundImage = "url('images/mageicon.png')"; tooltipText.innerHTML = "Randomly deal 3 HP to enemies"; break;
        case 'Paladin': tooltipIcon.style.backgroundImage = "url('images/paladinicon.png')"; break;
        case 'Priest': tooltipIcon.style.backgroundImage = "url('images/priesticon.png')"; break;
        case 'Shaman': tooltipIcon.style.backgroundImage = "url('images/shamanicon.png')"; break;
        case 'Warlock': tooltipIcon.style.backgroundImage = "url('images/warlockicon.png')"; break;
        case 'Warrior': tooltipIcon.style.backgroundImage = "url('images/warrioricon.png')"; break;
    }
    
}

const hideTooltip = () =>{
    const tooltip = document.getElementById("tooltip");
    tooltip.style.display = "none";
}

const setHeroes = data =>{
    playerHero = data["heroClass"];
    enemyHero = data["opponent"]["heroClass"];
}