/**
 * NetworkSystem.js — Socket.io Client Wrapper
 *
 * Wraps all Socket.io communication in one clean class.
 * GameScene and LobbyScene only call methods on this object —
 * they never call socket.emit / socket.on directly.
 *
 * Usage:
 *   const net = new NetworkSystem();
 *   net.connect();
 *   net.on('gameState', (data) => { ... });
 */

class NetworkSystem {
    constructor() {
        this.socket = null;      // socket.io socket
        this.connected = false;
        this.roomId = null;
        this.playerId = null;
        this.colorIndex = 0;
        this.color = '#4fc3f7';

        // Event listener registry: event → [callbacks]
        this._listeners = {};
    }

    // ─── Connection ───────────────────────────────────────────────

    /**
     * Connect to the server.
     * @param {string} [url] - Server URL. Defaults to current origin.
     */
    connect(url) {
        if (this.socket && this.connected) return;

        // socket.io is loaded via CDN from the server — connect to same origin
        this.socket = io(url || window.location.origin);

        this.socket.on('connect', () => {
            this.connected = true;
            this.playerId = this.socket.id;
            console.log('[Network] Connected:', this.playerId);
            this._emit('connected', { id: this.playerId });
        });

        this.socket.on('disconnect', () => {
            this.connected = false;
            console.log('[Network] Disconnected');
            this._emit('disconnected', {});
        });

        this.socket.on('connect_error', (err) => {
            console.warn('[Network] Connection error:', err.message);
            this._emit('connectionError', { message: err.message });
        });

        // ── Lobby events ─────────────────────────────────────────
        this.socket.on('roomList', (data) => this._emit('roomList', data));
        this.socket.on('roomCreated', (data) => {
            this.roomId = data.roomId;
            this.colorIndex = data.colorIndex;
            this.color = data.color;
            this._emit('roomCreated', data);
        });
        this.socket.on('joinedRoom', (data) => {
            this.roomId = data.roomId;
            this.colorIndex = data.colorIndex;
            this.color = data.color;
            this._emit('joinedRoom', data);
        });
        this.socket.on('joinError', (msg) => this._emit('joinError', msg));
        this.socket.on('playerList', (data) => this._emit('playerList', data));
        this.socket.on('newHost', (data) => this._emit('newHost', data));
        this.socket.on('gameStarted', (data) => this._emit('gameStarted', data));
        this.socket.on('playerLeft', (data) => this._emit('playerLeft', data));

        // ── In-game events ────────────────────────────────────────
        this.socket.on('gameState', (data) => this._emit('gameState', data));
        this.socket.on('playerShot', (data) => this._emit('playerShot', data));
        this.socket.on('playerDied', (data) => this._emit('playerDied', data));
        this.socket.on('weaponDrop', (data) => this._emit('weaponDrop', data));
        this.socket.on('waveStart', (data) => this._emit('waveStart', data));
        this.socket.on('waveComplete', (data) => this._emit('waveComplete', data));
        this.socket.on('gameOver', (data) => this._emit('gameOver', data));
        this.socket.on('healthBought', (data) => this._emit('healthBought', data));
    }

    // ─── Lobby Actions ────────────────────────────────────────────

    /** Fetch the current public room list from the server */
    getRooms() {
        this._send('getRooms');
    }

    /**
     * Create a new room.
     * @param {string} playerName
     * @param {boolean} [isPublic=true]
     */
    createRoom(playerName, isPublic = true) {
        this._send('createRoom', { playerName, isPublic });
    }

    /**
     * Join an existing room by code.
     * @param {string} roomId
     * @param {string} playerName
     */
    joinRoom(roomId, playerName) {
        this._send('joinRoom', { roomId: roomId.toUpperCase(), playerName });
    }

    /**
     * Toggle the ready state for the current player.
     * @param {boolean} ready
     */
    setReady(ready) {
        this._send('setReady', { roomId: this.roomId, ready });
    }

    /** Host starts the game */
    startGame() {
        this._send('startGame', { roomId: this.roomId });
    }

    // ─── In-Game Actions ──────────────────────────────────────────

    /**
     * Send the local player's movement input to the server.
     * @param {number} inputX - normalised x direction (-1 to 1)
     * @param {number} inputY - normalised y direction (-1 to 1)
     * @param {boolean} shooting
     * @param {string} weaponKey
     */
    sendInput(inputX, inputY, shooting, weaponKey) {
        this._send('playerInput', {
            roomId: this.roomId,
            inputX, inputY, shooting, weaponKey
        });
    }

    /**
     * Notify server of a shot (server resolves zombie hits).
     * @param {number} angle - radians
     * @param {string} weaponKey
     */
    sendShoot(angle, weaponKey) {
        this._send('shoot', { roomId: this.roomId, angle, weaponKey });
    }

    /** Notify server of a weapon pickup */
    pickupWeapon(weaponKey) {
        this._send('pickupWeapon', { roomId: this.roomId, weaponKey });
    }

    /** Buy health (server deducts 50 score) */
    buyHealth() {
        this._send('buyHealth', { roomId: this.roomId });
    }

    // ─── Event Bus ────────────────────────────────────────────────

    /**
     * Subscribe to a network event.
     * @param {string} event
     * @param {Function} callback
     */
    on(event, callback) {
        if (!this._listeners[event]) this._listeners[event] = [];
        this._listeners[event].push(callback);
    }

    /** Unsubscribe all listeners for an event */
    off(event) {
        delete this._listeners[event];
    }

    // ─── Internals ────────────────────────────────────────────────

    _send(event, data) {
        if (this.socket && this.connected) {
            this.socket.emit(event, data);
        } else {
            console.warn(`[Network] Cannot send "${event}" — not connected`);
        }
    }

    _emit(event, data) {
        const cbs = this._listeners[event];
        if (cbs) cbs.forEach(cb => cb(data));
    }
}

/** Singleton — shared across all scenes */
// eslint-disable-next-line no-var
var gameNetwork = new NetworkSystem();
