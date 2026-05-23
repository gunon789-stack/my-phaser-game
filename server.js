/**
 * server.js — DeadBox Multiplayer Server
 * Express + Socket.io backend for room management and authoritative zombie AI.
 *
 * Architecture:
 *  - Rooms hold up to 4 players
 *  - Server runs zombie spawn/AI loop so all clients see the same zombies
 *  - Game state broadcast at ~20 Hz (every 50ms)
 *  - Clients send: input (movement direction), shoot, buyHealth
 *  - Server sends: fullGameState (players, zombies, score, wave)
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

// ─── App Setup ──────────────────────────────────────────────────────────────
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

// Serve all static files from the project root
app.use(express.static(path.join(__dirname, '.')));

// ─── Constants ──────────────────────────────────────────────────────────────
const MAX_PLAYERS = 4;
const TICK_RATE_MS = 50;        // 20 Hz server tick
const ZOMBIE_SPAWN_BASE = 2000;      // ms between spawns (wave 1)
const ZOMBIE_SPAWN_MIN = 500;       // minimum spawn interval
const GAME_WIDTH = 960;
const GAME_HEIGHT = 640;
const ZOMBIE_BASE_SPEED = 68;
const ZOMBIE_SPEED_STEP = 8;

/** Player color palette (matching client side) */
const PLAYER_COLORS = ['#4fc3f7', '#ff5252', '#69f0ae', '#ffeb3b'];

// ─── Room Storage ───────────────────────────────────────────────────────────
/** rooms: Map<roomId, RoomState> */
const rooms = new Map();

/**
 * Creates a fresh RoomState object.
 * @param {string} hostId - Socket ID of the room creator
 * @param {string} roomId - 4-char alphanumeric code
 */
function createRoom(hostId, roomId) {
    return {
        roomId,
        hostId,
        players: new Map(),   // socketId → PlayerState
        started: false,
        public: true,

        // Game state (server-authoritative)
        zombies: [],
        nextZombieId: 0,
        wave: 1,
        zombiesRequired: 7,
        zombiesSpawned: 0,
        zombiesKilled: 0,
        waveTransitioning: false,
        sharedScore: 0,

        // Timers (Node.js intervals)
        tickInterval: null,
        spawnInterval: null,
    };
}

/**
 * Creates a fresh PlayerState.
 */
function createPlayerState(socketId, name, colorIndex) {
    return {
        id: socketId,
        name: name || `Player ${colorIndex + 1}`,
        colorIndex,
        color: PLAYER_COLORS[colorIndex],
        x: GAME_WIDTH / 2 + (colorIndex - 1) * 60,
        y: GAME_HEIGHT / 2,
        health: 5,
        maxHealth: 5,
        alive: true,
        ready: false,
        score: 0,
        // Input state
        inputX: 0,
        inputY: 0,
        shooting: false,
        lastShot: 0,
        weaponKey: 'PISTOL',
        ownedWeapons: ['PISTOL'],
    };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Generate a random 4-character uppercase room code */
function genRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return rooms.has(code) ? genRoomCode() : code;
}

/** Get list of public rooms with open slots */
function getPublicRoomList() {
    const list = [];
    for (const [id, room] of rooms.entries()) {
        if (room.public && !room.started && room.players.size < MAX_PLAYERS) {
            list.push({
                roomId: id,
                playerCount: room.players.size,
                maxPlayers: MAX_PLAYERS,
            });
        }
    }
    return list;
}

/** Pick a spawn position on one of the 4 edges */
function getSpawnPosition() {
    const side = Math.floor(Math.random() * 4);
    const margin = 40;
    switch (side) {
        case 0: return { x: Math.random() * GAME_WIDTH, y: -margin };
        case 1: return { x: Math.random() * GAME_WIDTH, y: GAME_HEIGHT + margin };
        case 2: return { x: -margin, y: Math.random() * GAME_HEIGHT };
        case 3: return { x: GAME_WIDTH + margin, y: Math.random() * GAME_HEIGHT };
    }
}

/** Zombie speed for a given wave */
function zombieSpeed(wave) {
    return ZOMBIE_BASE_SPEED + (wave - 1) * ZOMBIE_SPEED_STEP;
}

/** Number of zombies required for a wave */
function zombiesForWave(wave) {
    return Math.min(5 + wave * 2, 30);
}

/** Clamp a value between min and max */
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

// ─── Game Loop ───────────────────────────────────────────────────────────────

/**
 * Start the server-side game loops for a room:
 *  1. Zombie spawn interval
 *  2. Main tick (AI update + state broadcast)
 */
function startGameLoops(room) {
    console.log(`[Room ${room.roomId}] Starting game loops (wave ${room.wave})`);

    // Zombie spawn loop
    const spawnDelay = Math.max(ZOMBIE_SPAWN_MIN, ZOMBIE_SPAWN_BASE - (room.wave - 1) * 120);
    room.spawnInterval = setInterval(() => spawnZombie(room), spawnDelay);

    // Main tick loop (AI + broadcast)
    room.tickInterval = setInterval(() => gameTick(room), TICK_RATE_MS);
}

/** Stop all game loops for a room (cleanup) */
function stopGameLoops(room) {
    clearInterval(room.spawnInterval);
    clearInterval(room.tickInterval);
    room.spawnInterval = null;
    room.tickInterval = null;
}

/**
 * Spawn a single zombie if the wave still needs more.
 */
function spawnZombie(room) {
    if (room.waveTransitioning) return;
    if (room.zombiesSpawned >= room.zombiesRequired) {
        clearInterval(room.spawnInterval);
        room.spawnInterval = null;
        return;
    }

    const pos = getSpawnPosition();
    const speed = zombieSpeed(room.wave);
    const zombie = {
        id: room.nextZombieId++,
        x: pos.x,
        y: pos.y,
        speed,
        hp: 100,
        alive: true,
    };
    room.zombies.push(zombie);
    room.zombiesSpawned++;
    console.log(`[Room ${room.roomId}] Zombie #${zombie.id} spawned at (${Math.round(pos.x)},${Math.round(pos.y)}) — ${room.zombiesSpawned}/${room.zombiesRequired} this wave`);
}

/**
 * Main server tick: move zombies toward nearest player, check wave completion,
 * then broadcast updated game state to all room clients.
 */
function gameTick(room) {
    const dt = TICK_RATE_MS / 1000; // seconds

    // Get alive players
    const alivePlayers = [];
    for (const [, p] of room.players) {
        if (p.alive) alivePlayers.push(p);
    }

    // Move players based on their last input
    for (const [, p] of room.players) {
        if (!p.alive) continue;
        const speed = 180 * dt;
        p.x = clamp(p.x + p.inputX * speed, 20, GAME_WIDTH - 20);
        p.y = clamp(p.y + p.inputY * speed, 20, GAME_HEIGHT - 20);
    }

    // Move zombies toward nearest alive player
    for (const z of room.zombies) {
        if (!z.alive) continue;
        if (alivePlayers.length === 0) continue;

        // Find nearest player
        let nearestDist = Infinity;
        let nearestPlayer = null;
        for (const p of alivePlayers) {
            const dx = p.x - z.x;
            const dy = p.y - z.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < nearestDist) {
                nearestDist = dist;
                nearestPlayer = p;
            }
        }

        if (nearestPlayer) {
            const dx = nearestPlayer.x - z.x;
            const dy = nearestPlayer.y - z.y;
            const dist = nearestDist || 1;
            z.x += (dx / dist) * z.speed * dt;
            z.y += (dy / dist) * z.speed * dt;

            // Zombie-player collision (radius 22)
            if (nearestDist < 22) {
                const hit = damagePlayer(room, nearestPlayer, 1);
                if (hit) {
                    // Kill zombie on contact
                    z.alive = false;
                }
            }
        }
    }

    // Remove dead zombies from array periodically
    room.zombies = room.zombies.filter(z => z.alive);

    // Check wave completion
    if (!room.waveTransitioning &&
        room.zombiesSpawned >= room.zombiesRequired &&
        room.zombies.length === 0) {
        room.waveTransitioning = true;
        broadcastGameState(room);
        io.to(room.roomId).emit('waveComplete', { wave: room.wave });
        console.log(`[Room ${room.roomId}] Wave ${room.wave} complete!`);
        setTimeout(() => nextWave(room), 4000);
        return;
    }

    // Check game over (all players dead)
    const anyAlive = alivePlayers.length > 0;
    if (!anyAlive && room.started) {
        stopGameLoops(room);
        io.to(room.roomId).emit('gameOver', { score: room.sharedScore });
        console.log(`[Room ${room.roomId}] Game over — score: ${room.sharedScore}`);
        room.started = false;
        return;
    }

    broadcastGameState(room);
}

/**
 * Deal damage to a player with 1-second invincibility window.
 * Returns true if damage was applied.
 */
function damagePlayer(room, player, amount) {
    const now = Date.now();
    if (!player.alive || (player._lastHit && now - player._lastHit < 1000)) return false;
    player._lastHit = now;
    player.health -= amount;
    if (player.health <= 0) {
        player.health = 0;
        player.alive = false;
        io.to(room.roomId).emit('playerDied', { id: player.id });
    }
    return true;
}

/** Advance to the next wave */
function nextWave(room) {
    room.wave++;
    room.zombiesRequired = zombiesForWave(room.wave);
    room.zombiesSpawned = 0;
    room.zombiesKilled = 0;
    room.waveTransitioning = false;
    console.log(`[Room ${room.roomId}] Starting wave ${room.wave} (${room.zombiesRequired} zombies)`);

    io.to(room.roomId).emit('waveStart', { wave: room.wave });

    // Restart spawn interval for new wave speed
    const spawnDelay = Math.max(ZOMBIE_SPAWN_MIN, ZOMBIE_SPAWN_BASE - (room.wave - 1) * 120);
    room.spawnInterval = setInterval(() => spawnZombie(room), spawnDelay);
}

/**
 * Build and send the complete game state snapshot to all room clients.
 */
function broadcastGameState(room) {
    const playerArr = [];
    for (const [, p] of room.players) {
        playerArr.push({
            id: p.id,
            name: p.name,
            color: p.color,
            colorIndex: p.colorIndex,
            x: p.x,
            y: p.y,
            health: p.health,
            maxHealth: p.maxHealth,
            alive: p.alive,
            score: p.score,
            weaponKey: p.weaponKey,
        });
    }

    io.to(room.roomId).emit('gameState', {
        players: playerArr,
        zombies: room.zombies.map(z => ({ id: z.id, x: z.x, y: z.y, alive: z.alive })),
        wave: room.wave,
        zombiesLeft: Math.max(0, room.zombiesRequired - room.zombiesKilled),
        zombiesTotal: room.zombiesRequired,
        sharedScore: room.sharedScore,
    });
}

// ─── Socket.io Events ────────────────────────────────────────────────────────

io.on('connection', (socket) => {
    console.log(`[Connect] ${socket.id}`);

    /** Client requests the current public room list */
    socket.on('getRooms', () => {
        socket.emit('roomList', getPublicRoomList());
    });

    /** Host creates a new room */
    socket.on('createRoom', ({ playerName, isPublic }) => {
        const roomId = genRoomCode();
        const room = createRoom(socket.id, roomId);
        room.public = isPublic !== false;

        const colorIndex = 0;
        room.players.set(socket.id, createPlayerState(socket.id, playerName, colorIndex));
        rooms.set(roomId, room);

        socket.join(roomId);
        socket.emit('roomCreated', { roomId, colorIndex, color: PLAYER_COLORS[colorIndex] });
        socket.emit('playerList', buildPlayerList(room));
        console.log(`[Room ${roomId}] Created by ${socket.id} (${playerName})`);
    });

    /** Player joins an existing room by code */
    socket.on('joinRoom', ({ roomId, playerName }) => {
        const room = rooms.get(roomId);
        if (!room) { socket.emit('joinError', 'Room not found'); return; }
        if (room.started) { socket.emit('joinError', 'Game already started'); return; }
        if (room.players.size >= MAX_PLAYERS) { socket.emit('joinError', 'Room is full'); return; }

        const colorIndex = room.players.size;
        room.players.set(socket.id, createPlayerState(socket.id, playerName, colorIndex));

        socket.join(roomId);
        socket.emit('joinedRoom', { roomId, colorIndex, color: PLAYER_COLORS[colorIndex] });
        io.to(roomId).emit('playerList', buildPlayerList(room));
        console.log(`[Room ${roomId}] ${playerName} joined`);
    });

    /** Player toggles ready state in lobby */
    socket.on('setReady', ({ roomId, ready }) => {
        const room = rooms.get(roomId);
        const player = room && room.players.get(socket.id);
        if (!player) return;
        player.ready = ready;
        io.to(roomId).emit('playerList', buildPlayerList(room));
    });

    /** Host starts the game */
    socket.on('startGame', ({ roomId }) => {
        const room = rooms.get(roomId);
        if (!room || room.hostId !== socket.id) return;
        if (room.started) return;

        room.started = true;
        room.wave = 1;
        room.zombiesRequired = zombiesForWave(1);

        io.to(roomId).emit('gameStarted', {
            players: buildPlayerList(room),
            wave: 1,
        });
        console.log(`[Room ${roomId}] Game started with ${room.players.size} player(s)`);
        startGameLoops(room);
    });

    /**
     * Player sends movement input.
     * inputX / inputY are normalised direction values (-1 to 1).
     */
    socket.on('playerInput', ({ roomId, inputX, inputY, shooting, weaponKey }) => {
        const room = rooms.get(roomId);
        const player = room && room.players.get(socket.id);
        if (!player || !player.alive) return;
        player.inputX = clamp(inputX || 0, -1, 1);
        player.inputY = clamp(inputY || 0, -1, 1);
        player.shooting = shooting || false;
        if (weaponKey) player.weaponKey = weaponKey;
    });

    /**
     * Player fires a bullet (server resolves hit against zombies by proximity).
     */
    socket.on('shoot', ({ roomId, angle, weaponKey }) => {
        const room = rooms.get(roomId);
        const player = room && room.players.get(socket.id);
        if (!player || !player.alive || !room.started) return;

        // Broadcast the visual shot to all other clients
        socket.to(roomId).emit('playerShot', {
            id: player.id,
            x: player.x,
            y: player.y,
            angle,
            weaponKey: player.weaponKey,
        });

        // Simple proximity hit-scan (bullet travels 600px)
        const WEAPONS_DATA = {
            PISTOL: { damage: 50, range: 600, spread: 0, pellets: 1 },
            SHOTGUN: { damage: 60, range: 400, spread: 0.25, pellets: 5 },
            MACHINEGUN: { damage: 30, range: 600, spread: 0.07, pellets: 1 },
            SNIPER: { damage: 200, range: 1200, spread: 0, pellets: 1 },
        };
        const wDef = WEAPONS_DATA[player.weaponKey] || WEAPONS_DATA.PISTOL;
        const pellets = wDef.pellets;

        for (let p = 0; p < pellets; p++) {
            const fireAngle = angle + (wDef.spread ? (Math.random() - 0.5) * wDef.spread * 2 : 0);
            const bvx = Math.cos(fireAngle);
            const bvy = Math.sin(fireAngle);

            for (const z of room.zombies) {
                if (!z.alive) continue;
                // Project zombie onto bullet ray
                const dx = z.x - player.x;
                const dy = z.y - player.y;
                const dot = dx * bvx + dy * bvy;
                if (dot < 0 || dot > wDef.range) continue;
                const perpX = dx - bvx * dot;
                const perpY = dy - bvy * dot;
                const dist = Math.sqrt(perpX * perpX + perpY * perpY);
                if (dist < 20) {
                    z.hp -= wDef.damage;
                    if (z.hp <= 0) {
                        z.alive = false;
                        room.zombiesKilled++;
                        room.sharedScore += 10;
                        player.score += 10;

                        // 15% weapon drop → notify clients
                        if (Math.random() < 0.15) {
                            const dropKeys = ['SHOTGUN', 'MACHINEGUN', 'SNIPER'];
                            const dropKey = dropKeys[Math.floor(Math.random() * dropKeys.length)];
                            io.to(roomId).emit('weaponDrop', { x: z.x, y: z.y, weaponKey: dropKey });
                        }
                    }
                    break; // bullet hits first zombie in path
                }
            }
        }
    });

    /** Player picks up a weapon drop */
    socket.on('pickupWeapon', ({ roomId, weaponKey }) => {
        const room = rooms.get(roomId);
        const player = room && room.players.get(socket.id);
        if (!player) return;
        if (!player.ownedWeapons.includes(weaponKey)) {
            player.ownedWeapons.push(weaponKey);
        }
        player.weaponKey = weaponKey;
    });

    /** Player buys health (costs 50 score) */
    socket.on('buyHealth', ({ roomId }) => {
        const room = rooms.get(roomId);
        const player = room && room.players.get(socket.id);
        if (!player) return;
        if (player.score < 50 || player.health >= player.maxHealth) return;
        player.score -= 50;
        room.sharedScore = Math.max(0, room.sharedScore - 50);
        player.health = Math.min(player.maxHealth, player.health + 1);
        socket.emit('healthBought', { health: player.health, score: player.score });
    });

    /** Handle player disconnect */
    socket.on('disconnect', () => {
        console.log(`[Disconnect] ${socket.id}`);
        for (const [roomId, room] of rooms.entries()) {
            if (room.players.has(socket.id)) {
                room.players.delete(socket.id);
                socket.to(roomId).emit('playerLeft', { id: socket.id });
                io.to(roomId).emit('playerList', buildPlayerList(room));

                // If host left, assign new host or clean up
                if (room.hostId === socket.id) {
                    const first = room.players.keys().next().value;
                    if (first) {
                        room.hostId = first;
                        io.to(roomId).emit('newHost', { id: first });
                    }
                }

                // Clean up empty rooms
                if (room.players.size === 0) {
                    stopGameLoops(room);
                    rooms.delete(roomId);
                    console.log(`[Room ${roomId}] Deleted (empty)`);
                }
                break;
            }
        }
    });
});

// ─── Helper ──────────────────────────────────────────────────────────────────

/** Build a serialisable player list for lobby/game clients */
function buildPlayerList(room) {
    const list = [];
    for (const [, p] of room.players) {
        list.push({
            id: p.id,
            name: p.name,
            color: p.color,
            colorIndex: p.colorIndex,
            ready: p.ready,
            isHost: p.id === room.hostId,
        });
    }
    return list;
}

// ─── Start Server ────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n🧟 DeadBox Server running at http://localhost:${PORT}`);
    console.log(`   Open a browser and go to http://localhost:${PORT}`);
    console.log(`   For LAN multiplayer: http://<your-local-ip>:${PORT}\n`);
});
