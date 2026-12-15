// client.js
// Script used for client-side computation.


// Imports
// --------------------

import {Queue} from "./data-struct.js";


// MainServer Connection
// --------------------

const socket = new WebSocket("ws://localhost:8080");


// General Listeners
// --------------------

// Activates on clicking "Send" after typing in a message.
document.getElementById("send-message").addEventListener("click", () => {
    const input = document.getElementById("message-input");
    const message = input.value.trim();

    // Checks whether message is blank and if a chat is selected.
    if (message !== "" && clientObject.activeChatId) {
        clientObject.sendMessage(clientObject.activeChatId, message);
    };
});

// Activates on clicking "Add" after entering a username in the input fields.
document.getElementById("add-button").addEventListener("click", () => {
    const input = document.getElementById("add-user");
    const user = input.value.trim();

    // Checks whether the entry field is empty.
    if (user !== "" && user !== clientObject.username) {
        clientObject.sendFriendReq(user);
    };
});

// Activates on clicking "Unfriend".
document.getElementById("unfriend-button").addEventListener("click", () => {

    // Switches the Unfriend button to the Confirm button.
    // Allows user to reconsider unfriending a user, as doing so is irreversible.
    document.getElementById("unfriend-button").classList.toggle("hidden");
    document.getElementById("confirm-button").classList.toggle("hidden");    
    
    // Changes back after 5 seconds. 
    setTimeout(() => {
        document.getElementById("unfriend-button").classList.toggle("hidden");
        document.getElementById("confirm-button").classList.toggle("hidden");
    }, 5000);
});

// Activates on clicking the button again after "Unfriend".
document.getElementById("confirm-button").addEventListener("click", () => {
    // Checks for an active chat.
    if (clientObject.activeChatId) {
        clientObject.unfriend(clientObject.activeChatId, false);
    };
});

// Activates on clicking "Sign Out" button.
document.getElementById("signout-button").addEventListener("click", () => {
    sessionStorage.clear();
    socket.close();
    clientObject.chatHistory = [];
    clientObject.keys.clear();

    // Open the login window.
    window.location.replace("/login-screen.html", "_self");

});


// Socket Listeners
// --------------------

socket.addEventListener("open", async () => {
    
    // Open the connection
    await clientObject.socketRequest({
        code: 0,
        senderId: clientObject.getId()
    });

    await clientObject.initialiseChatList();
});

// Receives any server message and deals with it according to the code.
socket.addEventListener ("message", (event) => {
    console.log("received %s", event.data);
    
    const sentData = JSON.parse(event.data);
    var code = sentData.code;

    // Resolves any promises connected to a code upon receiving a reply from the server.
    const resolve = clientObject.pendingRequests.get(code);
    if (resolve) {
        clientObject.pendingRequests.delete(code);
        resolve(sentData);
    };

    // Code 0 => Open Connection
    if (code === 0) {
        clientObject.p = BigInt(sentData.prime);
        clientObject.b = BigInt(sentData.base);

        if (!sentData.hasKey) {
            clientObject.generatePublicKey();
        };
    };

    // Code 1 => Fetch Public Key
    if (code === 1) {
        clientObject.fetchedKey = sentData.publicKey;
    };

    // Code 2 => Store Public Key

    // Code 3 => Send New Message
    if (code === 3) {
        clientObject.receivedMessage(sentData.senderId, sentData.message, sentData.iv);
    };
    
    // Code 4 => Get Recent Messages 
    if (code === 4) {
        clientObject.recentMessages = sentData.messages;
    };
    
    // Code 5 => Handle Friend Request
    if (code === 5) {
        clientObject.receiveFriendReq(sentData.senderUsername, sentData.senderId);
    };

    // Code 6 => Delete Friend Request

    // Code 7 => Invalid ID for Friend Request
    if (code === 7) {
        var error = document.getElementById("invalid-id");
        error.textContent = sentData.error;
        if (error.classList.contains("hidden")) {
            error.classList.remove("hidden");
        };  
    };

    // Code 8 => Remove Friend
    if(code === 8) {
        clientObject.unfriend(sentData.senderId, sentData.unfriended);
    }


    // Code 9 => Get Chat List
    if (code === 9) {
        clientObject.recentChats = sentData.recentChats;
        console.log("chats:", sentData.recentChats);
    };

    // Code 10 => Add Chat
    if (code === 10) {
        clientObject.appendChat({username: sentData.username, userId: sentData.userId});
    };

    if (code === 11) {
        if (sentData.salt) {
            clientObject.salt = sentData.salt;
        };
    };

});


// Client Class
// (Used for all client logic.)
// --------------------

class Client {
    #id;
    constructor(id) {

        this.#id = id;

        // DH Attributes
        this.fetchedKey;
        this.username = sessionStorage.getItem("username");
        this.p;
        this.b;
        this.publicKey;
        this.secret;
        this.salt = false;

        // General Attributes
        this.activeChatId;
        this.pendingRequests = new Map();

        // Dictionaries
        this.newChatQueues = new Map();
        this.keys = new Map();
        this.chatHistoryQueues = new Map()
    };
    
    getId() {
        return this.#id;
    };

    setId(id) {
        this.#id = id; 
    };

    // Socket Methods
    // --------------------

    socketRequest(data) {
        /**
         * Sends data down the Socket with Promise.
         * This pauses the rest of the program until a response is received.
         */
        return new Promise ( (resolve) => {
            this.pendingRequests.set(data.code, resolve);
            this.socketCall(data);
        });
    }; 

    socketCall(data) {
        /**
         * Sends data through the Socket.
         */
        socket.send(JSON.stringify(data));
    };


    // DH Key Exchange Methods
    // --------------------


    async generatePrivateSecret() {
        /**
         * Generates a public key used in DH exchange.
         */

        let power = 0n;

        await this.socketRequest({
            code: 11,
            senderId: this.getId(),
        });

        if (!this.salt) {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            this.salt = btoa(String.fromCharCode(...bytes));
        
            await this.socketRequest({
                code: 12,
                senderId: this.getId(),
                salt: this.salt,
            });  

            this.saltBytes = bytes;
        } else {
            this.saltBytes = Uint8Array.from(atob(this.salt), char => char.charCodeAt(0));
        };

        const keyMaterial = await crypto.subtle.importKey(
                "raw", new TextEncoder().encode(sessionStorage.getItem("password")),
            "PBKDF2", false, ["deriveBits"]);

        const powerBytes = new Uint8Array(await crypto.subtle.deriveBits(
            {name: "PBKDF2", salt: this.saltBytes, iterations: 200000, hash: "SHA-256"},
            keyMaterial, 2048
        ));

        power = 1n;

        // Iterate through the array.
        for (let byte of powerBytes) {
            // Shift the power up by 1 byte.
            power = (power * 256n) + BigInt(byte);
        }
        
        power = (power % (this.p -3n)) + 2n;

        this.secret = power;
    };

    async generatePublicKey() {

        if (!this.secret) {
            await this.generatePrivateSecret();
        };

        console.log("power:", this.secret);

        // Calcuates b^a mod p (b = this.b, a = power, p = this.p).
        this.publicKey = this.modPow(this.b, this.secret, this.p);

        // Uploads key to the database.
        await this.socketRequest({
            code: 2,
            senderId: this.getId(),
            key: this.publicKey.toString()
        });
    };

    async keyGeneration(friendId) {
        /**
         * Generates a session key used between two users in a chat.
         * Used to encrypt messages between users 
        */

        friendId = String(friendId);

        if (!this.secret) {
            await this.generatePublicKey();
        };
        // Fetches the friend's public key.
        
        await this.socketRequest({
            code: 1,
            senderId: this.getId(),
            recipientId: friendId,
        });

        // Calcuates c^d mod p (c = friend's this.publicKey, d = user's this.publicKey, p = this.p).
        // This key is identical on both clients' devices.
        let privateKey = this.modPow(BigInt(this.fetchedKey), this.secret, this.p);
            
        // Applies a hash to ensure the key is 256 characters long (encryption).
        let sessionKey = await crypto.subtle.digest("SHA-256", (new TextEncoder().encode(privateKey)));
        
        // Turns the key into data that can be used by the Web Crypto API
        sessionKey = await crypto.subtle.importKey("raw", sessionKey, {name: "AES-GCM"}, false, ["encrypt", "decrypt"]);

        this.keys.set(friendId, sessionKey);
    };

    modPow(base, exponent, p) {
        /**
         * Applies the Square and Multiply Algorithm to an expression of the form:
         * base ^ exponent (mod p)
         */

        // Converts the exponent to binary.
        exponent = exponent.toString(2);

        let length = exponent.length - 1;   
        let value = 1n;
        
        for (let b = 0; b <= length; b++) {
            let bit = exponent[b];
            
            // If the current bit is zero (i.e. is not a power of 2), squares the number (mod p). 
            if (bit === "0") {
                value = (value ** 2n) % p;
            } else {
                
                // If the current bit is one (i.e. a power of two), squares the number and multiplies it by the base (mod p).
                value = (((value ** 2n) % p) * base) % p;
            };
        };
        return value;
    };


    // Encryption Methods
    // --------------------

    async encrypt(message, sessionKey, iv) {
        /**
         * Encrypts a given message with a given key and initialisation vector.
         */

        // Turns the message into a byte array.
        let data = new TextEncoder().encode(message);
        console.log(sessionKey);
        iv = Uint8Array.from(Object.values(iv));

        console.log("KEY:", sessionKey);
        // Encrypts the data with AES-256. Returns an ArrayBuffer.
        const cipher = await crypto.subtle.encrypt({name: "AES-GCM", iv}, sessionKey, data);
        
        // Converts the buffer into a byte array.
        let encryptedMessage = new Uint8Array(cipher);

        // Converts the array into a Base64 string.
        return btoa(String.fromCharCode(...encryptedMessage));
    };

    async decrypt(encryptedMessage, sessionKey, iv) {
        /**
         * Decrypts a given Base64 string with a given key and initialisation vector.
         */

        console.log(typeof encryptedMessage, encryptedMessage);
        
        iv = new Uint8Array(iv);
        
        // Converts the given string into a byte array.

        let cipher = Uint8Array.from(atob(encryptedMessage), char => char.charCodeAt(0));
        
        console.log("KEY:", sessionKey);
        // Decrypts the data with AES-256. Returns an ArrayBuffer.
        const plain = await crypto.subtle.decrypt({name: "AES-GCM", iv}, sessionKey, cipher);
    
        // Converts the array into a string.
        return new TextDecoder("utf8").decode(plain);

    };


    // Messaging Methods
    // --------------------

    async receivedMessage(friendId, encryptedMessage, iv) {
        /**
         * Decrypts a message received from another user.
         */

        // Checks whether the friend's key has been saved locally.
        if (this.keys.has(friendId)) {
            var sessionKey = this.keys.get(friendId);
            console.log(sessionKey);
        } else {
            // If it hasn't been saved, generate a new one.
            await this.keyGeneration(friendId);
            var sessionKey = this.keys.get(friendId);
        };

        console.log("key:", sessionKey);
        console.log("keys: ", this.keys);
        

        // Decrypts the received message.
        var message = await this.decrypt(encryptedMessage, sessionKey, iv);
        
        // Moves the chat box to the top of the chat list.
        const chatBox = document.getElementsByClassName("active")[0];
        document.getElementById("chat-list").prepend(chatBox);
        

        // If the History has already been loaded in, enqueue it at the end.
        // This check ensures a message does not get duplicated if history gets loaded later.
        if (this.chatHistory(friendId).loaded) {
            this.chatHistory(friendId).messages.enqueue({message, fromMe: false});
        };
        console.log("chats:", this.chatHistoryQueues);

        // If the user is currently on the chat, add the message element.
        if (friendId === this.activeChatId) {
            this.addReceivedMessageElement(message);
        } else {
            // If the user is not, add them to newChatQueues.
            if(!this.newChatQueues.has(friendId)) {
                this.newChatQueues.set(friendId, new Queue(10000));
            };
            this.newChatQueues.get(friendId).enqueue(message);
            console.log("queue:", this.newChatQueues.get(friendId));
            let messagePreview;
            // Checks for any new messages.
            if (this.newChatQueues.get(String(friendId)).length === 0) {
                
                // If not, display the text below.
                messagePreview = "No new messages.";
            } else {

                // If so, display how many new messages there are.
                messagePreview = `+${this.newChatQueues.get(String(friendId)).length} new messages.`;
            };
            chatBox.getElementsByClassName("message-preview")[0].textContent = messagePreview;
        };
    };

    async sendMessage(friendId, message) {        
        /**
         * Sends a message to the active user chat.
         */

        // Does nothing if the input field is left empty.
        if (message === "") {return;};

        // Adds physical message to the chat.
        this.addSentMessageElement(message);

        // If the history has been loaded in, append the message to the Chat History.
        if (this.chatHistory(friendId).loaded) {
            this.chatHistory(friendId).messages.enqueue({message, fromMe: true});
        };

        // Moves the chat box to the top of the chat list.
        const chatBox = document.getElementsByClassName("active")[0];
        document.getElementById("chat-list").prepend(chatBox);

        // Replaces the placeholder.
        document.getElementById("message-input").placeholder = "Type a message...";

        // Checks whether the friend's key has been saved locally.
        if (this.keys.has(friendId)) {
            var sessionKey = this.keys.get(friendId);
        } else {
            // If it hasn't been saved, generate a new one.
            await this.keyGeneration(friendId);
            var sessionKey = this.keys.get(friendId);
        };


       
        
        // Generates an initialisation vector, before encrypting the message.
        var iv = crypto.getRandomValues(new Uint8Array(16));
        const encryptedMessage = await this.encrypt(message, sessionKey, iv);
        
        
        // Sends the message to the other user.
        this.socketCall({
            code: 3,
            senderId: this.getId(),
            recipientId: friendId,
            message: encryptedMessage,
            iv: Array.from(iv)
        });
    };

    addReceivedMessageElement(message) {
        /**
         * Adds a message to the left side of the active chat.
         */

        // Getting important elements.
        const messageThread = document.getElementById("thread");
        const messageTemp = document.getElementById("message-template");
        
        // Copies the template, adds a message to it, and then appends it to the chat.
        const messageElement = messageTemp.content.firstElementChild.cloneNode(true);
        messageElement.classList.add("received");
        messageElement.firstElementChild.textContent = message;
        messageThread.appendChild(messageElement);
    };

    addSentMessageElement(message) {
        /**
         * Adds a message to the right side of the active chat.
         */

        // Getting important elements.
        const messageThread = document.getElementById("thread");
        const messageTemp = document.getElementById("message-template");

        // Copies the template, adds a message to it, and then appends it to the chat.
        const messageElement = messageTemp.content.firstElementChild.cloneNode(true);
        messageElement.classList.add("sent");
        messageElement.firstElementChild.textContent = message;
        messageThread.appendChild(messageElement);
    };


    // Friend Methods
    // --------------------

    async sendFriendReq(username = null, friendId = null) {
        /**
         * Sends a friend request (new or accepted) to another user.
         */


        // If any errors are visible, hides them.
        var error = document.getElementById("invalid-id");
        if (!(error.classList.contains("hidden"))) {
            error.classList.add("hidden");
        };

        if (friendId) {

            // When accepting a friend request, sends the friend's ID.
            this.socketCall({
                code: 5,
                senderId: this.getId(),
                senderUsername: this.username,
                recipientId: friendId,
            });
        } else {

            // When requesting someone first, sends the inputted username for validation.
            this.socketCall({
                code: 5,
                senderId: this.getId(),
                senderUsername: this.username,
                username: username,
            });
        };
    };

    receiveFriendReq(friendName, friendId) {
        /**
         * Receives and displays a friend request sent by another user.
         */

        // Gets important elements and copies the template.
        const requestTemp = document.getElementById("template-req");
        const requestElement = requestTemp.content.firstElementChild.cloneNode(true);

        // Changes the text and stored ID within the element.
        requestElement.firstElementChild.textContent = `Add ${friendName}?`;
        requestElement.id = friendId.toString();

        // Event Listeners
        console.log(requestElement.children);
        requestElement.children[1].addEventListener("click", (event) => {
            
            // When accepting a friend request, remove the element and send the request.
            this.sendFriendReq(null, friendId);
            event.currentTarget.parentElement.remove();
            
        });

        requestElement.children[2].addEventListener("click", (event) => {
            
            // When rejecting the friend request, remove the element and the request on the database.
            event.currentTarget.parentElement.remove();
            this.socketCall({
                code: 6,
                senderId: this.getId(),
                recipientId: friendId,
            });
        });

        // Adds the element to the website.
        document.getElementById("req-list").appendChild(requestElement);
    };
  
    async unfriend(friendId, unfriended) {
        /**
         * Removes another user's friendship, thread, and messages.
         */

        // Deactivates the chat box to the left of the screen.

        console.log(friendId);
        if (!unfriended) {
            var chatBox = document.getElementsByClassName("active")[0];
        } else {
            var chatBox = document.querySelector(`[data-id="${friendId}"]`);
        };

        if(this.recentChats.length > 0) {
            this.recentChats = this.recentChats.filter(chat => String(String(chat.userId)) !== String(friendId));
        };

        if (!chatBox) {return;};
        
        // Activates the previous or next chat if possible,

        if (!unfriended) {
            // Requests for server to remove friendship from the database. 
            this.socketCall({
                code: 8,
                senderId: this.getId(),
                friendId: friendId
            });
        };

        if(chatBox.nextElementSibling) {
            chatBox.nextElementSibling.click();
        } else if (chatBox.previousElementSibling) {
            chatBox.previousElementSibling.click();
        } else {
            document.getElementById("header-content").textContent = "";
            document.getElementById("thread").replaceChildren();
        };

        // Removes the chat box.
        chatBox.remove();

    };

    
    // Chat Methods
    // --------------------

    chatHistory(friendId) {
        /**
         * Gets the chatHistory element corresponding to a friend.
         */


        // Checks if an element exists in the map. If not, add a new one.
        if (!this.chatHistoryQueues.has(friendId)) {
            this.chatHistoryQueues.set(friendId, {loaded: false, messages: new Queue(100)});
        };
        return this.chatHistoryQueues.get(friendId);
    };

    async loadHistory(friendId) {
        /**
         * Populates the messages queue with decrypted messages sent between the user and the friend.
         */ 
        const history = this.chatHistory(friendId);
        
        // If this has already occurred, or DH hasn't happened yet, do nothing.
        if (history.loaded) {return};
        if (!this.keys.has(String(friendId))) {
            await this.keyGeneration(friendId);
        };

        // Gets messages.
        await this.socketRequest({
            code: 4,
            senderId: this.getId(),
            recipientId: friendId,
        });
        console.log("recent messages:", this.recentMessages);
        var recentMessages = this.recentMessages;
        this.recentMessages = null;

        if (recentMessages.length === 0) {return;};

        // Iterates through the retrieved data, decrypting messages and flagging whether they were sent by the user.
        for (let message of recentMessages) {
            const fromMe = ((message.user_id) === String(this.getId()));
            console.log("fromMe:", fromMe);
            let text = await this.decrypt(message.message_content, this.keys.get(friendId), message.iv);
            history.messages.enqueue({message: text, fromMe});
        };

        history.loaded = true;
    };



    // FIX ADDING USERS
    // FIX MESSAGES
    // REDO TECHNICAL STUFF
    // TEST VIDEO AND MATRIX
    // EVALUATION

    appendChat(chat) {
        // Gets important elements.
        let chatUser = document.getElementById("template-chat");
        let chatContainer = document.getElementById("chat-list");

        // Duplicates the template.
        let cloneChat = chatUser.content.firstElementChild.cloneNode(true);

        // Sets the username and ID.
        cloneChat.getElementsByClassName("username")[0].textContent = chat.username;
        cloneChat.dataset.id = String(chat.userId);
        console.log(chat.userId);
        // Checks for new messages.
        let messagePreview;

        if (!this.newChatQueues.has(String(chat.userId))) {
            messagePreview = "No new messages.";
        } else {
            messagePreview = `+${this.newChatQueues.get(String(chat.userId)).length} new messages.`;
        }

        cloneChat.getElementsByClassName("message-preview")[0].textContent = messagePreview;

        // Event Listener (for clicking on the chat)
        cloneChat.addEventListener("click", async () => {

            // Deactivates other chats.
            for (const otherChats of document.querySelectorAll(".chat-box")) {
                otherChats.classList.remove("active");
            }

            cloneChat.classList.add("active");
            this.activeChatId = String(chat.userId);

            // Updates the header.
            document.getElementById("header-content").textContent = chat.username;

            // Loads history.
            await this.loadHistory(this.activeChatId);

            // Clears the message thread.
            document.getElementById("thread").replaceChildren();

            // Displays chat history.
            for (let message of this.chatHistory(String(chat.userId))?.messages ?? []) {
                console.log("message: ", message);
                if (message.fromMe) {
                    this.addSentMessageElement(message.message);
                } else {
                    this.addReceivedMessageElement(message.message);
                }
            }

            // Displays queued messages.
            let chatQueue = this.newChatQueues.get(String(chat.userId));

            if (chatQueue && chatQueue.length > 0) {
                while (chatQueue.length > 0) {
                    let message = chatQueue.dequeue();
                    this.addReceivedMessageElement(message);
                }
            }
        });

        // Appends the chat to the list.
        chatContainer.appendChild(cloneChat);

        return cloneChat;
    }
    async initialiseChatList() {
        // Requests missed Friend Requests
        this.socketCall ({
            code: 5,
            senderId: this.getId(),
            fetchReqs: true
        });

        // Requests Chat List (list of friends that have messaged the user) from the server.
        await this.socketRequest({
            code: 9,
            senderId: this.getId()
        });

        if (this.recentChats) {
            // Iterates through each chat,
            for (const chat of this.recentChats) {
                this.appendChat(chat);
            };

            // By default, set the first child as the active one.
            document.getElementById("chat-list").firstElementChild?.click();
        };
    };
};


// Instantiates Client with given user ID.
const clientObject = new Client(sessionStorage.getItem("id"));
