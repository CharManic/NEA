// data-struct.js
// Module used to manage Queue data type.


// Exports
// --------------------

// For use in client.js.
export {Queue};


// Struct Abstract Class
// --------------------

class Struct {
    // Private Attributes
    #front;
    #rear;

    constructor(pMaxLength) {
        this.#front;
        this.#rear;
        
        this.length = 0;
        this.maxLength = pMaxLength;
    };

    // Getters and Setters
    // --------------------

    getFront() {
        return (this.#front);

    };

    setFront(pFront) {
        this.#front = pFront;
    };

    getRear() {
        return (this.#rear);
    };

    setRear(pRear) {
        this.#rear = pRear;
    };
};


// Queue Subclass
// --------------------

class Queue extends Struct {
    
    // Queue inherits from Struct.
    constructor(pMaxLength) {
        super(pMaxLength);
    };

    // Defines iteration over the Queue for later use.
    *[Symbol.iterator]() {
        let node = this.getFront();
        while (node) {
            yield node.getData();
            node = node.getNext();
        }
    }

    enqueue(pData) {
        // Checks if the Queue is at its maximum length. If so, throw an error.
        if (this.length === this.maxLength) {
            throw new Error("LengthError: Queue length cannot be greater than Queue.maxLength.");
        };
        
        const newNode = new Node(pData);

        // Check if the Queue is empty. If so, set the new Node as both front and rear element.
        if (this.length === 0) {
            this.setFront(newNode);
        } else {
            // If not, set the Node as the one after the last element.
            this.getRear().setNext(newNode);
            };

        // Increment the length and set the new Node as the rear element.
        this.length ++;   
        this.setRear(newNode);
    };

    dequeue() {
        // Checks if the Queue is empty. If so, throw an error.
        if (this.length === 0) {
            throw new Error("LengthError: Queue length cannot be less than 0.");
        }; 

        let front = this.getFront();

        // Check if the Queue is of length 1. If so, set the front and rear element to undefined.
        if (this.length === 1) {
            this.setFront(undefined);
            this.setRear(undefined);
        } else {
            // If not, remove the front (oldest) element from the Queue.
            this.setFront(front.getNext());
        };

        // Decrement the length and return the data in the removed array.
        this.length --;
        return front.getData();
    };
};


// Node Class
// --------------------

class Node {
    // Private Attributes
    #data;
    #next;

    constructor(data) {
        this.#data = data;
        this.#next;
    };

    // Getters and Setters
    getData() {
        return (this.#data);
    };

    setData(pData) {
        this.#data = pData;
    };

    getNext() {
        return this.#next;
    };
    
    setNext(pNext) {
        this.#next = pNext;
    };
};