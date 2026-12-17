// Standard MIDI File export. Mirrors ChessmateAudioProcessor::exportMidiFile()
// in Source/PluginProcessor.cpp, using a small dependency-free SMF writer.

import type { Game } from './chess';
import type { PlyInfo } from './mappings';
import type { EnvelopePoint } from './envelope';

import { evaluateEnvelope, numSteps, velocityForLevel } from './envelope';
import { semitonesForDegree } from './scales';
import { degreeForPly, modeFor } from './mappings';

export interface MidiExportOptions {
  game: Game;
  plies: PlyInfo[];
  bpm: number;
  steps: boolean[];
  envelope: EnvelopePoint[];
  speedIndex: number;
  triplet: boolean;
  split: boolean;
  mapping: number;
  mode: number;
  transpose: number;
  baseNote?: number;
}

const ticksPerQuarter = 960;
const speedMultipliers = [0.25, 0.5, 1.0, 2.0, 4.0];
const pieceOrder = ['P', 'R', 'N', 'B', 'Q', 'K'] as const;

interface MidiEvent {
  tick: number;
  bytes: number[];
}

interface WrittenTrack {
  name: string;
  events: MidiEvent[];
}

interface SoundingNote {
  note: number;
  channel: number;
  piece: string;
}

function clampInt(low: number, high: number, value: number): number {
  return Math.min(high, Math.max(low, Math.round(value)));
}

function splitChannel(piece: string): number {
  switch (piece) {
    case 'R': return 2;
    case 'N': return 3;
    case 'B': return 4;
    case 'Q': return 5;
    case 'K': return 6;
    case 'P':
    default: return 1;
  }
}

function pieceGroupName(piece: string): string {
  switch (piece) {
    case 'P': return 'Pawns';
    case 'R': return 'Rooks';
    case 'N': return 'Knights';
    case 'B': return 'Bishops';
    case 'Q': return 'Queen';
    case 'K': return 'King';
    default: return 'Chessmate';
  }
}

function ascii(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; ++i) bytes.push(text.charCodeAt(i) & 0x7f);
  return bytes;
}

function vlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v = Math.floor(v / 128);
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  return bytes;
}

function metaEvent(type: number, data: number[]): number[] {
  return [0xff, type, ...vlq(data.length), ...data];
}

function u16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff];
}

function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function writeTrack(events: MidiEvent[]): number[] {
  const sorted = events.slice().sort((a, b) => a.tick - b.tick);
  const body: number[] = [];
  let previousTick = 0;
  for (const event of sorted) {
    const tick = Math.max(previousTick, Math.round(event.tick));
    body.push(...vlq(tick - previousTick), ...event.bytes);
    previousTick = tick;
  }
  // End of track, with no delta: it happens at the last event's tick.
  body.push(...vlq(0), 0xff, 0x2f, 0x00);
  return [...ascii('MTrk'), ...u32(body.length), ...body];
}

function legalFileName(name: string): string {
  // juce::File::createLegalFileName(): remove illegal characters and cap length.
  const illegal = new Set('"#@,;:<>*^|?\\/'.split(''));
  let s = '';
  for (const ch of name) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code === 127 || illegal.has(ch)) continue;
    s += ch;
  }
  const maxLength = 128;
  if (s.length > maxLength) {
    const lastDot = s.lastIndexOf('.');
    if (lastDot > Math.max(0, s.length - 12)) {
      s = s.slice(0, maxLength - (s.length - lastDot)) + s.slice(lastDot);
    } else {
      s = s.slice(0, maxLength);
    }
  }
  return s;
}

export function midiFileName(game: Game): string {
  let name = 'Chessmate';
  if (game.white || game.black) name += ' - ' + game.white + ' vs ' + game.black;
  return legalFileName(name) + '.mid';
}

export function buildMidiFile(opts: MidiExportOptions): Uint8Array {
  const plies = opts.game.plies;
  const infos = opts.plies;
  const count = Math.min(plies.length, infos.length);
  if (count === 0) return new Uint8Array(0);

  let anyStep = false;
  for (let i = 0; i < numSteps; ++i) {
    if (opts.steps[i]) {
      anyStep = true;
      break;
    }
  }
  if (!anyStep) return new Uint8Array(0);

  const speedIndex = clampInt(0, speedMultipliers.length - 1, opts.speedIndex);
  let stepPpq = 0.25 / speedMultipliers[speedIndex];
  if (opts.triplet) stepPpq *= 2.0 / 3.0;
  const stepTicks = stepPpq * ticksPerQuarter;

  const activePieces = opts.split ? pieceOrder : (['P'] as const);
  const tracks = new Map<string, MidiEvent[]>();
  for (const piece of activePieces) tracks.set(piece, []);

  const baseNote = opts.baseNote ?? 60;
  let plyIndex = 0;
  let sounding: SoundingNote | null = null;

  // One active step per ply, plus one more to switch the final note off.
  const maxK = (count + 2) * numSteps;
  for (let k = 0; k < maxK; ++k) {
    const step = k % numSteps;
    if (!opts.steps[step]) continue;

    const tick = Math.round(k * stepTicks);
    if (sounding !== null) {
      const previous = tracks.get(sounding.piece);
      if (previous !== undefined) {
        previous.push({
          tick,
          bytes: [0x80 | (sounding.channel - 1), sounding.note & 0x7f, 0x00],
        });
      }
    }

    if (plyIndex >= count) break; // end of game: the last note was switched off above

    const ply = plies[plyIndex];
    const info = infos[plyIndex];
    ++plyIndex;

    const chordIndex = Math.floor(k / numSteps) % 4;
    const mode = modeFor(opts.mapping, opts.mode, info.materialShift);
    const degree = degreeForPly(opts.mapping, info, chordIndex);
    const note = clampInt(0, 127, baseNote + opts.transpose + semitonesForDegree(mode, degree));
    const channel = opts.split ? splitChannel(ply.piece) : 1;
    const velocity = velocityForLevel(evaluateEnvelope(opts.envelope, (step + 0.5) / numSteps));
    const piece = opts.split && tracks.has(ply.piece) ? ply.piece : 'P';

    tracks.get(piece)!.push({
      tick,
      bytes: [0x90 | (channel - 1), note & 0x7f, velocity & 0x7f],
    });
    sounding = { note, channel, piece };
  }

  const written: WrittenTrack[] = [];
  for (const piece of activePieces) {
    const events = tracks.get(piece);
    if (events === undefined || events.length === 0) continue;

    const name = opts.split ? pieceGroupName(piece) : 'Chessmate';
    const full: MidiEvent[] = [{ tick: 0, bytes: metaEvent(0x03, ascii(name)) }];
    if (written.length === 0) {
      const bpm = Number.isFinite(opts.bpm) ? Math.max(1, opts.bpm) : 120;
      const micros = Math.round(60_000_000 / bpm);
      full.push({
        tick: 0,
        bytes: metaEvent(0x51, [(micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff]),
      });
      full.push({ tick: 0, bytes: metaEvent(0x58, [4, 2, 0x18, 0x08]) });
    }
    full.push(...events);
    written.push({ name, events: full });
  }

  if (written.length === 0) return new Uint8Array(0);

  const tracksBytes = written.map((track) => writeTrack(track.events));
  const format = tracksBytes.length > 1 ? 1 : 0;
  const header = [
    ...ascii('MThd'),
    ...u32(6),
    ...u16(format),
    ...u16(tracksBytes.length),
    ...u16(ticksPerQuarter),
  ];

  const size = header.length + tracksBytes.reduce((sum, chunk) => sum + chunk.length, 0);
  const bytes = new Uint8Array(size);
  let offset = 0;
  bytes.set(header, offset);
  offset += header.length;
  for (const chunk of tracksBytes) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
