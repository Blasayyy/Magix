// hoverEffect.js
const hoverText = document.querySelector('#title');

// Set a larger distance threshold for activating the gradient near the text
const activationDistance = 500; // You can keep this value large for a larger detection radius

function updateGradient(e) {
    const { left, top, width, height } = hoverText.getBoundingClientRect();
    const mouseX = e.clientX;
    const mouseY = e.clientY;

    // Calculate the distance from the mouse to the center of the text
    const distX = Math.abs(mouseX - (left + width / 2));
    const distY = Math.abs(mouseY - (top + height / 2));
    const distance = Math.sqrt(distX * distX + distY * distY);

    // If the mouse is close enough to the text (within the activationDistance), apply the gradient
    if (distance < activationDistance) {
        const relativeMouseX = mouseX - left; // Mouse position relative to the text
        const relativeMouseY = mouseY - top;

        // Specify a smaller radius for the gradient
        const gradientRadius = '150px'; // You can adjust this value to make the gradient tighter or looser

        // Apply the radial gradient with a fixed small radius around the mouse position
        hoverText.style.background = `radial-gradient(circle ${gradientRadius} at ${relativeMouseX}px ${relativeMouseY}px, #6a11cb, rgb(255, 205, 40))`;
        hoverText.style.backgroundClip = "text"; // Ensure the gradient stays inside the text
        hoverText.style.color = "transparent"; // Make the text color transparent for the gradient effect
    } else {
        // If the mouse is too far from the text, reset the background to the default
        hoverText.style.background = 'linear-gradient(90deg, #ff7e5f, #feb47b)';
        hoverText.style.backgroundClip = "text";
        hoverText.style.color = "rgb(255, 205, 40)"; // Reset text color to yellow
    }
}

// Event listener for mouse move over the entire document
document.addEventListener('mousemove', updateGradient);

hoverText.addEventListener('mouseleave', () => {
    hoverText.style.background = 'linear-gradient(90deg, #ff7e5f, #feb47b)'; // Reset gradient
    hoverText.style.backgroundClip = "text"; // Keep the background clipped to text
    hoverText.style.color = "rgb(255, 205, 40)"; // Reset text color to yellow
});
