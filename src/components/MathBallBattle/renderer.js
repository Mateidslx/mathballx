/**
 * Renderer for MathBallBattle
 * High-performance canvas drawing with "Premium Techno-Chrome" aesthetics.
 * V43: Implements Metallic Chrome Balls and Techno-Core Bosses.
 */
export class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.W = canvas.width;
        this.H = canvas.height;
    }

    /** V47: Transform workspace based on focus point and zoom factor */
    applyCamera(focusX, focusY, zoom) {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(this.W / 2, this.H / 2);
        ctx.scale(zoom, zoom);
        ctx.translate(-focusX, -focusY);
    }

    restoreCamera() {
        this.ctx.restore();
    }

    /** Fill background with parchment and environment details */
    clear(time = 0, phase = 1) {
        const ctx = this.ctx;
        const W = this.W, H = this.H;
        
        // Beige background
        const c1 = '#F5F5DC', c2 = '#D2B48C';
        const g = ctx.createRadialGradient(W/2, H/2, 0, W/2, H/2, H * 0.8);
        g.addColorStop(0, c1);
        g.addColorStop(1, c2);
        
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        this.drawBackground(time, phase);

        // Remove dark vignette for lighter look
    }

    drawBackground(time, phase = 1) {
        const ctx = this.ctx;
        const S = this.W / 1080;
        ctx.save();
        
        // Sub-grid
        ctx.strokeStyle = `rgba(15, 23, 42, 0.03)`;
        ctx.lineWidth = 1;
        const spacing = 80 * S;
        const scrollX = (time * 15) % spacing;
        const scrollY = (time * 10) % spacing;

        for (let x = -spacing; x < this.W + spacing; x += spacing) {
            ctx.beginPath(); ctx.moveTo(x + scrollX, 0); ctx.lineTo(x + scrollX, this.H); ctx.stroke();
        }
        for (let y = -spacing; y < this.H + spacing; y += spacing) {
            ctx.beginPath(); ctx.moveTo(0, y + scrollY); ctx.lineTo(this.W, y + scrollY); ctx.stroke();
        }

        // Perspective lines (Technical look)
        ctx.strokeStyle = `rgba(15, 23, 42, 0.015)`;
        ctx.beginPath();
        ctx.moveTo(0,0); ctx.lineTo(this.W, this.H);
        ctx.moveTo(this.W, 0); ctx.lineTo(0, this.H);
        ctx.stroke();

        ctx.restore();
    }

    drawVignette(intensity = 0.4, color = '0,0,0') {
        const g = this.ctx.createRadialGradient(
            this.W / 2, this.H / 2, this.H * 0.15,
            this.W / 2, this.H / 2, this.H * 0.85
        );
        g.addColorStop(0, `rgba(${color},0)`);
        g.addColorStop(1, `rgba(${color},${intensity})`);
        this.ctx.fillStyle = g;
        this.ctx.fillRect(0, 0, this.W, this.H);
    }

    drawArena(x, y, size) {
        const ctx = this.ctx;
        const S = this.W / 1080;
        ctx.save();

        // Floor (beige tone, not pure white)
        ctx.fillStyle = '#efe3cf';
        ctx.fillRect(x, y, size, size);

        // Technical Blueprint Mesh
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.04)';
        ctx.lineWidth = 1;
        const gridCount = 10;
        const step = size / gridCount;
        for (let i = 1; i < gridCount; i++) {
            ctx.beginPath(); ctx.moveTo(x + i * step, y); ctx.lineTo(x + i * step, y + size); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x, y + i * step); ctx.lineTo(x + size, y + i * step); ctx.stroke();
        }

        // Centered Crosshair
        const cx = x + size / 2, cy = y + size / 2;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx - 30 * S, cy); ctx.lineTo(cx + 30 * S, cy); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, cy - 30 * S); ctx.lineTo(cx, cy + 30 * S); ctx.stroke();

        // High-Contrast Border
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, size, size);

        ctx.restore();
    }

    drawHPBar(x, y, width, ratio) {
        const ctx = this.ctx;
        const S = this.W / 1080;
        const barH = 12 * S;
        const filled = Math.max(0, Math.min(1, ratio));

        // Glassmorphic Track
        ctx.fillStyle = 'rgba(15, 23, 42, 0.1)';
        ctx.beginPath(); ctx.roundRect(x, y, width, barH, 6 * S); ctx.fill();

        // Dynamic Progress
        const hue = 120 * filled;
        ctx.fillStyle = `hsl(${hue}, 80%, 45%)`;
        if (filled > 0) {
            ctx.beginPath(); ctx.roundRect(x, y, width * filled, barH, 6 * S); ctx.fill();
        }

        // Percentage Text
        ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
        ctx.font = `800 ${16 * S}px "Inter", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${(filled * 100).toFixed(1)}% HP`, x + width / 2, y + barH + 8 * S);
    }

    /** V43: Techno-Core Boss Visuals */
    drawInfinityDisc(x, y, r, opacity = 1, flash = 0, label = '∞', emoji = '♾️', hpRatio = 1, tint = null) {
        const ctx = this.ctx;
        const time = Date.now() * 0.001;

        ctx.save();
        
        // V47: Dynamic Vibration (Hits + Critical HP)
        const vIntensity = (flash * 15) + (hpRatio < 0.15 ? (0.15 - hpRatio) * 60 : 0);
        const vx = (Math.random() - 0.5) * vIntensity;
        const vy = (Math.random() - 0.5) * vIntensity;
        ctx.translate(x + vx, y + vy);

        /* 1. Outer Kinetic Shield Rings */
        for (let i = 0; i < 3; i++) {
            ctx.save();
            ctx.rotate(time * (0.3 + i * 0.15) * (i % 2 === 0 ? 1 : -1));
            ctx.beginPath();
            ctx.setLineDash([12, 24]);
            ctx.arc(0, 0, r + 12 + i * 10, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(15, 23, 42, ${0.08 * opacity})`;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
        }

        /* 2. Core Gradient & Glow */
        const corePulse = 1 + Math.sin(time * 3) * 0.03;
        const coreGrd = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.5 * corePulse);
        coreGrd.addColorStop(0, 'rgba(15, 23, 42, 0)');
        coreGrd.addColorStop(1, `rgba(255, 255, 255, ${0.08 * opacity})`);
        ctx.fillStyle = coreGrd;
        ctx.beginPath(); ctx.arc(0, 0, r * 1.8, 0, Math.PI * 2); ctx.fill();

        /* 3. Main Glass/Chrome Face */
        const faceGrd = ctx.createLinearGradient(-r, -r, r, r);
        faceGrd.addColorStop(0, `rgba(248, 250, 252, ${0.98 * opacity})`);
        faceGrd.addColorStop(0.5, `rgba(226, 232, 240, ${0.96 * opacity})`);
        faceGrd.addColorStop(1, `rgba(148, 163, 184, ${0.94 * opacity})`);
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = faceGrd; ctx.fill();

        /* 4. Hex-Grid Technical Layer */
        ctx.save(); ctx.clip();
        ctx.strokeStyle = `rgba(15, 23, 42, ${0.05 * opacity})`;
        const spacing = r * 0.22;
        for (let ix = -r; ix <= r; ix += spacing) {
            ctx.beginPath(); ctx.moveTo(ix, -r); ctx.lineTo(ix, r); ctx.stroke();
        }
        for (let iy = -r; iy <= r; iy += spacing) {
            ctx.beginPath(); ctx.moveTo(-r, iy); ctx.lineTo(r, iy); ctx.stroke();
        }
        ctx.restore();

        /* 5. Hit Flash & Status Tints */
        if (flash > 0.01) {
            ctx.fillStyle = `rgba(239, 68, 68, ${flash * 0.65})`;
            ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        }
        if (tint) {
            ctx.fillStyle = tint;
            ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        }

        /* 6. HP Label Rendering (V43 Extreme - Maximum Numerics) */
        ctx.fillStyle = '#1e293b';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        let lines = label.split('\n');
        const maxBox = r * 1.4; // Safe square box within circle (V45.1)
        let fontSize = lines.length > 2 ? 40 : 54;
        ctx.font = `900 ${fontSize}px "Inter", sans-serif`;
        
        while (fontSize > 10) {
            const h = lines.length * fontSize * 0.95;
            const w = Math.max(...lines.map(l => ctx.measureText(l).width));
            if (w <= maxBox && h <= maxBox) break;
            fontSize -= 0.5; ctx.font = `900 ${fontSize}px "Inter", sans-serif`;
        }
        const lh = fontSize * 0.95; 
        const startY = - ((lines.length * lh) / 2) + (lh / 2);
        lines.forEach((l, i) => {
            ctx.font = `900 ${fontSize}px "Inter", sans-serif`;
            ctx.fillText(l, 0, startY + i * lh);
        });

        /* 7. Footer Meta - Removed per user request to maximize numeric space */
        ctx.restore();
    }

    /** V43: Steel/Chrome Metallic Ball Styling */
    drawBall(ball, trail = [], ballType = 'multiplier', orbitCount = 0) {
        const ctx = this.ctx;
        const r = ball.r;

        // 1. Kinetic Energy Trail
        if (trail.length > 2) {
            ctx.save();
            const colors = { fire:'#f97316', water:'#0088ff', electric:'#ffe000', ice:'#aaddff', dragon:'#be123c' };
            const tc = colors[ballType] || ball.color;
            for (let i = 1; i < trail.length; i++) {
                const alpha = (1 - i / trail.length) * 0.35;
                const w = r * (1 - i / trail.length) * 0.9;
                ctx.beginPath(); ctx.moveTo(trail[i-1].x, trail[i-1].y); ctx.lineTo(trail[i].x, trail[i].y);
                ctx.strokeStyle = tc; ctx.globalAlpha = alpha; ctx.lineWidth = Math.max(2, w);
                ctx.lineCap = 'round'; ctx.stroke();
            }
            ctx.restore();
        }

        if (ball.shattered) return;
        
        ctx.save();
        
        // 2. High-Fidelity Glow
        const auraByType = {
            fire: '#f97316',
            magma: '#ef4444',
            electric: '#fde047',
            ice: '#7dd3fc',
            poison: '#84cc16',
            dark: '#111827',
            void: '#0f172a',
            prism: '#f472b6',
            water: '#3b82f6',
        };
        const auraColor = auraByType[ballType] || ball.color;
        const pulse = 1 + Math.sin(Date.now() * 0.005) * 0.03;
        const glow = ctx.createRadialGradient(ball.x, ball.y, r * 0.9, ball.x, ball.y, r * 1.4 * pulse);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0)');
        glow.addColorStop(0.5, auraColor + '66');
        glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(ball.x, ball.y, r * 1.5, 0, Math.PI * 2); ctx.fill();

        // 3. Chrome Metallic Shell
        const chrome = ctx.createLinearGradient(ball.x - r, ball.y - r, ball.x + r, ball.y + r);
        chrome.addColorStop(0, '#f8fafc'); // Reflective White
        chrome.addColorStop(0.4, '#94a3b8'); // Metallic Gray
        chrome.addColorStop(1, '#1e293b'); // Dark Deep Base
        ctx.fillStyle = chrome;
        ctx.beginPath(); ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2); ctx.fill();

        // 4. Specular Highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.beginPath(); ctx.arc(ball.x - r * 0.35, ball.y - r * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fill();

        // 5. Light outline
        ctx.strokeStyle = '#CCCCCC';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2); ctx.stroke();

        // 6. Orbiting mini-balls (clean circular orbit, no atomic rings)
        if (ballType === 'orbit') {
            const nowSec = Date.now() * 0.001;
            if (!ball._orbitStartTime) ball._orbitStartTime = nowSec;
            const elapsed = Math.max(0, nowSec - ball._orbitStartTime);
            const fallbackCount = 3 + Math.floor(elapsed / 5);
            const numOrbiters = Math.max(3, Math.min(12, orbitCount > 0 ? orbitCount : fallbackCount));
            const orbitR = r * 1.9;
            const spin = elapsed * 1.8;

            for (let i = 0; i < numOrbiters; i++) {
                const angle = spin + (i * (Math.PI * 2 / numOrbiters));
                const ox = ball.x + Math.cos(angle) * orbitR;
                const oy = ball.y + Math.sin(angle) * orbitR;
                const smallR = r * 0.18;
                ctx.fillStyle = ball.color;
                ctx.beginPath(); ctx.arc(ox, oy, smallR, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }

        /* 7. Centered Emoji/Emblem */
        ctx.save();
        ctx.translate(ball.x, ball.y);
        if (ball.emoji) {
            const e = [...ball.emoji][0] || ball.emoji;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = `900 ${r * 0.8}px "Inter", sans-serif`;
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.fillText(e, 0, r * 0.05);
        }
        ctx.restore();

        ctx.restore();
    }

    drawBottomStats(contextStats, dmgPerHitStr) {
        const W = this.W, H = this.H;
        const S = this.W / 1080;
        const ctx = this.ctx;
        ctx.save();
        const y = (H + W) / 2 + 55 * S; 
        ctx.font = `800 ${24 * S}px "Inter", sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        let parts = [];
        if (contextStats) {
            for (let [k, v] of Object.entries(contextStats)) {
                if (v > 0) parts.push(`${k.toUpperCase()}: ${v}`);
            }
        }
        if (dmgPerHitStr) parts.push(`${dmgPerHitStr} dmg/hit`);
        ctx.fillText(parts.join('   |   '), W / 2, y);
        ctx.restore();
    }

    drawSubtitle(text) {
        if (!text) return;
        const W = this.W, H = this.H;
        const S = this.W / 1080;
        const ctx = this.ctx;
        ctx.save();
        const y = H * 0.82; 
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.font = `800 ${36 * S}px "Space Grotesk", sans-serif`;
        const tw = ctx.measureText(text).width + 80 * S;
        ctx.beginPath(); ctx.roundRect((W - tw) / 2, y - 35 * S, tw, 70 * S, 35 * S); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, W / 2, y);
        ctx.restore();
    }

    drawHUD(title, timerText, isEmergency = false) {
        const ctx = this.ctx;
        const W = this.W, H = this.H;
        const S = this.W / 1080;
        ctx.save();
        ctx.font = `900 ${48 * S}px "Inter", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#1e293b';
        ctx.fillText(title, W / 2, 100 * S);
        
        // Timer
        ctx.font = `900 ${60 * S}px "Inter", sans-serif`;
        ctx.fillStyle = isEmergency ? '#ef4444' : '#1e293b';
        ctx.fillText(timerText, W / 2, 200 * S);
        
        ctx.restore();
    }

    drawOutlinedText(text, x, y, size, color, stroke = 'transparent', strokeW = 0) {
        const ctx = this.ctx;
        ctx.save();
        ctx.font = `900 ${size}px "Inter", sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (strokeW > 0) {
            ctx.strokeStyle = stroke; ctx.lineWidth = strokeW; ctx.lineJoin = 'round';
            ctx.strokeText(text, x, y);
        }
        ctx.fillStyle = color; ctx.fillText(text, x, y);
        ctx.restore();
    }

    drawMagma(pools) {
        const ctx = this.ctx;
        ctx.save();
        for (let p of pools) {
            const a = Math.min(1.0, p.life * 0.5);
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
            g.addColorStop(0, `rgba(239, 68, 68, ${a * 0.8})`);
            g.addColorStop(0.7, `rgba(245, 158, 11, ${a * 0.4})`);
            g.addColorStop(1, `rgba(120, 113, 108, 0)`);
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    }

    drawLightning(x1, y1, x2, y2, branches = 3) {
        const ctx = this.ctx;
        ctx.save();
        ctx.strokeStyle = '#fef08a'; ctx.shadowBlur = 15; ctx.shadowColor = '#facc15'; ctx.lineWidth = 3;
        const segment = (xa, ya, xb, yb, d) => {
            if (d <= 0) { ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke(); return; }
            const mx = (xa+xb)/2 + (Math.random()-0.5)*40, my = (ya+yb)/2 + (Math.random()-0.5)*40;
            segment(xa, ya, mx, my, d-1); segment(mx, my, xb, yb, d-1);
        };
        for (let i = 0; i < branches; i++) segment(x1, y1, x2, y2, 4);
        ctx.restore();
    }

    drawSlimeBall(ball) {
        const ctx = this.ctx;
        ctx.save(); ctx.translate(ball.x, ball.y);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ball.r * 1.3);
        g.addColorStop(0, 'rgba(34, 197, 94, 0.4)'); g.addColorStop(1, 'rgba(34, 197, 94, 0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, ball.r * 1.3, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(0, 0, ball.r, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.arc(-ball.r*0.3, -ball.r*0.3, ball.r*0.4, 0, Math.PI*2); ctx.fill();
        ctx.font = `${ball.r * 1.2}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(ball.emoji || '🤢', 0, 0); ctx.restore();
    }

    drawSoundWave(x, y, maxR = 200, color = '#f0abfc') {
        const ctx = this.ctx;
        const now = Date.now() / 1000;
        ctx.save();
        for (let i = 0; i < 3; i++) {
            const p = (now + i * 0.3) % 1;
            const r = maxR * p, a = 1 - p;
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.strokeStyle = color; ctx.globalAlpha = a * 0.5; ctx.lineWidth = 4; ctx.stroke();
        }
        ctx.restore();
    }

    drawOrbitalRings(ball, count) {
        const ctx = this.ctx;
        const now = Date.now() * 0.001;
        ctx.save(); ctx.translate(ball.x, ball.y);
        const disp = Math.min(count, 40);
        for (let i = 0; i < disp; i++) {
            const r = ball.r + 15 + i * 5.5;
            const ang = now * (1.8 + i * 0.15) + (i * 0.5);
            ctx.save(); ctx.rotate(ang);
            ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.5, 0, 0, Math.PI * 2);
            ctx.strokeStyle = `hsla(210, 95%, 75%, ${Math.max(0.15, 0.7 - i * 0.015)})`;
            ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = '#fff'; ctx.shadowBlur = 5; ctx.shadowColor = '#60a5fa';
            ctx.beginPath(); ctx.arc(r, 0, 2.5, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
        ctx.restore();
    }

    drawThreads(threads) {
        const ctx = this.ctx;
        const t = Date.now() * 0.004;
        ctx.save();
        ctx.lineWidth = 2.5 + Math.sin(t) * 0.6;
        ctx.shadowBlur = 12;
        ctx.shadowColor = 'rgba(255,255,255,0.7)';
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
        for (let t of threads) {
            ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
        }
        ctx.restore();
    }

    drawPrismLasers(boss, lasers) {
        const ctx = this.ctx;
        ctx.save();
        for (let l of lasers) {
            const a = Math.min(1.0, l.timer * 2);
            ctx.translate(boss.x, boss.y); ctx.rotate(l.angle);
            for (let i = 0; i < 6; i++) {
                ctx.rotate(Math.PI / 3);
                const g = ctx.createLinearGradient(0, 0, 1500, 0);
                const hue = (Date.now() * 0.1 + i * 60) % 360;
                g.addColorStop(0, `hsla(${hue}, 100%, 70%, ${a * 0.8})`);
                g.addColorStop(1, `hsla(${hue}, 100%, 70%, 0)`);
                ctx.fillStyle = g; ctx.fillRect(0, -4, 1500, 8);
                ctx.fillStyle = '#fff'; ctx.globalAlpha = a * 0.4; ctx.fillRect(0, -1, 1500, 2); ctx.globalAlpha = 1.0;
            }
            // Core prism flare
            const core = ctx.createRadialGradient(0, 0, 0, 0, 0, boss.r * 0.9);
            core.addColorStop(0, `rgba(255,255,255,${a * 0.55})`);
            core.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = core;
            ctx.beginPath();
            ctx.arc(0, 0, boss.r * 0.95, 0, Math.PI * 2);
            ctx.fill();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        ctx.restore();
    }

    drawViralAura(boss, stacks) {
        const ctx = this.ctx;
        ctx.save();
        const intensity = Math.min(1.0, stacks / 20);
        const g = ctx.createRadialGradient(boss.x, boss.y, boss.r, boss.x, boss.y, boss.r * 1.5);
        g.addColorStop(0, `rgba(74, 222, 128, ${intensity * 0.6})`);
        g.addColorStop(1, `rgba(74, 222, 128, 0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(boss.x, boss.y, boss.r * 1.5, 0, Math.PI*2); ctx.fill();
        const orbiters = 5 + Math.floor(intensity * 7);
        for (let i = 0; i < orbiters; i++) {
            const ang = (Date.now() * 0.002 + i) % (Math.PI*2), dist = boss.r + 10 + Math.sin(Date.now() * 0.005 + i) * 14;
            ctx.fillStyle = `rgba(34, 197, 94, ${intensity})`; ctx.beginPath();
            ctx.arc(boss.x + Math.cos(ang) * dist, boss.y + Math.sin(ang) * dist, 3.5 + intensity * 2, 0, Math.PI*2); ctx.fill();
        }
        ctx.restore();
    }

    drawSatelliteSwarm(ball, count, orbitRadius) {
        if (!count || count <= 0) return;
        const ctx = this.ctx;
        const now = Date.now() * 0.001;
        const renderCount = Math.min(64, count);
        ctx.save();
        for (let i = 0; i < renderCount; i++) {
            const layer = Math.floor(i / 16);
            const r = orbitRadius + layer * 18;
            const ang = now * (1.6 + layer * 0.2) + (i * (Math.PI * 2 / renderCount));
            const sx = ball.x + Math.cos(ang) * r;
            const sy = ball.y + Math.sin(ang) * r;
            const sr = Math.max(3, ball.r * 0.12 - layer * 0.4);
            ctx.fillStyle = '#60a5fa';
            ctx.beginPath();
            ctx.arc(sx, sy, sr, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        ctx.restore();
    }

    drawEchoGhosts(ghosts) {
        const ctx = this.ctx;
        ctx.save();
        for (let g of ghosts) {
            const h = g.history[g.index];
            if (!h) continue;
            ctx.globalAlpha = (g.life / 5.0) * 0.4;
            ctx.fillStyle = h.color; ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, Math.PI*2); ctx.fill();
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
            ctx.font = `${h.r * 1.2}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(h.emoji, h.x, h.y);
        }
        ctx.restore();
    }

    drawVoidDistortion(ball) {
        const ctx = this.ctx;
        const time = Date.now() * 0.001;
        ctx.save();
        const g = ctx.createRadialGradient(ball.x, ball.y, ball.r * 0.8, ball.x, ball.y, ball.r * 2.5);
        g.addColorStop(0, 'rgba(2, 6, 23, 0.9)'); g.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r * 2.5, 0, Math.PI*2); ctx.fill();
        ctx.translate(ball.x, ball.y); ctx.rotate(time * 4); ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, 0, ball.r * 1.5, ball.r * 0.3, 0, 0, Math.PI*2); ctx.stroke();
    }

    /** V44: Professional Data HUD for Contextual Metrics (Spikes, Threads, etc.) */
    drawBottomStats(stats = {}, dmgPerHit = "") {
        const ctx = this.ctx;
        const W = this.W, H = this.H;
        const S = W / 1080;
        
        // We only show if there is actually something to show
        const keys = Object.keys(stats);
        if (keys.length === 0 && !dmgPerHit) return;

        ctx.save();
        const y = H * 0.90; // High bottom position to stay clear of TikTok UI elements
        const h = 50 * S;
        
        let textParts = [];
        keys.forEach(k => textParts.push(`${k}: ${stats[k]}`));
        if (dmgPerHit) textParts.push(dmgPerHit);
        
        const fullText = textParts.join("  |  ");
        ctx.font = `600 ${22 * S}px "Inter", sans-serif`;
        const tw = ctx.measureText(fullText).width + 60 * S;
        
        // Semi-transparent technical capsule
        ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.beginPath();
        ctx.roundRect((W - tw) / 2, y - h / 2, tw, h, h / 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fullText, W / 2, y);
        ctx.restore();
    }
}
