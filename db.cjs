// Database
// --------------------

// Imports
const mysql = require("mysql2");

// Database Connection
const connection = mysql.createConnection({
    "host": "localhost",
    "user": "root",
    "password": "albatross"

});

connection.connect(function(err) {
    if (err) throw err;
    console.log("Connected!");
});

// IDs
let userId = -1;
let messageId = 0;
let threadId = -1; 



class ClientQuery {
    /**
     * Allows for each client to query the database with parameterised queries.
     */

    #id;
    constructor(id) {
        this.#id = id;
    };

    getId() {
        return this.#id;
    };

    createUser(username, digest) {
        /**
         * Creates a new row in the Users table for a new user with inputted details.
         * Takes in the username and the password digest.
         */

        // Checks whether username has already been taken.
        var username = this.getUserNames(username)
        if (username) {
            return ("User already exists.")

        } else {
            // Adds a row to the table with several parameters.
            var query2 = `INSERT INTO users VALUES (?, ?, ?, ?)`;
            userId ++;
            connection.query(query2, [userId, username, digest, Date.now()]);
            
            return userId;
        };
    };

    checkIfValidUser(username, digest) {
        /**
         * Checks whether the given details correspond to an existing user.
         * If not, an error may arise depending on the issue.
         * Takes in the username and the password digest.
         */

        // Checks whether a user with the inputted username exists in the table.
        var query1 = `SELECT user_id, password FROM users WHERE username = ?`;
        var user = connection.query(query1, username);
    
        if (not(user)) {
            return(["User does not exist."]);
        };

        // Checks whether the given hashed password matches the one in the table
        var query2 = `SELECT user_id, username FROM users WHERE user_id = ?, password = ?`;
        var authenticatedUser = connection.query(query2, user.user_id, digest);
        
        if(not(authenticatedUser)) {
            return(["Incorrect password."]);
        };

        // Correct details - the user can login.
        return ([authenticatedUser[0].username, authenticatedUser[0].user_id]);


    };

    getFriendsList() {
        /**
         * Returns the user's first 10 friends by username.
         */

        var query = `SELECT username FROM users WHERE user_id IN
                    (SELECT friend_id FROM friends WHERE user_id = ? 
                    UNION SELECT user_id FROM friends WHERE friend_id = ?) 
                    ORDER BY username LIMIT 10`;
        
        connection.query(query, [this.getId()]);
    };

    getSentFriendRequests() {
        /**
         * Gets the five most recent users that the user has requested.
         */

        var query = `SELECT username FROM users WHERE user_id IN 
                     (SELECT friend_id FROM friend_requests WHERE user_id = ?) 
                     ORDER BY sent_at DESC LIMIT 5`;

        return connection.query(query, [this.getId()]);
    };

    getReceivedFriendRequests() {
        /**
         * Gets all friend requests the user has received.
         */

        var query = `SELECT username, sent_at FROM users WHERE user_id IN 
                     (SELECT user_id FROM friend_requests WHERE friend_id = ?) 
                     ORDER BY sent_at`;
        
        return connection.query(query, [this.getId()]);
    };

    addFriendRequest(friendId) {
        /**
         * Checks to see whether a friend request is mutual.
         * If not, the recipient receives a friend request.
         * If so, the recipient is added as a friend and a thread is made.
         * Takes in the ID of the added friend
         * Returns true or false depending on whether a friend is added.
         * Returning true starts the methods to generate the session key.
         */
        
        // Finds friend requests between two users.
        
        var query = `SELECT user_id FROM friend_requests WHERE friend_id = ?`;

        // request already sent!
        if(connection.query(query, [friendId])) {
            return "Request already sent.";
        };
        
        var query1 = `SELECT * FROM friend_requests WHERE (user_id = ? AND friend_id = ?)`;
        
        // Checks to see if request is mutual.
        if (connection.query(query1, [friendId, this.getId()])) {
            
            // Removes friend requests.
            var query2 = `DELETE FROM friend_requests WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`;
            connection.query(query2, [friendId, this.getId(), this.getId(), friendId]);

            // Creates a new row in the Friends table
            var query3 = `INSERT INTO friends VALUES(?, ?)`;
            connection.query(query3, [this.getId(), friendId].sort());

            // Creates a new thread.
            var query4 = `INSERT INTO threads VALUES(?, ?)`;
            connection.query(query4, [threadId, Date.now()]);

            var query5 = `INSERT INTO thread_members VALUES(?, ?), (?, ?)`;
            connection.query(query5, [threadId, this.getId(), threadId, friend_id]);

            this.createThread(this.getId(), friend_id)
            threadId ++;
            return true;

        } else {
            // Adds new request in the case where the recipient has not sent one back.
            var query7 = `INSERT INTO friend_requests VALUES(?, ?)`;
            connection.query(query7, [this.getId(), friend_id]);
            return false
        };
    };

    removeFriendRequest(friendId) {
    var query2 = `DELETE FROM friend_requests WHERE (user_id = ? AND friend_id = ?)`;
            connection.query(query2, [friendId, this.getId()]);
    };

    getThread(senderId, recipientId) {
        /**
         * Returns the thread ID of the thread between the user and a given recipient user.
         * Takes in the ID of the user and that of the recipient.
         */

        var query = `SELECT thread_id FROM thread_members WHERE user_id = ? 
                     INTERSECT
                     SELECT thread_id FROM thread_members WHERE user_id = ?`;
        
        return connection.query(query, [senderId, recipientId]); 
    };
    
    createThread(senderId, recipientId) {
        /**
         * Adds a row in the Thread table.
         * Takes in the ID of the user and that of the recipient.
         */

        var query1 = `INSERT INTO threads VALUES (?, ?)`;
        var query2 = `INSERT INTO thread_members VALUES (?,?), (?,?)`;
        
        connection.query(query1, [threadId, Date.now()]);
        connection.query(query2, [threadId, senderId, threadId, recipientId]);
    };
    
    removeThread(senderId, recipientId) {
        /**
         * Deletes a row in the Thread table.
         * Takes in the ID of the user and that of the recipient.
         */
        var query1 = `DELETE FROM threads WHERE thread_id = ?`;

        connection.query(query1, [this.getThread(senderId,recipientId)[0].thread_id])
    }

    updateMessages(senderId, recipientId, message, iv) {
        /**
         * Adds a new message to a given thread.
         * Takes in the ID of the user and that of the recipient, the encrypted message, and the IV for decryption.
         */

        var threadId = this.getThread(senderId, recipientId);
        var messageId = this.getLastMessageId(threadId) + 1;
        var query1 = `INSERT INTO messages 
                     VALUES (?, ?, ?, ?, ?)`;

        connection.query(query1, [threadId, senderId, messageId, iv, message, Date.now()]);
    };

    getLastMessageId(threadId) {
        /**
         * Gets the ID of the last message sent in a thread.
         * If no messages has been sent yet, set it equal to -1
         * Takes in the ID of the current thread.
         * Returns the last messageId where possible.
         */
        
        var query1 = `SELECT messageId FROM messages 
                     WHERE thread_id = ?
                     ORDER BY sent_at DESC
                     LIMIT 1`;
        var id = connection.query(query1, [threadId]);
        if (id[0].messageId === null) {
            return -1;
        };
        return id[0].messageId;
    };

    getRecentMessages(senderId, recipientId) {
        /**
         * Gets the 5 most recent messages between two users.
         * Takes in the ID of the user and that of the recipient.
         * Returns the result of the query as it comes.
         */
        var query = `SELECT message, userId FROM messages
                     WHERE thread_id = ?
                     ORDER BY message_id DESC
                     LIMIT 5`;
        
        return (connection.query(query, [this.getThread(senderId, recipientId)]));
    };

    getLastMessageAndSender(senderId, recipientId) {
        /**
         * Gets the last message between two users and who sent it.
         * Takes in the ID of the user and that of the recipient.
         * Returns the result of the query as it comes.
         */
        var query = `SELECT message, user_id, iv FROM messages
                     JOIN thread_members ON thread_members.thread_id = messages.message_id
                     WHERE thread_id IN ?
                     ORDER BY message_id DESC
                     LIMIT 1`;
        
        return (connection.query(query, [this.getThread(senderId, recipientId)]));
    };
    
    // for area on site on the left of the screen - list of chats!!
    getRecentChatUser(senderId) {
        /**
         * Gets the last 10 users that have sent a message to the user.
         * Takes in the ID of the user.
         * Returns the result of the query as it comes.
         */

        var threads = getThread(senderId, "%")
        var query = `SELECT user_id FROM thread_members
                     JOIN messages ON thread_members.thread_id = messages.thread_id
                     WHERE user_id <> ? AND thread_id IN ?
                     ORDER BY sent_at
                     LIMIT 10`;

        return (connection.query(query, [senderId, threads]));
    };

    getUserNames(userIds) {
        /**
         * Gets the usernames based on an array of user IDs.
         * Takes in an array of IDs.
         * Returns the result of the query as it comes.
         */

        var query = `SELECT username, user_id FROM users WHERE user_id IN ?`;
        return (connection.query(query, [userIds]));
    };

    getFriendId(username) {


        var query = `SELECT user_id FROM users WHERE username = ?`;
        return (connection.query(query, [username]));

    };

    removeFriend(friendId) {


        var query = `DELETE FROM friends WHERE 
                     (user_id = ? AND friend_id = ?) OR 
                     (user_id = ? AND friend_id = ?)`;

        connection.query(query, [this.getId(), friendId, friendId, this.getId()])

    }

    getRegisteredDates(recipientId) {
        /**
         * Get the dates when the user and the recipient registered for the platform.
         * Used for encryption.
         * Takes in the ID of the recipient.
         */
        var query = `SELECT registered_at FROM users WHERE user_id = ? OR user_id = ?`;
        return (connection.query(query, [this.getId(), recipientId]));
    };
};
