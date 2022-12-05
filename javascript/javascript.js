const applyStyles = iframe => {
	let styles = {
		fontColor : "black",
		backgroundColor : "rgba(111, 10, 41, 0.873)",
		// fontGoogleName : "Sofia",
		fontSize : "20px",
		hideIcons : false,
		inputBackgroundColor : "rgba(51, 6, 19, 0.873)",
		inputFontColor : "white",
		// height : "700px",
		memberListFontColor : "#ff00dd",
		memberListBackgroundColor : "rgba(51, 6, 19, 0.873)"
	}
	
	setTimeout(() => {
		iframe.contentWindow.postMessage(JSON.stringify(styles), "*");	
}, 100);
}


const startPvp = () => {
	let formData = new FormData();
	formData.append("type", "PVP");
	fetch("ajax.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
		if(response == "CREATED_PVP" || response == "JOINED_PVP"){
			window.location.href = "game.php";
		}
		else{
			console.log(response);
		}
	})
}

const startTraining = () => {
	let formData = new FormData();
	formData.append("type", "TRAINING");
	fetch("ajax.php", {
		method : "post",
		body : formData
	})
	.then(response => response.json())
	.then(response => {
		console.log(response);
		if(response == "JOINED_TRAINING"){
			window.location.href = "game.php";
		}
		else{
			console.log(response);
		}
	})
}

const setBackgroundEG = () =>{
	fetch("ajax-endgame.php", {
		method : "post",
	})
	.then(response => response.json())
	.then(response => {
		console.log(response);
		let elem = document.getElementById("endgamebody");
		if(response == "won"){
			elem.style.backgroundImage = "url(/images/victory.jpg)";
		}
		else{
			elem.style.backgroundImage = "url(/images/defeat.jpg)";
		}
	})
	console.log("test");
}