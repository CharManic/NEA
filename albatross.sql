-- albatross.sql File
-- Data Definition Language (DDL) script used to demonstrate database structure.

-- Users Table
CREATE TABLE users (

-- user_id increments itself whenever a new row is created to simplify logic in DB.cjs file.
user_id INT AUTO_INCREMENT PRIMARY KEY NOT NULL,
username VARCHAR(50) NOT NULL UNIQUE,
passwordHash VARCHAR(255) NOT NULL,
public_key VARCHAR(617) NOT NULL,
key_salt VARCHAR(24),
registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Friends Table
CREATE TABLE friends (
user_id INT,
friend_id INT,
PRIMARY KEY (user_id, friend_id),

-- user_id and friend_id reference the same field in the Users table.
-- This is causes the users table's self-referencing many-to-many relationship.
FOREIGN KEY (user_id) REFERENCES users(user_id),
FOREIGN KEY (friend_id) REFERENCES users(user_id),

-- This check ensures uniqueness of the friend connection.
-- Without it, each user-friend pair could have two records in the table, making querying harder.
CHECK (user_id < friend_id)
);

-- Friend Requests Table
CREATE TABLE friend_requests (
user_id INT,
friend_id INT,
sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
PRIMARY KEY (user_id, friend_id),
FOREIGN KEY (user_id) REFERENCES users(user_id),
FOREIGN KEY (friend_id) REFERENCES users(user_id)

-- No CHECK clause here, as duplicate records imply mutual friendship.
-- This tells the server to add the users as friends.
);

-- Threads Table
CREATE TABLE threads (

-- Similarly to the Users table, the thread_id increments itself automatically.
thread_id INT AUTO_INCREMENT PRIMARY KEY,
created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Thread Members Table
CREATE TABLE thread_members (
thread_id INT,
user_id INT,
PRIMARY KEY (thread_id, user_id),

-- "ON DELETE CASCADE" deletes all records associated with a thread upon its deletion in the Threads table.
FOREIGN KEY (thread_id) REFERENCES threads(thread_id) ON DELETE CASCADE,
FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- Messages Table
CREATE TABLE messages (
thread_id INT,
user_id INT,
message_id INT,
PRIMARY KEY (thread_id, message_id),
FOREIGN KEY (thread_id) REFERENCES threads(thread_id) ON DELETE CASCADE,
FOREIGN KEY (user_id) REFERENCES users(user_id),

-- IV (Initialisation Vector) is used in encrypting / decrypting messages.
iv BINARY(16),

-- message_content is encrypted to ensure E2EE.
message_content TEXT,
sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

