export const MATHBALL_PRESETS = {
  safe: {
    id: 'safe',
    luckRange: 0.08,
    overtimeMin: 5,
    overtimeMax: 7,
    satelliteGrowthCap: 72,
  },
  viral: {
    id: 'viral',
    luckRange: 0.12,
    overtimeMin: 6,
    overtimeMax: 10,
    satelliteGrowthCap: 96,
  },
  cinematic: {
    id: 'cinematic',
    luckRange: 0.10,
    overtimeMin: 7,
    overtimeMax: 10,
    satelliteGrowthCap: 88,
  },
};

export function resolveMathballPreset(name) {
  if (!name) return MATHBALL_PRESETS.cinematic;
  return MATHBALL_PRESETS[name] || MATHBALL_PRESETS.cinematic;
}
