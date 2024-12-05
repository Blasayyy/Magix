const canvas = document.getElementById('snowCanvas');
const ctx = canvas.getContext('2d');

// Resize the canvas to fill the window
function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// Create an array to store snowflakes
const snowflakes = [];

// Function to create snowflakes
function createSnowflakes() {
    for (let i = 0; i < 150; i++) {
        snowflakes.push({
            x: Math.random() * canvas.width, // Random horizontal position
            y: Math.random() * canvas.height, // Random vertical position
            radius: Math.random() * 3 + 1, // Random size
            speed: Math.random() * 2 + 1, // Random falling speed
            wind: Math.random() * 0.5 - 0.25 // Random horizontal drift
        });
    }
}

// Update snowflake positions
function updateSnowflakes() {
    snowflakes.forEach(flake => {
        flake.y += flake.speed; // Move down
        flake.x += flake.wind; // Drift horizontally

        // Reset the flake to the top if it goes out of bounds
        if (flake.y > canvas.height) {
            flake.y = 0;
            flake.x = Math.random() * canvas.width;
        }
    });
}

// Draw snowflakes on the canvas
function drawSnowflakes() {
    ctx.clearRect(0, 0, canvas.width, canvas.height); // Clear the canvas

    ctx.fillStyle = 'white'; // Snowflake color
    ctx.beginPath();
    snowflakes.forEach(flake => {
        ctx.moveTo(flake.x, flake.y);
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
    });
    ctx.fill();
}

// Animate the snow effect
function animateSnow() {
    updateSnowflakes();
    drawSnowflakes();
    requestAnimationFrame(animateSnow);
}

// Initialize snow animation
createSnowflakes();
animateSnow();
