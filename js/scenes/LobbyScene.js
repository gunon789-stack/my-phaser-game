/**
 * LobbyScene.js — Multiplayer Lobby
 *
 * Features:
 *  - Enter player name
 *  - Create a new room (public)
 *  - Browse & join public rooms
 *  - Join by room code
 *  - Player list with ready system
 *  - Host-only "Start Game" button
 *  - "Play Solo" — skip server, go straight to GameScene
 */

class LobbyScene extends Phaser.Scene {
    constructor() {
        super({ key: 'LobbyScene' });
    }

    // ─────────────────────────────────────────────────────────────
    //  create
    // ─────────────────────────────────────────────────────────────

    create() {
        const W = this.scale.width;
        const H = this.scale.height;

        this._inRoom = false;   // true once joined a room
        this._isHost = false;
        this._roomId = null;
        this._playerList = [];

        // ── Background ──────────────────────────────────────────
        this._drawBackground(W, H);

        // ── Title ───────────────────────────────────────────────
        this.add.text(W / 2, 38, 'DEADBOX', {
            fontSize: '52px', fontFamily: 'Courier New',
            color: '#ff3c6e', stroke: '#000', strokeThickness: 6
        }).setOrigin(0.5).setDepth(10);

        this.add.text(W / 2, 82, 'ZOMBIE CO-OP  — shared zombies, all rooms', {
            fontSize: '12px', fontFamily: 'Courier New',
            color: '#778899', letterSpacing: 4
        }).setOrigin(0.5).setDepth(10);

        // ── Build panels ────────────────────────────────────────
        this._buildLeftPanel(W, H);
        this._buildRightPanel(W, H);

        // ── Connection status ────────────────────────────────────
        this._connDot = this.add.circle(W - 16, 16, 6, 0x888888).setDepth(20);
        this._connText = this.add.text(W - 26, 16, 'offline', {
            fontSize: '10px', fontFamily: 'Courier New',
            color: '#888888'
        }).setOrigin(1, 0.5).setDepth(20);

        // ── Wire up network ─────────────────────────────────────
        this._setupNetwork();

        // Connect to server
        try {
            gameNetwork.connect();
        } catch (e) {
            console.warn('[LobbyScene] Could not connect to server:', e);
        }
    }

    // ─────────────────────────────────────────────────────────────
    //  Background
    // ─────────────────────────────────────────────────────────────

    _drawBackground(W, H) {
        // Dark base
        this.add.rectangle(W / 2, H / 2, W, H, 0x0a0a14).setDepth(0);

        // Grid lines
        const g = this.add.graphics().setDepth(1);
        g.lineStyle(1, 0x1a2a3a, 0.4);
        for (let x = 0; x < W; x += 48) {
            g.moveTo(x, 0); g.lineTo(x, H);
        }
        for (let y = 0; y < H; y += 48) {
            g.moveTo(0, y); g.lineTo(W, y);
        }
        g.strokePath();

        // Accent lines at top and bottom
        const accent = this.add.graphics().setDepth(2);
        accent.lineStyle(2, 0xff3c6e, 0.6);
        accent.moveTo(0, 100); accent.lineTo(W, 100);
        accent.moveTo(0, H - 32); accent.lineTo(W, H - 32);
        accent.strokePath();
    }

    // ─────────────────────────────────────────────────────────────
    //  Left Panel — name + actions
    // ─────────────────────────────────────────────────────────────

    _buildLeftPanel(W, H) {
        const px = 40;
        const py = 115;
        const pw = W * 0.44;
        const ph = H - 148;

        // Panel background
        const bg = this.add.graphics().setDepth(5);
        bg.fillStyle(0x0d1520, 0.85);
        bg.fillRoundedRect(px, py, pw, ph, 10);
        bg.lineStyle(1, 0x2a3a4a, 1);
        bg.strokeRoundedRect(px, py, pw, ph, 10);

        // ── Name input ───────────────────────────────────────────
        this._buildSectionHeader(px + 16, py + 16, 'PLAYER NAME');

        this._nameInput = this._buildHTMLInput('nameInput', px + 16, py + 44, pw - 32, 36, 'Enter your name...');

        // ── Buttons ──────────────────────────────────────────────
        const btnY = py + 104;
        const btnW = (pw - 48) / 2;

        // MODIFIED: replaced PLAY SOLO with QUICK PLAY (1-player room, no separate solo mode)
        this._soloBtn = this._buildBtn(px + 16, btnY, btnW, 44, 'QUICK PLAY', 0x69f0ae, 0x001a0a);
        this._createBtn = this._buildBtn(px + 16 + btnW + 16, btnY, btnW, 44, 'CREATE ROOM', 0x00c8ff, 0x001422);

        // Join by code
        this._buildSectionHeader(px + 16, btnY + 60, 'JOIN BY ROOM CODE');
        this._codeInput = this._buildHTMLInput('codeInput', px + 16, btnY + 86, btnW + 8, 36, 'XXXX');
        this._joinBtn = this._buildBtn(px + 16 + btnW + 22, btnY + 86, btnW - 6, 36, 'JOIN', 0x69f0ae, 0x001a0a);

        // ── Public room list ─────────────────────────────────────
        this._buildSectionHeader(px + 16, btnY + 140, 'PUBLIC ROOMS');
        this._roomListTexts = [];
        for (let i = 0; i < 4; i++) {
            const t = this.add.text(px + 16, btnY + 166 + i * 28, '—', {
                fontSize: '12px', fontFamily: 'Courier New', color: '#556677'
            }).setDepth(10);
            this._roomListTexts.push(t);
        }

        this._refreshBtn = this._buildBtn(px + 16, btnY + 280, 100, 28, '↻ REFRESH', 0x445566, 0x0d1520);
        this._refreshBtn.on('pointerdown', () => {
            if (gameNetwork.connected) gameNetwork.getRooms();
        });

        // Wire quick-play + create + join
        this._soloBtn.on('pointerdown', () => this._quickPlay());
        this._createBtn.on('pointerdown', () => this._createRoom());
        this._joinBtn.on('pointerdown', () => {
            const code = document.getElementById('codeInput').value.trim().toUpperCase();
            if (code.length === 4) this._joinRoom(code);
        });
    }

    // ─────────────────────────────────────────────────────────────
    //  Right Panel — player list + ready
    // ─────────────────────────────────────────────────────────────

    _buildRightPanel(W, H) {
        const px = W * 0.44 + 56;
        const py = 115;
        const pw = W - px - 24;
        const ph = H - 148;

        const bg = this.add.graphics().setDepth(5);
        bg.fillStyle(0x0d1520, 0.85);
        bg.fillRoundedRect(px, py, pw, ph, 10);
        bg.lineStyle(1, 0x2a3a4a, 1);
        bg.strokeRoundedRect(px, py, pw, ph, 10);

        this._buildSectionHeader(px + 16, py + 16, 'PLAYERS IN ROOM');

        // Room code display
        this._roomCodeText = this.add.text(px + pw / 2, py + 14, '', {
            fontSize: '22px', fontFamily: 'Courier New',
            color: '#ffe066', stroke: '#000', strokeThickness: 3
        }).setOrigin(0.5, 0).setDepth(10);

        // Player slots (max 4)
        this._playerSlots = [];
        for (let i = 0; i < 4; i++) {
            const slot = this._buildPlayerSlot(px + 16, py + 50 + i * 64, pw - 32);
            this._playerSlots.push(slot);
        }

        // Ready btn (only visible when in a room)
        const btnCX = px + pw / 2;
        this._readyBtn = this._buildBtn(px + 16, py + ph - 100, pw - 32, 44, 'READY UP', 0x69f0ae, 0x001a0a);
        this._startBtn = this._buildBtn(px + 16, py + ph - 50, pw - 32, 36, 'START GAME (host)', 0xff3c6e, 0x220010);

        this._readyBtn.setVisible(false);
        this._startBtn.setVisible(false);

        this._readyBtn.on('pointerdown', () => {
            this._localReady = !this._localReady;
            gameNetwork.setReady(this._localReady);
            this._readyBtn.child.setText(this._localReady ? 'CANCEL READY' : 'READY UP');
        });
        this._startBtn.on('pointerdown', () => {
            if (this._isHost) gameNetwork.startGame();
        });

        // Status message
        this._statusMsg = this.add.text(W / 2, H - 16, '', {
            fontSize: '12px', fontFamily: 'Courier New', color: '#ff6688'
        }).setOrigin(0.5, 1).setDepth(20);

        this._localReady = false;
    }

    // ─────────────────────────────────────────────────────────────
    //  UI Helpers
    // ─────────────────────────────────────────────────────────────

    _buildSectionHeader(x, y, text) {
        this.add.text(x, y, text, {
            fontSize: '11px', fontFamily: 'Courier New',
            color: '#445566', letterSpacing: 3
        }).setDepth(10);
    }

    /**
     * Build an HTML input field overlaid on the Phaser canvas.
     * Returns the ID for later use.
     */
    _buildHTMLInput(id, px, py, w, h, placeholder) {
        // Convert Phaser canvas coords → page coords
        const canvas = this.sys.game.canvas;
        const rect = canvas.getBoundingClientRect();
        const scaleX = rect.width / this.scale.width;
        const scaleY = rect.height / this.scale.height;

        const input = document.createElement('input');
        input.id = id;
        input.type = 'text';
        input.placeholder = placeholder;
        input.maxLength = 20;
        Object.assign(input.style, {
            position: 'absolute',
            left: `${rect.left + px * scaleX}px`,
            top: `${rect.top + py * scaleY}px`,
            width: `${w * scaleX}px`,
            height: `${h * scaleY}px`,
            background: '#0d1a28',
            border: '1px solid #2a4a6a',
            color: '#e0e0e0',
            fontFamily: 'Courier New, monospace',
            fontSize: '14px',
            padding: '0 8px',
            outline: 'none',
            zIndex: '500',
            borderRadius: '4px',
        });

        // Remove on scene shutdown
        this.events.once('shutdown', () => input.remove());
        this.events.once('destroy', () => input.remove());
        document.body.appendChild(input);
        return input;
    }

    /**
     * Build a Phaser interactive rectangle "button" with label.
     * Returns the container (has a .child text reference).
     */
    _buildBtn(x, y, w, h, label, textColor, bgColor) {
        const container = this.add.container(x, y).setDepth(15);

        const bg = this.add.rectangle(w / 2, h / 2, w, h, bgColor || 0x112233)
            .setStrokeStyle(1, textColor, 1)
            .setInteractive({ useHandCursor: true });

        const txt = this.add.text(w / 2, h / 2, label, {
            fontSize: '13px', fontFamily: 'Courier New',
            color: `#${textColor.toString(16).padStart(6, '0')}`,
            stroke: '#000', strokeThickness: 2
        }).setOrigin(0.5);

        container.add([bg, txt]);
        container.child = txt; // expose for text updates

        bg.on('pointerover', () => { bg.setFillStyle(textColor, 0.18); });
        bg.on('pointerout', () => { bg.setFillStyle(bgColor || 0x112233, 1); });
        bg.on('pointerdown', () => { bg.setScale(0.96); });
        bg.on('pointerup', () => { bg.setScale(1); });

        // Bubble events up to container
        container.on = (event, cb) => { bg.on(event, cb); return container; };

        return container;
    }

    _buildPlayerSlot(x, y, w) {
        const bg = this.add.graphics().setDepth(8);
        bg.fillStyle(0x0a1018, 0.9);
        bg.fillRoundedRect(x, y, w, 54, 6);
        bg.lineStyle(1, 0x1a2a3a, 1);
        bg.strokeRoundedRect(x, y, w, 54, 6);

        const colorBar = this.add.rectangle(x + 5, y + 27, 6, 44, 0x333333).setDepth(9);
        const nameTxt = this.add.text(x + 18, y + 10, 'Empty slot', {
            fontSize: '13px', fontFamily: 'Courier New', color: '#334455'
        }).setDepth(9);
        const statusTxt = this.add.text(x + 18, y + 30, '', {
            fontSize: '10px', fontFamily: 'Courier New', color: '#556677'
        }).setDepth(9);
        const readyTxt = this.add.text(x + w - 8, y + 27, '', {
            fontSize: '11px', fontFamily: 'Courier New', color: '#69f0ae'
        }).setOrigin(1, 0.5).setDepth(9);

        return { bg, colorBar, nameTxt, statusTxt, readyTxt };
    }

    // ─────────────────────────────────────────────────────────────
    //  Network
    // ─────────────────────────────────────────────────────────────

    _setupNetwork() {
        gameNetwork.on('connected', () => {
            this._connDot.setFillStyle(0x44ff88);
            this._connText.setText('online').setStyle({ color: '#44ff88' });
            gameNetwork.getRooms();
        });

        gameNetwork.on('disconnected', () => {
            this._connDot.setFillStyle(0xff4444);
            this._connText.setText('offline').setStyle({ color: '#ff4444' });
        });

        gameNetwork.on('connectionError', () => {
            // MODIFIED: no solo fallback — show server error + quick play hint
            this._setStatus('Server offline. Try Quick Play when reconnected.', '#ff6688');
        });

        gameNetwork.on('roomCreated', ({ roomId }) => {
            this._roomId = roomId;
            this._isHost = true;
            this._inRoom = true;
            this._roomCodeText.setText(`ROOM: ${roomId}`);
            this._readyBtn.setVisible(true);
            this._startBtn.setVisible(true);
            this._setStatus(`Room created! Code: ${roomId}`, '#69f0ae');
            // MODIFIED: if quick-play pending, auto-start immediately
            if (this._quickPlayPending) {
                this._quickPlayPending = false;
                gameNetwork.startGame();
            }
        });

        gameNetwork.on('joinedRoom', ({ roomId }) => {
            this._roomId = roomId;
            this._isHost = false;
            this._inRoom = true;
            this._roomCodeText.setText(`ROOM: ${roomId}`);
            this._readyBtn.setVisible(true);
            this._startBtn.setVisible(false);
            this._setStatus(`Joined room ${roomId}`, '#69f0ae');
        });

        gameNetwork.on('joinError', (msg) => {
            this._setStatus(`Error: ${msg}`, '#ff4444');
        });

        gameNetwork.on('playerList', (players) => {
            this._playerList = players;
            this._updatePlayerSlots(players);
            // Host visible only if user is actually host
            const me = players.find(p => p.id === gameNetwork.playerId);
            if (me && me.isHost) {
                this._isHost = true;
                this._startBtn.setVisible(true);
            }
        });

        gameNetwork.on('roomList', (rooms) => {
            this._updateRoomList(rooms);
        });

        gameNetwork.on('gameStarted', (data) => {
            this._goToGame(data);
        });

        gameNetwork.on('newHost', ({ id }) => {
            if (id === gameNetwork.playerId) {
                this._isHost = true;
                this._startBtn.setVisible(true);
                this._setStatus('You are now the host!', '#ffe066');
            }
        });
    }

    _updatePlayerSlots(players) {
        const COLORS = [0x4fc3f7, 0xff5252, 0x69f0ae, 0xffeb3b];
        for (let i = 0; i < 4; i++) {
            const slot = this._playerSlots[i];
            const player = players[i];
            if (player) {
                slot.colorBar.setFillStyle(COLORS[player.colorIndex] || 0x666666);
                slot.nameTxt.setText(player.name + (player.isHost ? ' 👑' : ''));
                slot.nameTxt.setStyle({ color: '#c0d8f0' });
                slot.statusTxt.setText(player.id === gameNetwork.playerId ? '(You)' : '');
                slot.readyTxt.setText(player.ready ? '✔ READY' : 'waiting');
                slot.readyTxt.setStyle({ color: player.ready ? '#69f0ae' : '#556677' });
            } else {
                slot.colorBar.setFillStyle(0x333333);
                slot.nameTxt.setText('Empty slot').setStyle({ color: '#334455' });
                slot.statusTxt.setText('');
                slot.readyTxt.setText('');
            }
        }
    }

    _updateRoomList(rooms) {
        for (let i = 0; i < 4; i++) {
            const t = this._roomListTexts[i];
            if (rooms[i]) {
                const r = rooms[i];
                t.setText(`[${r.roomId}]  ${r.playerCount}/${r.maxPlayers} players`);
                t.setStyle({ color: '#aabbcc' });
                t.setInteractive({ useHandCursor: true });
                t.removeAllListeners();
                t.on('pointerdown', () => this._joinRoom(r.roomId));
                t.on('pointerover', () => t.setStyle({ color: '#ffffff' }));
                t.on('pointerout', () => t.setStyle({ color: '#aabbcc' }));
            } else {
                t.setText('—');
                t.setStyle({ color: '#334455' });
                t.removeAllListeners();
            }
        }
    }

    // ─────────────────────────────────────────────────────────────
    //  Actions
    // ─────────────────────────────────────────────────────────────

    // MODIFIED: _playSolo() replaced by _quickPlay()
    // Creates a room immediately and starts game when server confirms
    _quickPlay() {
        const name = (document.getElementById('nameInput')?.value.trim()) || 'Player 1';
        if (!gameNetwork.connected) {
            // Fallback: start with isSolo=true if no server available
            this._cleanupInputs();
            this.scene.start('GameScene', { solo: true, playerName: name, colorIndex: 0 });
            this.scene.launch('UIScene');
            return;
        }
        // Create a room; once 'roomCreated' fires, immediately start the game
        this._quickPlayName = name;
        this._quickPlayPending = true;
        gameNetwork.createRoom(name, false); // false = private (won't appear in room list)
    }

    _createRoom() {
        if (!gameNetwork.connected) {
            this._setStatus('Not connected to server!', '#ff4444');
            return;
        }
        const name = (document.getElementById('nameInput')?.value.trim()) || 'Player 1';
        gameNetwork.createRoom(name, true);
    }

    _joinRoom(code) {
        if (!gameNetwork.connected) {
            this._setStatus('Not connected to server!', '#ff4444');
            return;
        }
        const name = (document.getElementById('nameInput')?.value.trim()) || 'Player 1';
        gameNetwork.joinRoom(code, name);
    }

    _goToGame(data) {
        this._cleanupInputs();
        const me = (data.players || []).find(p => p.id === gameNetwork.playerId) || {};
        this.scene.start('GameScene', {
            solo: false,
            roomId: gameNetwork.roomId,
            playerId: gameNetwork.playerId,
            playerName: me.name,
            playerColor: me.color,
            colorIndex: me.colorIndex || 0,
        });
        this.scene.launch('UIScene'); // launch = run in parallel, not replace
    }

    _setStatus(msg, color) {
        if (this._statusMsg) {
            this._statusMsg.setText(msg).setStyle({ color: color || '#ffcc00' });
        }
    }

    /** Remove HTML input elements when leaving scene */
    _cleanupInputs() {
        ['nameInput', 'codeInput'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.remove();
        });
    }

    shutdown() {
        this._cleanupInputs();
    }
}
