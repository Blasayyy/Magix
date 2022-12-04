let initialParamsSet = false;
let currentHandSizeEnemy = -1;
let currentHandSizeFriendly = -1;


window.addEventListener("load", () => {
    if(document.URL.indexOf("game.php") >= 0){
        setTimeout(state, 1000); // Appel initial (attendre 1 seconde)
        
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
            let cardDiv = document.createElement("div");
            cardDiv.className = "card";
            if(numCards >= 7){
                cardDiv.style.margin = "0vh -2vh 0 -2vh";
            }
            container.appendChild(cardDiv);

        }
        currentHandSizeFriendly = numCards;
    }
}

const setHeroPortraits = data =>{
    let enemyPortrait = document.getElementById("enemy-hero");
    let friendlyPortrait = document.getElementById("friendly-hero");

    let enemyPortraitImage = "";
    let friendlyPortraitImage = "";

    switch(data["opponent"]["heroClass"]){
        case 'Rogue': enemyPortraitImage = "images/rogue.png"; break;
        case 'DemonHunter': enemyPortraitImage = ".images/demonhunter.png"; break;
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
