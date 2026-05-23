// WaveSystem.js - Wave management and progression

class WaveSystem {
  constructor() {
    this.wave = 1;
    this.zombiesRequired = 0;
    this.zombiesKilled = 0;
    this.zombiesSpawned = 0;
    this.baseSpeed = 68;
    this.speedPerWave = 8;
    this.spawnInterval = 2000;
    this.minSpawnInterval = 600;
    this.waveActive = false;
    this.waveComplete = false;
  }

  zombiesForWave(wave) {
    return Math.min(5 + wave * 2, 30);
  }

  zombieSpeedForWave(wave) {
    return this.baseSpeed + (wave - 1) * this.speedPerWave;
  }

  startWave(wave) {
    this.wave = wave;
    this.zombiesRequired = this.zombiesForWave(wave);
    this.zombiesKilled = 0;
    this.zombiesSpawned = 0;
    this.waveActive = true;
    this.waveComplete = false;
    // Spawn interval decreases with wave
    this.spawnInterval = Math.max(this.minSpawnInterval, 2000 - (wave - 1) * 120);
  }

  onZombieKilled() {
    this.zombiesKilled++;
    if (this.zombiesKilled >= this.zombiesRequired && this.zombiesSpawned >= this.zombiesRequired) {
      this.waveComplete = true;
      this.waveActive = false;
    }
  }

  onZombieSpawned() {
    this.zombiesSpawned++;
  }

  shouldSpawnMore() {
    return this.zombiesSpawned < this.zombiesRequired;
  }

  reset() {
    this.wave = 1;
    this.zombiesRequired = 0;
    this.zombiesKilled = 0;
    this.zombiesSpawned = 0;
    this.waveActive = false;
    this.waveComplete = false;
    this.spawnInterval = 2000;
  }
}
