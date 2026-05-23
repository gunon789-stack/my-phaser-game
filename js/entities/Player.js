// Player.js - Player entity, movement, rendering, supports multiplayer colors

/**
 * Player colors for each player slot.
 * Index 0 = local player (blue), 1 = red, 2 = green, 3 = yellow.
 */
const PLAYER_COLORS_HEX = [0x4fc3f7, 0xff5252, 0x69f0ae, 0xffeb3b];

class Player {
  /**
   * @param {Phaser.Scene} scene
   * @param {number} x
   * @param {number} y
   * @param {object} [opts]
   * @param {number} [opts.colorIndex=0] - Which player color slot (0–3)
   * @param {string} [opts.name='']      - Name label shown above sprite
   * @param {boolean} [opts.isRemote=false] - True for other players (no input)
   */
  constructor(scene, x, y, opts = {}) {
    this.scene = scene;
    this.speed = 180;
    this.maxHealth = 5;
    this.health = 5;
    this.invincible = false;
    this.invincibleDuration = 1000;
    this.invincibleTimer = 0;
    this.alive = true;
    this.isRemote = opts.isRemote || false;

    this.colorIndex = opts.colorIndex ?? 0;
    this.tintColor = PLAYER_COLORS_HEX[this.colorIndex] || 0x4fc3f7;
    this.playerName = opts.name || '';

    // Create player graphics texture (unique per color)
    this._createTexture(scene, this.colorIndex);

    // Physics sprite
    const texKey = `player_tex_${this.colorIndex}`;
    this.sprite = scene.physics.add.sprite(x, y, texKey);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setDepth(10);
    this.sprite.body.setSize(28, 28);

    // Name label
    if (this.playerName) {
      this.nameLabel = scene.add.text(x, y - 26, this.playerName, {
        fontSize: '10px',
        fontFamily: 'Courier New',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
      }).setOrigin(0.5).setDepth(12);
    }

    // Gun barrel indicator (only for local player)
    if (!this.isRemote) {
      this.barrelGfx = scene.add.graphics();
      this.barrelGfx.setDepth(11);
    }
  }

  /**
   * Create a unique colored texture for this player slot.
   * Each colorIndex gets its own texture key so all 4 can coexist.
   */
  _createTexture(scene, colorIndex) {
    const texKey = `player_tex_${colorIndex}`;
    if (scene.textures.exists(texKey)) return;

    const color = PLAYER_COLORS_HEX[colorIndex] || 0x4fc3f7;
    const lighter = Phaser.Display.Color.IntegerToColor(color);
    lighter.lighten(30);
    const lightHex = lighter.color;

    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    // Body
    g.fillStyle(color, 1);
    g.fillCircle(20, 20, 14);
    // Highlight
    g.fillStyle(lightHex, 0.6);
    g.fillCircle(15, 15, 6);
    // Direction dot
    g.fillStyle(0x000000, 0.7);
    g.fillCircle(30, 20, 4);
    g.generateTexture(texKey, 40, 40);
    g.destroy();
  }

  /**
   * Update local player: process keyboard + touch input, handle
   * invincibility flashing, draw barrel indicator.
   *
   * @param {Phaser.Types.Input.Keyboard.CursorKeys} cursors
   * @param {object} wasd
   * @param {Phaser.Input.Pointer} pointer
   * @param {TouchControls} [touch] - optional mobile controls
   */
  update(cursors, wasd, pointer, touch) {
    if (!this.alive || this.isRemote) return;

    const body = this.sprite.body;
    let vx = 0, vy = 0;

    // Keyboard input
    if (cursors.left.isDown || wasd.left.isDown) vx -= 1;
    if (cursors.right.isDown || wasd.right.isDown) vx += 1;
    if (cursors.up.isDown || wasd.up.isDown) vy -= 1;
    if (cursors.down.isDown || wasd.down.isDown) vy += 1;

    // Touch/joystick overlay input (if on mobile)
    if (touch && touch.active) {
      const m = touch.getMovement();
      if (Math.abs(m.x) > 0.05 || Math.abs(m.y) > 0.05) {
        vx = m.x;
        vy = m.y;
      }
    }

    // Normalize diagonal movement
    if (vx !== 0 && vy !== 0) {
      vx *= 0.7071;
      vy *= 0.7071;
    }

    body.setVelocity(vx * this.speed, vy * this.speed);

    // Aim toward mouse (desktop) or movement direction (mobile with no pointer)
    let angle;
    if (touch && touch.active) {
      // Auto-aim: face movement direction or default right
      angle = (vx !== 0 || vy !== 0)
        ? Math.atan2(vy, vx)
        : this.sprite.rotation;
    } else {
      angle = Phaser.Math.Angle.Between(
        this.sprite.x, this.sprite.y,
        pointer.worldX, pointer.worldY
      );
    }
    this.sprite.setRotation(angle);
    this._drawBarrel(angle);

    // Sync name label position
    if (this.nameLabel) {
      this.nameLabel.setPosition(this.sprite.x, this.sprite.y - 26);
    }

    // Invincibility flash
    if (this.invincible) {
      this.invincibleTimer -= this.scene.game.loop.delta;
      const flash = Math.floor(this.invincibleTimer / 80) % 2 === 0;
      this.sprite.setAlpha(flash ? 0.3 : 1.0);
      if (this.invincibleTimer <= 0) {
        this.invincible = false;
        this.sprite.setAlpha(1.0);
        this.sprite.clearTint();
      }
    }
  }

  /**
   * Update a remote player's position from server data (smooth lerp).
   * @param {number} x
   * @param {number} y
   * @param {number} [rotation]
   */
  updateRemote(x, y, rotation) {
    // Lerp toward server position for smoothness
    this.sprite.x = Phaser.Math.Linear(this.sprite.x, x, 0.25);
    this.sprite.y = Phaser.Math.Linear(this.sprite.y, y, 0.25);
    if (rotation !== undefined) this.sprite.setRotation(rotation);
    if (this.nameLabel) {
      this.nameLabel.setPosition(this.sprite.x, this.sprite.y - 26);
    }
  }

  _drawBarrel(angle) {
    if (!this.barrelGfx) return;
    this.barrelGfx.clear();
    const px = this.sprite.x;
    const py = this.sprite.y;
    const bx = px + Math.cos(angle) * 18;
    const by = py + Math.sin(angle) * 18;
    this.barrelGfx.lineStyle(3, 0xffffff, 0.85);
    this.barrelGfx.beginPath();
    this.barrelGfx.moveTo(px, py);
    this.barrelGfx.lineTo(bx, by);
    this.barrelGfx.strokePath();
  }

  getAimAngle(pointer) {
    return Phaser.Math.Angle.Between(
      this.sprite.x, this.sprite.y,
      pointer.worldX, pointer.worldY
    );
  }

  takeDamage(amount) {
    if (this.invincible || !this.alive) return false;
    this.health -= amount;
    this.invincible = true;
    this.invincibleTimer = this.invincibleDuration;
    this.sprite.setTint(0xff4444);
    this.scene.time.delayedCall(200, () => {
      if (this.sprite) this.sprite.clearTint();
    });
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
    }
    return true;
  }

  heal(amount) {
    if (this.health >= this.maxHealth) return false;
    this.health = Math.min(this.maxHealth, this.health + amount);
    this.sprite.setTint(0x00ff88);
    this.scene.time.delayedCall(300, () => {
      if (this.sprite) this.sprite.clearTint();
    });
    return true;
  }

  getPosition() {
    return { x: this.sprite.x, y: this.sprite.y };
  }

  /**
   * Get normalised input direction (used for sending to server).
   * @param {Phaser.Types.Input.Keyboard.CursorKeys} cursors
   * @param {object} wasd
   * @param {TouchControls} [touch]
   */
  getInputVector(cursors, wasd, touch) {
    let vx = 0, vy = 0;
    if (cursors.left.isDown || wasd.left.isDown) vx -= 1;
    if (cursors.right.isDown || wasd.right.isDown) vx += 1;
    if (cursors.up.isDown || wasd.up.isDown) vy -= 1;
    if (cursors.down.isDown || wasd.down.isDown) vy += 1;
    if (touch && touch.active) {
      const m = touch.getMovement();
      if (Math.abs(m.x) > 0.05) vx = m.x;
      if (Math.abs(m.y) > 0.05) vy = m.y;
    }
    if (vx !== 0 && vy !== 0) { vx *= 0.7071; vy *= 0.7071; }
    return { x: vx, y: vy };
  }

  destroy() {
    if (this.barrelGfx) this.barrelGfx.destroy();
    if (this.nameLabel) this.nameLabel.destroy();
    if (this.sprite) this.sprite.destroy();
  }
}
