import {Queue} from "./data-structs.js";

// socket connection


const socket = new WebSocket("wss://localhost:8080");

// general listeners

document.getElementById("send-message").addEventListener("click", () => {
    const input = document.getElementById("message-input");
    const message = input.value.trim();
    if (message !== "" && clientObject.activeChatId) {
        clientObject.sendMessage(clientObject.activeChatId, message);
    }
});

document.getElementById("add-button").addEventListener("click", () => {
    const input = document.getElementById("add-user");
    const user = input.value.trim();
    if (user !== "") {
        clientObject.sendFriendReq(user);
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
    if (clientObject.activeChatId) {
        clientObject.unfriend(clientObject.activeChatId);
    };
});

document.getElementById("signout-button").addEventListener("click", () => {
    sessionStorage.clear();
    socket.close();
    clientObject.chatHistory.clear();
    clientObject.keys.clear();
    window.open("/login-screen.html", "_self");

});


// socket listeners

socket.addEventListener("open", async () => {
    // fetching params
    clientObject.socketRequest({
        code: 110,
        senderId: clientObject.getId()
    });

    await clientObject.initialiseChatList();
});

// any communications received by the client is caught here and dealt with
socket.addEventListener ("message", (event) => {
    console.log("received %s", event.data);
    
    const sentData = JSON.parse(event.data);
    var code = sentData.code;

    const resolve = clientObject.pendingRequests.get(code);
    if (resolve) {
        clientObject.pendingRequests.delete(code);
        resolve(sentData);
    }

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
        clientObject.receivedMessage(sentData.senderId, sentData.message, sentData.iv);
    };

    if (code === 114) {
        clientObject.receiveFriendReq(sentData.username, sentData.senderId);
    };
    
    if (code === 116) {
        clientObject.recentChats = sentData.recentChats;
    };

    // prob not secure but ok
    if (code === 117) {
        clientObject.dates = sentData.dates;
        clientObject.systemKey = sentData.systemKey;
    };

    if (code === 119) {
        clientObject.encryptedKey = sentData.encryptedKey;
    };

    if (code === 120) {
        var error = document.getElementById("invalid-id");
        error.textContent = sentData.error;
        if (error.classList.contains("hidden")) {
            error.classList.remove("hidden");
        };  
    };

    if (code === 122) {
        clientObject.recentMessages = sentData.messages;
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

        // DH attributes
        this.fetchedKey;
        this.username = sessionStorage.getItem("username")
        this.p;
        this.b;

        // Eventloop attributes
        this.previousTimestamp = Date.now();
        
        // General

        this.activeChatId;
        this.pendingRequests = new Map();

        // this will have queues in it !!
        this.newChatQueues = new Map();
        this.keys = new Map();
        this.chatHistoryQueues = new Map()
    };
    
    getId() {
        return this.#id;
    };

    setId(pId) {
        this.#id = pId; 
    };

    socketCall(data) {
        socket.send(JSON.stringify(data));
    };

    socketRequest(data) {
        return new Promise ( (resolve) => {
            this.pendingRequests.set(data.code, resolve);
            this.socketCall(data);
        });
    } 

    async keyGeneration(friendId) {
        // SESSION KEY GENERATION
        // automatic when friend req has been accepted

        friendId = Number(friendId);

        let isValid = false;
        let power = 0;
        // bound it from 2 to p - 2 ???
            while (!isValid) {
                power = BigInt("0x" + crypto.getRandomValues(new Uint8Array(16)).toString("hex"));
                if ((power < this.p - 1) && (power > 1)) {
                    isValid = true;
                };
            };

        let publicKey = this.modPow(this.b, power, this.p);
        
        // send public key
        await this.socketRequest({
            code: 112,
            senderId: this.getId(),
            recipientId: friendId,
            key: publicKey.toString()
        });

        let privateKey = this.modPow(BigInt(this.fetchedKey), power, this.p);
            
        let [sessionKey] = await crypto.subtle.digest(SHA-256, (new TextEncoder().encode(privateKey)));


        if (this.getId() > friendId) {
            var storageKey = this.getStorageKey(friendId);

            var encryptedKey = this.encrypt(sessionKey, storageKey, "albatross123");
            
            this.keys.set(friendId, sessionKey);
            
            await this.socketRequest({
                code: 118,
                senderId: this.getId(),
                recipientId: friendId,
                key: encryptedKey
            });

            privateKey = "";
            this.fetchedKey = "";
        };
    };







    /// FINISH ERROR CHECKING

    /// FIGURE OUT STORAGE KEY ARRAYBUFFER LOGISTICS !!!!!!







    async getStorageKey(friendId) {
        await this.socketRequest({
                code: 117,
                senderId: this.getId(),
                recipientId: friendId,
        });
        
        friendId = Number(friendId);
        var storageHash = createHash("sha3-256");
        var hashId;
        var hashDate;

        if (this.getId() < friendId) {
            hashId = this.getId();
            hashDate = this.dates.find(date => date.user_id === friendId).registered_at;
        } else {
            hashId = friendId;
            hashDate = this.dates.find(date => date.user_id === this.getId()).registered_at;
        };

        var storageKey = storageHash.update(`${clientObject.systemKey}|${hashId}|${hashDate}`).digest("hex");
        clientObject.systemKey = 0;

        return storageKey;
    };
    
    async encrypt(message, pSessionKey, iv) {
        let key = await crypto.subtle.importKey("raw", pSessionKey, {name: "AES-GCM"}, false, ["encrypt"]);

        let data = new TextEncoder().encode(message)
        const [cipher] = await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, data);
        let encryptedMessage = new Uint8Array(cipher);

        return btoa((new TextDecoder("utf8")).decode(encryptedMessage));
    }

    async decrypt(encryptedMessage, pSessionKey, iv) {
        let key = await crypto.subtle.importKey("raw", pSessionKey, {name: "AES-GCM"}, false, ["decrypt"]);

        let cipher = Uint8Array.from(atob(encryptedMessage), character => character.charCodeAt(0));
        let data = new TextEncoder().encode(cipher);
        const [plain] = await crypto.subtle.decrypt({name: "AES-GCM", iv}, key, data);
    
        return new TextDecoder("utf8").decode(plain);

    }

    async receivedMessage(friendId, encryptedMessage, iv) {
        
        var storageKey = await this.getStorageKey(friendId);

        await this.socketRequest({
                code: 119,
                senderId: this.getId(),
                recipientId: friendId,
        });

        var sessionKey = this.decrypt(this.encryptedKey, storageKey, "albatross123");
        this.encryptedKey = "";
        var message = this.decrypt(encryptedMessage, sessionKey, iv);
        
        
        // chat history
        if (this.chatHistory(friendId).loaded) {
            this.chatHistory(friendId).messages.enqueue({message, fromMe: false});
        };

        if (friendId === this.activeChatId) {
            this.addReceivedMessageElement(message);
        } else {
            this.chatHistory(friendId).unread ++;
        };
    };

    chatHistory(friendId) {
        if (!this.chatHistoryQueues.has(friendId)) {
            this.chatHistoryQueues.set(friendId, {loaded: false, messages: new Queue(100), unread: 0});
        };
        return this.chatHistoryQueues.get(friendId);
    };

    async loadHistory(friendId) {
        const history = this.chatHistory(friendId);
        if (history.loaded) {return};
    
        await this.socketRequest({
                    code: 119,
                    senderId: this.getId(),
                    recipientId: friendId,
        });

        if (!this.fetchedKey) {return};

        await this.socketRequest({
            code: 122,
            senderId: this.getId(),
            recipientId: friendId,
        });

        var recentMessages = this.recentMessages;
        this.recentMessages = null;

        for (let message of recentMessages.messages) {
            const fromMe = (message.userId === this.getId());
            let text = await this.decrypt(message.message_content, sessionKey, message.iv);
            history.message.enqueue({text, fromMe});
        };

        history.loaded = true;
    };

    addReceivedMessageElement(message) {
        const messageThread = document.getElementById("thread")
        const messageTemp = document.getElementById("message-received-template");
        const messageElement = messageTemp.content.importNode(true);
        
        messageElement.classList.add("received");
        messageElement.getElementById("message-contents").textContent = message;
        messageThread.appendChild(messageElement);
    };

    addSentMessageElement(message) {
        const messageThread = document.getElementById("thread")
        const messageTemp = document.getElementById("message-sent-template");
        const messageElement = messageTemp.content.importNode(true);
            
        messageElement.classList.add("sent");
        messageElement.getElementById("message-contents").textContent = message;
        messageThread.appendChild(messageElement);
    };

    async sendMessage(friendId, message) {        
        
        if (message === "") {return;};
        
        await this.socketRequest({
                code: 119,
                senderId: this.getId(),
                recipientId: friendId,
        });

        if (!this.encryptedKey) {
            document.getElementById("message-input").placeholder = "Setting up secure chat. Try again later!";
            return;
        };

        this.addSentMessageElement(message);

        this.chatHistory(friendId).messages.enqueue({message, fromMe: true});

        // CHECK HOW TO RECOVER SENT MESSAGES !!!
        // Scroll to latest message

        

        document.getElementById("message-input").placeholder = "Type a message...";

        var storageKey = this.getStorageKey(friendId);
        // we need the initial key !
        var sessionKey = this.decrypt(this.encryptedKey, storageKey, "albatross123");
        this.encryptedKey = "";
        // FIND OUT HOW TO GET THIS TO WORK BETTER !!!
        var iv = crypto.getRandomValues(new Uint8Array(16));
        
        const encryptedMessage = encrypt(message, sessionKey, iv);
        
        await this.socketRequest({
            code: 113,
            senderId: this.getId(),
            recipientId: friendId,
            message: encryptedMessage,
            iv: iv
        });
    };

    modPow(base, exponent, p) {
        
        exponent = exponent.toString(2);
        let length = exponent.length - 1;   
        let value = 1n;
        for (let b = 0; b <= length; b++) {
            let bit = exponent[b];
            if (bit === "0") {
                value = (value ** 2n) % p;
            } else {
                value = (((value ** 2n) % p) * base) % p;
            };
        };

        return value;
    };

    async sendFriendReq(username = null, friendId = null) {
        // general friend req - this is also used to accept reqs too!

        var error = document.getElementById("invalid-id");
        if (!(error.classList.contains("hidden"))) {
            error.classList.add("hidden");
        };

        if (friendId) {
            await this.socketRequest({
                code: 114,
                senderId: this.getId(),
                recipientId: friendId,
            });
        } else {
            await this.socketRequest({
                code: 114,
                senderId: this.getId(),
                username: username,
            });
        };
    };

    receiveFriendReq(friendName, friendId) {
        const requestTemp = document.getElementById("template-req");
        const requestElement = requestTemp.content.importNode(true);

        requestElement.getElementById("username").textContent = `Add ${friendName}?`
        requestElement.getElementsByClassName(".req-box")[0].dataset.id = toString(friendId);

        requestElement.getElementById("accept-button").addEventListener("click", (event) => {
            event.currenttarget.parentElement.remove();
            this.sendFriendReq(event.currentTarget.parentElement.id);
        });

        requestElement.getElementById("reject-button").addEventListener("click", (event) => {
            event.currentTarget.parentElement.remove();

        });

        document.getElementById("req-list").appendChild(requestElement);
    };

  
    async unfriend(friendId) {

        // unfriending somebody will:
        // 

        var chatBox = document.querySelector(`[data-id="${friendId}"]`);
        chatBox.classList.toggle("active");
        
        if(chatBox.nextSibling) {
            chatBox.nextSibling.classList.toggle("active");
        } else if (chatBox.previousSibling) {
            chatBox.previousSibling.classList.toggle("active");
        };

        chatBox.innerHTML = " ";
        chatBox.remove();

        await this.socketRequest({
            code: 121,
            senderId: this.getId(),
            friendId: friendId
        });
    };

    // might need to have another think about the logic here ...
    async initialiseChatList() {
        await this.socketRequest({
            code: 116,
            senderId: this.getId()
        });

        // insertbefore for changing position in list

        // first time loading up the site, just go add everyone there
        let chatUser = document.getElementById("template-chat");
        let chatContainer = document.getElementById("chat-list");
        let messagePreviewSender;

        for (const chat of this.recentChats) {
            var cloneChat = chatUser.content.importNode(true);
            cloneChat.getElementsByClassName("username")[0].textContent = chat.username;
            cloneChat.dataset.id = toString(chat.userId);

            // how many new messages !!

            // we're gonna have to figure out how to get messages if they close the app
            // check for no new messages
            if (!(this.newChatQueues.has(chat.userId))) {
                messagePreviewSender = "No new messages."
            } else {
                messagePreviewSender = `+${this.newChatQueues.get(chat.userId).length} new messages.`;
            };

            cloneChat.getElementsByClassName("message-preview")[0].textContent = messagePreviewSender;

            // whenever you click a chat
            cloneChat.addEventListener("click", () => {
                for (const otherChats of document.querySelectorAll(".chat-box")) {
                    otherChats.classList.remove("active");                
                };

                cloneChat.classList.add("active");
                this.activeChatId = chat.userId;
                document.getElementById("header-content").textContent = chat.username;
                if (!this.chatHistoryQueues.has(friendId)) {
                    this.loadHistory(this.activeChatId);
                };

                document.getElementById(thread).replaceChildren();

                /// load chat history
                for (let message of this.chatHistory(friendId).messages) {
                    if (message.fromMe) {
                        this.addSentMessageElement(message.message);
                    } else {
                        this.addReceivedMessageElement(message.message);
                    };
                };

                var chat = this.newChatQueues.get(chat.userId)

                // get received messages not uploaded to the chat.
                if (chat && chat.length > 0) {
                    while (chatlength > 0) {
                        let message = chat.dequeue();
                        if (message[1] == 0) {
                            clientObject.addSentMessageElement(message[0]);
                        } else {
                            clientObject.addReceivedMessageElement(message[0]);
                        };
                    };
                };
            });
            
            chatContainer.appendChild(cloneChat);
        };

        chatContainer.firstChild().classList.add("active");
    };
};

const clientObject = new Client(sessionStorage.getItem("id"));
