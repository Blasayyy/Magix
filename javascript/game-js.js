let gameIsConnect = false;
let currentHandSizeEnemy = -1;

window.addEventListener("load", () => {
    if(document.URL.indexOf("game.php") >= 0){
        setTimeout(state, 1000); // Appel initial (attendre 1 seconde)
        
        console.log("game is loaded");
    }

});

const state = () => {
    fetch("ajax-state.php", {   // Il faut créer cette page et son contrôleur appelle 
    method : "POST"        // l’API (games/state)
    })
.then(response => response.json())
.then(data => {
    console.log(data); // contient les cartes/état du jeu.
    if(data != "WAITING"){
        let enemyHandSize = data["opponent"]["handSize"];
        displayEnemyCards(enemyHandSize);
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
