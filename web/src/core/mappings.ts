// Port of Source/Mappings.h
// All return a SCALE DEGREE (0 = root at a1 with no transpose, 7 = octave...);
// scale, key and transpose are applied later in real time.

import type { Board, Game } from './chess.ts';
import { fileOf, rankOf } from './chess.ts';

export const numMappings = 20;

export const Mapping = {
  normal: 0,
  flipSides: 1,
  smooth: 2,
  thirds: 3,
  fourths: 4,
  squareColour: 5,
  chordsPop: 6,
  chordsJazz: 7,
  motion: 8,
  pieceRegister: 9,
  hilbert: 10,
  material: 11,
  // More chord progressions, appended so saved states and presets keep their numbers
  chordsRock: 12,
  chordsFifties: 13,
  chordsAnthem: 14,
  chordsAndalusian: 15,
  chordsTurnaround: 16,
  chordsRising: 17,
  chordsDreamy: 18,
  chordsModal: 19,
} as const;

export function names(): string[] {
  return ['Normal', 'Flip sides', 'Smooth', 'Thirds', 'Fourths', 'Square colour',
    'Chords 1-5-6-4', 'Chords 2-5-1', 'Motion', 'Piece register', 'Hilbert curve', 'Material',
    'Chords 1-4-5-4', 'Chords 1-6-4-5', 'Chords 1-4-6-5', 'Chords 1-7-6-5',
    'Chords 1-6-2-5', 'Chords 1-3-4-5', 'Chords 1-3-6-4', 'Chords 1-7-4-1'];
}

export function description(m: number): string {
  switch (m) {
    case Mapping.normal: return 'Each file to the right and each rank up is one scale degree higher (a1 = root, h8 = two octaves)';
    case Mapping.flipSides: return "Normal, read from Black's side: h8 is the lowest note and a1 the highest";
    case Mapping.smooth: return 'Same notes as Normal, but each one in the octave closest to the previous note: no big leaps';
    case Mapping.thirds: return 'Files go up one degree, ranks go up a third: pawn pushes and rook lifts play arpeggios';
    case Mapping.fourths: return 'Files go up one degree, ranks go up a fourth (like an isomorphic pad layout): wide, open lines';
    case Mapping.squareColour: return 'Light squares play chord tones (1-3-5), dark squares play passing tones (2-4-6-7)';
    case Mapping.chordsPop: return 'Only chord tones. The chord changes on every pattern cycle: 1-5-6-4';
    case Mapping.chordsJazz: return 'Only chord tones. The chord changes on every pattern cycle: 2-5-1-1';
    case Mapping.motion: return 'The melody follows the piece: moving forward goes up, moving back goes down, sideways moves add steps';
    case Mapping.pieceRegister: return 'The square chooses the note, the piece chooses the octave: pawns low, minor pieces and rooks middle, queen and king high';
    case Mapping.hilbert: return 'Squares follow a Hilbert curve: neighbouring squares play neighbouring notes';
    case Mapping.material: return 'Normal notes; the mode gets brighter when White is ahead in material and darker when Black is (Greek modes)';
    case Mapping.chordsRock: return 'Only chord tones. The chord changes on every pattern cycle: 1-4-5-4 (classic rock)';
    case Mapping.chordsFifties: return 'Only chord tones. The chord changes on every pattern cycle: 1-6-4-5 (fifties ballad)';
    case Mapping.chordsAnthem: return 'Only chord tones. The chord changes on every pattern cycle: 1-4-6-5 (anthem)';
    case Mapping.chordsAndalusian: return 'Only chord tones. The chord changes on every pattern cycle: 1-7-6-5 (Andalusian descent, best in minor modes)';
    case Mapping.chordsTurnaround: return 'Only chord tones. The chord changes on every pattern cycle: 1-6-2-5 (jazz turnaround)';
    case Mapping.chordsRising: return 'Only chord tones. The chord changes on every pattern cycle: 1-3-4-5 (always climbing)';
    case Mapping.chordsDreamy: return 'Only chord tones. The chord changes on every pattern cycle: 1-3-6-4 (dreamy, melancholic)';
    case Mapping.chordsModal: return 'Only chord tones. The chord changes on every pattern cycle: 1-7-4-1 (modal rock, best in Mixolydian)';
    default: return '';
  }
}

// Does the note depend on the square alone? (to show it on the board)
export function squareFixesPitchClass(m: number): boolean { return m !== Mapping.motion; }
export function squareFixesOctave(m: number): boolean { return m !== Mapping.motion && m !== Mapping.smooth && m !== Mapping.pieceRegister; }

function buildHilbertTable(): number[] {
  const t = Array<number>(64).fill(0);
  for (let d = 0; d < 64; ++d) {
    let x = 0;
    let y = 0;
    let rest = d;
    for (let s = 1; s < 8; s *= 2) {
      const rx = 1 & Math.floor(rest / 2);
      const ry = 1 & (rest ^ rx);
      if (ry === 0) {
        if (rx === 1) {
          x = s - 1 - x;
          y = s - 1 - y;
        }
        const tmp = x; x = y; y = tmp;
      }
      x += s * rx;
      y += s * ry;
      rest = Math.floor(rest / 4);
    }
    t[y * 8 + x] = d;
  }
  return t;
}

const hilbertTable = buildHilbertTable();

export function hilbertIndex(square: number): number {
  return hilbertTable[square & 63];
}

function pieceRegisterOctave(piece: string): number {
  switch (piece) {
    case 'P': return 0;
    case 'N': case 'B': case 'R': return 1;
    default: return 2; // Q, K
  }
}

// Progression roots (in degrees; some one octave down to avoid going too high)
export interface ChordProgression {
  mapping: number;
  roots: readonly [number, number, number, number];
}

// In the order of the Chords dropdown
export const chordProgressions: readonly ChordProgression[] = [
  { mapping: Mapping.chordsPop, roots: [0, -3, -2, 3] }, // 1 5 6 4
  { mapping: Mapping.chordsJazz, roots: [1, -3, 0, 0] }, // 2 5 1 1
  { mapping: Mapping.chordsRock, roots: [0, 3, -3, 3] }, // 1 4 5 4
  { mapping: Mapping.chordsFifties, roots: [0, -2, -4, -3] }, // 1 6 4 5
  { mapping: Mapping.chordsAnthem, roots: [0, -4, -2, -3] }, // 1 4 6 5
  { mapping: Mapping.chordsAndalusian, roots: [0, -1, -2, -3] }, // 1 7 6 5
  { mapping: Mapping.chordsTurnaround, roots: [0, -2, 1, -3] }, // 1 6 2 5
  { mapping: Mapping.chordsRising, roots: [0, 2, 3, 4] }, // 1 3 4 5
  { mapping: Mapping.chordsDreamy, roots: [0, 2, -2, -4] }, // 1 3 6 4
  { mapping: Mapping.chordsModal, roots: [0, -1, -4, 0] }, // 1 7 4 1
];

function findChordProgression(m: number): ChordProgression | undefined {
  return chordProgressions.find((p) => p.mapping === m);
}

export function isChords(m: number): boolean { return findChordProgression(m) !== undefined; }

export function chordRoot(m: number, chordIndex: number): number {
  return findChordProgression(m)?.roots[((chordIndex % 4) + 4) % 4] ?? 0;
}

// Degree for modes that depend only on the square (and piece or current chord)
export function degreeForSquare(m: number, square: number, piece: string = 'P', chordIndex: number = 0): number {
  const f = fileOf(square);
  const r = rankOf(square);
  const diagonal = f + r;

  if (isChords(m)) {
    const n = Math.floor((diagonal * 6 + 7) / 14); // 0..6: root, 3rd, 5th across two octaves and double octave
    return chordRoot(m, chordIndex) + 2 * (n % 3) + 7 * Math.floor(n / 3);
  }

  switch (m) {
    case Mapping.flipSides:
      return 14 - diagonal;
    case Mapping.thirds:
      return f + 2 * r;
    case Mapping.fourths:
      return f + 3 * r - 7;
    case Mapping.squareColour: {
      if (diagonal % 2 === 1) { // light square: 1-3-5
        const k = Math.floor((diagonal - 1) / 2);
        return 2 * (k % 3) + 7 * Math.floor(k / 3);
      }
      const passing = [1, 3, 5, 6];
      const k = Math.floor(diagonal / 2);
      return passing[k % 4] + 7 * Math.floor(k / 4);
    }
    case Mapping.pieceRegister:
      return (diagonal % 7) + 7 * pieceRegisterOctave(piece);
    case Mapping.hilbert: {
      const t = hilbertIndex(square) % 28;
      return t <= 14 ? t : 28 - t; // zigzag: no jumps on wrap
    }
    default:
      return diagonal; // normal, smooth, material, motion (fallback)
  }
}

// Lowest and highest possible degrees (for range label)
export function degreeRange(m: number): [number, number] {
  const chords = findChordProgression(m);
  if (chords !== undefined) return [Math.min(...chords.roots), Math.max(...chords.roots) + 14];

  switch (m) {
    case Mapping.thirds: return [0, 21];
    case Mapping.fourths: return [-7, 21];
    case Mapping.pieceRegister: return [0, 20];
    default: return [0, 14];
  }
}

export interface PlyInfo {
  to: number;
  piece: string;
  smoothDegree: number;
  motionDegree: number;
  materialShift: number; // -2..2: >0 white advantage
}

// Material: Greek modes ordered from brightest to darkest
export function modeFor(m: number, selectedMode: number, materialShift: number): number {
  if (m !== Mapping.material || selectedMode >= 7 || materialShift === 0) return selectedMode;

  const brightness = [3, 0, 4, 1, 5, 2, 6]; // Lydian, Ionian, Mixolydian, Dorian, Aeolian, Phrygian, Locrian
  let pos = 0;
  while (brightness[pos] !== selectedMode) ++pos;
  const idx = Math.max(0, Math.min(6, pos - materialShift));
  return brightness[idx];
}

export function materialBalance(board: Board): number {
  let balance = 0;
  for (const c of board) {
    let v = 0;
    const t = c === '.' ? '.' : (c >= 'a' ? String.fromCharCode(c.charCodeAt(0) - 'a'.charCodeAt(0) + 'A'.charCodeAt(0)) : c);
    switch (t) {
      case 'P': v = 1; break;
      case 'N': case 'B': v = 3; break;
      case 'R': v = 5; break;
      case 'Q': v = 9; break;
      default: break;
    }
    balance += (c >= 'a' ? -v : v);
  }
  return balance;
}

// What the audio thread needs per ply; history-dependent parts are precomputed
export function analyse(game: Game): PlyInfo[] {
  const out: PlyInfo[] = [];
  out.length = 0;

  let smoothPrev = 7;
  let motionPrev = 7;
  for (const p of game.plies) {
    // Smooth: same note name as Normal, in the octave closest to previous,
    // with a slight pull toward center (degree 7) to avoid sticking at extremes.
    // If it still goes outside 0..14, jump one octave inward.
    const pc = (fileOf(p.to) + rankOf(p.to)) % 7;
    let best = pc;
    let bestScore = 1.0e9;
    for (let candidate = pc - 7; candidate <= pc + 14; candidate += 7) {
      const score = Math.abs(candidate - smoothPrev) + 0.3 * Math.abs(candidate - 7);
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    while (best < 0) best += 7;
    while (best > 14) best -= 7;
    smoothPrev = best;

    // Motion: forward goes up, backward goes down (each side from its own perspective); sideways add steps
    if (p.from >= 0) {
      const sign = p.white ? 1 : -1;
      const dy = (rankOf(p.to) - rankOf(p.from)) * sign;
      const dx = (fileOf(p.to) - fileOf(p.from)) * sign;
      const delta = dy !== 0 ? dy + Math.trunc(dx / 2) : Math.max(-3, Math.min(3, dx));
      let d = motionPrev + delta;
      while (d < 0 || d > 14) { // bounce at range extremes
        d = d < 0 ? -d : 28 - d;
      }
      motionPrev = d;
    }

    const balance = materialBalance(p.boardAfter);
    const materialShift = balance >= 3 ? 2 : balance >= 1 ? 1 : balance <= -3 ? -2 : balance <= -1 ? -1 : 0;

    out.push({
      to: p.to,
      piece: p.piece,
      smoothDegree: smoothPrev,
      motionDegree: motionPrev,
      materialShift,
    });
  }
  return out;
}

// Degree of a ply with the indicated mode
export function degreeForPly(m: number, info: PlyInfo, chordIndex: number): number {
  if (m === Mapping.smooth) return info.smoothDegree;
  if (m === Mapping.motion) return info.motionDegree;
  return degreeForSquare(m, info.to, info.piece, chordIndex);
}
