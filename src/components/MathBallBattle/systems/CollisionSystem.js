export class CollisionSystem {
    constructor(world, width = 400, height = 600, gameplaySystem = null) {
        this.world = world;
        this.width = width;
        this.height = height; // Wait, actually MathBall height is generally 600 but GROUND_Y is 550.
        this.groundY = 550; // We can make this configurable
        this.gameplaySystem = gameplaySystem;

        // Number of iterations for stable resolution (especially with many balls stacked)
        this.solverIterations = 8;
    }

    update(dt) {
        const bodies = this.world.bodies;
        const manifolds = [];

        // 1. Broadphase & Narrowphase (O(N^2) naive for now)
        for (let i = 0; i < bodies.length; i++) {
            for (let j = i + 1; j < bodies.length; j++) {
                const a = bodies[i];
                const b = bodies[j];

                // Skip if both are static
                if (a.invMass === 0 && b.invMass === 0) continue;

                const manifold = this.checkCollision(a, b);
                if (manifold) {
                    manifolds.push(manifold);
                }
            }
        }

        // 2. Resolve Collisions (Iterative Solver)
        for (let iter = 0; iter < this.solverIterations; iter++) {
            for (const m of manifolds) {
                this.resolveCollision(m);
                this.positionalCorrection(m);
            }
        }

        // 3. Resolve Screen Boundaries
        this.checkBoundaries();

        // 4. Emit Gameplay Events
        if (this.gameplaySystem) {
            for (const m of manifolds) {
                this.gameplaySystem.handleCollision(m.a, m.b, m);
            }
        }
    }

    checkCollision(a, b) {
        // Currently only Circle vs Circle is supported
        if (a.collider.type === 'circle' && b.collider.type === 'circle') {
            const dx = b.position.x - a.position.x;
            const dy = b.position.y - a.position.y;
            const distSq = dx * dx + dy * dy;
            const radiusSum = a.collider.radius + b.collider.radius;

            if (distSq < radiusSum * radiusSum) {
                const dist = Math.sqrt(distSq);
                let normal;
                if (dist === 0) {
                    normal = { x: 1, y: 0 };
                } else {
                    normal = { x: dx / dist, y: dy / dist };
                }
                return { a, b, normal, penetration: radiusSum - dist };
            }
        }
        else if ((a.collider.type === 'circle' && b.collider.type === 'box') || (a.collider.type === 'box' && b.collider.type === 'circle')) {
            // Box vs Circle (e.g. Boss as a box). 
            // In original code, Boss was treated as a circle via distance check.
            // We'll stick to circle for now unless Boss needs to be a box.
        }

        return null;
    }

    resolveCollision(manifold) {
        const { a, b, normal } = manifold;

        // Relative velocity
        const rvX = b.velocity.x - a.velocity.x;
        const rvY = b.velocity.y - a.velocity.y;

        // Velocity along the normal
        const velAlongNormal = rvX * normal.x + rvY * normal.y;

        // Do not resolve if velocities are separating
        if (velAlongNormal > 0) return;

        // Calculate restitution (bounciness) - taking the minimum
        const e = Math.min(a.restitution, b.restitution);

        // Calculate impulse scalar
        let j = -(1 + e) * velAlongNormal;
        j /= (a.invMass + b.invMass);

        // Apply impulse
        const impulseX = j * normal.x;
        const impulseY = j * normal.y;

        a.applyImpulse({ x: -impulseX, y: -impulseY });
        b.applyImpulse({ x: impulseX, y: impulseY });
    }

    positionalCorrection(manifold) {
        const { a, b, normal, penetration } = manifold;

        // Prevent sinking: Move objects apart slightly
        const percent = 0.8; // Penetration percentage to correct
        const slop = 0.1;   // Penetration allowance to prevent jitter

        const correctionMagnitude = Math.max(penetration - slop, 0.0) / (a.invMass + b.invMass) * percent;
        const correctionX = normal.x * correctionMagnitude;
        const correctionY = normal.y * correctionMagnitude;

        if (a.invMass !== 0) {
            a.position.x -= correctionX * a.invMass;
            a.position.y -= correctionY * a.invMass;
        }
        if (b.invMass !== 0) {
            b.position.x += correctionX * b.invMass;
            b.position.y += correctionY * b.invMass;
        }
    }

    checkBoundaries() {
        // Simple screen boundaries based on original MathBall constraints
        for (const body of this.world.bodies) {
            if (body.invMass === 0) continue; // Static bodies don't move

            let wallHit = false;

            // Floor
            if (body.position.y + body.collider.radius >= this.groundY) {
                body.position.y = this.groundY - body.collider.radius;
                body.velocity.y *= -body.restitution;

                // Friction on floor (horizontal dampening)
                if (Math.abs(body.velocity.x) > 0.1) {
                    body.velocity.x *= (1 - body.friction);
                } else {
                    body.velocity.x = 0;
                }

                wallHit = true;
            }

            // Ceiling (optional, 0 is top of canvas)
            if (body.position.y - body.collider.radius <= 0) {
                body.position.y = body.collider.radius;
                body.velocity.y *= -body.restitution;
                wallHit = true;
            }

            // Right Wall
            if (body.position.x + body.collider.radius >= this.width) {
                body.position.x = this.width - body.collider.radius;
                body.velocity.x *= -body.restitution;
                wallHit = true;
            }

            // Left Wall
            if (body.position.x - body.collider.radius <= 0) {
                body.position.x = body.collider.radius;
                body.velocity.x *= -body.restitution;
                wallHit = true;
            }

            if (wallHit && this.gameplaySystem) {
                this.gameplaySystem.handleWallCollision(body, 'boundary');
            }
        }
    }
}
