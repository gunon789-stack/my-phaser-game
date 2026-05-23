// WeaponDrop.js — Weapon pickup as colored box with "?" symbol

class WeaponDrop extends Phaser.GameObjects.Sprite {
  constructor(scene, x, y, weaponKey) {
    super(scene, x, y, `drop_box_${weaponKey}`);
    this.scene = scene;
    this.weaponKey = weaponKey;
    this.alive = true;

    // Check if texture exists, if not generate it
    const weaponDef = WEAPONS[weaponKey];
    const boxColor = weaponDef.boxColor || 0x8b6914;
    this._createTextures(scene, weaponKey, boxColor);

    // Add to scene and enable physics
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(5);

    // Physics body setup
    this.body.setImmovable(true);
    this.body.setAllowGravity(false);
    this.body.setSize(32, 32);

    // "?" label on top
    this.qLabel = scene.add.text(x, y, '?', {
      fontSize: '16px',
      fontFamily: 'Courier New',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 4
    }).setOrigin(0.5).setDepth(7);

    // Weapon name label below
    this.label = scene.add.text(x, y + 24, weaponDef.name, {
      fontSize: '9px',
      fontFamily: 'Courier New',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 3
    }).setOrigin(0.5).setDepth(6);

    // Floating + pulsing animation
    scene.tweens.add({
      targets: [this, this.qLabel],
      scaleX: { from: 0.9, to: 1.1 },
      scaleY: { from: 0.9, to: 1.1 },
      alpha: { from: 0.75, to: 1.0 },
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    // Gentle vertical bob
    scene.tweens.add({
      targets: [this, this.qLabel, this.label],
      y: `+=${4}`,
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    // Auto-destroy after 15 seconds
    scene.time.delayedCall(15000, () => this.destroy());
  }

  _createTextures(scene, key, boxColor) {
    const texKey = `drop_box_${key}`;
    if (scene.textures.exists(texKey)) return;

    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // Brown box base
    g.fillStyle(0x5c3d11, 1);
    g.fillRoundedRect(2, 2, 28, 28, 4);

    // Colored panel
    g.fillStyle(boxColor, 0.85);
    g.fillRoundedRect(4, 4, 24, 24, 3);

    // Box border highlight
    g.lineStyle(2, 0xffffff, 0.4);
    g.strokeRoundedRect(2, 2, 28, 28, 4);

    // Shine
    g.fillStyle(0xffffff, 0.15);
    g.fillRoundedRect(5, 5, 10, 8, 2);

    g.generateTexture(texKey, 32, 32);
    g.destroy();
  }

  // physics.add.overlap uses the body, so overlaps() is no longer strictly needed for physics,
  // but keeping it for compatibility if used elsewhere.
  overlaps(px, py, radius = 28) {
    if (!this.active || !this.body) return false;
    const dx = this.x - px;
    const dy = this.y - py;
    return Math.sqrt(dx * dx + dy * dy) < radius;
  }

  destroy() {
    if (!this.active) return;
    this.alive = false;
    [this.qLabel, this.label].forEach(obj => {
      if (obj && obj.active) {
        this.scene.tweens.killTweensOf(obj);
        obj.destroy();
      }
    });
    this.scene.tweens.killTweensOf(this);
    super.destroy();
  }
}
