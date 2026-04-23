/**
 * Physics Engine for MathBallBattle
 * Handles collisions, movement, and boss phases.
 */
export class PhysicsEngine {
    constructor(W, H, arenaSize, arenaX, arenaY) {
        this.W = W;
        this.H = H;
        this.arenaX = arenaX;
        this.arenaY = arenaY;
        this.arenaSize = arenaSize;
        this.MAX_V = 1600;
    }

    clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    updateEntity(entity, dt) {
        // V30: Sub-stepping (3x) for ultra-precise collision detection at high speed
        const subSteps = 3;
        const subDt = dt / subSteps;
        
        for (let i = 0; i < subSteps; i++) {
            // Apply Reaction Delay
            if (entity.lagTimer > 0) {
                entity.lagTimer -= subDt;
                continue;
            }

            entity.x += entity.vx * subDt;
            entity.y += entity.vy * subDt;

            const r = entity.r || 30;
            // Wall bounce with precise re-clamping
            if (entity.x <= this.arenaX + r) { entity.x = this.arenaX + r; entity.vx = Math.abs(entity.vx); }
            if (entity.x >= this.arenaX + this.arenaSize - r) { entity.x = this.arenaX + this.arenaSize - r; entity.vx = -Math.abs(entity.vx); }
            if (entity.y <= this.arenaY + r) { entity.y = this.arenaY + r; entity.vy = Math.abs(entity.vy); }
            if (entity.y >= this.arenaY + this.arenaSize - r) { entity.y = this.arenaY + this.arenaSize - r; entity.vy = -Math.abs(entity.vy); }
        }
    }

    applyForce(entity, fx, fy, dt) {
        entity.vx += (fx / (entity.mass || 1)) * dt;
        entity.vy += (fy / (entity.mass || 1)) * dt;
    }

    jitter(entity, amount) {
        entity.x += (Math.random() - 0.5) * amount;
        entity.y += (Math.random() - 0.5) * amount;
    }

    checkCollision(ball, boss) {
        const dx = ball.x - boss.x;
        const dy = ball.y - boss.y;
        const distSq = dx * dx + dy * dy;
        const minDist = boss.r + ball.r;

        if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq) || 0.0001;
            const nx = dx / dist;
            const ny = dy / dist;

            const rvx = ball.vx - boss.vx;
            const rvy = ball.vy - boss.vy;
            const velocityAlongNormal = rvx * nx + rvy * ny;

            if (velocityAlongNormal < 0) {
                const res = 1.0; // Restitution standard (conservation de l'énergie)
                const impulse = (-(1 + res) * velocityAlongNormal) / ((1 / ball.mass) + (1 / boss.mass));

                ball.vx += (impulse / ball.mass) * nx;
                ball.vy += (impulse / ball.mass) * ny;
                boss.vx -= (impulse / boss.mass) * nx;
                boss.vy -= (impulse / boss.mass) * ny;

                // Position correction
                const overlap = minDist - dist;
                ball.x += nx * overlap * 0.55;
                ball.y += ny * overlap * 0.55;
                boss.x -= nx * overlap * 0.45;
                boss.y -= ny * overlap * 0.45;

                // Re-clamp boss to prevent it being pushed out of bounds
                const bR = boss.r || 85;
                boss.x = this.clamp(boss.x, this.arenaX + bR, this.arenaX + this.arenaSize - bR);
                boss.y = this.clamp(boss.y, this.arenaY + bR, this.arenaY + this.arenaSize - bR);

                // Re-clamp ball
                const ballR = ball.r || 30;
                ball.x = this.clamp(ball.x, this.arenaX + ballR, this.arenaX + this.arenaSize - ballR);
                ball.y = this.clamp(ball.y, this.arenaY + ballR, this.arenaY + this.arenaSize - ballR);

                // If they STILL overlap (because the boss couldn't be pushed back due to the wall)
                // We physically force the ball completely out of the boss radius to prevent machine gun.
                const ndx = ball.x - boss.x;
                const ndy = ball.y - boss.y;
                const ndistSq = ndx * ndx + ndy * ndy;
                if (ndistSq < minDist * minDist) {
                    const ndist = Math.sqrt(ndistSq) || 1;
                    const forcedOverlap = minDist - ndist;
                    ball.x += (ndx / ndist) * forcedOverlap;
                    ball.y += (ndy / ndist) * forcedOverlap;
                }

                // Velocity cap
                this.limitVelocity(ball);

                return { hit: true, impactX: ball.x - nx * ball.r, impactY: ball.y - ny * ball.r };
            }
        }
        return { hit: false };
    }

    limitVelocity(entity) {
        const spd = Math.sqrt(entity.vx ** 2 + entity.vy ** 2);
        if (spd > this.MAX_V) {
            entity.vx = (entity.vx / spd) * this.MAX_V;
            entity.vy = (entity.vy / spd) * this.MAX_V;
        }
    }
}
