/**
 * Visual Effects Engine (Particles, Trails, Shockwaves)
 * Optimized with limits and circular buffers.
 */
export class EffectsEngine {
    constructor() {
        this.particles = [];
        this.shockwaves = [];
        this.MAX_PARTICLES = 300;
        this.MAX_SHOCKWAVES = 30;
    }

    addParticle(p) {
        p.maxLife = p.life || 0.4;
        this.particles.push(p);
        if (this.particles.length > this.MAX_PARTICLES) this.particles.shift();
    }

    addShockwave(s) {
        s.maxLife = s.life || 0.4;
        this.shockwaves.push(s);
        if (this.shockwaves.length > this.MAX_SHOCKWAVES) this.shockwaves.shift();
    }

    update(dt) {
        // Update particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            
            // pop animation for damage numbers
            if (p.maxLife - p.life < 0.15) {
                p.displayScale = (p.scale || 1.0) * (1.0 + 0.4 * Math.sin((p.maxLife - p.life) / 0.15 * Math.PI));
            } else {
                p.displayScale = p.scale || 1.0;
            }

            // Allow static static trails (Kinetiq style)
            if (!p.isStatic) {
                // V28: Apply gravity/drift
                if (p.gravity) {
                    p.vy = (p.vy || 0) + p.gravity * dt;
                }

                p.x += (p.vx || 0) * dt;
                p.y += (p.vy || 0) * dt;
            }
            if (p.life <= 0) this.particles.splice(i, 1);
        }

        // Update shockwaves
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const s = this.shockwaves[i];
            s.life -= dt;
            if (!isFinite(s.r)) s.r = 0;
            s.r = Math.max(0, s.r + dt * 450); // Faster expansion
            if (s.life <= 0) this.shockwaves.splice(i, 1);
        }
    }

    draw(ctx) {
        // Draw shockwaves
        ctx.save();
        for (const s of this.shockwaves) {
            const alpha = Math.max(0, s.life / s.maxLife);
            if (!isFinite(s.r) || s.r <= 0) continue;
            const color = s.color || '255, 50, 50'; 
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${color}, ${alpha * 0.4})`;
            ctx.lineWidth = 15 * alpha; 
            ctx.stroke();
        }
        ctx.restore();

        // Draw particles
        ctx.save();
        for (const p of this.particles) {
            const alpha = Math.max(0, p.life / p.maxLife);
            const color = p.color || '#ff0000';
            ctx.globalAlpha = alpha;

            // V29: Bloom/Glow support
            if (p.bloom) {
                ctx.shadowBlur = p.bloom * alpha;
                ctx.shadowColor = color;
            }

            if (p.isRing) {
                const progress = 1 - (p.life / p.maxLife);
                const baseR = (p.scale || 1) * 20;
                const r = baseR + progress * baseR * 4.0; 
                const thickness = Math.max(1, 18 * (1 - progress));

                ctx.strokeStyle = color;
                ctx.lineWidth = thickness;
                ctx.beginPath();
                ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
                ctx.stroke();

                if (progress < 0.25) {
                    ctx.fillStyle = 'rgba(255,255,255,' + (1.0 * (1 - progress / 0.25)) + ')';
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, baseR * 0.8, 0, Math.PI * 2);
                    ctx.fill();
                }
            } else {
                // Standard numeric/text particle
                ctx.fillStyle = color;
                
                if (p.noOutline) {
                    ctx.lineWidth = 0;
                } else {
                    ctx.strokeStyle = 'rgba(0,0,0,0.8)'; // Darker, cleaner outline
                    ctx.lineWidth = 2.5;
                }
                
                const scale = Math.min(3.5, p.displayScale || p.scale || 1); 
                const fontSize = 28 * scale;
                ctx.font = `900 ${fontSize}px "Outfit", "Inter", sans-serif`; // Premium font preference
                
                ctx.globalAlpha = Math.pow(alpha, 1.2); 
                
                ctx.save();
                ctx.translate(p.x, p.y);
                if (p.fontAngle) ctx.rotate(p.fontAngle);
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                
                if (!p.noOutline) ctx.strokeText(p.text, 0, 0);
                ctx.fillText(p.text, 0, 0);
                ctx.restore();
            }
            if (p.bloom) ctx.shadowBlur = 0;
        }
        ctx.restore();
    }
}
