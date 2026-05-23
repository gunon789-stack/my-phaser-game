// GameScene.js — Main gameplay scene
// Supports two modes:
//   solo:        full local game (wave system, zombie AI on client)
//   multiplayer: server-authoritative (server runs AI, client renders state)

class GameScene extends Phaser.Scene {
  constructor() {
    super({ key: 'GameScene' });
  }

  // ─── Lifecycle ──────────────────────────────────────────────

  create(data) {
    data = data || {};
    this.isSolo = data.solo !== false;
    this.myPlayerId = data.playerId || 'local';
    this.myName = data.playerName || 'Player';
    this.colorIndex = data.colorIndex || 0;
    // Track player count for spawn formula (server state updates this)
    this.playerCount = 1;

    // Game state
    this.score = 0;
    this.gameOver = false;
    this.waveTransitioning = false;

    // Systems (solo mode)
    this.weaponSystem = new WeaponSystem();
    this.waveSystem = new WaveSystem();

    // Collections
    this.zombies = [];
    this.weaponDrops = null;     // physics group (created in _setupPhysics)
    this.remotePlayers = new Map();

    const W = this.scale.width;
    const H = this.scale.height;

    this._preloadTextures();

    this._buildMap(W, H);
    this._setupPhysics();
    this._setupFireballs();

    // Local player
    this.player = new Player(this, W / 2, H / 2, {
      colorIndex: this.colorIndex,
      name: this.myName,
      isRemote: false,
    });

    // Bullet pool
    this.bulletPool = new BulletPool(this);

    this._setupInput();
    this._setupCollisions();

    // Touch controls
    this.touchControls = new TouchControls();
    this.touchControls.onWeaponSwitch = () => {
      this.weaponSystem.cycleNext();
      this._emitUIState();
    };
    // Removed: health buy button replaced by upgrade UI
    this.touchControls.create();

    if (this.isSolo) {
      this._startWave(1);
    } else {
      this._setupMultiplayer();
    }

    this._emitUIState();
    console.log(`[GameScene] Started (${this.isSolo ? 'SOLO' : 'MULTIPLAYER'})`);
  }

  update(time, delta) {
    if (this.gameOver) return;

    if (this.isSolo) {
      this._updateSolo(time, delta);
    } else {
      this._updateMultiplayer(time, delta);
    }

    // Bullet bounds cleanup
    this.bulletPool.updateAll({
      left: 0, right: this.scale.width,
      top: 0, bottom: this.scale.height
    });

    // Fireball bounds cleanup
    this._cleanupFireballs();

    // Update reload bar
    this._updateReloadBar(time);

    // Emit UI every ~100ms
    if (!this._lastUIEmit || time - this._lastUIEmit > 100) {
      this._emitUIState();
      this._lastUIEmit = time;
    }

    // Continuous shooting (machinegun hold)
    if (this.isShooting || (this.touchControls.active && this.touchControls.isShooting)) {
      this._tryShoot(time);
    }

    // Check player death
    if (!this.player.alive) {
      this._triggerGameOver();
    }
  }

  // ─── SOLO Update ────────────────────────────────────────────

  _updateSolo(time, delta) {
    this.player.update(
      this.cursors, this.wasd,
      this.input.activePointer,
      this.touchControls
    );

    const pos = this.player.getPosition();
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (!z.alive || !z.sprite.active) {
        this.zombies.splice(i, 1);
        continue;
      }
      z.update(pos.x, pos.y, this.walls);
    }

    // Pickup check is handled by physics overlap now

    // Wave completion
    if (this.waveSystem.waveComplete && !this.waveTransitioning) {
      this.waveTransitioning = true;
      this._onWaveComplete();
    }
  }

  // ─── MULTIPLAYER Update ──────────────────────────────────────

  _updateMultiplayer(time, delta) {
    if (time - (this._lastInputSend || 0) > 33) {
      const iv = this.player.getInputVector(this.cursors, this.wasd, this.touchControls);
      const shooting = this.isShooting || (this.touchControls.active && this.touchControls.isShooting);
      gameNetwork.sendInput(iv.x, iv.y, shooting, this.weaponSystem.currentKey);
      this._lastInputSend = time;
    }

    this.player.update(
      this.cursors, this.wasd,
      this.input.activePointer,
      this.touchControls
    );
  }

  _onGameState(state) {
    const seenIds = new Set();
    for (const pData of state.players) {
      seenIds.add(pData.id);
      if (pData.id === this.myPlayerId) {
        if (pData.health !== undefined) {
          this.player.health = pData.health;
          this.player.alive = pData.alive;
        }
        continue;
      }
      if (!this.remotePlayers.has(pData.id)) {
        const rp = new Player(this, pData.x, pData.y, {
          colorIndex: pData.colorIndex || 0,
          name: pData.name,
          isRemote: true,
        });
        rp.sprite.body.enable = false;
        this.remotePlayers.set(pData.id, rp);
      }
      const rp = this.remotePlayers.get(pData.id);
      rp.updateRemote(pData.x, pData.y);
      rp.health = pData.health;
      rp.alive = pData.alive;
      if (!pData.alive) rp.sprite.setAlpha(0.3);
    }

    for (const [id, rp] of this.remotePlayers.entries()) {
      if (!seenIds.has(id)) { rp.destroy(); this.remotePlayers.delete(id); }
    }

    const serverZombieIds = new Set(state.zombies.map(z => z.id));
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (!serverZombieIds.has(z.id)) {
        if (z.alive) z.die();
        this.zombies.splice(i, 1);
      }
    }

    for (const zData of state.zombies) {
      if (!zData.alive) continue;
      let z = this.zombies.find(zz => zz.id === zData.id);
      if (!z) {
        z = new FastZombie(this, zData.x, zData.y, 80, zData.id);
        z.sprite.body.enable = false;
        this.zombies.push(z);
      }
      z.setServerPosition(zData.x, zData.y);
    }

    // Sync player count from server state for spawn formula
    this.playerCount = state.players ? state.players.length : 1;

    this.score = state.sharedScore || 0;
    this.waveSystem.wave = state.wave || 1;
    this.waveSystem.zombiesRequired = state.zombiesTotal || 0;
    this.waveSystem.zombiesKilled = (state.zombiesTotal || 0) - (state.zombiesLeft || 0);
  }

  // ─── Multiplayer Setup ───────────────────────────────────────

  _setupMultiplayer() {
    gameNetwork.on('gameState', (data) => {
      if (!this.gameOver) this._onGameState(data);
    });

    gameNetwork.on('playerShot', (data) => {
      if (data.id === this.myPlayerId) return;
      const weapon = WEAPONS[data.weaponKey] || WEAPONS.PISTOL;
      for (let p = 0; p < weapon.pellets; p++) {
        this.bulletPool.fire(
          data.x, data.y, data.angle,
          weapon.bulletSpeed, weapon.bulletColor,
          weapon.bulletSize, weapon.damage, weapon.spread
        );
      }
    });

    gameNetwork.on('weaponDrop', (data) => this._spawnWeaponDrop(data.x, data.y, data.weaponKey));
    gameNetwork.on('waveStart', (data) => this.events.emit('waveStart', data.wave));
    gameNetwork.on('waveComplete', (data) => this.events.emit('waveComplete', data.wave));
    gameNetwork.on('gameOver', (data) => { this.score = data.score; this._triggerGameOver(); });
    gameNetwork.on('playerLeft', ({ id }) => {
      const rp = this.remotePlayers.get(id);
      if (rp) { rp.destroy(); this.remotePlayers.delete(id); }
    });
  }

  // ─── Texture Pre-generation ──────────────────────────────────

  _preloadTextures() {
    // Zombie
    if (!this.textures.exists('zombie_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x558b2f, 1); g.fillCircle(18, 18, 13);
      g.fillStyle(0x33691e, 0.8); g.fillCircle(13, 14, 5);
      g.fillStyle(0xff1744, 1); g.fillCircle(13, 14, 3); g.fillCircle(23, 14, 3);
      g.fillStyle(0x212121, 1); g.fillRect(12, 21, 12, 3);
      g.generateTexture('zombie_tex', 36, 36);
      g.destroy();
    }

    // Player textures
    const COLORS = [0x4fc3f7, 0xff5252, 0x69f0ae, 0xffeb3b];
    COLORS.forEach((color, i) => {
      const key = `player_tex_${i}`;
      if (!this.textures.exists(key)) {
        const lighter = Phaser.Display.Color.IntegerToColor(color);
        lighter.lighten(30);
        const g = this.make.graphics({ x: 0, y: 0, add: false });
        g.fillStyle(color, 1); g.fillCircle(20, 20, 14);
        g.fillStyle(lighter.color, 0.6); g.fillCircle(15, 15, 6);
        g.fillStyle(0x000000, 0.7); g.fillCircle(30, 20, 4);
        g.generateTexture(key, 40, 40);
        g.destroy();
      }
    });

    // Bullet textures
    [{ name: 'bullet_small', r: 3 }, { name: 'bullet_medium', r: 4 }, { name: 'bullet_large', r: 5 }]
      .forEach(({ name, r }) => {
        if (!this.textures.exists(name)) {
          const d = r * 2 + 4;
          const g = this.make.graphics({ x: 0, y: 0, add: false });
          g.fillStyle(0xffffff, 1); g.fillCircle(d / 2, d / 2, r);
          g.generateTexture(name, d, d);
          g.destroy();
        }
      });

    // Fireball texture
    if (!this.textures.exists('fireball_tex')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      // Outer glow
      g.fillStyle(0xff6600, 0.4); g.fillCircle(12, 12, 12);
      // Core
      g.fillStyle(0xff8800, 0.85); g.fillCircle(12, 12, 8);
      // Hot center
      g.fillStyle(0xffcc00, 1); g.fillCircle(12, 12, 5);
      g.generateTexture('fireball_tex', 24, 24);
      g.destroy();
    }

    console.log('[GameScene] All textures pre-generated OK');
  }

  // ─── Fireball System ─────────────────────────────────────────

  _setupFireballs() {
    this.fireballs = this.physics.add.group({ maxSize: 50, runChildUpdate: false });
  }

  /**
   * Called by TankZombie via `this.scene.spawnFireball(...)`.
   */
  spawnFireball(fromX, fromY, toX, toY, damage, speed) {
    // Reuse or create
    let fb = this.fireballs.getFirstDead(false);
    if (!fb) {
      fb = this.physics.add.sprite(fromX, fromY, 'fireball_tex');
      this.fireballs.add(fb);
    }
    fb.setActive(true).setVisible(true).setPosition(fromX, fromY);
    fb.setDepth(9);
    fb.setData('damage', damage);
    fb.body.enable = true;

    const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
    fb.body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    fb.setRotation(angle);

    // Fireball hits player
    this.physics.add.overlap(this.player.sprite, fb, () => {
      if (!fb.active || !this.player.alive) return;
      this._killFireball(fb);
      const dmg = fb.getData('damage') || 1;
      this.player.takeDamage(dmg);
      // Knockback
      const kx = this.player.sprite.x - fromX;
      const ky = this.player.sprite.y - fromY;
      const kLen = Math.sqrt(kx * kx + ky * ky) || 1;
      this.player.sprite.body.setVelocity(
        (kx / kLen) * 180,
        (ky / kLen) * 180
      );
      this.time.delayedCall(150, () => {
        if (this.player.sprite && this.player.sprite.body) {
          this.player.sprite.body.setVelocity(0, 0);
        }
      });
    });

    // Fireball hits wall
    this.physics.add.collider(fb, this.walls, () => {
      this._killFireball(fb);
    });

    return fb;
  }

  _killFireball(fb) {
    if (!fb || !fb.active) return;
    fb.setActive(false).setVisible(false);
    fb.body.setVelocity(0, 0);
    fb.body.enable = false;
  }

  _cleanupFireballs() {
    const W = this.scale.width;
    const H = this.scale.height;
    this.fireballs.getChildren().forEach(fb => {
      if (!fb.active) return;
      if (fb.x < -20 || fb.x > W + 20 || fb.y < -20 || fb.y > H + 20) {
        this._killFireball(fb);
      }
    });
  }

  // ─── Reload Bar ──────────────────────────────────────────────

  _updateReloadBar(time) {
    this.events.emit('reloadUpdate', {
      isReloading: this.weaponSystem.isReloading,
      progress: this.weaponSystem.reloadProgress
    });
  }

  // ─── Spawn System ────────────────────────────────────────────

  _startWave(waveNum) {
    this.waveSystem.startWave(waveNum);
    this.waveTransitioning = false;

    if (this.spawnTimer) { this.spawnTimer.destroy(); this.spawnTimer = null; }

    // MODIFIED spawn formula: (wave×3) + (players×2)
    const players = this.playerCount || 1;
    const totalZombies = (waveNum * 3) + (players * 2);

    // Boss count: wave 1-3=1, 4-6=2, 7-9=3, 10+=4 (max 4)
    const bossCount = Math.min(4, 1 + Math.floor((waveNum - 1) / 3));
    const hordeCount = Math.max(1, totalZombies - bossCount);

    // Store quotas for _spawnZombie
    this._bossLeft = bossCount;
    this._hordeLeft = hordeCount;
    this._lastWaveBossCount = bossCount;

    // Override WaveSystem's zombiesRequired with new formula
    this.waveSystem.zombiesRequired = totalZombies;
    this.waveSystem.zombiesKilled = 0;
    this.waveSystem.zombiesSpawned = 0;
    this.waveSystem.waveComplete = false;
    this.waveSystem.waveActive = true;

    const spawnDelay = this.waveSystem.spawnInterval;
    console.log(`[GameScene] Wave ${waveNum}: ${hordeCount} horde + ${bossCount} boss = ${totalZombies} total`);

    this.spawnTimer = this.time.addEvent({
      delay: spawnDelay,
      callback: this._spawnZombie,
      callbackScope: this,
      loop: true
    });

    this.events.emit('waveStart', waveNum);
    this._emitUIState();
  }

  _onPickupWeapon(player, drop) {
    console.log('[Pickup] Triggered!', drop.weaponKey);
    if (!drop.active) return;

    // Equip and add ammo
    const result = this.weaponSystem.pickUp(drop.weaponKey);

    // UI Feedback
    this.cameras.main.flash(200, 255, 255, 100, false);
    const wName = WEAPONS[drop.weaponKey].name.toUpperCase();
    if (result.wasOwned) {
      this.events.emit('showNotification', {
        message: `🎉 ${this.myName} +50% Ammo: ${wName}!`,
        color: '#00e5ff',
        duration: 2000
      });
    } else {
      this.events.emit('showNotification', {
        message: `🎉 ${this.myName} picked up ${wName}!`,
        color: '#ffcc00',
        duration: 2500
      });
    }

    // Network sync
    if (!this.isSolo) gameNetwork.pickupWeapon(drop.weaponKey);

    // Destroy the drop
    drop.destroy();

    this._emitUIState();
  }

  _onWaveComplete() {
    if (this.spawnTimer) { this.spawnTimer.destroy(); this.spawnTimer = null; }
    this.events.emit('waveComplete', this.waveSystem.wave);

    // Apply AUTO weapon upgrade (replaces manual upgrade shop)
    const totalZombies = this.waveSystem.zombiesRequired;
    const bossCount = this._lastWaveBossCount || 0;
    this.weaponSystem.applyWaveAutoUpgrade(
      this.waveSystem.wave, totalZombies, bossCount
    );
    console.log(`[GameScene] Wave ${this.waveSystem.wave} complete! Auto-upgrade applied.`);

    this.time.delayedCall(3000, () => {
      this._startWave(this.waveSystem.wave + 1);
    });
  }

  // MODIFIED: Spawn formula (wave×3)+(players×2), 70% horde / 30% boss (min 1, max 4)
  _spawnZombie() {
    if (!this.waveSystem.shouldSpawnMore()) {
      if (this.spawnTimer) { this.spawnTimer.destroy(); this.spawnTimer = null; }
      return;
    }

    const { x, y } = this._getSpawnPosition();
    const wave = this.waveSystem.wave;

    // Decide horde vs boss based on remaining quota
    const isBoss = (this._bossLeft > 0) &&
      (this._hordeLeft <= 0 || Math.random() < 0.30);

    let zombie;
    try {
      if (isBoss) {
        zombie = new BossZombie(this, x, y, wave);
        this._bossLeft = Math.max(0, this._bossLeft - 1);
      } else {
        zombie = new HordeZombie(this, x, y);
        this._hordeLeft = Math.max(0, this._hordeLeft - 1);
      }
    } catch (err) {
      console.error('[GameScene] Failed to create Zombie:', err);
      return;
    }

    // Zombie collides with walls (won't walk through)
    this.physics.add.collider(zombie.sprite, this.walls);

    // Zombie-zombie separation
    this.zombies.forEach(other => {
      if (other.alive && other.sprite && other.sprite.active) {
        this.physics.add.collider(zombie.sprite, other.sprite);
      }
    });

    this.zombies.push(zombie);
    this.waveSystem.onZombieSpawned();

    // Bullet collision
    this._registerZombieBulletCollision(zombie);

    // Player-zombie touch = take damage
    this.physics.add.overlap(this.player.sprite, zombie.sprite, () => {
      if (!zombie.alive) return;
      const hit = this.player.takeDamage(1);
      if (hit) {
        zombie.die();
        this._onZombieDied(zombie, true);
      }
    });
  }

  _registerZombieBulletCollision(zombie) {
    this.physics.add.overlap(
      this.bulletPool.group,
      zombie.sprite,
      (bulletSprite, zombieSprite) => {
        if (!zombie.alive || !bulletSprite.active) return;
        const dmg = bulletSprite.getData('damage') || 1;
        const knockback = WEAPONS[this.weaponSystem.currentKey]?.knockback || 8;
        const pierce = bulletSprite.getData('pierce') || 1;

        // Apply knockback
        zombie.applyKnockback(bulletSprite.x, bulletSprite.y, knockback);

        // Pierce logic: only kill bullet when pierceLeft reaches 0
        const pierceLeft = (bulletSprite.getData('pierceLeft') ?? pierce) - 1;
        bulletSprite.setData('pierceLeft', pierceLeft);
        if (pierceLeft <= 0) {
          this.bulletPool.killBullet(bulletSprite);
        }

        const killed = zombie.takeDamage(dmg);
        if (killed) {
          this._onZombieDied(zombie, false);
        }
      }
    );
  }

  _onZombieDied(zombie, byContact) {
    if (zombie._scored) return;
    zombie._scored = true;

    // Boss zombies worth more points
    const points = zombie.type === 'boss' ? 30 : 10;
    this.score += points;
    this.waveSystem.onZombieKilled();

    // 15% weapon drop
    if (Math.random() < 0.15) {
      this._spawnWeaponDrop(zombie.sprite.x, zombie.sprite.y);
    }

    // 10% ammo drop for a random owned weapon
    if (Math.random() < 0.10) {
      const ownedNonPistol = this.weaponSystem.ownedWeapons.filter(k => k !== 'PISTOL');
      if (ownedNonPistol.length > 0) {
        const dropKey = ownedNonPistol[Phaser.Math.Between(0, ownedNonPistol.length - 1)];
        this.weaponSystem.addAmmoDrop(dropKey);
        this.events.emit('showNotification', `+Ammo for ${WEAPONS[dropKey].name}!`, '#00e5ff');
      }
    }

    this._emitUIState();
  }

  _getSpawnPosition() {
    const W = this.scale.width;
    const H = this.scale.height;
    const side = Phaser.Math.Between(0, 3);
    const margin = 30;
    switch (side) {
      case 0: return { x: Phaser.Math.Between(0, W), y: -margin };
      case 1: return { x: Phaser.Math.Between(0, W), y: H + margin };
      case 2: return { x: -margin, y: Phaser.Math.Between(0, H) };
      case 3: return { x: W + margin, y: Phaser.Math.Between(0, H) };
    }
  }

  // ─── Map Building ────────────────────────────────────────────

  _buildMap(W, H) {
    this.walls = this.physics.add.staticGroup();

    const floor = this.add.graphics().setDepth(0);
    floor.fillStyle(0x16213e, 1);
    floor.fillRect(0, 0, W, H);
    floor.lineStyle(1, 0x1a2a4a, 0.5);
    for (let x = 0; x < W; x += 40) { floor.moveTo(x, 0); floor.lineTo(x, H); }
    for (let y = 0; y < H; y += 40) { floor.moveTo(0, y); floor.lineTo(W, y); }
    floor.strokePath();

    // Invisible boundary walls
    this._addWall(-10, H / 2, 20, H);
    this._addWall(W + 10, H / 2, 20, H);
    this._addWall(W / 2, -10, W, 20);
    this._addWall(W / 2, H + 10, W, 20);

    const border = this.add.graphics().setDepth(1);
    border.lineStyle(3, 0x3a4a6a, 1);
    border.strokeRect(2, 2, W - 4, H - 4);

    this._getObstacleLayout(W, H).forEach(ob => {
      this._addVisibleWall(ob.x, ob.y, ob.w, ob.h, ob.color || 0x2a3a5a);
    });
  }

  _getObstacleLayout(W, H) {
    return [
      { x: 160, y: 120, w: 80, h: 20 },
      { x: 160, y: 170, w: 20, h: 80 },
      { x: W - 160, y: 120, w: 80, h: 20 },
      { x: W - 160, y: 170, w: 20, h: 80 },
      { x: 160, y: H - 120, w: 80, h: 20 },
      { x: 160, y: H - 170, w: 20, h: 80 },
      { x: W - 160, y: H - 120, w: 80, h: 20 },
      { x: W - 160, y: H - 170, w: 20, h: 80 },
      { x: W / 2, y: H / 2 - 100, w: 20, h: 80 },
      { x: W / 2, y: H / 2 + 100, w: 20, h: 80 },
      { x: W / 2 - 100, y: H / 2, w: 80, h: 20 },
      { x: W / 2 + 100, y: H / 2, w: 80, h: 20 },
    ];
  }

  _addWall(x, y, w, h) {
    const wall = this.add.rectangle(x, y, w, h, 0x000000, 0);
    this.physics.add.existing(wall, true);
    this.walls.add(wall);
  }

  _addVisibleWall(x, y, w, h, color) {
    const gfx = this.add.graphics().setDepth(2);
    gfx.fillStyle(color, 1);
    gfx.fillRect(x - w / 2, y - h / 2, w, h);
    gfx.lineStyle(2, 0x4a6a9a, 0.8);
    gfx.strokeRect(x - w / 2, y - h / 2, w, h);
    const wall = this.add.rectangle(x, y, w, h, color, 0);
    this.physics.add.existing(wall, true);
    this.walls.add(wall);
  }

  // ─── Physics & Input ─────────────────────────────────────────

  _setupPhysics() {
    this.physics.world.setBounds(0, 0, this.scale.width, this.scale.height);
    this.weaponDrops = this.physics.add.group();
  }

  _setupCollisions() {
    this.physics.add.collider(this.player.sprite, this.walls);

    // Weapon pickup overlap
    this.physics.add.overlap(
      this.player.sprite,
      this.weaponDrops,
      this._onPickupWeapon,
      null,
      this
    );
  }

  _setupInput() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = {
      up: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };

    // G — cycle weapon
    this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.G)
      .on('down', () => { this.weaponSystem.cycleNext(); this._emitUIState(); });

    // R — reload (or restart when game over)
    this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R)
      .on('down', () => {
        if (this.gameOver) {
          this._restartGame();
        } else {
          const reloaded = this.weaponSystem.startReload(this);
          if (reloaded) {
            this.events.emit('showNotification', 'Reloading...', '#aaffaa');
          }
        }
      });

    // U key intentionally removed (no upgrade shop)

    // Mouse shooting
    this.isShooting = false;
    this.input.on('pointerdown', (pointer) => {
      if (pointer.leftButtonDown()) {
        this.isShooting = true;
        this._tryShoot(this.time.now);
      }
    });
    this.input.on('pointerup', () => { this.isShooting = false; });
  }

  // ─── Shooting ────────────────────────────────────────────────

  _tryShoot(now) {
    if (this.gameOver || !this.player.alive) return;
    if (!this.weaponSystem.canFire(now)) {
      // Auto-reload when empty
      if (this.weaponSystem.currentAmmo === 0 && !this.weaponSystem.isReloading) {
        const reloaded = this.weaponSystem.startReload(this);
        if (reloaded) this.events.emit('showNotification', 'Reloading...', '#aaffaa');
      }
      return;
    }

    const weapon = this.weaponSystem.current;
    this.weaponSystem.fired(now);

    const pos = this.player.getPosition();
    let angle;
    if (this.touchControls.active) {
      angle = this._getAutoAimAngle(pos.x, pos.y) ?? this.player.sprite.rotation;
    } else {
      angle = this.player.getAimAngle(this.input.activePointer);
    }

    const offsetX = Math.cos(angle) * 18;
    const offsetY = Math.sin(angle) * 18;

    // Machinegun: apply movement penalty while firing
    if (this.weaponSystem.isMachinegunFiring) {
      // handled in Player.update() via scene reference
      // Flag stays true for this frame, cleared each update cycle
    }

    for (let p = 0; p < weapon.pellets; p++) {
      const bullet = this.bulletPool.fire(
        pos.x + offsetX, pos.y + offsetY,
        angle, weapon.bulletSpeed, weapon.bulletColor,
        weapon.bulletSize, weapon.damage, weapon.spread,
        weapon.range,   // NEW: range limit in pixels
        weapon.pierce   // NEW: pierce count
      );
      // Bullet destroyed by wall
      this.physics.add.collider(bullet, this.walls, () => {
        this.bulletPool.killBullet(bullet);
      });
    }

    // Clear machinegun flag after shot (re-set next frame if still holding)
    if (this.weaponSystem.currentKey !== 'MACHINEGUN') {
      this.weaponSystem.clearMachinegunFiring();
    }

    if (!this.isSolo) {
      gameNetwork.sendShoot(angle, this.weaponSystem.currentKey);
    }

    const shakeMag = weapon.pellets > 1 ? 0.006 : 0.003;
    this.cameras.main.shake(60, shakeMag);
  }

  _getAutoAimAngle(px, py) {
    let nearestDist = 400;
    let nearestAngle = null;
    for (const z of this.zombies) {
      if (!z.alive) continue;
      const dx = z.sprite.x - px;
      const dy = z.sprite.y - py;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestAngle = Math.atan2(dy, dx);
      }
    }
    return nearestAngle;
  }

  // ─── Weapon Drops ────────────────────────────────────────────

  _spawnWeaponDrop(x, y, forceKey) {
    const keys = forceKey
      ? [forceKey]
      : Object.keys(WEAPONS).filter(k => k !== 'PISTOL');
    const key = keys[Phaser.Math.Between(0, keys.length - 1)];
    const drop = new WeaponDrop(this, x, y, key);
    this.weaponDrops.add(drop);
  }

  // Weapon pickup handled by physics overlap callback (_onPickupWeapon)

  // REMOVED: tryUpgrade() — no manual upgrade shop (auto-upgrade on wave complete)

  // ─── Game Over / Restart ────────────────────────────────────

  _triggerGameOver() {
    if (this.gameOver) return;
    this.gameOver = true;

    if (this.spawnTimer) { this.spawnTimer.destroy(); this.spawnTimer = null; }

    this.zombies.forEach(z => {
      if (z.alive && z.sprite && z.sprite.body) z.sprite.body.setVelocity(0, 0);
    });

    if (this.player.sprite && this.player.sprite.body) {
      this.player.sprite.body.setVelocity(0, 0);
    }

    this.cameras.main.flash(500, 255, 0, 0, false);
    this.touchControls.destroy();
    this.events.emit('gameOver', this.score);
  }

  _restartGame() {
    this.zombies.forEach(z => z.destroy());
    this.zombies = [];
    this.drops.forEach(d => d.destroy());
    this.drops = [];
    this.remotePlayers.forEach(rp => rp.destroy());
    this.remotePlayers.clear();
    this.bulletPool.destroy();
    if (this.spawnTimer) { this.spawnTimer.destroy(); this.spawnTimer = null; }

    if (this.isSolo) {
      this.scene.stop('UIScene');
      this.scene.restart({ solo: true, playerName: this.myName, colorIndex: this.colorIndex });
      this.time.delayedCall(100, () => { this.scene.launch('UIScene'); });
    } else {
      this.scene.stop('UIScene');
      this.scene.start('LobbyScene');
    }
  }

  // ─── UI Communication ────────────────────────────────────────

  _emitUIState() {
    const ws = this.weaponSystem;
    const ammo = ws.currentAmmo;

    this.events.emit('uiUpdate', {
      score: this.score,
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      wave: this.waveSystem.wave,
      weaponName: ws.current.name,
      ownedWeapons: ws.ownedWeapons.map(k => WEAPONS[k].name),
      zombiesLeft: Math.max(0, this.waveSystem.zombiesRequired - this.waveSystem.zombiesKilled),
      zombiesTotal: this.waveSystem.zombiesRequired,
      solo: this.isSolo,
      connected: gameNetwork.connected,
      // Ammo
      ammo: ammo === Infinity ? '∞' : ammo,
      maxAmmo: ws.maxAmmo === Infinity ? '∞' : ws.maxAmmo,
      isReloading: ws.isReloading,
      // (Upgrade system removed — auto-upgrade results are baked into ws.current stats)
    });
  }
}
