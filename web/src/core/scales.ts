// Port of Source/Scales.h
// 7-note scales: the 7 Greek modes and modes of harmonic minor and melodic minor.

export const numModes = 21;

export const modeNames: string[] = [
  'Ionian (Major)', 'Dorian', 'Phrygian', 'Lydian', 'Mixolydian', 'Aeolian (Natural minor)', 'Locrian',
  'Harmonic minor', 'Locrian #6', 'Ionian #5', 'Dorian #4', 'Phrygian dominant', 'Lydian #2', 'Super Locrian bb7',
  'Melodic minor', 'Dorian b2', 'Lydian augmented', 'Lydian dominant', 'Mixolydian b6', 'Locrian #2', 'Altered',
];

export const rootNames: string[] = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Semitones above the root for a degree (0 = root, 7 = octave, 14 = two octaves; negative = below)
export function semitonesForDegree(mode: number, degree: number): number {
  const parents: number[][] = [
    [0, 2, 4, 5, 7, 9, 11], // major
    [0, 2, 3, 5, 7, 8, 11], // harmonic minor
    [0, 2, 3, 5, 7, 9, 11], // melodic minor
  ];

  const m = Math.max(0, Math.min(numModes - 1, mode | 0));
  const parent = parents[Math.floor(m / 7)];
  const rot = m % 7;
  const octave = degree >= 0 ? Math.floor(degree / 7) : -Math.floor((6 - degree) / 7);
  const d = degree - 7 * octave;
  const interval = (((parent[(d + rot) % 7] - parent[rot]) % 12) + 12) % 12;
  return interval + 12 * octave;
}

// a1 = degree 0. Each file and each rank goes up one degree: h1 = a8 = octave, h8 = two octaves.
export function degreeForSquare(square: number): number {
  return (square & 7) + (square >> 3);
}
