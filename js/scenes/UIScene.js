// UIScene.js — HUD overlay scene (runs in parallel with GameScene)

class UIScene extends Phaser.Scene {
  constructor() {
    super({ key: 'UIScene' });
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;

    this.gameOverShown = false;
    // REMOVED: upgradeMenuOpen (no upgrade shop)

    // ── Top bar ──────────────────────────────────────────────
    const topBar = this.add.graphics();
    topBar.fillStyle(0x000000, 0.55);
    topBar.fillRect(0, 0, W, 52);
    topBar.setDepth(90);

    // ── Score ────────────────────────────────────────────────
    this.scoreText = this.add.text(16, 10, 'SCORE: 0', {
      fontSize: '16px', fontFamily: 'Courier New',
      color: '#ffe066', stroke: '#000000', strokeThickness: 3
    }).setDepth(100);

    // ── Wave ─────────────────────────────────────────────────
    this.waveText = this.add.text(W / 2, 10, 'WAVE 1', {
      fontSize: '16px', fontFamily: 'Courier New',
      color: '#ffffff', stroke: '#000000', strokeThickness: 3
    }).setOrigin(0.5, 0).setDepth(100);

    this.zombieCountText = this.add.text(W / 2, 30, '', {
      fontSize: '11px', fontFamily: 'Courier New',
      color: '#aaaaaa', stroke: '#000000', strokeThickness: 2
    }).setOrigin(0.5, 0).setDepth(100);

    // ── Hearts ────────────────────────────────────────────────
    this.hearts = [];
    this._buildHearts(5, 5);

    // ── Weapon + Ammo ─────────────────────────────────────────
    this.weaponText = this.add.text(W - 16, 10, '[ PISTOL ]', {
      fontSize: '14px', fontFamily: 'Courier New',
      color: '#ffe066', stroke: '#000000', strokeThickness: 3
    }).setOrigin(1, 0).setDepth(100);

    this.ammoText = this.add.text(W - 16, 28, 'AMMO: ∞', {
      fontSize: '11px', fontFamily: 'Courier New',
      color: '#aaffaa', stroke: '#000000', strokeThickness: 2
    }).setOrigin(1, 0).setDepth(100);

    this.ownedText = this.add.text(W - 16, 42, '', {
      fontSize: '9px', fontFamily: 'Courier New',
      color: '#778899', stroke: '#000000', strokeThickness: 2
    }).setOrigin(1, 0).setDepth(100);

    // ── Reload Bar ───────────────────────────────────────────
    this._buildReloadBar(W, H);

    // ── Connection dot ────────────────────────────────────────
    this._connDot = this.add.circle(W - 200, 42, 5, 0x888888).setDepth(100);
    this._connLabel = this.add.text(W - 192, 42, 'solo', {
      fontSize: '9px', fontFamily: 'Courier New', color: '#888888'
    }).setOrigin(0, 0.5).setDepth(100);

    // ── Wave announcement ─────────────────────────────────────
    this.waveAnnounce = this.add.text(W / 2, H / 2 - 30, '', {
      fontSize: '52px', fontFamily: 'Courier New',
      color: '#ff3c6e', stroke: '#000000', strokeThickness: 6
    }).setOrigin(0.5).setDepth(110).setAlpha(0);

    this.waveSubAnnounce = this.add.text(W / 2, H / 2 + 30, '', {
      fontSize: '22px', fontFamily: 'Courier New',
      color: '#ffffff', stroke: '#000000', strokeThickness: 4
    }).setOrigin(0.5).setDepth(110).setAlpha(0);

    // ── Upgrade Shop Panel REMOVED ─────────────────────────
    // (weapons auto-upgrade on wave complete instead)

    // ── Game-Over overlay ─────────────────────────────────────
    this._buildGameOverScreen(W, H);

    // ── Bottom controls hint ──────────────────────────────────
    this._buildControlsHint(W, H);

    // ── Floating notification ─────────────────────────────────
    this.floatMsg = this.add.text(W / 2, H - 90, '', {
      fontSize: '14px', fontFamily: 'Courier New',
      color: '#ffcc00', stroke: '#000000', strokeThickness: 3
    }).setOrigin(0.5).setDepth(100).setAlpha(0);

    // ── Listen to GameScene ───────────────────────────────────
    const gs = this.scene.get('GameScene');
    gs.events.on('uiUpdate', this._onUIUpdate, this);
    gs.events.on('waveStart', this._onWaveStart, this);
    gs.events.on('waveComplete', this._onWaveComplete, this);
    gs.events.on('gameOver', this._onGameOver, this);
    gs.events.on('showNotification', this._showFloat, this);
    gs.events.on('reloadUpdate', this._onReloadUpdate, this);
    // REMOVED: toggleUpgradeMenu listener (upgrade shop removed)

    // R to restart when game over
    this.input.keyboard.on('keydown-R', () => {
      if (this.gameOverShown) {
        this.gameOverShown = false;
        this._hideGameOver();
        this.scene.get('GameScene')._restartGame();
      }
    });

    // U key removed (no upgrade shop)
  }

  // ─── Reload Bar ─────────────────────────────────────────────

  _buildReloadBar(W, H) {
    // Anchored just below the weapon text, right side
    this.reloadBg = this.add.graphics().setDepth(100);
    this.reloadFill = this.add.graphics().setDepth(101);
    this.reloadLabel = this.add.text(W - 16, H - 50, '', {
      fontSize: '10px', fontFamily: 'Courier New',
      color: '#aaffaa', stroke: '#000', strokeThickness: 2
    }).setOrigin(1, 0.5).setDepth(102).setAlpha(0);

    this._reloadBarW = W;
    this._reloadBarH = H;
    this._reloadVisible = false;
  }

  _onReloadUpdate(data) {
    const W = this._reloadBarW;
    const H = this._reloadBarH;
    const barW = 120;
    const barH = 8;
    const bx = W - 16 - barW;
    const by = H - 46;

    if (data.isReloading) {
      if (!this._reloadVisible) {
        this._reloadVisible = true;
        this.reloadLabel.setAlpha(1).setText('RELOADING');
      }
      // Background
      this.reloadBg.clear();
      this.reloadBg.fillStyle(0x333333, 0.9);
      this.reloadBg.fillRoundedRect(bx, by, barW, barH, 3);

      // Fill
      this.reloadFill.clear();
      this.reloadFill.fillStyle(0x44ff44, 1);
      this.reloadFill.fillRoundedRect(bx, by, barW * data.progress, barH, 3);
    } else if (this._reloadVisible) {
      this._reloadVisible = false;
      this.reloadBg.clear();
      this.reloadFill.clear();
      this.reloadLabel.setAlpha(0);
    }
  }

  // ─── Upgrade Shop REMOVED ─────────────────────────────────────
  // Weapons now auto-upgrade on wave complete; no manual shop needed.

  // ─── Hearts ─────────────────────────────────────────────────

  _buildHearts(currentHP, maxHP) {
    this.hearts.forEach(h => h.destroy());
    this.hearts = [];
    for (let i = 0; i < maxHP; i++) {
      const hx = this.scale.width - 220 - i * 22;
      const filled = i < currentHP;
      const heart = this.add.text(hx, 28, '♥', {
        fontSize: '18px', fontFamily: 'Arial',
        color: filled ? '#ff3c6e' : '#441122',
        stroke: '#000000', strokeThickness: 3
      }).setDepth(100);
      this.hearts.push(heart);
    }
  }

  // ─── Controls hint ───────────────────────────────────────────

  _buildControlsHint(W, H) {
    const bar = this.add.graphics();
    bar.fillStyle(0x000000, 0.45);
    bar.fillRect(0, H - 26, W, 26);
    bar.setDepth(90);
    this.add.text(W / 2, H - 13,
      '[WASD] Move  [Click] Shoot  [G] Switch Weapon  [R] Reload  |  Mobile: joystick',
      { fontSize: '9px', fontFamily: 'Courier New', color: '#556677', stroke: '#000', strokeThickness: 2 }
    ).setOrigin(0.5).setDepth(100);
  }

  // ─── Game Over ───────────────────────────────────────────────

  _buildGameOverScreen(W, H) {
    this.goOverlay = this.add.graphics();
    this.goOverlay.fillStyle(0x000000, 0.82);
    this.goOverlay.fillRect(0, 0, W, H);
    this.goOverlay.setDepth(200).setAlpha(0);

    this.goTitle = this.add.text(W / 2, H / 2 - 100, 'GAME OVER', {
      fontSize: '64px', fontFamily: 'Courier New',
      color: '#ff3c6e', stroke: '#000000', strokeThickness: 8
    }).setOrigin(0.5).setDepth(210).setAlpha(0);

    this.goScore = this.add.text(W / 2, H / 2, 'SCORE: 0', {
      fontSize: '28px', fontFamily: 'Courier New',
      color: '#ffe066', stroke: '#000000', strokeThickness: 5
    }).setOrigin(0.5).setDepth(210).setAlpha(0);

    this.goWave = this.add.text(W / 2, H / 2 + 44, 'REACHED WAVE 1', {
      fontSize: '18px', fontFamily: 'Courier New',
      color: '#aaaaaa', stroke: '#000000', strokeThickness: 4
    }).setOrigin(0.5).setDepth(210).setAlpha(0);

    this.goRestart = this.add.text(W / 2, H / 2 + 100, 'PRESS  R  TO RESTART', {
      fontSize: '20px', fontFamily: 'Courier New',
      color: '#ffffff', stroke: '#000000', strokeThickness: 4
    }).setOrigin(0.5).setDepth(210).setAlpha(0);

    this.goLobbyBtn = this.add.text(W / 2, H / 2 + 138, '[ RETURN TO LOBBY ]', {
      fontSize: '16px', fontFamily: 'Courier New',
      color: '#4488cc', stroke: '#000000', strokeThickness: 3
    }).setOrigin(0.5).setDepth(210).setAlpha(0)
      .setInteractive({ useHandCursor: true });

    this.goLobbyBtn.on('pointerdown', () => {
      this._hideGameOver();
      this.gameOverShown = false;
      const gs = this.scene.get('GameScene');
      if (gs) gs._restartGame();
    });

    this.goRestartTween = null;
  }

  _hideGameOver() {
    [this.goOverlay, this.goTitle, this.goScore, this.goWave, this.goRestart, this.goLobbyBtn]
      .forEach(o => o.setAlpha(0));
    if (this.goRestartTween) this.goRestartTween.stop();
  }

  // ─── Event Handlers ──────────────────────────────────────────

  _onUIUpdate(data) {
    this.scoreText.setText(`SCORE: ${data.score}`);
    this.waveText.setText(`WAVE ${data.wave}`);
    this.zombieCountText.setText(`${data.zombiesLeft} / ${data.zombiesTotal} zombies`);

    // Weapon
    const weaponColors = {
      'Pistol': '#ffe066',
      'Shotgun': '#ff8c00',
      'Machine Gun': '#00e5ff',
      'Sniper': '#ff3c6e'
    };
    this.weaponText.setText(`[ ${data.weaponName.toUpperCase()} ]`);
    this.weaponText.setStyle({ color: weaponColors[data.weaponName] || '#ffffff' });
    this.ownedText.setText(data.ownedWeapons.join('  ·  '));

    // Ammo display
    if (data.ammo !== undefined) {
      const ammoColor = data.isReloading ? '#ffcc44' :
        (data.ammo === '∞' ? '#aaffaa' :
          (data.ammo <= 5 ? '#ff4444' : '#aaffaa'));
      this.ammoText.setText(`AMMO: ${data.ammo} / ${data.maxAmmo}`).setStyle({ color: ammoColor });
    }

    // Hearts
    this._buildHearts(data.health, data.maxHealth);

    // (Upgrade panel removed — weapons auto-upgrade on wave complete)

    // Connection status
    if (data.connected) {
      this._connDot.setFillStyle(0x44ff88);
      this._connLabel.setText('online').setStyle({ color: '#44ff88' });
    } else {
      this._connDot.setFillStyle(data.solo ? 0x888888 : 0xff4444);
      this._connLabel.setText(data.solo ? 'solo' : 'offline')
        .setStyle({ color: data.solo ? '#888888' : '#ff4444' });
    }
  }

  _onWaveStart(waveNum) {
    const subtitles = [
      '', 'DEAD OF NIGHT', 'THEY MULTIPLY', 'NO ESCAPE',
      'HORDE INCOMING', 'BLOOD TIDE', 'OVERWHELMED', 'LAST STAND',
      'NO SURVIVORS', 'THE RECKONING', 'DOUBLE STATS!',
    ];
    const subtitle = subtitles[waveNum] || `WAVE ${waveNum}`;

    this.waveAnnounce.setText(`WAVE ${waveNum}`);
    this.waveSubAnnounce.setText(subtitle);

    this.tweens.add({
      targets: [this.waveAnnounce, this.waveSubAnnounce],
      alpha: { from: 0, to: 1 },
      y: { from: this.scale.height / 2, to: this.scale.height / 2 - 20 },
      duration: 400, ease: 'Cubic.Out',
      onComplete: () => {
        this.tweens.add({
          targets: [this.waveAnnounce, this.waveSubAnnounce],
          alpha: 0, delay: 1800, duration: 500
        });
      }
    });
  }

  _onWaveComplete(waveNum) {
    this.waveAnnounce.setText('WAVE CLEAR!');
    this.waveSubAnnounce.setText('Weapon stats upgraded!');
    this.waveAnnounce.setStyle({ color: '#44ff88' });
    this.waveSubAnnounce.setStyle({ color: '#aaffaa' });

    this.tweens.add({
      targets: [this.waveAnnounce, this.waveSubAnnounce],
      alpha: { from: 0, to: 1 }, duration: 350, ease: 'Cubic.Out',
      onComplete: () => {
        this.tweens.add({
          targets: [this.waveAnnounce, this.waveSubAnnounce],
          alpha: 0, delay: 2000, duration: 500,
          onComplete: () => {
            this.waveAnnounce.setStyle({ color: '#ff3c6e' });
            this.waveSubAnnounce.setStyle({ color: '#ffffff' });
          }
        });
      }
    });
  }

  _onGameOver(score) {
    this.gameOverShown = true;
    // (Upgrade menu removed — no action needed on game over)

    const gs = this.scene.get('GameScene');
    const wave = gs && gs.waveSystem ? gs.waveSystem.wave : '?';
    const solo = gs && gs.isSolo;

    this.goScore.setText(`SCORE: ${score}`);
    this.goWave.setText(`REACHED WAVE ${wave}`);
    this.goRestart.setText(solo ? 'PRESS  R  TO RESTART' : '');
    this.goLobbyBtn.setAlpha(solo ? 0 : 1);

    this.tweens.add({
      targets: [this.goOverlay, this.goTitle, this.goScore, this.goWave, this.goRestart],
      alpha: 1, duration: 600, ease: 'Cubic.Out'
    });

    if (!solo) {
      this.tweens.add({ targets: this.goLobbyBtn, alpha: 1, duration: 600 });
    }

    this.goRestartTween = this.tweens.add({
      targets: this.goRestart, alpha: 0.2, duration: 550, yoyo: true, repeat: -1
    });
  }

  _showFloat(msg, color = '#ffcc00') {
    this.floatMsg.setText(msg).setStyle({ color });
    this.tweens.killTweensOf(this.floatMsg);
    this.floatMsg.setAlpha(1);
    this.tweens.add({ targets: this.floatMsg, alpha: 0, delay: 1200, duration: 400 });
  }
}
