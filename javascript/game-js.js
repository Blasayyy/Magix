let initialParamsSet = false;
let currentHandSizeEnemy = -1;
let currentBoardSizeFriendly = -1;
let currentHand = [];
let currentBoard = [];
let currentBoardEnemy = [];
let currentBoardEnemyLink = [];
let currentEnergy = 0;
let currentBoardSize = -1;
let listFriendlyCardsOnBoard = [];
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
        if (
            !data ||
            !Array.isArray(data.hand) ||
            !Array.isArray(data.board) ||
            !Array.isArray(data.opponent?.board)
        ) {
            throw new Error("Unexpected game state response");
        }

        // Update local game state
        currentHand = data.hand;
        currentEnergy = data.mp;
        currentBoardSize = data.board.length;
        currentBoard = data.board;
        currentBoardEnemy = data.opponent.board;

        // Render the game
        displayEnemyCards(data.opponent.handSize);
        displayFriendlyHand(data.hand);
        displayBoard(data.board, data.opponent.board);
        setCardFaces(data);
        setMana(data);
        setCardsLeft(data);
        setTurn(data);
        setTimeLeft(data);
        setHP(data);

        // Initialize heroes once
        if (!initialParamsSet) {
            setHeroPortraits(data);
            setHeroes(data);
            initialParamsSet = true;
        }

        gameIsConnect = true;

    } catch (error) {
        console.error("Game state update failed:", error);
        nextPollDelay = 3000;

    } finally {
        if (shouldContinue) {
            setTimeout(state, nextPollDelay);
        }
    }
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
    let container = document.getElementById("friendly-cards");
    let numCards = hand.length;

    while(container.firstChild){
        container.removeChild(container.lastChild);
    }
    for(let i = 0; i < numCards; i++){
        let cardDiv = createCardDivHand(currentHand[i]["uid"], "hand");
        if(numCards >= 7){
            cardDiv.style.margin = "0vh -2vh 0 -2vh";
        }
        cardDiv.style.opacity = "1";
        container.appendChild(cardDiv);

    }

}

const displayBoard = (board, enemyBoard) => {
    let tauntCount = 0;
    if(board != undefined){
        let container = document.getElementById("friendly-board");
        let container2 = document.getElementById("enemy-board");

        //console.log(numCardsEnemy);
        //friendly board
        while(container.firstChild){
            container.removeChild(container.lastChild);
        }
        //enemy board
        while(container2.firstChild){
            container2.removeChild(container2.lastChild);
        }
        for(let i = 0; i < currentBoard.length; i++){
            let cardDiv = createCardDivBoard(currentBoard[i]["uid"], "fboard", board);
            container.appendChild(cardDiv);
        }

        for(let i = 0; i < currentBoardEnemy.length; i++){
            let enemyMechsLength = currentBoardEnemy[i]["mechanics"].length;
                for(let j = 0; j < enemyMechsLength; j++){
                    if(currentBoardEnemy[i]["mechanics"][j] == "Taunt"){
                        tauntCount++;
                    }
                }
        }

        if(tauntCount == 0){
            // console.log("taunt count is 0");
            for(let i = 0; i < currentBoardEnemy.length; i++){
                let hasTaunt = true;
                let cardDiv = createCardDivBoard(currentBoardEnemy[i]["uid"], "eboard", enemyBoard, hasTaunt);
                container2.appendChild(cardDiv);
                enemyHasTaunt = false;
            }
        }
        else{
            // console.log("taunt count is " + tauntCount);
            enemyHasTaunt = true;
            for(let i = 0; i < currentBoardEnemy.length; i++){
                let hasTaunt = false;
                let enemyMechsLength = currentBoardEnemy[i]["mechanics"].length;
                    for(let j = 0; j < enemyMechsLength; j++){
                        if(currentBoardEnemy[i]["mechanics"][j] == "Taunt"){
                            hasTaunt = true;
                            tauntCount++;
                        }
                    }
                let cardDiv = createCardDivBoard(currentBoardEnemy[i]["uid"], "eboard", enemyBoard, hasTaunt);
                container2.appendChild(cardDiv);
            }
            tauntCount = 0;
        }
    }
}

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
    currentBoard = board;
    cardDiv.className = "card";
    if(location == "fboard"){
        cardDiv.id = id;
        if(getCardFromUID(id)["state"] != "SLEEP"){
            cardDiv.setAttribute('draggable', true);
            cardDiv.addEventListener('dragstart', dragStart);
            if(isYourTurn){
                cardDiv.style.boxShadow = ("0px 0px 10px green");
            }
        }
        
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

    if(hasTaunt && isYourTurn){
        cardDiv.style.boxShadow = ("0px 0px 10px yellow");
    }

    if((getCardFromUID(id)?.mechanics?.[0] ?? "") == "Stealth"){
        cardDiv.style.boxShadow = ("0px 0px 20px black");
        cardDiv.style.borderRadius = "20px";
    }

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

const surrender = () => {
    let formData = new FormData();
	formData.append("type", "SURRENDER");
	fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
		window.location.href = "menu.php";
	})
}

const endTurn = () => {
    let formData = new FormData();
	formData.append("type", "END_TURN");
	fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
        // console.log(response);
		return response;
	})

    let elem = document.getElementById("error-message");
    elem.style.opacity = "0";
}

const endGame = (result) => {
    const outcome = result === "LAST_GAME_WON" ? "won" : "lost";
    window.location.href = `endgame.php?result=${outcome}`;
};

const playCard = (cardID) => {
    let formData = new FormData();
	formData.append("type", "PLAY");
    formData.append("uid", cardID);
	fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
        return response;
	})
}

const heroPower = () =>{
    let formData = new FormData();
    formData.append("type", "HERO_POWER");
    fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
        return response;
	})
}

const attack = (cardID, targetUID) =>{
    let formData = new FormData();
	formData.append("type", "ATTACK");
    formData.append("uid", cardID);
    formData.append("targetuid", targetUID);
	fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
        // console.log(response);
        return response;
	})
}

const dragStart = event => {
    event.dataTransfer.setData('text/plain', event.target.id);
    setTimeout(() => {
        event.target.style.opacity="0";
        let errorMessage = "none";
        let node = document.getElementById("error-message");
        node.innerHTML = errorMessage;
        node.style.opacity = "0";
        
    }, 0);
    
}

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
                    listFriendlyCardsOnBoard.push(id);
                    event.target.appendChild(draggable);
                    draggable.style.margin = "0vh";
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