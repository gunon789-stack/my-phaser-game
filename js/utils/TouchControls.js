/**
 * TouchControls.js — Virtual Joystick + Mobile Action Buttons
 *
 * Renders HTML elements over the Phaser canvas on touch devices.
 * Only activates if the device supports touch (auto-detected).
 *
 * Layout:
 *   Left side:  Floating joystick (movement)
 *   Right side: SHOOT btn, WEAPON btn, HEALTH btn
 *
 * Usage:
 *   const touch = new TouchControls();
 *   touch.create();
 *
 *   // In update loop:
 *   const { x, y } = touch.getMovement();   // normalised -1..1
 *   const shooting  = touch.isShooting;
 */
class TouchControls {
    constructor() {
        this.active = false;   // true if touch device
        this.isShooting = false;
        this.isWeapon = false;   // momentary (cleared after read)
        this.isHealth = false;   // momentary

        this._joyCenterX = 0;
        this._joyCenterY = 0;
        this._joyActiveId = null;    // touch identifier
        this._movX = 0;
        this._movY = 0;

        // Callbacks wired up by GameScene
        this.onWeaponSwitch = null;
        this.onBuyHealth = null;
    }

    /**
     * Detect touch device and, if so, build the HTML overlay.
     * Call once from GameScene.create().
     */
    create() {
        const isTouch = ('ontouchstart' in window) ||
            (navigator.maxTouchPoints > 0) ||
            (navigator.msMaxTouchPoints > 0);

        if (!isTouch) return; // desktop — do nothing
        this.active = true;

        this._buildUI();
        this._attachJoystick();
        this._attachButtons();
    }

    /** Return normalised movement vector { x, y } in range -1..1 */
    getMovement() {
        return { x: this._movX, y: this._movY };
    }

    /** Hide the touch controls (call on game over / scene change) */
    destroy() {
        const overlay = document.getElementById('touch-overlay');
        if (overlay) overlay.remove();
        this.active = false;
    }

    // ─── UI Building ─────────────────────────────────────────────

    _buildUI() {
        const overlay = document.createElement('div');
        overlay.id = 'touch-overlay';
        Object.assign(overlay.style, {
            position: 'absolute',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: '1000',
            userSelect: 'none',
            webkitUserSelect: 'none',
        });
        document.body.appendChild(overlay);

        // ── Joystick area (left 40% of screen) ──────────────────
        const joyArea = document.createElement('div');
        joyArea.id = 'joy-area';
        Object.assign(joyArea.style, {
            position: 'absolute',
            left: '0',
            bottom: '0',
            width: '45%',
            height: '55%',
            pointerEvents: 'all',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
        });
        overlay.appendChild(joyArea);

        // Joystick base ring
        const joyBase = document.createElement('div');
        joyBase.id = 'joy-base';
        Object.assign(joyBase.style, {
            width: '120px',
            height: '120px',
            borderRadius: '50%',
            border: '3px solid rgba(255,255,255,0.25)',
            background: 'rgba(0,0,0,0.35)',
            position: 'relative',
            flexShrink: '0',
        });
        joyArea.appendChild(joyBase);

        // Joystick knob
        const joyKnob = document.createElement('div');
        joyKnob.id = 'joy-knob';
        Object.assign(joyKnob.style, {
            width: '50px',
            height: '50px',
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.55)',
            border: '2px solid rgba(255,255,255,0.8)',
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%,-50%)',
            transition: 'transform 0.05s',
            pointerEvents: 'none',
        });
        joyBase.appendChild(joyKnob);
        this._joyBase = joyBase;
        this._joyKnob = joyKnob;

        // ── Action buttons (right side) ──────────────────────────
        const btnArea = document.createElement('div');
        btnArea.id = 'btn-area';
        Object.assign(btnArea.style, {
            position: 'absolute',
            right: '16px',
            bottom: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            pointerEvents: 'all',
        });
        overlay.appendChild(btnArea);

        this._shootBtn = this._makeButton('🔴', '#cc2222', '#ff4444', 80);
        this._weaponBtn = this._makeButton('🔫', '#224488', '#4488cc', 66);
        this._healthBtn = this._makeButton('❤️', '#224422', '#44aa44', 66);

        // Labels
        this._shootBtn.title = 'SHOOT';
        this._weaponBtn.title = 'WEAPON (G)';
        this._healthBtn.title = 'HEALTH (H)';

        btnArea.appendChild(this._shootBtn);
        btnArea.appendChild(this._weaponBtn);
        btnArea.appendChild(this._healthBtn);
    }

    /** Create a styled circular button element */
    _makeButton(icon, bg, bgActive, size) {
        const btn = document.createElement('div');
        Object.assign(btn.style, {
            width: `${size}px`,
            height: `${size}px`,
            borderRadius: '50%',
            background: bg,
            border: '2px solid rgba(255,255,255,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: `${Math.round(size * 0.4)}px`,
            cursor: 'pointer',
            userSelect: 'none',
            webkitUserSelect: 'none',
            pointerEvents: 'all',
            transition: 'background 0.1s, transform 0.1s',
            touchAction: 'none',
        });
        btn.textContent = icon;
        btn._bg = bg;
        btn._bgActive = bgActive;
        return btn;
    }

    // ─── Event Listeners ──────────────────────────────────────────

    _attachJoystick() {
        const base = this._joyBase;
        const knob = this._joyKnob;
        const radius = 50; // max knob travel in px

        const getCenter = () => {
            const r = base.getBoundingClientRect();
            return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
        };

        base.addEventListener('touchstart', (e) => {
            e.preventDefault();
            if (this._joyActiveId !== null) return;
            const t = e.changedTouches[0];
            this._joyActiveId = t.identifier;
            const { cx, cy } = getCenter();
            this._joyCenterX = cx;
            this._joyCenterY = cy;
        }, { passive: false });

        base.parentElement.addEventListener('touchstart', (e) => {
            // Allow starting joystick anywhere in the joy area
            e.preventDefault();
            if (this._joyActiveId !== null) return;
            const t = e.changedTouches[0];
            this._joyActiveId = t.identifier;
            this._joyCenterX = t.clientX;
            this._joyCenterY = t.clientY;
        }, { passive: false });

        document.addEventListener('touchmove', (e) => {
            if (this._joyActiveId === null) return;
            e.preventDefault();
            let touch = null;
            for (const t of e.changedTouches) {
                if (t.identifier === this._joyActiveId) { touch = t; break; }
            }
            if (!touch) return;

            const dx = touch.clientX - this._joyCenterX;
            const dy = touch.clientY - this._joyCenterY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const clamped = Math.min(dist, radius);
            const angle = Math.atan2(dy, dx);
            const kx = Math.cos(angle) * clamped;
            const ky = Math.sin(angle) * clamped;

            knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;

            this._movX = clamped < 8 ? 0 : dx / dist;
            this._movY = clamped < 8 ? 0 : dy / dist;
        }, { passive: false });

        document.addEventListener('touchend', (e) => {
            for (const t of e.changedTouches) {
                if (t.identifier === this._joyActiveId) {
                    this._joyActiveId = null;
                    this._movX = 0;
                    this._movY = 0;
                    knob.style.transform = 'translate(-50%,-50%)';
                    break;
                }
            }
        });
    }

    _attachButtons() {
        // SHOOT — hold to fire
        this._shootBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.isShooting = true;
            this._shootBtn.style.background = this._shootBtn._bgActive;
            this._shootBtn.style.transform = 'scale(0.92)';
        }, { passive: false });
        this._shootBtn.addEventListener('touchend', () => {
            this.isShooting = false;
            this._shootBtn.style.background = this._shootBtn._bg;
            this._shootBtn.style.transform = 'scale(1)';
        });

        // WEAPON SWITCH — momentary
        this._weaponBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this._weaponBtn.style.background = this._weaponBtn._bgActive;
            this._weaponBtn.style.transform = 'scale(0.92)';
            if (this.onWeaponSwitch) this.onWeaponSwitch();
        }, { passive: false });
        this._weaponBtn.addEventListener('touchend', () => {
            this._weaponBtn.style.background = this._weaponBtn._bg;
            this._weaponBtn.style.transform = 'scale(1)';
        });

        // HEALTH BUY — momentary
        this._healthBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this._healthBtn.style.background = this._healthBtn._bgActive;
            this._healthBtn.style.transform = 'scale(0.92)';
            if (this.onBuyHealth) this.onBuyHealth();
        }, { passive: false });
        this._healthBtn.addEventListener('touchend', () => {
            this._healthBtn.style.background = this._healthBtn._bg;
            this._healthBtn.style.transform = 'scale(1)';
        });
    }
}
