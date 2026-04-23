// src/components/MathBallBattle/engineUtils.js

/**
 * Deterministic seeded PRNG — xorshift32.
 * Même seed → même séquence, toujours.
 * BUG FIX : l'ability "lucky" utilisait Math.random() → combat non reproductible.
 */
export class SeededRNG {
    constructor(seed) {
        this.seed = (seed ^ 0xDEADBEEF) >>> 0;
        if (this.seed === 0) this.seed = 1;
    }

    next() {
        let s = this.seed;
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        this.seed = s >>> 0;
        return this.seed / 0xFFFFFFFF;
    }

    nextInt(max) {
        return Math.floor(this.next() * max);
    }

    /** Returns a random float in [min, max). */
    range(min, max) {
        return min + this.next() * (max - min);
    }

    /** Returns true with probability `p`. */
    chance(p) {
        return this.next() < p;
    }
}

/**
 * BigMath — arithmétique sur très grands nombres { m, e } où valeur = m × 10^e, m ∈ [1, 10).
 * Toutes les opérations travaillent en espace logarithmique.
 * Scale correctement de 10^3 à 10^1000000.
 */
export class BigMath {
    /** Normalise pour que m ∈ [1, 10). */
    static normalize({ m, e }) {
        if (!isFinite(m) || m <= 0) return { m: 0, e: 0 };
        const logM = Math.log10(m);
        const adj = Math.floor(logM);
        return { m: m / Math.pow(10, adj), e: (e + adj) };
    }

    /** Retourne log10(val). */
    static toLog(val) {
        if (!val || val.m <= 0) return -Infinity;
        return val.e + Math.log10(Math.max(val.m, 1e-300));
    }

    /** Addition log-space : log10(10^a + 10^b). */
    static add(a, b) {
        const aL = BigMath.toLog(a);
        const bL = BigMath.toLog(b);
        if (!isFinite(aL)) return b;
        if (!isFinite(bL)) return a;
        const hi = Math.max(aL, bL);
        const lo = Math.min(aL, bL);
        const totalLog = hi + Math.log10(1 + Math.pow(10, lo - hi));
        return BigMath.normalize({ m: Math.pow(10, totalLog % 1), e: Math.floor(totalLog) });
    }

    /** Multiplie par un scalaire. */
    static mult(val, scalar) {
        if (!val || val.m <= 0 || scalar <= 0) return { m: 0, e: 0 };
        return BigMath.normalize({ m: val.m * scalar, e: val.e });
    }

    /** Soustraction approx via log-space. */
    static sub(a, b) {
        const aL = BigMath.toLog(a);
        const bL = BigMath.toLog(b);
        if (!isFinite(bL) || aL < bL) return { m: 0, e: 0 };
        const diff = bL - aL;
        const resultLog = aL + Math.log10(1 - Math.pow(10, diff));
        if (!isFinite(resultLog)) return { m: 0, e: 0 };
        return BigMath.normalize({ m: Math.pow(10, resultLog % 1), e: Math.floor(resultLog) });
    }

    /** Comparaison : >0 si a>b, <0 si a<b. */
    static compare(a, b) {
        return BigMath.toLog(a) - BigMath.toLog(b);
    }

    /** log10(n!) via approx Stirling. */
    static factorial(n) {
        if (n <= 1) return { m: 1, e: 0 };
        const log = n * Math.log10(n / Math.E) + 0.5 * Math.log10(2 * Math.PI * n);
        const e = Math.floor(log);
        return BigMath.normalize({ m: Math.pow(10, log - e), e });
    }

    /** log10(fib(n)) via Binet. */
    static fibonacci(n) {
        if (n <= 0) return { m: 0, e: 0 };
        if (n === 1) return { m: 1, e: 0 };
        const phi = (1 + Math.sqrt(5)) / 2;
        const log = n * Math.log10(phi) - 0.5 * Math.log10(5);
        const e = Math.floor(log);
        return BigMath.normalize({ m: Math.pow(10, log - e), e });
    }

    /** 
     * Format compact pour affichage HP (V41: Visual Progress Jitter).
     * @param {Object} val - Normalized BigMath object.
     * @param {number} time - Current elapsed time for jitter.
     */
    static hpLabel(val, time = 0) {
        if (!val || val.m <= 0) return '0';
        const { m, e } = BigMath.normalize(val);
        
        if (e < 16) {
            return Math.round(m * Math.pow(10, e)).toLocaleString();
        }
        
        // V40/V41: Universal Literal Numerics (up to 10^100)
        if (e <= 100) {
            // Standard JS precision is ~15 digits.
            // We fill the rest with zeros, but V41 adds "Visual Progress Jitter"
            // to make the number feel alive even if current damage is gapped.
            let sigStr = m.toFixed(15).replace('.', '');
            let rawStr;
            if (e + 1 <= sigStr.length) {
                rawStr = sigStr.substring(0, e + 1);
            } else {
                // Main digits from precision
                const zerosCount = (e + 1) - sigStr.length;
                rawStr = sigStr;
                
                // V41: Replace some trailing zeros with a time-based "countdown" flicker
                // This ensures the player always sees *movement* in the numbers.
                if (zerosCount > 0) {
                    const jitterChars = 6; // last 6 digits will flicker
                    const stableZeros = Math.max(0, zerosCount - jitterChars);
                    rawStr += '0'.repeat(stableZeros);
                    
                    const flickerStr = Math.floor(Math.abs(Math.sin(time * 25) * 999999))
                        .toString().padStart(Math.min(zerosCount, jitterChars), '0');
                    rawStr += flickerStr.substring(0, Math.min(zerosCount, jitterChars));
                }
            }
            
            // Reverse-insert commas
            let withCommas = '';
            let count = 0;
            for (let i = rawStr.length - 1; i >= 0; i--) {
                withCommas = rawStr[i] + withCommas;
                count++;
                if (count % 3 === 0 && i !== 0) {
                    withCommas = ',' + withCommas;
                }
            }
            
            // Line break every 2 comma groups (~8-10 chars) to fit disc
            const parts = withCommas.split(',');
            let lines = [];
            let currentLine = [];
            for (let i = 0; i < parts.length; i++) {
                currentLine.push(parts[i]);
                if (currentLine.length >= 2 || i === parts.length - 1) {
                    lines.push(currentLine.join(','));
                    currentLine = [];
                }
            }
            return lines.join(',\n');
        }
        
        return `${m.toFixed(3)}\n× 10^${e}`;
    }

    /**
     * Formate pour l'affichage HUD.
     * V29: Consistency with hpLabel for production-grade numeric display.
     */
    static format(val) {
        if (!val || val.m <= 0) return '0';
        const { m, e } = BigMath.normalize(val);

        if (e < 15) {
            // Standard formatting for smaller numbers
            return Math.round(m * Math.pow(10, e)).toLocaleString();
        } else {
            // V43: Extreme Scale - Consistent Professional Scientific Notation
            // This prevents HUD overflow while maintaining a "techno-math" feel.
            if (m > 1.05) return `${m.toFixed(3)} × 10^${e}`;
            return `1.000 × 10^${e}`;
        }
    }
}
