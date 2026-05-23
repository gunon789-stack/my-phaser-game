# DeadBox — Zombie Shooter

A Boxhead-style top-down zombie shooter built with **Phaser 3** + **Socket.io**.
Play solo or with up to 4 friends online.

---

## Quick Start

```bash
# 1. Install dependencies (one-time)
npm install

# 2. Start the server
npm start

# 3. Open in browser
http://localhost:3000

# 4. LAN multiplayer (share with friends on same WiFi)
http://<your-local-ip>:3000
```

> **Solo / offline?** You can also open `index.html` directly with `live-server` or any static server — "Play Solo" works with no backend needed.

---

## Controls

| Action | PC | Mobile |
|--------|-----|--------|
| Move | WASD / Arrow keys | Left joystick |
| Aim | Mouse | Auto-aim to nearest zombie |
| Shoot | Left click (hold) | 🔴 Red button (hold) |
| Switch weapon | G | 🔫 Gun button |
| Buy health | H | ❤️ Heart button |
| Restart | R | — |

---

## Multiplayer

1. Open `http://localhost:3000` in your browser
2. Click **Create Room** → share the 4-letter code
3. Friends enter the code and click **Join Room**
4. Everyone clicks **Ready Up**
5. Host clicks **Start Game**

- Maximum 4 players per room
- Shared zombies and score
- Server-authoritative zombie AI (no desync)

---

## Weapons

| Weapon | Fire Rate | Pellets | Notes |
|--------|-----------|---------|-------|
| Pistol | Medium | 1 | Infinite ammo, starter |
| Shotgun | Slow | 5 | Wide spread |
| Machine Gun | Fast | 1 | Slight spread |
| Sniper | Very slow | 1 | One-shot kill range |

Weapons drop from zombies (15% chance). Press **G** to cycle.

---

## Wave System

- Wave 1: 7 zombies, spawn every 2s
- Each wave: +2 zombies, faster spawn, faster zombies
- Max 30 zombies per wave
- 3-second break between waves

---

## File Structure

```
my-phaser-game/
├── server.js            ← Node.js + Express + Socket.io backend
├── package.json
├── index.html           ← Entry point
├── js/
│   ├── main.js          ← Phaser config
│   ├── scenes/
│   │   ├── BootScene.js   ← Splash screen
│   │   ├── LobbyScene.js  ← Multiplayer lobby
│   │   ├── GameScene.js   ← Main gameplay (solo + multiplayer)
│   │   └── UIScene.js     ← HUD overlay
│   ├── entities/
│   │   ├── Player.js      ← Player + remote player rendering
│   │   ├── Zombie.js      ← Zombie AI + server sync
│   │   ├── Bullet.js      ← Object-pool bullet system
│   │   └── WeaponDrop.js  ← Pickup drops
│   ├── systems/
│   │   ├── WeaponSystem.js  ← All weapon definitions
│   │   ├── WaveSystem.js    ← Wave/spawn tracking
│   │   └── NetworkSystem.js ← Socket.io client wrapper
│   └── utils/
│       └── TouchControls.js ← Mobile virtual joystick + buttons
```

---

## Hosting Online (Render.com — Free)

1. Push this folder to a GitHub repo
2. Go to [render.com](https://render.com) → **New Web Service**
3. Connect your repo
4. Set:
   - **Build command**: `npm install`
   - **Start command**: `npm start`
   - **Environment**: Node
5. Deploy → share the URL

---

## Modifying the Game

- **Add/change weapons**: edit `js/systems/WeaponSystem.js` — the `WEAPONS` object
- **Change map layout**: edit `_getObstacleLayout()` in `js/scenes/GameScene.js`
- **Adjust wave difficulty**: edit `js/systems/WaveSystem.js`
- **Player speed / health**: edit `js/entities/Player.js` constructor

All functions have comments — feel free to experiment!
