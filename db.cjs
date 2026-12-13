// Database
// --------------------

// Imports
const mysql = require("mysql2/promise");
require("dotenv").config();

// Exports

module.exports = {ClientQuery};

// Database Connection
const connection = mysql.createPool({
    host: "localhost",
    user: process.env.USER,
    password: process.env.PASSWORD,
    database: "albatross"
});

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

    async createUser(username, digest) {
        /**v
         * Creates a new row in the Users table for a new user with inputted details.
         * Takes in the username and the password digest.
         */

        // Checks whether username has already been taken.
        var userExists = await this.getFriendId(username);
        if (userExists.length) {
            return ("User already exists.");

        } else {
            // Adds a row to the table with several parameters.
            var query2 = `INSERT INTO users (username, passwordHash) VALUES (?, ?)`;
            await connection.query(query2, [username, digest]);
            const userId = await this.getFriendId(username);
            return userId;
        };
    };

    async checkIfValidUser(username, digest) {
        /**
         * Checks whether the given details correspond to an existing user.
         * If not, an error may arise depending on the issue.
         * Takes in the username and the password digest.
         */

        // Checks whether a user with the inputted username exists in the table.
        var query1 = `SELECT user_id, passwordHash FROM users WHERE username = ?`;
        var [user] = await connection.query(query1, [username]);
        user = user[0].user_id;

        if (!user.length) {
            return(["User does not exist."]);
        };

        // Checks whether the given hashed password matches the one in the table
        var query2 = `SELECT user_id, username FROM users WHERE user_id = ? AND passwordHash = ?`;
        const [authenticatedUser] = await connection.query(query2, [user.user_id, digest]);
        
        if(!authenticatedUser.length) {
            return(["Incorrect password."]);
        };

        // Correct details - the user can login.
        return ([authenticatedUser[0].username, authenticatedUser[0].user_id]);


    };

    async storePublicKey(key) {
        var query = `UPDATE users SET public_key = ? WHERE user_id = ?`;
        await connection.query(query, [key, this.getId()]);
    };

    async getPublicKey(friendId) {
        var query = `SELECT public_key FROM users WHERE user_id = ?`;
        return (await connection.query(query, [this.getId()]))[0].public_key;
    };

    async getReceivedFriendRequests() {
        /**
         * Gets all friend requests the user has received.
         */

        var query = `SELECT users.username, users.username, friend_requests.sent_at FROM friend_requests 
                     JOIN users ON users.user_id = friend_requests.user_id
                     WHERE friend_requests.friend_id = ?
                     ORDER BY friend_requests.sent_at`;
        
        const [ids] = await connection.query(query, [this.getId()]);
        return ids;
    };

    async addFriendRequest(friendId) {
        /**
         * Checks to see whether a friend request is mutual.
         * If not, the recipient receives a friend request.
         * If so, the recipient is added as a friend and a thread is made.
         * Takes in the ID of the added friend
         * Returns true or false depending on whether a friend is added.
         * Returning true starts the methods to generate the session key.
         */
        
        // Finds friend requests between two users.
        
        var query = `SELECT user_id FROM friend_requests WHERE user_id = ? AND friend_id = ?`;

        // request already sent!

        var [req] = await connection.query(query, [this.getId(), friendId])

        if(req) {
            return "Request already sent.";
        };
        
        var query1 = `SELECT * FROM friend_requests WHERE (user_id = ? AND friend_id = ?)`;
        
        // Checks to see if request is mutual.
        var [req] = await connection.query(query1, [friendId, this.getId()])
        
        if (req.length === 2) {
            // Removes friend requests.
            var query2 = `DELETE FROM friend_requests WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`;
            await connection.query(query2, [friendId, this.getId(), this.getId(), friendId]);

            // Creates a new row in the Friends table
            var query3 = `INSERT INTO friends VALUES(?, ?)`;
            await connection.query(query3, [this.getId(), friendId].sort((a, b) => a - b));

            // Creates a new thread.
            await this.createThread(this.getId(), friendId)
            return true;

        } else {
            // Adds new request in the case where the recipient has not sent one back.
            var query7 = `INSERT INTO friend_requests (user_id, friend_id) VALUES(?, ?)`;
            await connection.query(query7, [this.getId(), friendId]);
            return false
        };
    };

    async removeFriendRequest(friendId) {
        var query2 = `DELETE FROM friend_requests WHERE (user_id = ? AND friend_id = ?)`;
        await connection.query(query2, [friendId, this.getId()]);
    };

    async getThread(senderId, recipientId) {
        /**
         * Returns the thread ID of the thread between the user and a given recipient user.
         * Takes in the ID of the user and that of the recipient.
         */

        var query = `SELECT sender.thread_id FROM thread_members sender
                     JOIN thread_members recipient ON sender.thread_id = recipient.thread_id
                     WHERE sender.user_id = ? AND recipient.user_id = ?`;
        
        const [thread] = await connection.query(query, [senderId, recipientId])
        return thread[0].thread_id; 
    };
    
    async createThread(senderId, recipientId) {
        /**
         * Adds a row in the Thread table.
         * Takes in the ID of the user and that of the recipient.
         */

        var query1 = `INSERT INTO threads () VALUES ()`;
        
        var query2 = `INSERT INTO thread_members VALUES (?,?), (?,?)`;
        
        const [threadId] = (await connection.query(query1)).insertId;
        await connection.query(query2, [threadId, senderId, threadId, recipientId]);
    };
    
    async removeThread(senderId, recipientId) {
        /**
         * Deletes a row in the Thread table.
         * Takes in the ID of the user and that of the recipient.
         */
        var query1 = `DELETE FROM threads WHERE thread_id = ?`;

        await connection.query(query1, [this.getThread(senderId,recipientId)[0]])
    }

    async updateMessages(senderId, recipientId, message, iv) {
        /**
         * Adds a new message to a given thread.
         * Takes in the ID of the user and that of the recipient, the encrypted message, and the IV for decryption.
         */

        var threadId = await this.getThread(senderId, recipientId);
        var messageId = (await this.getLastMessageId(threadId)) + 1;
        var query1 = `INSERT INTO messages (thread_id, user_id, message_id, iv, message_content) 
                     VALUES (?, ?, ?, ?, ?)`;
        
        await connection.query(query1, [threadId, senderId, messageId, iv, message]);
    };

    async getLastMessageId(threadId) {
        /**
         * Gets the ID of the last message sent in a thread.
         * If no messages has been sent yet, set it equal to 0
         * Takes in the ID of the current thread.
         * Returns the last messageId where possible.
         */
        
        var query1 = `SELECT MAX(message_id) AS message_id FROM messages 
                     WHERE thread_id = ?;`
        var [id] = await connection.query(query1, [threadId]);
        if (id[0].message_id === null) {
            return 0;
        };
        return id[0].message_id;
    };

    async getRecentMessages(senderId, recipientId) {
        /**
         * Gets the 25 most recent messages between two users.
         * Takes in the ID of the user and that of the recipient.
         * Returns the result of the query as it comes.
         */
        var query = `SELECT message_content, user_id, iv FROM messages
                     WHERE thread_id = ?
                     ORDER BY message_id DESC
                     LIMIT 25`;
        
        const [messages] = await connection.query(query, [(await this.getThread(senderId, recipientId))])
        return messages;
    };

    async getTimeOfLastMessage(senderId, recipientId) {
        /**
         * Gets the last message between two users and who sent it.
         * Takes in the ID of the user and that of the recipient.
         * Returns the result of the query as it comes.
         */
        var query = `SELECT sent_at FROM messages
                     WHERE messages.thread_id = ?
                     ORDER BY message_id DESC
                     LIMIT 1`;
        
        const [time] = await connection.query(query, [(await this.getThread(senderId, recipientId))]) 
        return time;
    };
    
    // for area on site on the left of the screen - list of chats!!
    async getRecentChatUser(senderId) {
        /**
         * Gets the last 10 users that have sent a message to the user.
         * Takes in the ID of the user.
         * Returns the result of the query as it comes.
         */

        const [threads] = await connection.query(`SELECT thread_id FROM thread_members WHERE user_id = ?`, [senderId]);
        var query = `SELECT thread_members.user_id, MAX(messages.sent_at) FROM thread_members
                     JOIN messages ON thread_members.thread_id = messages.thread_id
                     WHERE thread_members.user_id <> ? AND thread_members.thread_id IN (?)
                     GROUP BY thread_members.user_id
                     ORDER BY MAX(messages.sent_at) DESC
                     LIMIT 10`;
        const [threadUsers] = await connection.query(query, [senderId, threads]);

        return threadUsers;
    };

    async getUserNames(userIds) {
        /**
         * Gets the usernames based on an array of user IDs.
         * Takes in an array of IDs.
         * Returns the result of the query as it comes.
         */

        var query = `SELECT username, user_id FROM users WHERE user_id IN (?)`;
        
        const [userNames] = await connection.query(query, [userIds]);
        return userNames;
    };

    async getFriendId(username) {
        var query = `SELECT user_id FROM users WHERE username = ?`;
        const [id] = await connection.query(query, [username]);
        return id[0].user_id;

    };

    async removeFriend(friendId) {

        var query = `DELETE FROM friends WHERE 
                     (user_id = ? AND friend_id = ?) OR 
                     (user_id = ? AND friend_id = ?)`;

        await connection.query(query, [this.getId(), friendId, friendId, this.getId()]);

    };

};


