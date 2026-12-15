// index.js
// Script used to manage login-screen.html. 


// Websocket Connection
// --------------------

const socket = new WebSocket('ws://localhost:80');


// Buttons
// --------------------

let loginButton = document.getElementById("loginButton");
loginButton.addEventListener("click", authenticate);

let signUpButton = document.getElementById("signUpButton");
signUpButton.addEventListener("click", createAccount);


// Error Messages
// --------------------

const errorElements = [document.getElementById("error-container"), document.getElementById("error")];


// Event Listeners
// --------------------

socket.addEventListener("message", (event) => {

    // Logs the message for debugging purposes.
    console.log('received %s', event.data);
    
    // Stores and parses the received JSON data, checking for code.
    const sentData = JSON.parse(event.data);
    var code = sentData.code;

    // Code number only matters when sending data to TEMPWS.
    // This check is precautionary.
    if (code === 0 || code === 1) {

        // Check if an error has occured at the TEMPWS server.
        // Start up the main page if one hasn't.
        if (!sentData.error) {
            sessionStorage.setItem("id", sentData.id);
            sessionStorage.setItem("username", sentData.username);
            sessionStorage.setItem("password", sentData.password);
            socket.close();
            window.open("/index.html", "_self");

        } else {
            
            // Display error if one has arisen.
            errorElements[1].textContent = sentData.error;
            errorElements[0].classList.remove("error-hidden");
        };
    };
});


async function authenticate() {
    /**
     * Sends off details to the TEMPWS server to check if details are valid.
     * If not, an error label is made visible.
     */

    errorElements[0].classList.add("error-hidden");

    // Gets user details.
    let username = document.getElementById("username").value;
    let password = document.getElementById("password").value;
    
    // Checks whether username and password have been entered.
    if (username && password) {

        // Sends a message to the TEMPWS server with username and password for authentication.
        await socket.send(JSON.stringify({
            code: 0,
            username: username,
            password: password
        }));

    } else {

        // Displays blank field error.
        errorElements[1].textContent = "Please do not leave any blank fields.";
        errorElements[0].classList.remove("error-hidden");
    };
};


async function createAccount() {
    /**
     * Sends off details to the TEMPWS server to create an account.
     * Any errors will similarly stop the process and display an error label.
     */

    errorElements[0].classList.add("error-hidden");

    // Get user details.
    let username = document.getElementById("username").value;
    let password = document.getElementById("password").value;
    let passwordMatch = document.getElementById("confirm-password").value;
    
    // Check to see if all fields have data.  
    if (username && password && passwordMatch) {
        
        // Check if user has correctly entered their password twice.
        if (password === passwordMatch) {

            // Sends a message to the TEMPWS server with user details to create account.
            socket.send(JSON.stringify({
                code: 1,
                username: username,
                password: password
            }));

        } else {

            // Displays password matching error.
            errorElements[1].textContent = "Passwords must match.";
            errorElements[0].classList.remove("error-hidden");
        };
    
    } else {

        // Displays blank field error.
        errorElements[1].textContent = "Please do not leave any blank fields.";
        errorElements[0].classList.remove("error-hidden");
    };
};


// Change between Login interface and Sign Up interface.

let toggle1 = document.getElementById("toggle1");
toggle1.addEventListener("click", toggleSignUp);

let toggle2 = document.getElementById("toggle2");
toggle2.addEventListener("click", toggleSignUp);


function toggleSignUp() {
    let loginElements = document.querySelectorAll(".visible, .hidden");
    
    for (let element of loginElements) {
        // Toggle classes to make Login elements invisible and Sign Up ones visible (and vice versa).
        
        if (element.classList.contains("hidden")) {
            element.classList.add("visible");
            element.classList.remove("hidden");
        } else {
            element.classList.add("hidden");
            element.classList.remove("visible");
        };
    };        
};
