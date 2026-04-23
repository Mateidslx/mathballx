export class CircleCollider {
    constructor(radius) {
        this.type = 'circle';
        this.radius = radius;
    }
}

export class BoxCollider {
    constructor(width, height) {
        this.type = 'box';
        this.width = width;
        this.height = height;
    }
}
