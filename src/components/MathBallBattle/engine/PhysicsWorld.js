export class PhysicsWorld {
    constructor(gravity = { x: 0, y: 981 }) { // default gravity in px/s^2 ~ 9.81 * 100
        this.bodies = [];
        this.gravity = gravity;
        this.collisionSystem = null;
    }

    addBody(body) {
        this.bodies.push(body);
        return body;
    }

    removeBody(body) {
        this.bodies = this.bodies.filter(b => b !== body);
    }

    step(dt) {
        // 1. Semi-implicit Euler Integration: Forces -> Velocity
        for (const body of this.bodies) {
            if (body.invMass === 0) continue;

            // Apply global gravity
            body.applyForce({
                x: this.gravity.x * body.mass,
                y: this.gravity.y * body.mass
            });

            // Integrate acceleration into velocity
            body.velocity.x += body.acceleration.x * dt;
            body.velocity.y += body.acceleration.y * dt;

            // Clear forces for next iteration
            body.clearForces();
        }

        // 2. Detect & Resolve Collisions (alters velocity via impulses)
        if (this.collisionSystem) {
            this.collisionSystem.update(dt);
        }

        // 3. Integrate Velocity -> Position
        for (const body of this.bodies) {
            if (body.invMass === 0) continue;
            body.position.x += body.velocity.x * dt;
            body.position.y += body.velocity.y * dt;
        }
    }
}
