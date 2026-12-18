import type { Game, Ply } from './chess';
import { semitonesForDegree } from './scales';
import { degreeForPly, degreeForSquare, modeFor, type PlyInfo } from './mappings';

export const baseNote = 60;

const noteNamesSharp = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** MIDI note name using the JUCE convention from the plugin (middle C = C3). */
export function noteName (midiNote: number, withOctave = true): string
{
    const n = Math.max (0, Math.min (127, Math.round (midiNote)));
    const name = noteNamesSharp[n % 12];
    if (!withOctave)
        return name;
    const octave = Math.floor (n / 12) - 2;
    return name + octave;
}

export function clampNote (note: number): number
{
    return Math.max (0, Math.min (127, note));
}

export function noteForDegree (degree: number, mode: number, transpose: number): number
{
    return clampNote (baseNote + transpose + semitonesForDegree (mode, degree));
}

export function noteForPly (
    mapping: number,
    mode: number,
    transpose: number,
    info: PlyInfo,
    chordIndex: number
): number
{
    const selectedMode = modeFor (mapping, mode, info.materialShift);
    const degree = degreeForPly (mapping, info, chordIndex);
    return noteForDegree (degree, selectedMode, transpose);
}

export function noteForSquare (
    mapping: number,
    mode: number,
    transpose: number,
    square: number,
    piece = 'P',
    chordIndex = 0,
    materialShift = 0
): number
{
    const selectedMode = modeFor (mapping, mode, materialShift);
    const degree = degreeForSquare (mapping, square, piece, chordIndex);
    return noteForDegree (degree, selectedMode, transpose);
}

export function splitChannel (piece: string): number
{
    switch (piece)
    {
        case 'P': return 1;
        case 'R': return 2;
        case 'N': return 3;
        case 'B': return 4;
        case 'Q': return 5;
        case 'K': return 6;
        default: return 1;
    }
}

export function channelForPiece (piece: string, split: boolean): number
{
    return split ? splitChannel (piece) : 1;
}

export function pieceGroupName (piece: string): string
{
    switch (piece)
    {
        case 'P': return 'Pawns';
        case 'R': return 'Rooks';
        case 'N': return 'Knights';
        case 'B': return 'Bishops';
        case 'Q': return 'Queen';
        case 'K': return 'King';
        default: return 'Chessmate';
    }
}

export function gameDisplayName (game: Game | null): string
{
    if (game === null)
        return '';
    if (game.white.length > 0 || game.black.length > 0)
        return `${game.white} vs ${game.black}`;
    return '';
}

export function plyAt (game: Game, ply: number): Ply | null
{
    if (ply <= 0 || ply > game.plies.length)
        return null;
    return game.plies[ply - 1];
}
