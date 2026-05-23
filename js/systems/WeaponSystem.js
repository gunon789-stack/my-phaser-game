// WeaponSystem.js - Weapon definitions, ammo, auto-upgrades, range, knockback, pierce

// ─── Base weapon definitions (stat values used as base for auto-scaling) ───

const WEAPONS = {
  PISTOL: {
    name: 'Pistol',
    baseDamage: 1,
    baseFireRate: 250,       // ms between shots
    baseBulletSpeed: 400,
    bulletColor: 0xffe066,
    bulletSize: 4,
    spread: 0,
    pellets: 1,
    basePellets: 1,
    maxAmmo: Infinity,
    reloadTime: 0,
    range: 300,              // pixels before bullet dies
    knockback: 8,            // pixels pushed
    pierce: 1,               // hits 1 zombie (no pierce)
    color: 0xffe066,
    boxColor: 0x888888
  },
  SHOTGUN: {
    name: 'Shotgun',
    baseDamage: 2,
    baseFireRate: 700,
    baseBulletSpeed: 500,
    bulletColor: 0xff8c00,
    bulletSize: 5,
    spread: 0.25,
    pellets: 5,
    basePellets: 5,
    maxAmmo: 20,
    reloadTime: 1500,
    range: 250,
    knockback: 35,           // strong push
    pierce: 1,
    color: 0xff8c00,
    boxColor: 0xcc2222
  },
  MACHINEGUN: {
    name: 'Machine Gun',
    baseDamage: 1,
    baseFireRate: 80,
    baseBulletSpeed: 600,
    bulletColor: 0x00e5ff,
    bulletSize: 3,
    spread: 0.08,
    pellets: 1,
    basePellets: 1,
    maxAmmo: 100,
    reloadTime: 2000,
    range: 400,
    knockback: 10,
    pierce: 1,
    movePenalty: 0.30,       // 30% speed reduction while firing
    color: 0x00e5ff,
    boxColor: 0x2244cc
  },
  SNIPER: {
    name: 'Sniper',
    baseDamage: 4,
    baseFireRate: 1200,
    baseBulletSpeed: 1200,
    bulletColor: 0xff3c6e,
    bulletSize: 3,
    spread: 0,
    pellets: 1,
    basePellets: 1,
    maxAmmo: 8,
    reloadTime: 2500,
    range: Infinity,         // full map, no range limit
    knockback: 18,
    pierce: 1,               // starts at 1, scales with wave
    color: 0xff3c6e,
    boxColor: 0x8822cc
  }
};

const WEAPON_KEYS = Object.keys(WEAPONS);

// ─── WeaponSystem class ───────────────────────────────────────────────────────

class WeaponSystem {
  constructor() {
    this.currentIndex = 0;
    this.ownedWeapons = ['PISTOL'];
    this.lastFired = 0;

    // Ammo
    this.ammo = {
      PISTOL: Infinity,
      SHOTGUN: 0,
      MACHINEGUN: 0,
      SNIPER: 0
    };

    // Reload
    this.isReloading = false;
    this.reloadStartTime = 0;
    this.reloadDuration = 0;

    // Machine gun firing flag (for movement penalty)
    this.isMachinegunFiring = false;

    // Auto-upgrade accumulators (applied on wave complete)
    this.autoUpgrade = {
      damage: 0,        // flat bonus added to baseDamage
      fireRateMult: 1,  // multiplier (<1 = faster)
      speedBonus: 0,    // flat bonus added to baseBulletSpeed
      sniperPierce: 1,  // current pierce count for sniper
      shotgunPellets: 5 // current pellet count for shotgun
    };
  }

  // ─── Getters ────────────────────────────────────────────────

  get current() {
    return this._buildStats(this.currentKey);
  }

  get currentBase() {
    return WEAPONS[this.currentKey];
  }

  get currentKey() {
    return this.ownedWeapons[this.currentIndex];
  }

  get currentAmmo() {
    const a = this.ammo[this.currentKey];
    return a === Infinity ? Infinity : a;
  }

  get maxAmmo() {
    return WEAPONS[this.currentKey].maxAmmo;
  }

  get reloadProgress() {
    if (!this.isReloading) return 1;
    return Math.min((Date.now() - this.reloadStartTime) / this.reloadDuration, 1);
  }

  // ─── Stat Building ──────────────────────────────────────────

  _buildStats(key) {
    const base = WEAPONS[key];
    const au = this.autoUpgrade;

    const damage = base.baseDamage + au.damage;
    const fireRate = Math.max(40, base.baseFireRate * au.fireRateMult);
    const bulletSpeed = base.baseBulletSpeed + au.speedBonus;

    let pierce = base.pierce;
    let pellets = base.basePellets;

    if (key === 'SNIPER') pierce = au.sniperPierce;
    if (key === 'SHOTGUN') pellets = au.shotgunPellets;

    return {
      ...base,
      damage,
      fireRate,
      bulletSpeed,
      pellets,
      pierce
    };
  }

  // ─── Auto-Upgrade (called on wave complete) ─────────────────

  /**
   * @param {number} wave               - wave number just completed
   * @param {number} zombieCount        - total zombies that spawned
   * @param {number} bossCount          - boss zombies that spawned
   */
  applyWaveAutoUpgrade(wave, zombieCount, bossCount) {
    const au = this.autoUpgrade;

    // Base increments
    let dmgInc = wave / 10;              // damage
    let frDec = wave * 2;               // ms reduction → converted to multiplier below
    let spdInc = wave * 10;             // bullet speed

    // Extra upgrade speed bonuses
    if (zombieCount > 15) {
      dmgInc *= 1.20;
      spdInc *= 1.20;
    }
    if (bossCount > 2) {
      dmgInc *= 1.30;
      frDec *= 1.30;
    }

    // Apply caps
    au.damage = Math.min(5, au.damage + dmgInc);

    // Fire rate: reduce base delay by frDec ms, capped at 40% of original
    // We store a multiplier: multiplier = (baseFireRate - totalReduction) / baseFireRate
    // Simpler: clamp fireRateMult so fireRate >= 40% of base
    const minMult = 0.40;
    au.fireRateMult = Math.max(minMult, au.fireRateMult - frDec / 1000);

    au.speedBonus = Math.min(200, au.speedBonus + spdInc);

    // Shotgun pellets: starts 5, max 8 at wave 15
    au.shotgunPellets = Math.min(8, WEAPONS.SHOTGUN.basePellets + Math.floor(wave / 5));

    // Sniper pierce: starts 1, max 3 at wave 10
    au.sniperPierce = Math.min(3, 1 + Math.floor(wave / 5));

    console.log(`[WeaponSystem] Wave ${wave} auto-upgrade applied. dmg+${dmgInc.toFixed(2)}, frMult=${au.fireRateMult.toFixed(2)}, spd+${spdInc}`);
  }

  // ─── Weapon Management ──────────────────────────────────────

  cycleNext() {
    this.currentIndex = (this.currentIndex + 1) % this.ownedWeapons.length;
    return this.current;
  }

  pickUp(weaponKey) {
    const alreadyOwned = this.ownedWeapons.includes(weaponKey);
    if (!alreadyOwned) {
      this.ownedWeapons.push(weaponKey);
      this.addAmmo(weaponKey, this.getMaxAmmo(weaponKey));
    } else {
      const max = this.getMaxAmmo(weaponKey);
      if (max !== Infinity) {
        this.addAmmo(weaponKey, Math.floor(max * 0.5));
      }
    }
    this.equipWeapon(weaponKey);
    return { weapon: this.current, wasOwned: alreadyOwned };
  }

  equipWeapon(weaponKey) {
    const idx = this.ownedWeapons.indexOf(weaponKey);
    if (idx !== -1) {
      this.currentIndex = idx;
    }
  }

  addAmmo(weaponKey, amount) {
    const max = this.getMaxAmmo(weaponKey);
    if (max === Infinity) return;
    this.ammo[weaponKey] = Math.min(max, (this.ammo[weaponKey] || 0) + amount);
  }

  getMaxAmmo(weaponKey) {
    return WEAPONS[weaponKey] ? WEAPONS[weaponKey].maxAmmo : 0;
  }

  // ─── Firing ─────────────────────────────────────────────────

  canFire(now) {
    if (this.isReloading) return false;
    const key = this.currentKey;
    const ammo = this.ammo[key];
    if (ammo !== Infinity && ammo <= 0) return false;
    return now - this.lastFired >= this.current.fireRate;
  }

  fired(now) {
    this.lastFired = now;
    const key = this.currentKey;
    if (this.ammo[key] !== Infinity) {
      this.ammo[key] = Math.max(0, this.ammo[key] - 1);
    }
    this.isMachinegunFiring = (key === 'MACHINEGUN');
  }

  clearMachinegunFiring() {
    this.isMachinegunFiring = false;
  }

  // ─── Ammo Drop ──────────────────────────────────────────────

  addAmmoDrop(weaponKey) {
    const max = WEAPONS[weaponKey] ? WEAPONS[weaponKey].maxAmmo : 0;
    if (max === Infinity || !this.ownedWeapons.includes(weaponKey)) return;
    const bonus = Math.ceil(max * 0.25);
    this.ammo[weaponKey] = Math.min(max, (this.ammo[weaponKey] || 0) + bonus);
  }

  // ─── Reload ─────────────────────────────────────────────────

  startReload(scene) {
    const key = this.currentKey;
    const max = WEAPONS[key].maxAmmo;
    if (max === Infinity) return false;
    if (this.isReloading) return false;
    if (this.ammo[key] >= max) return false;

    this.isReloading = true;
    this.reloadStartTime = Date.now();
    this.reloadDuration = WEAPONS[key].reloadTime;

    scene.time.delayedCall(this.reloadDuration, () => {
      this.ammo[key] = max;
      this.isReloading = false;
    });
    return true;
  }

  // ─── Reset ──────────────────────────────────────────────────

  reset() {
    this.currentIndex = 0;
    this.ownedWeapons = ['PISTOL'];
    this.lastFired = 0;
    this.ammo = { PISTOL: Infinity, SHOTGUN: 0, MACHINEGUN: 0, SNIPER: 0 };
    this.isReloading = false;
    this.isMachinegunFiring = false;
    this.autoUpgrade = {
      damage: 0, fireRateMult: 1, speedBonus: 0,
      sniperPierce: 1, shotgunPellets: 5
    };
  }
}
