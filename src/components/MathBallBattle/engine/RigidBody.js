import { CircleCollider } from './Colliders';

export class RigidBody {
    constructor(options = {}) {
        this.position = { x: options.x || 0, y: options.y || 0 };
        this.velocity = { x: options.vx || 0, y: options.vy || 0 };
        this.acceleration = { x: 0, y: 0 };

        this.mass = options.mass !== undefined ? options.mass : 1;
        this.invMass = this.mass === 0 ? 0 : 1 / this.mass;

        this.restitution = options.restitution !== undefined ? options.restitution : 0.8;
        this.friction = options.friction !== undefined ? options.friction : 0.1;

        this.collider = options.collider || new CircleCollider(10);

        this.angularVelocity = 0;
        this.rotation = 0;

        // Tag or data for gameplay integration
        this.tag = options.tag || 'entity';
        this.data = options.data || null;
        // ID for identification
        this.id = options.id || Math.random().toString(36).substr(2, 9);
    }

    applyForce(force) {
        if (this.invMass === 0) return;
        this.acceleration.x += force.x * this.invMass;
        this.acceleration.y += force.y * this.invMass;
    }

    applyImpulse(impulse) {
        if (this.invMass === 0) return;
        this.velocity.x += impulse.x * this.invMass;
        this.velocity.y += impulse.y * this.invMass;
    }

    clearForces() {
        this.acceleration.x = 0;
        this.acceleration.y = 0;
    }
}
