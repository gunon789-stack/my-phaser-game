// Zombie.js — Base Zombie + HordeZombie (Type 1) + BossZombie (Type 2)

// ─── Base Zombie ─────────────────────────────────────────────────────────────

class Zombie {
  /**
   * @param {Phaser.Scene} scene
   * @param {number} x
   * @param {number} y
   * @param {number} [speed=80]
   * @param {number|string} [id]  - server zombie id (multiplayer)
   */
  constructor(scene, x, y, speed, id) {
    this.scene = scene;
    this.speed = speed || 80;
    this.alive = true;
    this.hp = 100;
    this.maxHp = 100;
    this.id = id ?? -1;
    this._scored = false;
    this.type = 'horde'; // 'horde' | 'boss'

    this._ensureTexture(scene);
    this.sprite = scene.physics.add.sprite(x, y, 'zombie_tex');
    this._applyVisuals();
    this.sprite.setDepth(8);
    this.sprite.body.setSize(26, 26);
    this.sprite.setData('ref', this);
  }

  _ensureTexture(scene) {
    if (!scene.textures.exists('zombie_tex')) {
      const g = scene.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x558b2f, 1); g.fillCircle(18, 18, 13);
      g.fillStyle(0x33691e, 0.8); g.fillCircle(13, 14, 5); g.fillCircle(23, 22, 4);
      g.fillStyle(0xff1744, 1); g.fillCircle(13, 14, 3); g.fillCircle(23, 14, 3);
      g.fillStyle(0x212121, 1); g.fillRect(12, 21, 12, 3);
      g.generateTexture('zombie_tex', 36, 36);
      g.destroy();
    }
  }

  // Override in subclasses to apply type-specific tints/scale
  _applyVisuals() {
    this.sprite.clearTint();
  }

  /**
   * Solo AI update — moves toward target.
   * @param {number} targetX
   * @param {number} targetY
   * @param {Phaser.GameObjects.Group} [walls]
   */
  update(targetX, targetY, walls) {
    if (!this.alive) return;
    const angle = Phaser.Math.Angle.Between(
      this.sprite.x, this.sprite.y,
      targetX, targetY
    );
    this.sprite.body.setVelocity(
      Math.cos(angle) * this.speed,
      Math.sin(angle) * this.speed
    );
    this.sprite.setRotation(angle);
  }

  /**
   * Multiplayer: update position from server data with lerp.
   */
  setServerPosition(x, y) {
    if (!this.alive) return;
    this.sprite.x = Phaser.Math.Linear(this.sprite.x, x, 0.35);
    this.sprite.y = Phaser.Math.Linear(this.sprite.y, y, 0.35);
    const dx = x - this.sprite.x;
    const dy = y - this.sprite.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      this.sprite.setRotation(Math.atan2(dy, dx));
    }
    this.sprite.body.setVelocity(0, 0);
  }

  takeDamage(amount) {
    if (!this.alive) return false;
    this.hp -= amount;
    // Flash white on hit (knockback visual)
    this.sprite.setTint(0xffffff);
    this.scene.time.delayedCall(80, () => {
      if (this.sprite && this.sprite.active) this._applyVisuals();
    });
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    return false;
  }

  /**
   * Push zombie back by `power` pixels away from bullet origin.
   */
  applyKnockback(bx, by, power) {
    if (!this.alive || !this.sprite) return;
    const angle = Phaser.Math.Angle.Between(bx, by, this.sprite.x, this.sprite.y);
    this.sprite.x += Math.cos(angle) * power;
    this.sprite.y += Math.sin(angle) * power;
  }

  die() {
    this.alive = false;
    if (this.sprite && this.sprite.body) this.sprite.body.setVelocity(0, 0);
    this.scene.tweens.add({
      targets: this.sprite,
      alpha: 0,
      scaleX: 1.6,
      scaleY: 1.6,
      duration: 200,
      onComplete: () => {
        if (this.sprite) this.sprite.destroy();
      }
    });
  }

  destroy() {
    if (this.sprite && this.sprite.active) this.sprite.destroy();
  }

  get x() { return this.sprite ? this.sprite.x : 0; }
  get y() { return this.sprite ? this.sprite.y : 0; }
}

// ─── Horde Zombie (Type 1) — slow but numerous ───────────────────────────────

class HordeZombie extends Zombie {
  constructor(scene, x, y, speed, id) {
    // Speed clamped 60–80 (slow horde movement)
    super(scene, x, y, Math.max(60, Math.min(80, speed || 70)), id);
    this.type = 'horde';
    this.hp = 100;  // 1 hit kill with base damage
    this.maxHp = 100;
  }

  _applyVisuals() {
    // Dark green
    if (this.sprite && this.sprite.active) {
      this.sprite.setTint(0x2d6a1e);
    }
  }
}

// Keep FastZombie as alias so multiplayer _onGameState still works
const FastZombie = HordeZombie;

// ─── Boss Zombie (Type 2) — slow tank, shoots fireballs, scales with wave ─────

class BossZombie extends Zombie {
  /**
   * @param {number} wave  - current wave number for HP/speed/cooldown scaling
   */
  constructor(scene, x, y, wave, id) {
    // Speed: 30 + wave*0.5, max 50
    const speed = Math.min(50, 30 + (wave || 1) * 0.5);
    super(scene, x, y, speed, id);
    this.type = 'boss';
    this.sprite.setScale(1.35); // Bigger sprite

    // HP: 5 + floor(wave/3), max 15  (each 'hit' = baseDamage=1)
    const hp = Math.min(15, 5 + Math.floor((wave || 1) / 3));
    this.hp = hp;
    this.maxHp = hp;

    // Fireball settings
    this.fireballCooldown = 0;
    // Cooldown: 4000 - wave*50, min 1500ms
    this.fireballDelay = Math.max(1500, 4000 - (wave || 1) * 50);
    this.fireballSpeed = 200;
    this.fireballDamage = 1;   // 1 heart
    this.fireballRange = 400; // increased range
  }

  _applyVisuals() {
    // Dark red / purple tint
    if (this.sprite && this.sprite.active) {
      this.sprite.setTint(0xcc2244);
    }
  }

  update(targetX, targetY, walls) {
    super.update(targetX, targetY, walls);

    const now = this.scene.time.now;
    if (now >= this.fireballCooldown) {
      const dx = targetX - this.sprite.x;
      const dy = targetY - this.sprite.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= this.fireballRange) {
        if (this._canSeeTarget(targetX, targetY, walls)) {
          this._shootFireball(targetX, targetY);
          this.fireballCooldown = now + this.fireballDelay;
        }
      }
    }
  }

  _canSeeTarget(tx, ty, walls) {
    if (!walls) return true;
    const sx = this.sprite.x;
    const sy = this.sprite.y;
    const dx = tx - sx;
    const dy = ty - sy;
    const steps = 12;
    const wallChildren = walls.getChildren ? walls.getChildren() : [];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const cx = sx + dx * t;
      const cy = sy + dy * t;
      for (const wall of wallChildren) {
        const b = wall.body || (wall.getBounds ? wall.getBounds() : null);
        if (!b) continue;
        const bx = b.x !== undefined ? b.x : (wall.x - wall.width / 2);
        const by = b.y !== undefined ? b.y : (wall.y - wall.height / 2);
        const bw = b.width || wall.width;
        const bh = b.height || wall.height;
        if (cx >= bx && cx <= bx + bw && cy >= by && cy <= by + bh) return false;
      }
    }
    return true;
  }

  _shootFireball(tx, ty) {
    if (!this.scene || !this.alive) return;
    if (this.scene.spawnFireball) {
      this.scene.spawnFireball(this.sprite.x, this.sprite.y, tx, ty, this.fireballDamage, this.fireballSpeed);
    }
  }
}

// Keep TankZombie as alias for any existing multiplayer references
const TankZombie = BossZombie;
