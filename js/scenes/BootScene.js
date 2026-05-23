// BootScene.js — Splash screen, routes to LobbyScene

class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create() {
    const { width: W, height: H } = this.scale;

    // ── Background ─────────────────────────────────────────
    this.add.rectangle(W / 2, H / 2, W, H, 0x0a0a14);

    // Grid
    const g = this.add.graphics();
    g.lineStyle(1, 0x1a2a3a, 0.35);
    for (let x = 0; x < W; x += 48) { g.moveTo(x, 0); g.lineTo(x, H); }
    for (let y = 0; y < H; y += 48) { g.moveTo(0, y); g.lineTo(W, y); }
    g.strokePath();

    // ── Title ──────────────────────────────────────────────
    this.add.text(W / 2, H / 2 - 80, 'DEADBOX', {
      fontSize: '72px', fontFamily: 'Courier New',
      color: '#ff3c6e', stroke: '#000000', strokeThickness: 8
    }).setOrigin(0.5);

    this.add.text(W / 2, H / 2 - 20, 'ZOMBIE SHOOTER', {
      fontSize: '20px', fontFamily: 'Courier New',
      color: '#aaaaaa', letterSpacing: 10
    }).setOrigin(0.5);

    // ── Controls reference ─────────────────────────────────
    const controls = [
      'WASD / ARROWS  ·  Move          Mobile: Virtual Joystick',
      'MOUSE          ·  Aim           Mobile: Auto-aim',
      'LEFT CLICK     ·  Shoot         Mobile: Red button',
      'G              ·  Switch Weapon Mobile: Gun button',
      'H              ·  Buy Health    Mobile: Heart button (50pts)',
    ];
    controls.forEach((line, i) => {
      this.add.text(W / 2, H / 2 + 46 + i * 22, line, {
        fontSize: '12px', fontFamily: 'Courier New', color: '#556677'
      }).setOrigin(0.5);
    });

    // ── Multiplayer note ───────────────────────────────────
    this.add.text(W / 2, H / 2 + 168, '🌐  Multiplayer  ·  Up to 4 players via lobby', {
      fontSize: '12px', fontFamily: 'Courier New', color: '#4488aa'
    }).setOrigin(0.5);

    // ── Blinking CLICK prompt ──────────────────────────────
    const startText = this.add.text(W / 2, H - 56, 'CLICK OR PRESS SPACE TO CONTINUE', {
      fontSize: '18px', fontFamily: 'Courier New', color: '#ff3c6e'
    }).setOrigin(0.5);

    this.tweens.add({
      targets: startText, alpha: 0,
      duration: 600, yoyo: true, repeat: -1
    });

    // ── Start game → Lobby ─────────────────────────────────
    this.input.once('pointerdown', () => this._start());
    this.input.keyboard.once('keydown-SPACE', () => this._start());
    this.input.keyboard.once('keydown-ENTER', () => this._start());
  }

  _start() {
    this.scene.start('LobbyScene');
  }
}
