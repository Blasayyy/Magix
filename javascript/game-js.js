let initialParamsSet = false;
let currentHandSizeEnemy = -1;
let currentHandSizeFriendly = -1;
let currentHand = [];
let currentEnergy = 0;
let currentBoardSize = 0;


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
        displayEnemyCards(data["opponent"]["handSize"]);
        displayFriendlyHand(data["hand"])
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
            let cardDiv = createCardDiv(i);
            if(numCards >= 7){
                cardDiv.style.margin = "0vh -2vh 0 -2vh";
            }
            container.appendChild(cardDiv);

        }
        currentHandSizeFriendly = numCards;
    }
}

const createCardDiv = id =>{
    //creation de la carte
    let cardDiv = document.createElement("div");
    cardDiv.className = "card";
    cardDiv.id = id;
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
    console.log(currentHand);
    console.log(cardID);
    cardID = currentHand[cardID]["uid"];
    console.log(cardID);
	formData.append("type", "PLAY");
    formData.append("uid", cardID);
	fetch("ajax-game.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
		console.log("played " + cardID);
        console.log("response: " + response);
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
    const id = event.dataTransfer.getData('text/plain');
    const draggable = document.getElementById(id);
    if(currentHand[id]["cost"] <= currentEnergy){
        if(currentBoardSize < 7){
            playCard(id);
            event.target.appendChild(draggable);    
            draggable.style.margin = "0vh";
        }
        else{
            let errorMessage = "Not enough space on the board!";
        }
    }
    else{
        let errorMessage = "Not enough Mana!";
    }
    draggable.style.opacity = "100";
    event.target.style.boxShadow = "0px 0px 0px yellow";
   
}