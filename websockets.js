// websockets.js
// Script used for client communication with the database and other clients.


// Imports
// --------------------

import {WebSocketServer, WebSocket} from "ws";
import {ClientQuery} from "./db.cjs";
import {createHash} from "node:crypto";
import "dotenv/config";


// Base Server Abstract Class
// --------------------

class BaseServer {
    constructor(port) {
        // Sets up general Socket connection - server is determined upon subclass instantiation.
        
        this.wss = new WebSocketServer({port});
        this.wss.on("connection", ws => this.connection(ws));
    };

    connection(ws) {
        ws.on("message", async data => {
            // Logs the message for debugging purposes.
            console.log('received %s', data);

            // Stores and parses the received JSON data, before passing it to the handleData method.
            const sentData = JSON.parse(data);
            this.handleData(ws, sentData);
        });
        
        //
        ws.on("close", ws => this.onClose(ws));
    };
    
    // Virtual Methods - later defined by subclasses.
    handleData(ws, sentData) {};
    onClose(ws) {};

    // Echoes data back to the client by default.
    socketCall(ws, data) {
        ws.send(JSON.stringify(data));
    };
};


// Temp Server Subclass
// (Used for logging in and creating a new account.)
// --------------------

class TempServer extends BaseServer {
    
    // TempServer inherits from BaseServer.
    constructor(port) {
        super(port);

        // Guests share one instance of the TempServer class, so it only needs one ID.
        // This is because users do not need a way of communicating if not signed in.
        this.guestId = -1;
        this.tempQuery = new ClientQuery(-1);
    };

    // Overrides the virtual method defined in BaseServer.
    handleData(ws, sentData) {
        switch(sentData.code) {

            // Code 0 => User Logs In
            case 0:
                this.userLogin(ws, sentData);
                break;
            
            // Code 1 => User Creates Account
            case 1:
                this.userSignUp(ws, sentData);
        };
    };

    async userLogin(ws, sentData) {
        /**
         * Logs the user into an account.
         */

        // Hashes the password.
        var passwordDigest = createHash("sha256").update(sentData.password).digest("hex");
        
        // Checks for matching username and password.
        var userInformation = await this.tempQuery.checkIfValidUser(sentData.username, passwordDigest);
           
        // Checks whether user is valid (length of userInformation is 2).
        if (userInformation.length === 2) {
            
            // Valid Credentials: reply is sent back to the client with ID and username.
            this.socketCall(ws, {
                code: 0,
                id: userInformation[1],
                username: sentData.username,
                password: sentData.password
            });

        } else {
            // Invalid Credentials: an error is sent back to the client.
            this.socketCall(ws, {
                code: 0,
                error: userInformation[0]
            });
        };
    };

    async userSignUp(ws, sentData) {
        /**
         * Signs the user up for a new account.
         */

        // Hashes the password.
        var passwordDigest = createHash("sha256").update(sentData.password).digest("hex"); 
        
        // Tries to create a new record for the user in the Users table.
        var id = await this.tempQuery.createUser(sentData.username, passwordDigest);
        
        // Checks to see whether creating a user has failed (if so, ID is the error label => not a number).
        if (typeof id !== "number") {
            // Taken username: an error is sent back to the client.
            this.socketCall(ws, {
                code: 1,   
                error: id,
            });

        } else {
            // User Created: reply is sent back to the client with ID and username.
            this.socketCall(ws, {
                code: 1,
                id: id,
                username: sentData.username,
                password: sentData.password
            });
        };
    };
};


// Main Server Subclass
// (Used for all authenticated user communications).
// --------------------

class MainServer extends BaseServer {

    // MainServer inherits from BaseServer.
    constructor(port) {
        super(port);

        // Diffie-Hellman Parameters
        this.dhPrime = BigInt(process.env.PRIME);
        this.dhBase = BigInt(process.env.BASE);

        // Object Maps: each user has a Socket and a ClientQuery object.
        this.clients = new Map();
        this.queries = new Map();
    };

    // Overrides the virtual methods defined in BaseServer.

    socketCall(ws, userId, data) {

        // Checks to see if Socket exists and is ready: the user is online.
        if (this.clients.get(String(userId)) && this.clients.get(String(userId)).readyState === WebSocket.OPEN) {
            this.clients.get(String(userId)).send(JSON.stringify(data));
            return true;
        } else {
            return false;
        };
    };

    onClose(ws) {

        // If userID exists and the socket is within Clients, delete them from Clients and Queries.
        if (ws.userId && this.clients.get(ws.userId) === ws) {
            this.clients.delete(ws.userId);
            this.queries.delete(ws.userId);
        };
    };

    handleData(ws, sentData) {   
    
        // Checks to see if the user ID as defined on the WS connection matches that in the received data.
        if ((ws.userId && ws.userId !== sentData.senderId)) {
            throw new Error ("Not authorised");
        };

        // Code Switch Clause.
        switch(sentData.code) {

            // Code 0 => Open Connection
            case 0:
                this.connectionOpen(ws, sentData);
                break;

            // Code 1 => Fetch Public Key    
            case 1:
                this.dhFetchKey(ws, sentData);
                break;
            
            // Code 2 => Store Public Key
            case 2:
                this.storePublicKey(ws,sentData);
                break;
            
            // Code 3 => Send New Message
            case 3:
                this.newMessage(ws, sentData);
                break;

            // Code 4 => Get Recent Messages    
            case 4:
                this.getMessages(ws, sentData);
                break;

            // Code 5 => Handle Friend Request
            case 5:
                this.handleFriendRequest(ws, sentData);
                break;

            // Code 6 => Delete Friend Request
            case 6:
                this.deleteFriendRequest(ws, sentData);
                break;

            // Code 7 => Invalid ID for Friend Request

            // Code 8 => Remove Friend
            case 8:
                this.removeFriend(ws, sentData);    
                break;

            // Code 9 => Get Chat List
            case 9:
                this.getChatList(ws);
                break;
            
            case 11:
                this.checkIfSalt(ws);
                break;
            case 12:
                this.storeSalt(ws, sentData);
        };
    };

    async connectionOpen(ws, sentData) {
        /**
         * Gets Diffie-Hellman parameters and adds user to Client and Queries maps.
         */

        ws.userId = String(sentData.senderId);
        this.clients.set(ws.userId, ws);
        this.queries.set(ws.userId, new ClientQuery(ws.userId));

        sentData.prime = this.dhPrime.toString();
        sentData.base = this.dhBase.toString();

        sentData.hasKey = Boolean(await this.queries.get(ws.userId).getPublicKey(ws.userId));

        this.socketCall(ws, ws.userId, sentData);
    };

    async dhFetchKey(ws, sentData) {
        /**
         * Gets the public key of a user from the Users table.
         * Used for Diffie-Hellman.
         */

        sentData.publicKey = await this.queries.get(ws.userId).getPublicKey(sentData.recipientId);
        this.socketCall(ws, ws.userId, sentData);
    };

    async storePublicKey(ws, sentData) {
        /**
         * Stores the public key of a user on the Users table.
         * Used for Diffie-Hellman.
         */

        await this.queries.get(ws.userId).storePublicKey(sentData.key);
        this.socketCall(ws, ws.userId, {code: 2});
    };

    async newMessage(ws, sentData) {
        /**
         * Adds a new message into the Messages table.
         */
        let message = sentData.message;
        let recipientId = sentData.recipientId;
        
        this.socketCall(ws, recipientId, sentData);
        await this.queries.get(ws.userId).updateMessages(ws.userId, recipientId, message, sentData.iv);
    };

    async getMessages(ws,sentData) {
        /**
         * Gets the messages between two users
         */

        var messages = await this.queries.get(ws.userId).getMessages(ws.userId, sentData.recipientId);             
        
        this.socketCall(ws, ws.userId, {
            code: 4,
            messages: messages
        });
    };

    async handleFriendRequest(ws, sentData) {
        /**
         * Forwards any incoming friend request to the user's ClientQuery object.
         */

        if (sentData.fetchReqs) {
            const recipientIds = await this.queries.get(ws.userId).getReqIds();
            if (recipientIds.length === 0) {return} else {
                for (let req of recipientIds) {
                    this.socketCall(ws, ws.userId, {
                        code: 5,
                        senderUsername: req[0],
                        senderId: req[1]
                    });
                };
                return;
            };
        };

        console.log(sentData);
        let recipientId;

        // If the user has sent the friend request to a certain username (no recipient ID), try and match the given username
        if (!sentData.recipientId) {
            recipientId = (await this.queries.get(ws.userId).getFriendId(sentData.username));
            if (!recipientId) {
                
                // If no matching ID is found, send an error back to the client.
                this.socketCall(ws, ws.userId, {
                    code: 7,
                    error: "Invalid ID."
                });
                return;
            };
        } else {
            recipientId = sentData.recipientId;
        };

        let newFriend = await this.queries.get(ws.userId).addFriendRequest(recipientId);
        
        // If a request has already been sent, send that information back to the client.
        if (newFriend === "Request already sent.") {
            this.socketCall(ws, ws.userId, {
                code: 7,
                idExists: false,
                error: newFriend
            });
            return;
        };

        // If request is not mutual, send the username back to the recipient to receive the friend request.
        if (!newFriend) {
            this.socketCall(ws, recipientId, sentData);
        } else {
            let friendUsername = await this.queries.get(ws.userId).getUsername(recipientId);
            // If request is mutual, 
            this.socketCall(ws, ws.userId, {
                code: 10,
                username: friendUsername,
                userId: recipientId
            });
            this.socketCall(ws, recipientId, {
                code: 10,
                username: sentData.senderUsername,
                userId: ws.userId
            });
        }
    };

    async deleteFriendRequest(ws, sentData) {
        /**
         * If the client chooses to reject the friend request on the website, delete it from the database.
         */

        await this.queries.get(ws.userId).removeFriendRequest(sentData.recipientId);
    };

    async removeFriend(ws, sentData) {
        /**
         * Removes a friendship from the database.
         */

        console.log(sentData);
        console.log(sentData.friendId);
        await this.queries.get(ws.userId).removeFriend(sentData.friendId);
        await this.queries.get(ws.userId).removeThread(ws.userId, sentData.friendId);
        this.socketCall(ws, sentData.friendId, {
            code: 8,
            senderId: ws.userId,
            unfriended: true
        });
    };

    async getChatList(ws) {
        /**
         * Get the usernames and IDs of friends that the client has messaged (or vice versa).
         */

        const recentChats = await this.queries.get(ws.userId).getRecentChatUser(ws.userId);
        
        this.socketCall(ws, ws.userId, {
            code: 9,
            recentChats: recentChats
        });
    };

    async checkIfSalt(ws) {
        const salt = await this.queries.get(ws.userId).getSalt(ws.userId);
        if (!salt) {
            this.socketCall(ws, ws.userId, {
                code: 11,
                salt: false
            });
        } else {
            this.socketCall(ws, ws.userId, {
                code: 11,
                salt: salt
            });
        };
    };

    async storeSalt(ws, sentData) {
        await this.queries.get(ws.userId).storeSalt(ws.userId, sentData.salt);
        this.socketCall(ws, ws.userId, {code: 12});
    };
};


// TempServer Instantiation
const tempws = new TempServer(80);

// MainServer Instantiation
const wss = new MainServer(8080);