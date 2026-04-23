/**
 * Text-to-Speech for MathBallBattle — English narrator, tuned for clarity on YouTube Shorts.
 * Uses the browser Speech Synthesis API. Best results: Microsoft Edge (Neural voices) or Chrome.
 */

function genderPreferenceScore(name) {
    const n = (name || '').toLowerCase();
    let s = 0;
    if (/\b(male|masculine)\b/.test(n)) s += 110;
    if (/\b(female|feminine)\b/.test(n)) s -= 130;
    if (
        /(\b|^)(mark|david|guy|george|daniel|brian|james|fred|thomas|andrew|steven|steve|christopher|joe|ken|eric|aaron|ryan|tony|don|bruce|will|hugh|malcolm|oliver|arthur|nigel|duncan|roger|patrick|peter|richard|michael|john|paul|benjamin|ben)\b/.test(
            n
        )
    )
        s += 95;
    if (
        /(\b|^)(aria|jenny|zira|samantha|emma|ivy|joanna|victoria|sarah|linda|susan|michelle|nicole|olivia|hazel|karen|natalie|lisa|amy|heather|catherine|kate|laura|siri|zoe|zoey|fiona)\b/.test(
            n
        )
    )
        s -= 95;
    return s;
}

function isLikelyMaleVoice(name) {
    const n = (name || '').toLowerCase();
    if (/\b(female|feminine)\b/.test(n)) return false;
    return /(\b|^)(male|masculine|mark|david|guy|george|daniel|brian|james|fred|thomas|andrew|steven|steve|christopher|joe|ken|eric|aaron|ryan|tony|don|bruce|will|hugh|malcolm|oliver|arthur|nigel|duncan|roger|patrick|peter|richard|michael|john|paul|benjamin|ben)\b/.test(
        n
    );
}

function scoreEnglishVoice(v) {
    if (!v || !v.lang || !v.lang.toLowerCase().startsWith('en')) return -1;
    const name = (v.name || '').toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;
    // Prefer high-quality / neural labels (Edge, Safari, some Chrome builds)
    if (name.includes('neural')) score += 120;
    if (name.includes('natural') || name.includes('premium') || name.includes('enhanced')) score += 100;
    if (name.includes('online')) score += 35;
    if (name.includes('google')) score += 45;
    if (name.includes('microsoft')) score += 40;
    if (name.includes('aaron') || name.includes('daniel')) score += 30;
    // Locale: US first for Shorts audience
    if (lang.startsWith('en-us')) score += 25;
    else if (lang.startsWith('en-gb')) score += 18;
    else if (lang.startsWith('en')) score += 10;
    // Penalise gimmick / low-quality sounding names
    if (name.includes('novelty') || name.includes('whisper') || name.includes('robot')) score -= 80;
    if (name.includes('compact') || name.includes('tiny')) score -= 40;
    score += genderPreferenceScore(name);
    return score;
}

function pickBestEnglishVoice(voices) {
    const list = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    if (!list.length) return null;
    const enUs = list.filter((v) => (v.lang || '').toLowerCase().startsWith('en-us'));
    const maleEnUs = enUs.filter((v) => isLikelyMaleVoice(v.name));
    const maleAnyEn = list.filter((v) => isLikelyMaleVoice(v.name));

    // Hard preference: male-only pools first to avoid frequent female fallback.
    const pool = maleEnUs.length ? maleEnUs : (maleAnyEn.length ? maleAnyEn : (enUs.length ? enUs : list));
    let best = pool[0];
    let bestScore = scoreEnglishVoice(best);
    for (let i = 1; i < pool.length; i++) {
        const s = scoreEnglishVoice(pool[i]);
        if (s > bestScore) {
            bestScore = s;
            best = pool[i];
        }
    }
    return best;
}

function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/** Short lines: how this token contributes to damage (for composite ball ids like metal_bomb). */
const MECHANIC_BY_TOKEN = {
    spike: [
        '{name} leaves anchored spikes. When the boss sits inside a spike zone, it takes repeating log-space ticks—higher spike level widens the bite.',
        'Spike damage is not a bounce; it is a standing hazard. Overlap time converts into steady exponent drain on the health readout.',
        'Each rim impact can grow the minefield. More spikes mean more overlapping fields shaving the boss down between collisions.'
    ],
    fire: [
        '{name} applies burn-style pressure: repeated contacts stack ticking damage that keeps chewing after the flashy hit.',
        'Fire math here is mostly about sustained ticks—watch the bar move even between big slams.'
    ],
    water: [
        '{name} erodes in layers: steady contact ramps the damage curve instead of one-shotting early.',
        'Water damage prefers consistency—small reliable slices that add up across the minute.'
    ],
    ice: [
        '{name} trades raw speed for control—slower boss motion means more clean impacts and heavier logged hits.',
        'Ice routes damage through tempo: you pay now in setup, you collect later in bigger collision windows.'
    ],
    electric: [
        '{name} spikes variance—quiet frames, then a bright moment where the exponent jumps hard.',
        'Electric hits punish timing: the same swing can feel tame or brutal depending on the instant it lands.'
    ],
    poison: [
        '{name} stacks poison ticks—death by many small log steps that ignore how flashy each bounce looks.',
        'Poison converts patience into pressure: the bar keeps melting while you wait for the next opening.'
    ],
    metal: [
        '{name} hits like a blade—fewer flourishes, more efficient conversion from speed into logged damage.',
        'Metal favors sharp collisions: when the vectors line up, the exponent loss is blunt and immediate.'
    ],
    cosmic: [
        '{name} pulls from cosmic scaling—gravity wells of numbers that bend the fight toward late-minute surges.',
        'Cosmic damage likes big arenas and long arcs: the payoff shows up once the curve catches the clock.'
    ],
    prism: [
        '{name} charges, then sweeps—windows where lasers translate aim into pure log-space loss.',
        'Prism damage is two beats: store energy on hits, cash out when the beams cross the boss.'
    ],
    orbit: [
        '{name} adds satellites—each extra ring nudges multipliers so ordinary bounces carry more exponent.',
        'Orbit damage is additive magic: more companions orbiting means more passive scaling on every contact.'
    ],
    bomb: [
        '{name} saves damage for bursts—quiet setup, then a detonation that moves the health line in one gulp.',
        'Bomb math is front-loaded risk: you feel empty frames, then a fat log step when it pops.'
    ],
    sniper: [
        '{name} snipes—fewer touches, each one oversized so the health bar jumps in visible steps.',
        'Sniper play is about precision contacts: one clean angle beats a dozen sloppy grazes.'
    ],
    ghost: [
        '{name} slips part of its damage through defenses—hits that count even when the boss tries to slip away.',
        'Ghost pressure shows up as sneaky ticks: the bar drifts down between obvious impacts.'
    ],
    ninja: [
        '{name} converts speed into surprise chunks—fast approach angles turn into sharp log deductions.',
        'Ninja damage rewards chaotic paths: more cross-overs, more chances to clip the boss at full velocity.'
    ],
    dragon: [
        '{name} breathes area pressure—wide splash zones translate motion into overlapping damage windows.',
        'Dragon style stacks heat on the arena floor, so standing still near hazards still costs health.'
    ],
    wind: [
        '{name} scrambles trajectories—randomized motion creates extra collision attempts per second.',
        'Wind damage is indirect: chaos buys more rolls of the dice on high-impact contacts.'
    ],
    earth: [
        '{name} anchors heavy hits—slower, weighty contacts that trade frequency for bigger per-hit logs.',
        'Earth wants sustained pressure against a pinned boss; mass turns into metered exponent loss.'
    ],
    chrono: [
        '{name} bends time segments—some slices of the fight deal extra because the clock weights them harder.',
        'Chrono damage shows up when timing aligns: certain seconds are “worth more” in log space.'
    ],
    glitch: [
        '{name} injects noise into the damage stream—occasional warps steal extra exponent unpredictably.',
        'Glitch hits feel like TV static for math: the health readout stutters, then jumps.'
    ],
    magma: [
        '{name} pools heat on the floor—standing in residual zones keeps draining long after the bounce.',
        'Magma converts position into pain: the boss pays for every step through leftover molten tiles.'
    ],
    tesla: [
        '{name} arcs energy—chaining moments where one contact excites the next for stacked log loss.',
        'Tesla favors rapid micro-hits that add up like a drumroll on the exponent.'
    ],
    dark: [
        '{name} steals brightness from the boss bar—low-health phases become explosive as penalties kick in.',
        'Dark damage ramps cruelly when the boss is already hurting; finishers feel personal.'
    ],
    light: [
        '{name} scores on clean lines of sight—aligned approaches turn photon paths into sharp log cuts.',
        'Light hits punish messy movement: straight geometry wins.'
    ],
    slime: [
        '{name} sticks and drips—contacts leave residue that keeps ticking small damage forward.',
        'Slime damage is gluey: once touched, the boss keeps paying tiny tax frames afterward.'
    ],
    blood: [
        '{name} feeds on wounds—recent loss accelerates the next slice, a snowball written in logarithms.',
        'Blood math rewards momentum: the lower the bar, the scarier each new hit becomes.'
    ],
    robot: [
        '{name} automates precision—steady mechanical cadence turns into reliable per-second exponent drain.',
        'Robot play is metronome damage: predictable rhythm, undeniable totals.'
    ],
    wizard: [
        '{name} channels burst spells—quiet wind-up, then a single arcane frame that deletes a chunk of exponent.',
        'Wizard damage is theatrical: long casts, loud payoffs.'
    ],
    alien: [
        '{name} uses odd biology—hits apply with strange curves that do not match normal bounce intuition.',
        'Alien math ignores your usual timing cues; trust the numbers on the disc, not the motion blur.'
    ],
    luck: [
        '{name} rolls the table—some contacts are whispers, some are jackpots; variance is the weapon.',
        'Luck damage is honest gambling in log space: expect dry spells and sudden cliffs.'
    ],
    madness: [
        '{name} gets crueler as the fight frays—scaling sharpens when the boss is already unstable.',
        'Madness rewards chaos: the messier the arena, the meaner each new hit.'
    ],
    half: [
        '{name} cuts the remaining exponent in half on key beats—giant visible chunks vanish when the rule triggers.',
        'Half-ball damage is binary drama: one frame, the health staircase loses a whole floor.'
    ],
    zero: [
        '{name} deletes digits from the exponent—stripping zeros is how it erases cosmic HP without pretending to “hit” normally.',
        'Zero damage is editorial: it does not add; it removes magnitude from the label you read.'
    ],
    pi: [
        '{name} oscillates—sine-like waves in output mean some seconds whisper, some shout, all by design.',
        'Pi never settles; its damage breathes in and out around a mean curve.'
    ],
    factorial: [
        '{name} explodes late—early calm, then factorial growth makes the bar collapse all at once.',
        'Factorial is patience tax: boring opening, terrifying finale.'
    ],
    fibonacci: [
        '{name} follows a sequence—each meaningful step sizes up according to the pattern, smooth then steep.',
        'Fibonacci damage stair-steps: small early additions, then sudden tall jumps.'
    ],
    exponential: [
        '{name} is the classic runaway curve—gentle at first, then the exponent chases the clock aggressively.',
        'Exponential means the last twenty seconds do most of the storytelling.'
    ],
    viral: [
        '{name} stacks infection—enough stacks triggers a drain phase where the host bleeds fast in log ticks.',
        'Viral damage is two-phase: quiet stacking, then a visible consumption window on the bar.'
    ],
    spider: [
        '{name} ignores direct slam damage—threads do the work when the boss crosses silk segments.',
        'Spider math is geometry: intersect the web, pay the toll.'
    ],
    void: [
        '{name} pulls the boss inward—closer range means stronger proximity ticks on top of collisions.',
        'Void damage scales with distance: hug the singularity, hemorrhage exponent.'
    ],
    sync: [
        '{name} rewards rhythm—land inside the beat window and the same bounce carries a multiplied log punch.',
        'Sync turns timing into a damage stat: early or late costs you the bonus.'
    ],
    mirror: [
        '{name} inverts the story—the weaker the boss looks, the harder your hits translate into bar movement.',
        'Mirror damage punishes high HP less and low HP more; it is built for finishes.'
    ],
    entropy: [
        '{name} shrinks the fight—balls lose radius over time, concentrating energy into denser impacts.',
        'Entropy trades area for intensity: smaller playfield, meaner contacts.'
    ],
    debt: [
        '{name} flips early hits into loans—some windows heal the bar until the debt window ends, then real damage returns.',
        'Debt is narrative damage: pay now in confusion, collect later in clarity.'
    ],
    lottery: [
        '{name} rolls a lottery hit—one swing might be a fireworks show or a shrug; both are honest math.',
        'Lottery damage is a coin flip written in exponent space.'
    ],
    resonance: [
        '{name} resonates—repeated similar impacts reinforce each other for escalating log returns.',
        'Resonance wants rhythm: same beat, bigger echo.'
    ],
    singularity: [
        '{name} collapses vectors—everything rushes one focal point, turning motion into concentrated drain.',
        'Singularity damage peaks when the arena forgets which way is outward.'
    ],
    roulette: [
        '{name} spins modifiers—each phase picks a new rule for how contacts translate into numbers.',
        'Roulette keeps you guessing; the bar still has to obey whatever face lands up.'
    ],
    parasite: [
        '{name} latches stacks—more parasites mean faster passive exponent bleed between hero hits.',
        'Parasite damage is background music: quiet ticks that refuse to stop.'
    ],
    orbital: [
        '{name} swarms with micro satellites—each added mote increases how much log damage rides on every bounce.',
        'Orbital style fills the sky with helpers; more dots, more multipliers.'
    ],
    plasma: [
        '{name} ionizes the air—contacts leave conductive trails that tick for extra slices afterward.',
        'Plasma damage lingers as hot afterimages chasing the boss.'
    ],
    oneplusone: [
        '{name} looks innocent, then proves one plus one was never just two in this logarithm.',
        'This ball jokes with small numbers until the punchline erases a huge exponent.'
    ],
    recursive: [
        '{name} feeds outputs back in—each meaningful frame re-enters the formula, compounding silently.',
        'Recursive damage is a hall of mirrors for the health total.'
    ],
    antimatter: [
        '{name} annihilates on contact—when matter meets opposite matter, the bar loses mass in dramatic steps.',
        'Antimatter shrinks the boss visually as the fight turns existential.'
    ],
    tide: [
        '{name} ebbs and flows—some seconds are weak surf, others are tsunami logs washing the HP away.',
        'Tide damage is periodic; learn the wave, ride the damage.'
    ],
    echo: [
        '{name} stores ghosts of motion—past positions revisit to deal second-chance exponent loss.',
        'Echo damage means the boss pays twice for mistakes it thought it escaped.'
    ],
    magnet: [
        '{name} grips velocity—friction and pull force messy, high-speed collisions that convert inertia into log hits.',
        'Magnet damage loves crowded orbit; it taxes every near pass.'
    ]
};

function genericMechanicLines(name) {
    const n = name || 'This ball';
    return [
        `${n} converts motion and timing into logarithmic health loss—every serious contact nudges the exponent down.`,
        `Watch the disc: displayed HP is log-scaled, so steady pressure can look subtle until the digits roll.`,
        `${n} does not cheat the timer—damage is integrated over the whole minute, not one fake spike.`,
        `The interesting part is how ${n} turns arena geometry into numbers: position becomes the damage function.`,
        `Each ability here maps to a rule on top of collisions—follow the rule, the bar obeys.`
    ];
}

function buildMechanicPool(ballType, ballName) {
    const name = ballName || 'This ball';
    const tokens = [...new Set((ballType || '').toLowerCase().split('_').filter(Boolean))];
    const out = [];
    const seen = new Set();
    const push = (line) => {
        const t = line.replace(/\{name\}/g, name);
        if (!seen.has(t)) {
            seen.add(t);
            out.push(t);
        }
    };
    for (const t of tokens) {
        const block = MECHANIC_BY_TOKEN[t];
        if (block) block.forEach(push);
    }
    genericMechanicLines(name).forEach(push);
    return out;
}

export class TTSEngine {
    constructor() {
        this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
        this.voice = null;
        this.initialized = false;
        this._mechanicPools = new Map();
        this._mechanicCursor = new Map();
        this._lastSpokeNorm = '';
        this._lastSpokeAt = 0;

        if (this.synth?.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = () => this._initVoice(true);
        }
        this._initVoice(false);
    }

    /** Call when a new match starts so mechanic lines reshuffle and dedupe resets. */
    resetMatchNarration() {
        this._mechanicPools.clear();
        this._mechanicCursor.clear();
        this._lastSpokeNorm = '';
        this._lastSpokeAt = 0;
    }

    /**
     * Next non-repeating English line explaining how this ball deals damage (composite ids combine tokens).
     */
    getNextMechanicLine(ballType, ballName = 'this fighter') {
        const key = ballType || 'unknown';
        let pool = this._mechanicPools.get(key);
        let idx = this._mechanicCursor.get(key) ?? 0;
        if (!pool || pool.length === 0 || idx >= pool.length) {
            pool = buildMechanicPool(key, ballName);
            shuffleInPlace(pool);
            this._mechanicPools.set(key, pool);
            idx = 0;
        }
        const line = pool[idx];
        this._mechanicCursor.set(key, idx + 1);
        return line;
    }

    _initVoice(force = false) {
        if (!this.synth) return;
        const voices = this.synth.getVoices();
        if (!voices.length) return;

        const picked = pickBestEnglishVoice(voices);
        if (picked && (!this.initialized || force)) {
            this.voice = picked;
            this.initialized = true;
            console.log(`[Narrator] Voice: ${picked.name} (${picked.lang})`);
        }
    }

    /**
     * Speak with calmer, more natural pacing (not “hype robot”).
     * @param {string} text
     * @param {number} intensity 0–1 (slight rate/pitch lift only)
     */
    /**
     * @param {string} text
     * @param {number} intensity 0–1
     * @param {boolean} dedupe If true, skip speaking the same line twice within ~14s (hook/CTA only; mechanic lines should pass false).
     */
    speakDynamic(text, intensity = 0.55, dedupe = true) {
        if (!this.synth || !text?.trim()) return;

        const cleaned = text.replace(/\s+/g, ' ').trim();
        if (dedupe) {
            const norm = cleaned.toLowerCase().slice(0, 280);
            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (norm === this._lastSpokeNorm && now - this._lastSpokeAt < 14000) return;
            this._lastSpokeNorm = norm;
            this._lastSpokeAt = now;
        }

        this._initVoice(false);
        if (!this.voice) this._initVoice(true);

        if (this.onSpeak) this.onSpeak(text);

        this.synth.cancel();
        
        const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
        const i = clamp(intensity, 0, 1);
        // Natural broadcast range — avoid 1.15+ rate (sounds cheap on most engines)
        const baseRate = 0.88 + i * 0.10;
        const basePitch = 0.82 + i * 0.04;

        const speakChunk = (chunk, onend = null) => {
            const u = new SpeechSynthesisUtterance(chunk.trim());
            u.lang = 'en-US';
            if (this.voice) {
                u.voice = this.voice;
                u.lang = this.voice.lang || 'en-US';
            }
            u.rate = clamp(baseRate + (Math.random() - 0.5) * 0.02, 0.82, 1.02);
            u.pitch = clamp(basePitch + (Math.random() - 0.5) * 0.02, 0.76, 0.96);
            u.volume = 1;
            if (onend) u.onend = onend;
            this.synth.speak(u);
        };

        // Keep narration continuous; split only very long lines and chain onend.
        if (cleaned.length <= 170) {
            speakChunk(cleaned);
            return;
        }
        const parts = cleaned.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
        if (parts.length <= 1) {
            speakChunk(cleaned);
            return;
        }
        let idx = 0;
        const speakNext = () => {
            if (idx >= parts.length) return;
            const part = parts[idx++].trim();
            if (!part) {
                speakNext();
                return;
            }
            speakChunk(part, speakNext);
        };
        speakNext();
    }

    cancel() {
        if (this.synth) this.synth.cancel();
    }

    getLine(phase, ballName, bossName) {
        const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
        
        const lines = {
            hook: [
                `Wait — see what happens to ${bossName} against the ${ballName} ball.`,
                `The ${ballName} ball versus ${bossName}. Watch the numbers.`,
                `On paper, ${ballName} should not win this. Let's see.`,
                `Can the ${ballName} ball take down ${bossName}?`,
                `Do not scroll — this ${ballName} run is about to get intense.`,
                `You will not believe how ${ballName} performs against ${bossName}.`,
                `Can ${bossName} survive the ${ballName} ball? Watch closely.`,
                `I ran the numbers: ${ballName} versus ${bossName} is wild.`,
                `Let's see if ${ballName} can break ${bossName}.`,
                `Will the ${ballName} ball stand a chance? Here we go.`
            ],
            mid1: [
                'Momentum is building.',
                'Look at the impact — it is starting to scale.',
                'Wait for it — the curve is kicking in.',
                'The math is starting to stress the bar.',
                'Velocity is climbing. Watch the damage.',
                'Every bounce counts right now.',
                'The boss is taking a serious hit.'
            ],
            retention: [
                'If you are still here, the next stretch is the good part.',
                'Do not skip — the climax is coming.',
                'Look at the damage now — the numbers are moving.',
                'Stick around — this is where it gets interesting.'
            ],
            mid2: [
                'Fifteen seconds left — it is tight.',
                'Can it finish? Watch the clock.',
                'The health bar is melting.',
                'Almost there — keep your eyes on the numbers.',
                'Race against the clock — who wins?'
            ],
            win: [
                'It actually did it. The math held.',
                'Win — that was clean. Drop a boss idea in the comments.',
                'Victory — closer than it looked. Stay for the next match.',
                'Obliterated. What boss should we try next?',
                'The numbers check out. Win confirmed.'
            ],
            lose: [
                'It survived — brutal. We will run it back.',
                'Defeat — the boss was too strong. Tell us what ball to try next.',
                'Time ran out — so close. Subscribe for the rematch.',
                'The boss took this round. Comment for a rematch.',
                'Not enough — we will try again.'
            ],
            overtime: [
                'The boss is still up — watch how this ends.',
                'Not over yet — here comes the finish.',
                'Still standing — final stretch.'
            ],
            finish: [
                'Time is up, but we will let this play out. Watch the ending.',
                'Timer stopped — let us see the final result.',
                'Official time is over — stay for the conclusion.'
            ],
            win_early: [
                'Early win — that was fast.',
                'There it is — victory before the buzzer.',
                'Done early — the math did not waste time.'
            ]
        };

        return pick(lines[phase] || ['...']);
    }

    getPowerDescription(ballType, ballName = 'the chosen') {
        const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
        
        const starters = [
            `The ${ballName} ball. `,
            `Entering: ${ballName}. `,
            `This is ${ballName}. `,
            `${ballName} is on the field. `,
            `Analyzing ${ballName}. `
        ];
        const s = pick(starters);

        const desc = {
            fire: `${s}It stacks burn damage over time, wearing the boss down in log-space.`,
            water: `${s}It erodes defenses — steady damage that ramps as the fight goes on.`,
            electric: `${s}High variance strikes — big spikes when it finds a weak moment.`,
            ice: `${s}Slows reactions and sets up heavier hits.`,
            wind: `${s}Chaos in the arena — defense decays faster under pressure.`,
            gravity: `${s}Pulls the fight into tight, high-impact collisions.`,
            bomb: `${s}Burst-heavy — big moments when charges detonate.`,
            mind: `${s}Controls movement vectors and forces bad positions on the boss.`,
            chain: `${s}Each hit feeds the next — feedback loop damage.`,
            lucky: `${s}Random spikes — sometimes huge, sometimes quiet.`,
            speed: `${s}Pure velocity — more motion, more chances to deal damage.`,
            factorial: `${s}Late-game monster — growth explodes toward the end.`,
            fibonacci: `${s}Scaling follows a sequence — smooth, then steep.`,
            exponential: `${s}Classic runaway curve — gentle early, brutal late.`,
            half: `The ${ballName} ball cuts remaining health in half on key hits.`,
            zero: `${s}Strips magnitude from the exponent — delete a zero, delete power.`,
            pi: `${s}Oscillating output — waves of pressure that never quite settle.`,
            oneplusone: `The ${ballName} ball looks weak — the punchline is the payoff.`,
            cliffhanger: `${s}Quiet build, then one massive release.`,
            dragon: `${s}Fire and scale — area pressure plus ramping hits.`,
            split: `${s}Multiplies presence — more bodies, more chances.`,
            sniper: `${s}Fewer hits, each one massive.`,
            timebomb: `${s}Delayed payoff — watch the timer.`,
            madness: `${s}Gets stronger as the boss weakens.`,
            vampire: `${s}Feeds on lost health — snowball pressure.`,
            poison: `${s}DoT stacking — death by a thousand ticks.`,
            rocket: `${s}Huge impulse hits — burst mobility damage.`,
            void: `${s}Proximity erosion — stay close, keep draining.`,
            holy: `${s}Punishes weakness — finishers when the bar is low.`,
            chaos: `${s}Unpredictable modifiers every few seconds.`,
            quantum: `${s}Builds potential, then collapses into one big spike.`,
            gold: `${s}Treasure windows — timed multipliers.`,
            mirror: `${s}Stronger as the boss gets weaker — inverse scaling.`,
            laser: `${s}Line damage — sustained pressure when aligned.`,
            blackhole: `${s}Traps motion — constant collision damage.`,
            meteor: `${s}Impact-heavy — big hits from above.`,
            spike: `${s}Arena hazards — extra damage when the boss crosses lines.`,
            echo: `${s}Repeats past pressure — double exposure over time.`,
            magnet: `${s}Forces close fights — more collisions, more damage.`,
            parasite: `${s}Attached drain — grows with stacks.`,
            fracture: `${s}Shatter hits — damage from multiple angles.`,
            orbital: `${s}Satellites add scaling — more rings, more output.`,
            spider: `${s}Web damage over time when the boss crosses threads.`,
            prism: `${s}Charges, then laser sweeps — burst windows.`,
            viral: `${s}Infection stacks — pops for a chunk of current health.`,
            sync: `${s}Rhythm windows — perfect timing multiplies damage.`
        };
        return desc[ballType] || `${s}Unique math — systematic pressure on the boss.`;
    }
}

export const narrator = new TTSEngine();
