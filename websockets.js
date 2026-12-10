// Websocket Servers
// --------------------

// Imports
import {WebSocketServer} from "ws";
import {ClientQuery} from "./db.cjs";
import crypto from "crypto-js";
import {writeFile} from "fs";

// Environmental Variables
const dhPrime = BigInt(process.env.PRIME);
const dhBase = BigInt(process.env.BASE);

// Initialises a key for global use in encrypting keys for storage on the backend.
// This is to try and uphold E2EE (End to End Encryption).
writeFile(".env", `SYSTEM_KEY=${crypto.lib.WordArray(16)}`);


// TEMPWS: used for logging in and authenticating.
const tempws = new WebSocketServer({port:80});

tempws.on('connection', function connection(ws) {

    ws.on("message", function message(data) {
        console.log('received %s', data);
        const sentData = JSON.parse(data);

        // CODE 0 => User Login
        if (sentData.code === 0) {
            var passwordDigest = crypto.createHash("sha-256").update(sentData.password).digest("hex");
            var userInformation = queries.get(-1).checkIfValidUser(sentData.username, passwordDigest);
           
            // Checks whether user is valid: Only returns the error label if not (length = 1).
            if (userInformation.length === 2) {
                ws.send(JSON.stringify({
                    code: 0,
                    id: userInformation[1],
                    username: sentData.username
                }));

            } else {
                // error has occurred !!!!
                ws.send(JSON.stringify({
                    code: 0,
                    error: userInformation[0]
                }));

            };
        };
        
        // CODE 2 => User Sign Up
        if (sentData.code === 1) {
            // Hashes the password.
            var passwordDigest = crypto.createHash("sha-256").update(sentData.password).digest("hex");
            
            var id = queries.get(-1).createUser(sentData.username, sentData.passwordDigest);
            
            // Checks to see whether the Username is taken (if so, ID is the error label).
            if (typeof id !== "number") {
                ws.send(JSON.stringify({
                    code: 1,
                    error: id,
                }));

            } else {
                ws.send(JSON.stringify({
                    code: 1,
                    id: id,
                }));
            };
        };
    });
});

tempws.on();

// WSS: used for all authenticated user communications.
const wss = new WebSocketServer({port:8080});

// Client Maps
const clients = new Map();
const queries = new Map();

// -1 is the default, "ghost" user id - used for database access.
queries.set(-1, new ClientQuery(id));

wss.on('connection', function connection(ws) {
    
    ws.on('message', function message(data) {
        console.log('received %s', data);
    
        const sentData = JSON.parse(data);
        var code = sentData.code;
        let senderId = sentData.senderId;

        // CODE 110 => Connection Open
        if (code === 110) {
            // Upon connecting for the first time, add objects to the maps.
            clients.set(this.senderId, ws);
            queries.set(senderId, new ClientQuery(senderId));
            
            // Get Diffie Hellman parameters.
            sentData.prime = dhPrime;
            sentData.base = dhBase;

            clients.get(senderId).send(JSON.stringify(sentData));
        };

        // CODE 111 => DH Start
        if (code === 111) {
            let recipientId = sentData.recipientId;
            clients.get(recipientId).send(JSON.stringify(sentData));
    
        };

        // CODE 112 => DH Keys
        if (code === 112) {
            let recipientId = sentData.recipientId;
            clients.get(recipientId).send(JSON.stringify(sentData));
        };

        // CODE 113 => HANDLE NEW MESSAGE
        if (code === 113) {
            let message = sentData.message;
            let recipientId = sentData.recipientId;
            
            clients.get(recipientId).send(JSON.stringify(sentData));
            queries.get(senderId).updateMessages(senderId, recipientId, message, sentData.iv)
        };

        // CODE 114 => Add Friend Request
        if (code === 114) {
            var recipientId;

            if (!sentData.recipientId) {
                recipientId = queries.get(senderId).getFriendId(sentData.username);
                if (!recipientId) {
                    clients.get(senderId).send(JSON.stringify({
                        code: 115,
                        error: "Invalid ID."
                    }));
                };

            } else {
                recipientId = sentData.recipientId;
            };

            let newFriend = queries.get(senderId).addFriendRequest(recipientId);
            
            if (newFriend === "Request already sent.") {
                clients.get(senderId).send(JSON.stringify({
                    code: 120,
                    idExists: false,
                    error: newFriend
                }));
            }

            // Checks if friend request is mutual.
            if (newFriend) {
                // Start DH on user's device.
                clients.get(senderId).send(JSON.stringify({
                    code: 111,
                    friendId: recipientId,
                    reqReceived: true
                }));
                
                // Start DH on recipient's device.
                clients.get(recipientId).send(JSON.stringify({
                    code: 111,
                    friendId: senderId
                }));
            } else {
                clients.get(recipientId).send(JSON.stringify({sentData}));
            }
        };

        // CODE 115 => Delete Friend Request
        if (code === 115) {
            queries.get(this.senderId).removeFriendRequest(recipientId);
        }

        
        // CODE 116 => Edit Chat List
        if (code === 116) {
            var chats = queries.get(senderId).getRecentChatUser(senderId);
            var recentUsernames = queries.get(senderId).getUserNames(chats.map(x => x.user_id));
            var recentMessages = [];
            var sessionKeys = []

            // Gets the most recent messages for the respective chats, who sent them, and their IVs.
            for (i in chats) {
                recentMessages.push(queries.get(senderId).getLastMessageAndSender(senderId, chats[i].user_id));
                sessionKeys.push(process.env[`SESSION_KEY_${queries.get(senderId).getThread(senderId, recentMessages[i].getUserNames)}`])
            }
            
            // EDIT THIS !!!!
            clients.get(senderId).send(JSON.stringify({
                code: 116,
                recentUsers: recentUsernames,
                recentMessages: recentMessages,
                sessionKey: sessionKeys
            }));
        };

        // CODE 117 => Get Session Key Decryption Info
        if (code === 117) {
            var dates = clients.get(this.senderId).getRegisteredDates(sentData.recipientId);
            dates = [dates[0].registered_at, dates[1].registered_at];
            
            clients.get(senderId).send(JSON.stringify({
                code: 117,
                dates: dates,
                systemKey: process.env.SYSTEM_KEY
            }));
        };

        // CODE 118 => Store Session Key
        if (code === 118) {
            // Keys are encrypted, preserving E2EE
            writeFile(".env", `SESSION_KEY_${queries.get(senderId).getThread(senderId, sentData.recipientId)[0].thread_id}: ${sentData.key}`);
            clients.get(sentData.recipientId).send(JSON.stringify({sentData}));
        };

        // CODE 119 => Get Session Key
        if (code === 119) {
            var key = process.env[`SESSION_KEY_${queries.get(senderId).getThread(senderId, sentData.recipientId)}`];
            clients.get(senderId).send(JSON.stringify({
                code: 119,
                encryptedKey: key
            }));
        };

        // CODE 120 => Get FriendID
        // if (code === 120) {
        //     var userId = queries.get(senderId).getFriendId(sentData.username);
        //     if (!userId) {
        //         clients.get(senderId).send(JSON.stringify({
        //             code: 120,
        //             idExists: false,
        //         }));
        //     } else {
        //         clients.get(senderId).send(JSON.stringify({
        //             code: 120,
        //             idExists: true,
        //             id: userId[0].userId
        //         }))
        //     }
        // }

        // CODE 121 => Remove Friend
        if (code === 121) {
            queries.get(senderId).removeFriend(sentData.friendId);
        }

    });
});



class BaseServer {
    constructor(port) {
        this.wss = new WebSocketServer(port);
        this.wss.on("connection", ws => this.connection(ws));
    };

    connection(ws) {
        this.wss.on("message", async data => {
            console.log('received %s', data);
            const sentData = JSON.parse(data);
            this.handleData(ws,sentData);
        });
    };
    handleData(ws, sentData){};

    socketCall(ws, data) {
        ws.send(JSON.stringify(data));
    };


}

class TempServer extends BaseServer {
    constructor(port) {
        super(port);
        this.guestId = -1;
        this.tempQuery = ClientQuery(-1);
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

    userLogin(ws, sentData) {
        var passwordDigest = crypto.createHash("sha-256").update(sentData.password).digest("hex");
        var userInformation = queries.get(-1).checkIfValidUser(sentData.username, passwordDigest);
           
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
        var passwordDigest = crypto.createHash("sha-256").update(sentData.password).digest("hex"); 
        var id = this.tempQuery.createUser(sentData.username, passwordDigest);
        
        // Checks to see whether the Username is taken (if so, ID is the error label).
        if (typeof id !== "number") {
            this.socketCall({
                code: 1,
                error: id,
            });

        } else {
            this.socketCall({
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

    handleData(ws, sentData) {
        switch(sentData.code) {
            case 110:
                this.connectionOpen(ws, sentData);
                break;
            case 111:
                this.dhStart(ws, sentData);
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
                this.checkFriendRequests(ws, sentData);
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
            case 120:
                this.getFriendId(ws, sentData);
                break;
            case 121:
                this.removeFriend(ws, sentData);
            };    
    };

    connectionOpen(ws, sentData) {
        clients.set(this.senderId, ws);
        queries.set(senderId, new ClientQuery(senderId));
        
        // Get Diffie Hellman parameters.
        sentData.prime = this.dhPrime;
        sentData.base = this.dhBase;

        this.socketCall(sentData);
    };

    dhStart(ws, sentData) {
        let recipientId = sentData.recipientId;
        clients.get(recipientId).send(JSON.stringify(sentData));
    };

    dhSwitchKeys(ws, sentData) {
        let message = sentData.message;
        let recipientId = sentData.recipientId;
        
        clients.get(recipientId).send(JSON.stringify(sentData));
        queries.get(senderId).updateMessages(senderId, recipientId, message, sentData.iv);
    };

    handleFriendRequest(ws, sentData) {
        let recipientId = sentData.recipientId;
        let newFriend = queries.get(senderId).addFriendRequest(recipientId);
        
        // Checks if friend request is mutual.
        if (newFriend) {
            // Start DH on user's device.
            clients.get(senderId).send(JSON.stringify({
                code: 111,
                friendId: recipientId,
                reqReceived: true
            }));
            
            // Start DH on recipient's device.
            clients.get(recipientId).send(JSON.stringify({
                code: 111,
                friendId: senderId
            }));
        } else {
            clients.get(recipientId).send(JSON.stringify({sentData}));
            }
    }



// FINISH CONVERTING TO A CLASS !!!!






};


wss.on();
