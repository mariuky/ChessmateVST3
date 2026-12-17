import { describe, expect, it } from 'vitest';

import type { Game } from '../src/core/chess';
import type { Ply } from '../src/core/chess';
import type { PlyInfo } from '../src/core/mappings';

import {
  buildMidiFile,
  midiFileName,
  type MidiExportOptions,
} from '../src/core/midi';
import {
  defaultEnvelope,
  evaluateEnvelope,
  levelForVelocity,
  normalizeEnvelope,
  shapeAccentEveryBeat,
  shapeFlat,
  shapeRampDown,
  shapeRampUp,
  stepVelocities,
  velocityForLevel,
} from '../src/core/envelope';

function makeGame(pieces: string[] = ['P', 'R', 'N'], white = '', black = ''): Game {
  const plies: Ply[] = pieces.map((piece, i) => ({
    from: 0,
    to: 0, // a1 => degree 0, independent of the mapping implementation
    piece,
    white: true,
    moveNumber: i + 1,
    san: '',
    textStart: 0,
    textEnd: 0,
    boardAfter: [],
  }));
  return {
    white,
    black,
    event: '',
    date: '',
    result: '',
    tags: [],
    plies,
    error: '',
    errorStart: 0,
    errorEnd: 0,
    warnings: [],
    initial: [],
    boardAfter: () => [],
  };
}

function makeInfos(count: number): PlyInfo[] {
  return Array.from({ length: count }, (_, i) => ({
    to: 0,
    piece: 'P',
    smoothDegree: 0,
    motionDegree: 0,
    materialShift: 0,
  }));
}

function options(overrides: Partial<MidiExportOptions> = {}): MidiExportOptions {
  const game = overrides.game ?? makeGame();
  return {
    game,
    plies: overrides.plies ?? makeInfos(game.plies.length),
    bpm: 120,
    steps: Array(16).fill(true),
    envelope: defaultEnvelope(),
    speedIndex: 2,
    triplet: false,
    split: false,
    mapping: 0,
    mode: 0,
    transpose: 0,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Minimal SMF reader (used to verify the writer's output independently).
// ---------------------------------------------------------------------------

interface ParsedEvent {
  tick: number;
  bytes: number[];
}

interface ParsedTrack {
  events: ParsedEvent[];
}

interface ParsedMidi {
  format: number;
  ntracks: number;
  division: number;
  tracks: ParsedTrack[];
}

function text(bytes: Uint8Array, start: number, end: number): string {
  let s = '';
  for (let i = start; i < end; ++i) s += String.fromCharCode(bytes[i]);
  return s;
}

function u16(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 8) | bytes[at + 1];
}

function u32(bytes: Uint8Array, at: number): number {
  return bytes[at] * 0x1000000 + bytes[at + 1] * 0x10000 + bytes[at + 2] * 0x100 + bytes[at + 3];
}

function vlq(bytes: Uint8Array, cursor: { i: number }): number {
  let value = 0;
  for (;;) {
    const b = bytes[cursor.i++];
    value = value * 128 + (b & 0x7f);
    if ((b & 0x80) === 0) return value;
  }
}

function parseMidi(bytes: Uint8Array): ParsedMidi {
  expect(text(bytes, 0, 4)).toBe('MThd');
  expect(u32(bytes, 4)).toBe(6);
  const format = u16(bytes, 8);
  const ntracks = u16(bytes, 10);
  const division = u16(bytes, 12);

  const cursor = { i: 14 };
  const tracks: ParsedTrack[] = [];
  for (let t = 0; t < ntracks; ++t) {
    expect(text(bytes, cursor.i, cursor.i + 4)).toBe('MTrk');
    cursor.i += 4;
    const length = u32(bytes, cursor.i);
    cursor.i += 4;
    const end = cursor.i + length;
    expect(end).toBeLessThanOrEqual(bytes.length);

    let tick = 0;
    let runningStatus = -1;
    const events: ParsedEvent[] = [];
    while (cursor.i < end) {
      tick += vlq(bytes, cursor);
      let status = bytes[cursor.i];
      if (status < 0x80) {
        expect(runningStatus).toBeGreaterThanOrEqual(0x80);
        status = runningStatus;
      } else {
        ++cursor.i;
        if (status < 0xf0) runningStatus = status;
      }

      const eventBytes = [status];
      if (status === 0xff) {
        const type = bytes[cursor.i++];
        const size = vlq(bytes, cursor);
        eventBytes.push(type, size, ...Array.from(bytes.subarray(cursor.i, cursor.i + size)));
        cursor.i += size;
      } else {
        const dataLength = (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 1 : 2;
        for (let d = 0; d < dataLength; ++d) eventBytes.push(bytes[cursor.i++]);
      }
      events.push({ tick, bytes: eventBytes });
    }
    expect(cursor.i).toBe(end);
    expect(events[events.length - 1].bytes).toEqual([0xff, 0x2f, 0x00]);
    tracks.push({ events });
  }
  expect(cursor.i).toBe(bytes.length);
  return { format, ntracks, division, tracks };
}

function noteOns(track: ParsedTrack): ParsedEvent[] {
  return track.events.filter((e) => (e.bytes[0] & 0xf0) === 0x90 && e.bytes[2] > 0);
}

function noteOffs(track: ParsedTrack): ParsedEvent[] {
  return track.events.filter(
    (e) => (e.bytes[0] & 0xf0) === 0x80 || ((e.bytes[0] & 0xf0) === 0x90 && e.bytes[2] === 0),
  );
}

function metas(track: ParsedTrack, type: number): ParsedEvent[] {
  return track.events.filter((e) => e.bytes[0] === 0xff && e.bytes[1] === type);
}

function metaText(event: ParsedEvent): string {
  return event.bytes.slice(3).map((b) => String.fromCharCode(b)).join('');
}

function pairs(events: ParsedEvent[]): Array<[number, number, number]> {
  return events.map((e) => [e.bytes[0], e.bytes[1], e.bytes[2]]);
}

// ---------------------------------------------------------------------------
// Envelope
// ---------------------------------------------------------------------------

describe('envelope', () => {
  it('converts between velocities and levels with the plugin limits', () => {
    expect(velocityForLevel(-1)).toBe(1);
    expect(velocityForLevel(0)).toBe(1);
    expect(velocityForLevel(1)).toBe(127);
    expect(velocityForLevel(2)).toBe(127);
    expect(velocityForLevel(0.5)).toBe(64);
    expect(levelForVelocity(1)).toBe(0);
    expect(levelForVelocity(127)).toBe(1);
    expect(levelForVelocity(100)).toBeCloseTo(99 / 126);
  });

  it('normalizes by clamping and stable sorting, with a default fallback', () => {
    expect(defaultEnvelope()).toEqual([
      { x: 0, y: 99 / 126 },
      { x: 1, y: 99 / 126 },
    ]);
    expect(normalizeEnvelope([])).toEqual(defaultEnvelope());
    expect(
      normalizeEnvelope([
        { x: 1, y: 2 },
        { x: -1, y: -2 },
        { x: 0.5, y: 0.25 },
        { x: 0.5, y: 0.75 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.25 },
      { x: 0.5, y: 0.75 },
      { x: 1, y: 1 },
    ]);
  });

  it('evaluates endpoints, linear spans, degenerate spans and empty envelopes', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 0.5, y: 1 },
      { x: 1, y: 0 },
    ];
    expect(evaluateEnvelope(points, -1)).toBe(0);
    expect(evaluateEnvelope(points, 0)).toBe(0);
    expect(evaluateEnvelope(points, 0.25)).toBeCloseTo(0.5);
    expect(evaluateEnvelope(points, 0.75)).toBeCloseTo(0.5);
    expect(evaluateEnvelope(points, 2)).toBe(0);
    expect(evaluateEnvelope([{ x: 0, y: 0.2 }, { x: 0, y: 0.8 }], 0)).toBe(0.2);
    expect(evaluateEnvelope([{ x: 1, y: 0.2 }, { x: 1, y: 0.8 }], 2)).toBe(0.8);
    expect(evaluateEnvelope([], 0.5)).toBe(levelForVelocity(100));
  });

  it('samples velocities at step centres and provides the four shapes', () => {
    expect(stepVelocities([])).toEqual(Array(16).fill(100));
    expect(stepVelocities(shapeRampUp())[0]).toBe(velocityForLevel(evaluateEnvelope(shapeRampUp(), 0.5 / 16)));
    expect(shapeFlat()).toEqual(defaultEnvelope());
    expect(shapeRampUp()).toEqual([
      { x: 0, y: levelForVelocity(40) },
      { x: 1, y: levelForVelocity(127) },
    ]);
    expect(shapeRampDown()).toEqual([
      { x: 0, y: levelForVelocity(127) },
      { x: 1, y: levelForVelocity(40) },
    ]);

    const accent = shapeAccentEveryBeat();
    expect(accent).toHaveLength(16);
    expect(accent[0]).toEqual({ x: 0, y: levelForVelocity(127) });
    expect(accent[1]).toEqual({ x: 1 / 16, y: levelForVelocity(127) });
    expect(accent[2]).toEqual({ x: 1 / 16, y: levelForVelocity(80) });
    expect(accent[3]).toEqual({ x: 1 / 4, y: levelForVelocity(80) });
    expect(accent[15]).toEqual({ x: 1, y: levelForVelocity(80) });
  });
});

// ---------------------------------------------------------------------------
// MIDI export
// ---------------------------------------------------------------------------

describe('buildMidiFile', () => {
  it('writes a format 0 file with a single Chessmate track and a conductor', () => {
    const parsed = parseMidi(buildMidiFile(options()));
    expect(parsed.format).toBe(0);
    expect(parsed.ntracks).toBe(1);
    expect(parsed.division).toBe(960);
    expect(parsed.tracks).toHaveLength(1);

    const track = parsed.tracks[0];
    expect(metaText(metas(track, 0x03)[0])).toBe('Chessmate');
    expect(metas(track, 0x51)[0].bytes).toEqual([0xff, 0x51, 0x03, 0x07, 0xa1, 0x20]); // 120 bpm
    expect(metas(track, 0x58)[0].bytes).toEqual([0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08]);

    expect(pairs(noteOns(track))).toEqual([
      [0x90, 60, 100],
      [0x90, 60, 100],
      [0x90, 60, 100],
    ]);
    expect(noteOns(track).map((e) => e.tick)).toEqual([0, 240, 480]);
    expect(noteOffs(track).map((e) => e.tick)).toEqual([240, 480, 720]);
    expect(noteOffs(track).every((e) => e.bytes[0] === 0x80)).toBe(true);
    expect(track.events[track.events.length - 1].tick).toBe(720);
  });

  it('keeps a note sounding across inactive steps and stops it after the last ply', () => {
    const steps = Array(16).fill(false);
    steps[0] = true;
    const parsed = parseMidi(buildMidiFile(options({ steps, game: makeGame(['P']) })));

    const track = parsed.tracks[0];
    expect(noteOns(track).map((e) => e.tick)).toEqual([0]);
    expect(noteOffs(track).map((e) => e.tick)).toEqual([16 * 240]);
    // No note event at any of the inactive steps in between.
    expect(track.events.some((e) => e.tick > 0 && e.tick < 16 * 240 && e.bytes[0] !== 0xff)).toBe(false);
  });

  it('switches notes off before starting the next one on the same tick', () => {
    const parsed = parseMidi(buildMidiFile(options()));
    const events = parsed.tracks[0].events.filter(
      (e) => (e.bytes[0] & 0xf0) === 0x80 || (e.bytes[0] & 0xf0) === 0x90,
    );
    expect(events[0].bytes[0] & 0xf0).toBe(0x90);
    expect(events[1].bytes[0] & 0xf0).toBe(0x80);
    expect(events[1].tick).toBe(events[2].tick);
    expect(events[2].bytes[0] & 0xf0).toBe(0x90);
  });

  it('uses triplet and speed step lengths in ticks', () => {
    const triplet = parseMidi(buildMidiFile(options({ triplet: true, game: makeGame(['P', 'P']) })));
    expect(noteOns(triplet.tracks[0]).map((e) => e.tick)).toEqual([0, 160]);
    expect(noteOffs(triplet.tracks[0]).map((e) => e.tick)).toEqual([160, 320]);

    const fast = parseMidi(buildMidiFile(options({ speedIndex: 4, game: makeGame(['P', 'P']) })));
    expect(noteOns(fast.tracks[0]).map((e) => e.tick)).toEqual([0, 60]);

    const slow = parseMidi(buildMidiFile(options({ speedIndex: 0, game: makeGame(['P', 'P']) })));
    expect(noteOns(slow.tracks[0]).map((e) => e.tick)).toEqual([0, 960]);
  });

  it('applies transpose, clamping and the envelope to note-on velocities', () => {
    const envelope = shapeRampUp();
    const parsed = parseMidi(
      buildMidiFile(options({ envelope, transpose: 12, game: makeGame(['P', 'P', 'P']) })),
    );
    const ons = noteOns(parsed.tracks[0]);
    expect(ons.map((e) => e.bytes[1])).toEqual([72, 72, 72]);
    expect(ons.map((e) => e.bytes[2])).toEqual(
      [0, 1, 2].map((step) => velocityForLevel(evaluateEnvelope(envelope, (step + 0.5) / 16))),
    );

    const clamped = parseMidi(buildMidiFile(options({ transpose: 200, game: makeGame(['P']) })));
    expect(noteOns(clamped.tracks[0])[0].bytes[1]).toBe(127);
  });

  it('exports a format 1 file with one named track per sounding piece when split', () => {
    const parsed = parseMidi(buildMidiFile(options({ split: true, game: makeGame(['N', 'P', 'R']) })));
    expect(parsed.format).toBe(1);
    expect(parsed.ntracks).toBe(3);
    expect(parsed.division).toBe(960);
    // Piece order is P, R, N, B, Q, K regardless of move order.
    expect(parsed.tracks.map((t) => metaText(metas(t, 0x03)[0]))).toEqual(['Pawns', 'Rooks', 'Knights']);
    expect(metas(parsed.tracks[0], 0x51)).toHaveLength(1);
    expect(metas(parsed.tracks[0], 0x58)).toHaveLength(1);
    expect(metas(parsed.tracks[1], 0x51)).toHaveLength(0);

    const pawns = parsed.tracks[0];
    const rooks = parsed.tracks[1];
    const knights = parsed.tracks[2];
    // Moves are played in game order (N, P, R), but stored on their own tracks.
    expect(pairs(noteOns(pawns))).toEqual([[0x90, 60, 100]]);
    expect(noteOns(pawns)[0].tick).toBe(240);
    expect(pairs(noteOns(rooks))).toEqual([[0x91, 60, 100]]);
    expect(noteOns(rooks)[0].tick).toBe(480);
    expect(pairs(noteOns(knights))).toEqual([[0x92, 60, 100]]);
    expect(noteOns(knights)[0].tick).toBe(0);

    // Each note is switched off on its own track and channel.
    expect(pairs(noteOffs(pawns))).toEqual([[0x80, 60, 0]]);
    expect(noteOffs(pawns)[0].tick).toBe(480);
    expect(pairs(noteOffs(rooks))).toEqual([[0x81, 60, 0]]);
    expect(noteOffs(rooks)[0].tick).toBe(720);
    expect(pairs(noteOffs(knights))).toEqual([[0x82, 60, 0]]);
    expect(noteOffs(knights)[0].tick).toBe(240);
  });

  it('respects the tempo parameter', () => {
    const parsed = parseMidi(buildMidiFile(options({ bpm: 60 })));
    expect(metas(parsed.tracks[0], 0x51)[0].bytes).toEqual([0xff, 0x51, 0x03, 0x0f, 0x42, 0x40]);
  });

  it('returns an empty buffer when there are no plies or no active steps', () => {
    expect(buildMidiFile(options({ game: makeGame([]) }))).toHaveLength(0);
    expect(buildMidiFile(options({ steps: Array(16).fill(false) }))).toHaveLength(0);
  });
});

describe('midiFileName', () => {
  it('uses player names when present', () => {
    expect(midiFileName(makeGame(['P'], '', ''))).toBe('Chessmate.mid');
    expect(midiFileName(makeGame(['P'], 'Alice', 'Bob'))).toBe('Chessmate - Alice vs Bob.mid');
  });

  it('removes file name characters that are illegal across platforms', () => {
    expect(midiFileName(makeGame(['P'], 'A/B:C?D*E"F', 'G|H<I>J'))).toBe('Chessmate - ABCDEF vs GHIJ.mid');
    expect(midiFileName(makeGame(['P'], 'a\\b', 'c#d'))).toBe('Chessmate - ab vs cd.mid');
  });
});
