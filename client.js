import {Queue} from "./data-structs.js";

import crypto, { encrypt } from "crypto-js";

import {id, username} from "./index.js";

// general listeners

document.getElementById("send-message").addEventListener("click", () => {
    const input = document.getElementById("message-input");
    const message = input.value.trim();
    if (message !== "") {
        var friendId = document.getElementsByClassName("active")[0].id;
        clientObject.sendMessage(friendId, message);
    }
});

document.getElementById("add-button").addEventListener("click", () => {
    const input = document.getElementById("add-user");
    const user = input.value.trim();
    if (user !== "") {
        clientObject.validateId(user);
    };
});

document.getElementById("unfriend-button").addEventListener("click", () => {
    document.getElementById("unfriend-button").classList.toggle("hidden");
    document.getElementById("confirm-button").classList.toggle("hidden");    
    
    setTimeout(() => {
        document.getElementById("unfriend-button").classList.toggle("hidden");
        document.getElementById("confirm-button").classList.toggle("hidden");
    }, 5000);
});

document.getElementById("confirm-button").addEventListener("click", () => {
    var friendId = document.getElementsByClassName("active")[0].id;
    clientObject.unfriend(friendId);
});

document.getElementById("signout-button").addEventListener("click", () => {
    clientObject = null;
    id = null;
    username = null;
    window.open("/login-screen.html", "_self");

});


// socket listeners

socket.addEventListener("open", (event) => {
    // fetching params
    clientObject.socketCall({
        code: 110,
        senderId: clientObject.getId()
    });

});

// any communications received by the client is caught here and dealt with
socket.addEventListener ("message", (event) => {
    console.log("received %s", event.data);
     const sentData = JSON.parse(event.data);
    var code = sentData.code;

    if (code === 110) {
        clientObject.p = BigInt(sentData.prime);
        clientObject.b = BigInt(sentData.base);
    }

    /// rework ???

    if (code === 111) {
        clientObject.keyGeneration(sentData.recipientId);
    };

    if (code === 112) {
        clientObject.fetchedKey = sentData.publicKey;
    };

    if (code === 113) {
        clientObject.receivedMessage();
    };

    if (code === 114) {
        clientObject.addFriendRequest(sentData.username, sentData.senderId);
    }

    if (code === 115) {
        clientObject.friendReqs = sentData.reqs;
    };
    
    if (code === 116) {
        clientObject.recentChats = [sentData.recentUsers, sentData.recentMessages, sentData.lastSender];
    };

    // prob not secure but ok
    if (code === 117) {
        clientObject.dates = sentData.dates;
        clientObject.systemKey = sentData.systemKey;
    };

    if (code === 118) {
        clientObject.chatMap.set(sentData.senderId, sentData.key);
    };

    if (code === 119) {
        clientObject.encryptedKey = sentData.encryptedKey;
    };

    if (code === 120) {
        var error = document.getElementById("invalid-id");
        if (sentData.idExists) {
            
            if (error.classList.contains("hidden")) {
                error.classList.toggle("hidden");
            };
            
            clientObject.sendFriendReq(sentData.id);
        } else {
            if (!(error.classList.contains("hidden"))) {
            error.classList.toggle("hidden");
            };
        }
    }

});


// TODO:
//       COMMENTS DONE FOR [index.js, websockets.js, db.cjs]
//       WEB CRYPTO API ???
//       GET EVERYTHING SET BACK UP AGAIN AFTER DISCONNECTING !
//       WEBSOCKET DISCONNECT CASES
//       EVENTLOOP

class Client {
    #id;
    constructor(id) {

        this.#id = id;
        
        this.socket;

        // DH attributes
        this.fetchedKey;
        this.username = username
        this.p;
        this.b;

        // Eventloop attributes
        this.INTERVAL = 50000;
        this.previousTimestamp = Date.now();
        
        this.timeout = setTimeout(() => this.eventLoop(Date.now()), this.INTERVAL);
        
        // General
        this.chatMap = new Map();

        // this will have queues in it !!
        this.newChatQueues = new Map()
        this.actionsOnHold = new Queue(10);
        
    }
    
    getId() {
        return this.#id;
    }

    setId(pId) {
        this.#id = pId; 
    }

    async socketCall(data) {
        socket.send(JSON.stringify(data));
    }

    async keyGeneration(friendId) {
        // SESSION KEY GENERATION
        // automatic when friend req has been accepted


        let isValid = false;
        let power = 0;
        // bound it from 2 to p - 2 ???
            while (!isValid) {
                power = BigInt("0x" + crypto.randomBytes(256).toString("hex"));
                if (power < this.p) {
                    isValid = true;
                };
            };

        let publicKey = this.modPow(this.b, power, this.p);
        
        // send public key
        await this.socketCall({
            code: 112,
            senderId: this.getId(),
            recipientId: friendId,
            key: publicKey.toString()
        });

        let privateKey = this.modPow(this.fetchedKey, power, this.p);
        let hash = createHash("sha3-256");
        privateKey = hash.update(privateKey).digest("hex");

        
        if (this.getId > friendId) {
            var storageKey = this.getStorageKey(friendId);

            var encryptedKey = this.encrypt(privateKey, storageKey, "albatross");
            
            this.chatMap.set(friendId, encryptedKey);
            
            await this.socketCall({
                code: 118,
                senderId: this.getId(),
                recipientId: friendId,
                key: encryptedKey
            });
            privateKey = "";
        };
    };

    async getStorageKey(friendId) {
        await this.socketCall({
                code: 117,
                senderId: this.getId(),
                recipientId: friendId,
        });
        
        var storageHash = createHash("sha3-256");
        var hashId;
        var hashDate;

        if (this.getId < friendId) {
            hashId = this.getId();
            hashDate = this.dates[1];
        } else {
            hashId = friendId;
            hashDate = this.dates[0];
        };

        var storageKey = storageHash.update(`${clientObject.systemKey}|${hashId}|${hashDate}`).digest("hex");
        clientObject.systemKey = 0;

        return storageKey;
    };
    
    encrypt(message, pSessionKey, iv) {
        const cipher = crypto.createCipheriv("aes-256-gcm", pSessionKey, iv);
        let encryptedMessage = cipher.update(message);
        encryptedMessage += cipher.final();
        return encryptedMessage;
    }

    decrypt(encryptedMessage, pSessionKey, iv) {
        const cipher = crypto.createCipheriv("aes-256-gcm", pSessionKey, iv);
        let decryptedMessage = cipher.decrypt(encryptedMessage);
        return decryptedMessage;
    }

    async receivedMessage(friendId, encryptedMessage, iv) {
        var storageKey = this.getStorageKey(friendId);

        await this.socketCall({
                code: 119,
                senderId: this.getId(),
                recipientId: friendId,
        });

        // we need the initial key !
        var sessionKey = this.decrypt(this.encryptedKey, storageKey, "albatross");
        this.encryptedKey = "";
        var message = this.decrypt(encryptedMessage, sessionKey, iv);
        
        // check if the id of the active chat is the same as friendId

        // on the chat
        if (document.getElementsByClassName("active")[0].id === friendId) {
           this.addReceivedMessageElement(message);
        } else {
            // basically the client can receive messages while not on the current chat
            // however if this happens we cannot necessarily add the chat so we've got to wait until we're on the chat.
            if (not(this.newChatQueues.has(friendId))) {
                    this.newChatQueues.set(friendId, Queue(10));
            };

            this.newChatQueues(friendId).enqueue(message);


        };
    };

    addReceivedMessageElement(message) {
        const messageThread = document.getElementById("thread")
        const messageTemp = document.getElementById("message-received-template");
        const messageElement = document.importNode(messageTemp, true);
        
        messageElement.className = "message received";
        messageElement.getElementById("message-contents").textContent = message;
        messageThread.appendChild(messageElement);
    }

    async sendMessage(friendId, message) {        
        
        // front-end stuff
        const input = document.getElementById("message-input");
        const message = input.value.trim();

        if (message !== "") {
            const messageThread = document.getElementById("thread")
            const messageTemp = document.getElementById("message-sent-template");
            const messageElement = document.importNode(messageTemp, true);
            
            messageElement.getElementById("message-contents").textContent = message;
            messageThread.appendChild(messageElement);

            var recipientId = document.getElementsByClassName("active")[0].id;
            
            clientObject.sendMessage(recipientId, message);

            // Scroll to latest message
            thread.scrollTop = thread.scrollHeight;
            input.focus();

            // FIND OUT HOW TO GET THIS TO WORK BETTER !!!
            var iv = crypto.lib.WordArray(16);
            
            encryptedMessage = encrypt(message, sessionKey, iv)
            
            await this.socketCall({
                code: 113,
                senderId: this.getId(),
                recipientId: friendId,
                message: encryptedMessage,
                iv: iv
            });
        };
    };

    modPow(base, exponent, p) {
        
        exponent = exponent.toString(2);
        let length = exponent.length - 1;   
        let value = base;
        for (let b = 0; b <= length; b++) {
            let bit = exponent[b];
            if (bit === "0") {
                value = (value ** 2n) % p;
            } else {
                value = (((value ** 2n) % p) * base) % p;
            };
        };

        return value;
    }
    
    eventLoop(timestamp) {
        if (this.previousTimestamp == 0) {
            this.initialiseChatList();
        };

    }

    async sendFriendReq(friendId) {
        // general friend req - this is also used to accept reqs too!
        await this.socketCall({
            code: 114,
            senderId: this.getId(),
            recipientId: friendId,
            username: this.username,
        });
    };

    receiveFriendReq(friendName, friendId) {
        const requestTemp = document.getElementById("template-req");
        const requestElement = document.importNode(requestTemp, true);

        requestElement.getElementById("username").textContent = `Add ${friendName}?`
        requestElement.getElementsByClassName("req-box")[0].id = friendId;
        document.getElementById("req-list").appendChild(requestElement);

        requestElement.getElementById("accept-button").addEventListener("click", (event) => {
            this.innerHTML = " ";
            this.remove();
            this.sendFriendReq(event.currentTarget.parentElement.id);
        });

        requestElement.getElementById("reject-button").addEventListener("click", (event) => {
            this.innerHTML = " ";

            this.remove();
        });
    };

    async validateId(username) {
        await this.socketCall({
            code: 120,
            senderId: this.getId(),
            username: username
        })
    };
  
    async unfriend(friendId) {

        // unfriending somebody will:
        // 

        var chatBox = document.querySelector(`[data-id=${friendId}]`);
        chatBox.classList.toggle("active");
        chatBox.nextSibling.classList.toggle("active");
        chatBox.innerHTML = " ";
        chatBox.remove();











        await this.socketCall({
            code: 121,
            senderId: this.getId(),
            friendId: friendId
        });
    };

    // might need to have another think about the logic here ...
    async initialiseChatList() {
        await this.socketCall({
            code: 116,
            senderId: this.getId()
        });

        // insertbefore for changing position in list

        // first time loading up the site, just go add everyone there
        if (document.getElementById("chat-list").childElementCount === 1) {
            let chatUser = document.getElementById("template-chat");
            let chatContainer = document.getElementById("chat-list");
            let messagePreviewSender;

            for (let i = 0; i < 10; i ++) {
                var cloneChat = document.importNode(chatUser, true);
                cloneChat.getElementsByClassName("username")[0].innerHTML = this.recentChats[0][i].username;
                cloneChat.id = this.recentChats[0][i].user_id;

                // how many new messages !!

                // we're gonna have to figure out how to get messages if they close the app
                // check for no new messages
                if (not(this.newChatQueues.has(this.recentChats[0][i].user_id))) {
                    messagePreviewSender = "No new messages."
                } else {
                    messagePreviewSender = `+${this.newChatQueues.get(this.recentChats[0][i].user_id).length} new messages.`
                };

                // whenever you click a chat
                cloneChat.addEventListener("click", () => {
                    for (const otherChats in document.querySelectorAll(".chat-box")) {
                        otherChats.classList.remove("active");                
                    };

                    cloneChat.classList.add("active");
                    document.getElementById("header-content").textContent = this.recentChats[0][i].username;




                    //!!!
                    // IF NO CHAT HISTORY, LOAD 5 MOST RECENT MESSAGES
                    //!!!



                    var length = this.newChatQueues.get(this.recentChats[0][i].user_id).length

                    // get received messages not uploaded to the chat.
                    if (length > 0) {
                        currentNode = this.newChatQueues.get(this.recentChats[0][i].user_id).getFront()
                        while (currentNode.getNext() !== null) {
                            clientObject.addReceivedMessageElement(currentNode.getData());
                            currentNode = currentNode.getNext();
                        };
                    };
                });
                
                cloneChat.getElementsByClassName("message-preview")[0].textContent = `${messagePreviewSender}${this.recentChats[1][i].message}`;
                chatContainer.appendChild(cloneChat);



            }
        } else {

        };
    }

    // finally getting into some concrete web changes here
    
}

// EVENT LOOP ???
// EVERY x seconds, get the "previous" timestamp and run a function
// CHECK FOR:
// FRIEND REQS
// MESSAGES

const clientObject = new Client(id);

