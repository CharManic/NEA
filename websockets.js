// Websocket Servers
// --------------------

// Imports
import {WebSocketServer} from "ws";
import {ClientQuery} from "./db.cjs";
import {createHash, randomBytes} from "node:crypto";
import {appendFileSync} from "node:fs";
import "dotenv/config";

// Environmental Variables
const dhPrime = BigInt(process.env.PRIME);
const dhBase = BigInt(process.env.BASE);

// Initialises a key for global use in encrypting keys for storage on the backend.
// This is to try and uphold E2EE (End to End Encryption).
// ONLY NEEDS TO BE WRITTEN ONCE !!

if (!process.env.SYSTEM_KEY) {
    appendFileSync(".env", `SYSTEM_KEY=${randomBytes(32).toString("hex")}`);
};

// TEMPWS: used for logging in and authenticating.
const tempws = new TempServer(80);


// WSS: used for all authenticated user communications.
const wss = new MainServer(8080);


class BaseServer {
    constructor(port) {
        this.wss = new WebSocketServer({port});
        this.wss.on("connection", ws => this.connection(ws));
    };

    connection(ws) {
        ws.on("message", async data => {
            console.log('received %s', data);
            const sentData = JSON.parse(data);
            this.handleData(ws, sentData);
        });
        ws.on("close", ws => this.onClose());
    };
    
    handleData(ws, sentData) {};
    onClose(ws) {};

    socketCall(ws, data) {
        ws.send(JSON.stringify(data));
    };


}

class TempServer extends BaseServer {
    constructor(port) {
        super(port);
        this.guestId = -1;
        this.tempQuery = new ClientQuery(-1);
    };

    handleData(ws, sentData) {
        switch(sentData.code) {
            case 0:
                this.userLogin(ws, sentData);
                break;
            case 1:
                this,userSignUp(ws, sentData);
            };
    };

    async userLogin(ws, sentData) {
        var passwordDigest = createHash("sha256").update(sentData.password).digest("hex");
        var userInformation = await this.tempQuery.checkIfValidUser(sentData.username, passwordDigest);
           
        // Checks whether user is valid: Only returns the error label if not (length = 1).
        if (userInformation.length === 2) {
            this.socketCall({
                code: 0,
                id: userInformation[1],
                username: sentData.username
            });

        } else {
            // error has occurred !!!!
            this.socketCall({
                code: 0,
                error: userInformation[0]
            });
        };
    };

    userSignUp(ws, sentData) {
        var passwordDigest = createHash("sha256").update(sentData.password).digest("hex"); 
        var id = this.tempQuery.createUser(sentData.username, passwordDigest);
        
        // Checks to see whether the Username is taken (if so, ID is the error label).
        if (typeof id !== "number") {
            this.socketCall(ws, {
                code: 1,   
                error: id,
            });

        } else {
            this.socketCall(ws, {
                code: 1,
                id: id,
            });
        };
    }
};

class MainServer extends BaseServer {
    constructor(port) {
        super(port);
        this.dhPrime = BigInt(process.env.PRIME);
        this.dhBase = BigInt(process.env.BASE);
        this.clients = new Map();
        this.queries = new Map();
    };

    sendUser(userId, data) {
        const socket = clients.get(userId);
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(data));
            return true;
        } else {
            return false;
        };
    };

    onClose(ws) {
        if (ws.userId && this.clients.get(ws.userId) === ws) {
            this.clients.delete(ws.userId);
            this.queries.delete(ws.userId);
        };
    };

    handleData(ws, sentData) {   
            if ((ws.userId && ws.userId !== sentData.senderId) && sentData.senderId !== -1) {
                throw new Error ("Not authorised");
            };

        switch(sentData.code) {
            case 110:
                this.connectionOpen(ws, sentData);
                break;
            case 112:
                this.dhSwitchKeys(ws, sentData);
                break;
            case 113:
                this.newMessage(ws, sentData);
                break;
            case 114:
                this.handleFriendRequest(ws, sentData);
                break;
            case 115:
                this.deleteFriendRequest(ws, sentData);
                break;
            case 116:
                this.editChatList(ws, sentData)
                break;
            case 117:
                this.getDecryptionInfo(ws, sentData);
                break;
            case 118:
                this.storeSessionKey(ws, sentData);
                break;
            case 119:
                this.getSessionKey(ws, sentData);
                break;
            case 121:
                this.removeFriend(ws, sentData);    
                break;
            case 122:
                this.recentMessages(ws, sentData);
        };
    };

    async connectionOpen(ws, sentData) {
        // Upon connecting for the first time, add objects to the maps.
        ws.userId = sentData.senderId;
        clients.set(ws.userId, ws);
        queries.set(ws.userId, new ClientQuery(senderId));

        // Get Diffie Hellman parameters.
        sentData.prime = this.dhPrime.toString();
        sentData.base = this.dhBase.toString();

        // check for any missing session keys ! 

        for (const friend of (await this.queries.get(ws.userId).checkMissingKeys(ws.userId))) {
                if (this.clients.has(friend.user_id)) {
                    
                    // Start DH on user's device.
                    this.sendUser(ws.userId, {
                        code: 111,
                        recipientId: friend.user_id,
                        reqReceived: true
                    });
                    
                    // Start DH on recipient's device.
                    this.sendUser(friend.user_id, {
                        code: 111,
                        recipientId: ws.userId
                    });
                };
            };

        this.sendUser(ws.userId, sentData);
    };

    dhSwitchKeys(ws, sentData) {
        let recipientId = sentData.recipientId;
        this.sendUser(recipientId, sentData);
    };

    async newMessage(ws, sentData) {
        let message = sentData.message;
        let recipientId = sentData.recipientId;
        
        this.sendUser(recipientId, sentData);
        await this.queries.get(ws.userId).updateMessages(ws.userId, recipientId, message, sentData.iv);
    };

    async handleFriendRequest(ws, sentData) {
        let recipientId;

        if (!sentData.recipientId) {
            recipientId = (await this.queries.get(ws.userId).getFriendId(sentData.username))[0]?.user_id;
            if (!recipientId) {
                this.sendUser(ws.userId, {
                    code: 120,
                    error: "Invalid ID."
                });
            };
        } else {
            recipientId = sentData.recipientId;
        };

        let newFriend = await this.queries.get(ws.userId).addFriendRequest(recipientId);
        
        if (newFriend === "Request already sent.") {
            this.sendUser(ws.userId, {
                code: 120,
                idExists: false,
                error: newFriend
            });
            return;
        };

    // Checks if friend request is mutual.
        if (newFriend) {
            if (this.clients.has(recipientId)) {
                
                // Start DH on user's device.
                this.sendUser(ws.userId, {
                    code: 111,
                    recipientId: recipientId,
                    reqReceived: true
                });
                
                // Start DH on recipient's device.
                this.sendUser(recipientId, {
                    code: 111,
                    recipientId: ws.userId
                });
            };
        } else {
            sentData.username = await this.queries.get(ws.userId).getUserNames(ws.userId);
            this.sendUser(recipientId, sentData);
        };
    };

    async deleteFriendRequest(ws, sentData) {
        await this.queries.get(ws.userId).removeFriendRequest(sentData.recipientId);
    };

    async editChatList(ws, sentData) {
        var [chats] = await this.queries.get(ws.userId).getRecentChatUser(ws.userId);
        var recentMessages = [];

        // Gets the most recent messages for the respective chats, who sent them, and their IVs.

        for (const i of chats) {
            let [username] = await this.queries.get(ws.userId).getUserNames(i.user_id);
            let [lastUser] = await this.queries.get(ws.userId).getLastMessageAndSender(ws.userId, i.user_id);
            recentMessages.push({
                userId: i.user_id,
                username: username[0].username,
                lastMessage: lastUser.message_content,
                lastSenderId: lastUser.user_id,
                iv: lastUser.iv
            });
        };
        
        this.sendUser(ws.userId, {
            code: 116,
            recentMessages
        });
    };

    async getDecryptionInfo(ws, sentData) {
        var dates = await this.queries.get(ws.userId).getRegisteredDates(sentData.recipientId);
        dates = [dates[0].registered_at, dates[1].registered_at];
        
        this.sendUser(ws.userId, {
            code: 117,
            dates: dates,
            systemKey: process.env.SYSTEM_KEY
        });
    };

    async storeSessionKey(ws, sentData) {
        await this.queries.get(ws.userId).addSessionKey(sentData.key, ws.userId, sentData.recipientId);
        this.sendUser(sentData,JSON.stringify(sentData));
    };

    async getSessionKey(ws, sentData) {
        var key =  queries.get(ws.userId).getSessionKey(queries.get(ws.userId, sentData.recipientId));
        this.sendUser(ws.userId, {
            code: 119,
            encryptedKey: key
        });
    };

    async removeFriend(ws, sentData) {
        await this.queries.get(ws.userId).removeFriend(sentData.friendId);
        await this.queries.get(ws.userId).removeThread(ws.userId, sentData.friendId)
    };

    async recentMessages(ws,sentData) {
        var messages = await queries.get(ws.userId).getRecentMessages(ws.userId, sentData.recipientId);             
        this.sendUser(ws.userId, {
            code: 119,
            messages: messages
        });
    };
};

