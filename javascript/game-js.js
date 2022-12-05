let initialParamsSet = false;
let currentHandSizeEnemy = -1;
let currentHandSizeFriendly = -1;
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



window.addEventListener("load", () => {
    if(document.URL.indexOf("game.php") >= 0){
        setTimeout(state, 1000); // Appel initial (attendre 1 seconde)
        

        let friendlyBoard = document.getElementById("friendly-board");
        friendlyBoard.addEventListener("dragenter", dragEnter);
        friendlyBoard.addEventListener("dragover", dragOver);
        friendlyBoard.addEventListener("dragleave", dragLeave);
        friendlyBoard.addEventListener("drop", dragDrop);
    }

});

const state = () => {
    fetch("ajax-state.php", {   // Il faut créer cette page et son contrôleur appelle 
    method : "POST"        // l’API (games/state)
    })
.then(response => response.json())
.then(data => {
    console.log(data); // contient les cartes/état du jeu.
    if(data != "WAITING" && data!= "INVALID_KEY" && data!= "LAST_GAME_LOST"){
        currentHand = data["hand"];
        currentEnergy = data["mp"];
        currentBoardSize = data["board"].length;
        currentBoard = data["board"];
        currentBoardEnemy = data["opponent"]["board"];
        displayEnemyCards(data["opponent"]["handSize"]);
        displayFriendlyHand(data["hand"]);
        displayBoard(data["board"], data["opponent"]["board"]);
        setCardFaces(data);
        setMana(data);
        setTurn(data);
        setTimeLeft(data);
        setHP(data);
        if(!initialParamsSet){
            setHeroPortraits(data);
            initialParamsSet = true;
        }
        gameIsConnect = true;
    }
    setTimeout(state, 1000); // Attendre 1 seconde avant de relancer l’appel
    })
}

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

const displayFriendlyHand = (hand) => {
    let container = document.getElementById("friendly-cards");
    let numCards = hand.length;
    if(currentHandSizeFriendly != numCards){
        while(container.firstChild){
            container.removeChild(container.lastChild);
        }
        for(let i = 0; i < numCards; i++){
            let cardDiv = createCardDivHand(i, "hand");
            if(numCards >= 7){
                cardDiv.style.margin = "0vh -2vh 0 -2vh";
            }
            container.appendChild(cardDiv);

        }
        currentHandSizeFriendly = numCards;
    }
}

const displayBoard = (board, enemyBoard) => {
    let tauntCount = 0;
    if(board != undefined){
        let container = document.getElementById("friendly-board");
        let container2 = document.getElementById("enemy-board");
        let numCards = board.length;
        let numCardsEnemy = enemyBoard.length;
        let currentBoardEnemyLink = [];
        //console.log(numCardsEnemy);
        //friendly board
        while(container.firstChild){
            container.removeChild(container.lastChild);
        }
        //enemy board
        while(container2.firstChild){
            container2.removeChild(container2.lastChild);
        }
        for(let i = 0; i < numCards; i++){
            if(listFriendlyCardsOnBoard.includes(board[i]["uid"])){
                let cardDiv = createCardDivBoard(i, "fboard", board);
                container.appendChild(cardDiv);
            }
            // else{
            //     let cardDiv=createCardDivBoard(i, "eboard");
            //     container2.appendChild(cardDiv);
            // }
        }

        for(let i = 0; i < numCardsEnemy; i++){
            let enemyMechsLength = enemyBoard[i]["mechanics"].length;
                for(let j = 0; j < enemyMechsLength; j++){
                    if(enemyBoard[i]["mechanics"][j] == "Taunt"){
                        tauntCount++;
                    }
                }
        }

        if(tauntCount == 0){
            for(let i = 0; i < numCardsEnemy; i++){
                let hasTaunt = true;
                let cardDiv = createCardDivBoard(i, "eboard", enemyBoard, hasTaunt);
                container2.appendChild(cardDiv);
                enemyHasTaunt = false;
            }
        }
        else{
            enemyHasTaunt = true;
            for(let i = 0; i < numCardsEnemy; i++){
                let hasTaunt = false;
                let enemyMechsLength = enemyBoard[i]["mechanics"].length;
                    for(let j = 0; j < enemyMechsLength; j++){
                        if(enemyBoard[i]["mechanics"][j] == "Taunt"){
                            hasTaunt = true;
                            tauntCount++;
                        }
                    }
                let cardDiv = createCardDivBoard(i, "eboard", enemyBoard, hasTaunt);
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
        cardDiv.id = "P" + id;
    }
    else if(location == "hand"){
        cardDiv.id = id;
    }
    else if(location == "eboard"){
        cardDiv.id = "E" + id;
    }
    
    cardDiv.setAttribute('draggable', true);
    cardDiv.addEventListener('dragstart', dragStart);

    //creation du mana cost
    let manaCost = document.createElement("div");
    manaCost.innerHTML = currentHand[id]["cost"];
    manaCost.className = "mana-cost";
    cardDiv.appendChild(manaCost);

    //creation du nom
    let cardName = document.createElement("div");
    cardName.className = "card-name";
    if(currentHand[id]["mechanics"][0] == "Taunt"){
        cardName.innerHTML = "Alain";
    }
    else{
        cardName.innerHTML = "Autre";
    }
    cardDiv.appendChild(cardName);

    //creation de la description
    let cardDesc = document.createElement("div");
    cardDesc.className = "card-desc";
    for(let i = 0; i < currentHand[id]["mechanics"].length; i++){
        let ability = document.createElement("div");
        ability.className = "card-ability";
        ability.innerHTML = currentHand[id]["mechanics"][i];
        cardDesc.appendChild(ability);
    }
    cardDiv.appendChild(cardDesc);

    //creation du attack power et hp
    let statsDiv = document.createElement("div");
    statsDiv.className = "stats-div";
    //atk
    let cardAttack = document.createElement("div");
    cardAttack.className = "card-attack";
    cardAttack.innerHTML = currentHand[id]["atk"];
    statsDiv.appendChild(cardAttack);
    //hp
    let cardHp = document.createElement("div");
    cardHp.className = "card-hp";
    cardHp.innerHTML = currentHand[id]["hp"];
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
        cardDiv.id = "P" + id;
        if(board[id]["state"] != "SLEEP"){
            cardDiv.setAttribute('draggable', true);
            cardDiv.addEventListener('dragstart', dragStart);
            if(isYourTurn){
                cardDiv.style.boxShadow = ("0px 0px 10px green");
            }
        }
        
    }
    else if(location == "eboard"){
        currentBoardEnemyLink[board[id]["uid"]] = "E" + id;
        currentBoardEnemyLink["E" + id] = board[id]["uid"]
        cardDiv.id = "E" + id;
        cardDiv.addEventListener('dragover', dragOver);
        cardDiv.addEventListener('drop', dragDrop);
    }
    
    //creation du mana cost
    let manaCost = document.createElement("div");
    manaCost.innerHTML = currentBoard[id]["cost"];
    manaCost.className = "mana-cost";
    cardDiv.appendChild(manaCost);

    //creation du nom
    let cardName = document.createElement("div");
    cardName.className = "card-name";
    if(currentBoard[id]["mechanics"][0] == "Taunt"){
        cardName.innerHTML = "Alain";
    }
    else{
        cardName.innerHTML = "Autre";
    }
    cardDiv.appendChild(cardName);

    //creation de la description
    let cardDesc = document.createElement("div");
    cardDesc.className = "card-desc";
    for(let i = 0; i < currentBoard[id]["mechanics"].length; i++){
        let ability = document.createElement("div");
        ability.className = "card-ability";
        ability.innerHTML = currentBoard[id]["mechanics"][i];
        cardDesc.appendChild(ability);
    }
    cardDiv.appendChild(cardDesc);

    //creation du attack power et hp
    let statsDiv = document.createElement("div");
    statsDiv.className = "stats-div";
    //atk
    let cardAttack = document.createElement("div");
    cardAttack.className = "card-attack";
    cardAttack.innerHTML = currentBoard[id]["atk"];
    statsDiv.appendChild(cardAttack);
    //hp
    let cardHp = document.createElement("div");
    cardHp.className = "card-hp";
    cardHp.innerHTML = currentBoard[id]["hp"];
    statsDiv.appendChild(cardHp);

    if(hasTaunt && isYourTurn){
        cardDiv.style.boxShadow = ("0px 0px 10px yellow");
    }
    

    cardDiv.appendChild(statsDiv);
    

    return cardDiv;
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
    let hand = document.getElementById("friendly-cards");
    for(let i = 0; i < hand.childElementCount; i++){
        let card = document.getElementById(i);
        
        switch(data["hand"][i]["mechanics"][0]){
            case 'Taunt': img = "images/alaincard.png"; break;
            default : img = "images/basecard.png";
        }

        if(card != undefined){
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
		console.log("ended turn");
	})
}

const playCard = (cardID) => {
    let formData = new FormData();
    cardID = currentHand[cardID]["uid"];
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

const attack = (cardID, targetUID) =>{
    let formData = new FormData();
    console.log(cardID);
    actualID = cardID.charAt(1);
    console.log(actualID);
    let cardUID = currentBoard[actualID]["uid"];
    console.log(currentBoard);
    console.log("cardUID: " + cardUID);
    console.log("targetUID: " + targetUID);
	formData.append("type", "ATTACK");
    formData.append("uid", cardUID);
    formData.append("targetuid", targetUID);
	fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
        console.log(response);
        return response;
	})
}

const dragStart = event => {
    event.dataTransfer.setData('text/plain', event.target.id);
    setTimeout(() => {
        event.target.style.opacity="0";
        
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
    let errorMessage = "none";
    let node = document.getElementById("error-message");
    node.innerHTML = errorMessage;
    node.style.opacity = "0";
    const id = event.dataTransfer.getData('text/plain');
    const draggable = document.getElementById(id);
    console.log(event.target.id);
    if(isYourTurn){
        if(event.target.id == "friendly-board"){
            if(currentHand[id]["cost"] <= currentEnergy){
                if(currentBoardSize < 7){
                    playCard(id);
                    let cardUID = currentHand[id]["uid"];
                    listFriendlyCardsOnBoard.push(cardUID);
                    event.target.appendChild(draggable);
                    draggable.style.margin = "0vh";
                    draggable.id = "T" + currentBoardSize;
                    
                }
                else{
                    errorMessage = "Not enough space on the board!";
                }
            }
            else{
                errorMessage = "Not enough Mana!";
            }
        }
        else if(event.target.id.includes("E")){
            console.log("attempting to attack enemy card");
            let enemyId = event.target.id.charAt(1);
            console.log(enemyId);
            console.log(currentBoardEnemy);
            if(currentBoardEnemy[enemyId]["state"] != "STEALTH"){
                if(enemyHasTaunt){
                    console.log("enemy has taunt detected");
                    console.log(currentBoardEnemy);
                    let actualID = event.target.id.charAt(1);
                    console.log(actualID);
                    for(let i = 0; i < currentBoardEnemy[actualID]["mechanics"].length; i++){
                        if(currentBoardEnemy[actualID]["mechanics"][i] == "Taunt"){
                            console.log(currentBoardEnemyLink);
                            attack(id, currentBoardEnemyLink[event.target.id]);
                            console.log("attacking taunt card");
                        }
                        else{
                            errorMessage = "Have to attack a taunting target";
                        }
                    }
                }
                else{
                    console.log("attacking card");
                    attack(id, currentBoardEnemyLink[event.target.id])
                }
            }
            else{
                errorMessage = "Can't attack a stealthed target";
            }
        }
        else if(event.target.id == "enemy-hero"){
            if(!enemyHasTaunt){
                let actualID = id.charAt(1);
                attack(actualID, 0);
            }
            else{
                errorMessage = "Have to attack a taunting target";
            }
        }
        else{
            draggable.style.opacity = "100";
        }
    }
    else{
        errorMessage = "It's not your turn!";
    }
    
    if(errorMessage != "none"){
        let node = document.getElementById("error-message");
        node.innerHTML = errorMessage;
        node.style.opacity = "100";
    }
    draggable.style.opacity = "100";
    event.target.style.boxShadow = "0px 0px 0px yellow";
}