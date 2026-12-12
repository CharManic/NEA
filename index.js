// Login Page
// ------------------------- 

// Websocket Connection
const socket = new WebSocket('wss://localhost:80');

// Buttons
let loginButton = document.getElementById("loginButton");
loginButton.addEventListener("click", authenticate);

let signUpButton = document.getElementById("signUpButton");
signUpButton.addEventListener("click", createAccount);

// Error Messages
const errorElements = [document.getElementById("error-container"), document.getElementById("error")];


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
            sessionStorage.setItem("id", sentData.id);
            sessionStorage.setItem("username", sentData.username);
            socket.close();
            window.open("/index.html", "_self");

        } else {
            errorElements[1].textContent = sentData.error;
            errorElements[0].classList.add("error-visible");
        };
    };
});


async function authenticate() {
    /**
     * Sends off details to the TEMPWS server to check if details are valid.
     * If not, an error label is made visible.
     */

    errorElements[0].classList.add("error-visible");

    // Get user details.
    let username = document.getElementById("username").value;
    let password = document.getElementById("password").value;
    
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
        errorElements[1].textContent = "Please do not leave any blank fields.";
        errorElements[0].classList.add("error-visible");
    };
};


async function createAccount() {
    /**
     * Sends off details to the TEMPWS server to create an account.
     * Any errors will similarly stop the process and display an error label.
     */

    errorElements[0].classList.add("error-visible");

    // Get user details.
    let username = document.getElementById("username").value;
    let password = document.getElementById("password").value;
    let passwordMatch = document.getElementById("confirm-password").value;
    
    // Check to see if all fields have data.  
    if (username && password && passwordMatch) {
        
        // Check if user has correctly entered their password twice.
        if (password === passwordMatch) {
            // Sends a message to the TEMPWS server with user details to create account.

            // test buttons immediately after button press !
            socket.send(JSON.stringify({
                code: 1,
                username: username,
                password: password
            }));

        } else {
            // Displays password matching error.
            errorElements[1].textContent = "Passwords must match.";
            errorElements[0].classList.add("error-visible");
        };
    
    } else {
        // Displays blank field error.
        errorElements[1].textContent = "Please do not leave any blank fields.";
        errorElements[0].classList.add("error-visible");
    };
};


// Change between Login and Sign Up menus.
window.toggleSignUp = function () {
    let loginElements = document.querySelectorAll(".visible, .hidden");
    
    loginElements.forEach(element => {
        // Toggle classes to make Login elements invisible and Sign Up ones visible (and vice versa).
        element.classList.add("visible");
        element.classList.add("hidden");
    });        
};

