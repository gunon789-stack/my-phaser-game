// Bullet.js — Bullet pool with range limiting and sniper pierce support

class BulletPool {
  constructor(scene) {
    this.scene = scene;
    this.group = scene.physics.add.group({
      maxSize: 300,
      runChildUpdate: false
    });
    this._ensureTextures(scene);
  }

  _ensureTextures(scene) {
    const sizes = { small: 3, medium: 4, large: 5 };
    Object.entries(sizes).forEach(([name, r]) => {
      const key = `bullet_${name}`;
      if (!scene.textures.exists(key)) {
        const d = r * 2 + 4;
        const g = scene.make.graphics({ x: 0, y: 0, add: false });
        g.fillStyle(0xffffff, 1);
        g.fillCircle(d / 2, d / 2, r);
        g.generateTexture(key, d, d);
        g.destroy();
      }
    });
  }

  _getTexKey(size) {
    if (size <= 3) return 'bullet_small';
    if (size <= 4) return 'bullet_medium';
    return 'bullet_large';
  }

  /**
   * Fire a bullet.
   * @param {number} x, y       - origin position
   * @param {number} angle      - radians
   * @param {number} speed      - px/s
   * @param {number} color      - tint (hex int)
   * @param {number} size       - bullet radius hint
   * @param {number} damage     - damage per hit
   * @param {number} spread     - random angle deviation
   * @param {number} range      - max travel distance in pixels (Infinity = unlimited)
   * @param {number} pierce     - how many zombies bullet passes through
   * @returns {Phaser.Physics.Arcade.Sprite}
   */
  fire(x, y, angle, speed, color, size, damage, spread, range, pierce) {
    const finalAngle = angle + (spread ? Phaser.Math.FloatBetween(-spread, spread) : 0);
    const vx = Math.cos(finalAngle) * speed;
    const vy = Math.sin(finalAngle) * speed;

    let bullet = this.group.getFirstDead(false);
    if (!bullet) {
      bullet = this.scene.physics.add.sprite(x, y, this._getTexKey(size));
      this.group.add(bullet);
    }

    bullet.setActive(true);
    bullet.setVisible(true);
    bullet.setPosition(x, y);
    bullet.setTint(color);
    bullet.setScale(size / 4);
    bullet.setDepth(9);

    // Store per-bullet data
    bullet.setData('damage', damage);
    bullet.setData('range', range ?? Infinity);
    bullet.setData('traveled', 0);
    bullet.setData('pierce', pierce ?? 1);
    bullet.setData('pierceLeft', pierce ?? 1);   // decrements on each zombie hit
    bullet.setData('originX', x);
    bullet.setData('originY', y);

    bullet.body.setVelocity(vx, vy);
    bullet.body.enable = true;

    return bullet;
  }

  killBullet(bullet) {
    if (!bullet || !bullet.active) return;
    bullet.setActive(false);
    bullet.setVisible(false);
    if (bullet.body) {
      bullet.body.setVelocity(0, 0);
      bullet.body.enable = false;
    }
  }

  /**
   * Returns true if the bullet still has pierce remaining after a hit.
   * Decrements pierceLeft; kills bullet when exhausted.
   */
  onBulletHitZombie(bullet) {
    const left = (bullet.getData('pierceLeft') || 1) - 1;
    bullet.setData('pierceLeft', left);
    if (left <= 0) {
      this.killBullet(bullet);
      return false; // no more pierce
    }
    return true; // still alive (pierce remaining)
  }

  /**
   * Update per frame: kill out-of-bounds bullets and range-expired bullets.
   */
  updateAll(bounds) {
    this.group.getChildren().forEach(b => {
      if (!b.active) return;

      // Out of bounds
      if (
        b.x < bounds.left - 20 || b.x > bounds.right + 20 ||
        b.y < bounds.top - 20 || b.y > bounds.bottom + 20
      ) {
        this.killBullet(b);
        return;
      }

      // Range limit (skip if Infinity)
      const maxRange = b.getData('range');
      if (maxRange !== Infinity && maxRange != null) {
        const ox = b.getData('originX') ?? b.x;
        const oy = b.getData('originY') ?? b.y;
        const dx = b.x - ox;
        const dy = b.y - oy;
        const distSq = dx * dx + dy * dy;
        if (distSq >= maxRange * maxRange) {
          this.killBullet(b);
        }
      }
    });
  }

  getActive() {
    return this.group.getChildren().filter(b => b.active);
  }

  destroy() {
    this.group.destroy(true);
  }
}
