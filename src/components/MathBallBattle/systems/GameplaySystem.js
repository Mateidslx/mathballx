export class GameplaySystem {
    constructor(callbacks = {}) {
        this.onDamage = callbacks.onDamage || (() => { });
        this.onWallHit = callbacks.onWallHit || (() => { });
        this.onBallMerge = callbacks.onBallMerge || (() => { });
    }

    update(dt) {
        // Can be used for timed logic or cooldowns decoupled from physics step
    }

    handleCollision(a, b, manifold) {
        // 1. Ball vs Boss (Damage)
        const isBallA = a.tag === 'ball';
        const isBallB = b.tag === 'ball';
        const isBossA = a.tag === 'boss';
        const isBossB = b.tag === 'boss';

        if ((isBallA && isBossB) || (isBossA && isBallB)) {
            const ball = isBallA ? a : b;
            const boss = isBossA ? a : b;

            // Calculate impact strength based on relative velocity
            const rvX = a.velocity.x - b.velocity.x;
            const rvY = a.velocity.y - b.velocity.y;
            const impactSpeed = Math.sqrt(rvX * rvX + rvY * rvY);

            // Prevent spam hits at low velocities if needed,
            // but fixed timestep + solver usually handles resting contact well.
            if (impactSpeed > 50) {
                this.onDamage(ball, boss, manifold, impactSpeed);
            }
        }

        // 2. Ball vs Ball (Merge / Interactions - for future extension)
        if (isBallA && isBallB) {
            // this.onBallMerge(a, b, manifold);
        }
    }

    handleWallCollision(body, wallType) {
        this.onWallHit(body, wallType);
    }
}
