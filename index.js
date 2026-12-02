// Login Page
// ------------------------- 

// Websocket Connection
const socket = new WebSocket('ws://localhost:80');

// Exports
export let id;
export let authUsername;

// Buttons
let loginButton = document.getElementById("loginButton");
loginButton.addEventListener("click", authenticate);

let signUpButton = document.getElementById("signUpButton");
signUpButton.addEventListener("click", createAccount);

// Error Messages
let errorElements = [document.getElementById("error-container"), document.getElementById("error")];


// Event Listeners
socket.addEventListener('message', (event) => {

    // Debugging
    console.log('received %s', event.data);
    
    const sentData = JSON.parse(event.data);
    var code = sentData.code;

    if (code === 0 || code === 1) {
        // Check if an error has occured at the TEMPWS server.
        // Start up the main page if one hasn't.
        if (!sentData.error) {
            id = sentData.id;
            username = sentData.username;
            window.open("/index.html", "_self");

        } else {
            errorElements[1].innerHTML = sentData.error;
            errorElements[0].classList.toggle("error-visible");
        };
    };
});


async function authenticate() {
    /**
     * Sends off details to the TEMPWS server to check if details are valid.
     * If not, an error label is made visible.
     */

    // Get user details.
    let username = document.getElementById("username").textContent;
    let password = document.getElementById("password").textContent;
    
    // Check whether username and password have been entered.
    if (username && password) {
        // Sends a message to the TEMPWS server with username and password for authentication.
        await socket.send(JSON.stringify({
            code: 0,
            username: username,
            password: password
        }));

    } else {
        // Displays blank field error.
        errorElements[1].innerHTML = "Please do not leave any blank fields.";
        errorElements[0].classList.toggle("error-visible");
    };
};


async function createAccount() {
    /**
     * Sends off details to the TEMPWS server to create an account.
     * Any errors will similarly stop the process and display an error label.
     */

    // Get user details.
    let username = document.getElementById("username").textContent;
    let password = document.getElementById("password").textContent;
    let passwordMatch = document.getElementById("confirm-password").textContent;
    
    // Check to see if all fields have data.  
    if (username && password && passwordMatch) {
        
        // Check if user has correctly entered their password twice.
        if (password === passwordMatch) {
            // Sends a message to the TEMPWS server with user details to create account.
            await socket.send(JSON.stringify({
                code: 1,
                username: username,
                password: password
            }));

        } else {
            // Displays password matching error.
            errorElements[1].innerHTML = "Passwords must match.";
            errorElements[0].classList.toggle("error-visible");
        };
    
    } else {
        // Displays blank field error.
        errorElements[1].innerHTML = "Please do not leave any blank fields.";
        errorElements[0].classList.toggle("error-visible");
    };
};


// Change between Login and Sign Up menus.
window.toggleSignUp = function () {
    let loginElements = document.querySelectorAll(".visible, .hidden");
    
    loginElements.forEach(element => {
        // Toggle classes to make Login elements invisible and Sign Up ones visible (and vice versa).
        element.classList.toggle("visible");
        element.classList.toggle("hidden");
    });        
};

