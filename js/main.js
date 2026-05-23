// main.js — Game configuration and startup

const GAME_CONFIG = {
  type: Phaser.AUTO,
  width: 960,
  height: 640,
  parent: 'game-container',
  backgroundColor: '#0a0a14',

  // Responsive scaling — fits the game to any screen/window size
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 960,
    height: 640,
  },

  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false
    }
  },

  // Scene list order matters: BootScene starts first
  scene: [BootScene, LobbyScene, GameScene, UIScene]
};

const game = new Phaser.Game(GAME_CONFIG);
