import './styles.css';

import { formatPgn, parsePgn, type Game } from './core/chess';
import { games as builtinGames, numGames } from './core/games';
import {
    analyse,
    degreeRange,
    degreeForPly,
    description as mappingDescription,
    Mapping,
    chordProgressions,
    isChords,
    names as mappingNames,
    numMappings,
    squareFixesOctave,
    squareFixesPitchClass,
    type PlyInfo,
} from './core/mappings';
import { modeNames, rootNames, semitonesForDegree, numModes } from './core/scales';
import {
    defaultEnvelope,
    levelForVelocity,
    normalizeEnvelope,
    numSteps,
    velocityForLevel,
    type EnvelopePoint,
} from './core/envelope';
import { baseNote, channelForPiece, noteForDegree, noteName, noteForPly } from './core/notes';
import { buildMidiFile, midiFileName } from './core/midi';
import { SequencerEngine, type EngineUIState, type SequencerParams } from './audio/engine';
import { BoardView } from './ui/board';
import { PatternView } from './ui/pattern';
import { EnvelopeView } from './ui/envelope';
import { renderHelp } from './ui/help';

declare const __REPOSITORY_URL__: string;

//==============================================================================
// DOM helpers
function byId<T extends HTMLElement> (id: string): T
{
    const el = document.getElementById (id);
    if (el === null)
        throw new Error (`Missing element #${id}`);
    return el as T;
}

const appEl = byId<HTMLDivElement> ('app');
const viewportEl = byId<HTMLDivElement> ('viewport');

const presetBox = byId<HTMLSelectElement> ('presetBox');
const savePresetButton = byId<HTMLButtonElement> ('savePresetButton');
const notesButton = byId<HTMLButtonElement> ('notesButton');
const helpButton = byId<HTMLButtonElement> ('helpButton');
const playButton = byId<HTMLButtonElement> ('playButton');
const bpmInput = byId<HTMLInputElement> ('bpmInput');
const repositoryLink = byId<HTMLAnchorElement> ('repositoryLink');

const patternCanvas = byId<HTMLCanvasElement> ('patternCanvas');
const envelopeCanvas = byId<HTMLCanvasElement> ('envelopeCanvas');
const boardEl = byId<HTMLDivElement> ('board');
const rightEl = document.querySelector<HTMLElement> ('.right')!;

const gameBox = byId<HTMLSelectElement> ('gameBox');
const saveGameButton = byId<HTMLButtonElement> ('saveGameButton');
const pgnWrap = byId<HTMLDivElement> ('pgnWrap');
const pgnBackdrop = byId<HTMLPreElement> ('pgnBackdrop');
const pgnEditor = byId<HTMLTextAreaElement> ('pgnEditor');
const statusLabel = byId<HTMLDivElement> ('statusLabel');

const copyButton = byId<HTMLButtonElement> ('copyButton');
const pasteButton = byId<HTMLButtonElement> ('pasteButton');
const clearButton = byId<HTMLButtonElement> ('clearButton');
const formatButton = byId<HTMLButtonElement> ('formatButton');

const rootBox = byId<HTMLSelectElement> ('rootBox');
const modeBox = byId<HTMLSelectElement> ('modeBox');
const downOctave = byId<HTMLButtonElement> ('downOctave');
const downSemi = byId<HTMLButtonElement> ('downSemi');
const upSemi = byId<HTMLButtonElement> ('upSemi');
const upOctave = byId<HTMLButtonElement> ('upOctave');
const rangeLabel = byId<HTMLDivElement> ('rangeLabel');

const speedBox = byId<HTMLSelectElement> ('speedBox');
const tripletButton = byId<HTMLButtonElement> ('tripletButton');
const startBox = byId<HTMLSelectElement> ('startBox');

const restartButton = byId<HTMLButtonElement> ('restartButton');
const mappingBox = byId<HTMLSelectElement> ('mappingBox');
const chordBox = byId<HTMLSelectElement> ('chordBox');
const splitButton = byId<HTMLButtonElement> ('splitButton');
const dragMidi = byId<HTMLButtonElement> ('dragMidi');

const helpOverlay = byId<HTMLDivElement> ('helpOverlay');
const helpCloseButton = byId<HTMLButtonElement> ('helpCloseButton');
const helpText = byId<HTMLDivElement> ('helpText');
const contextMenu = byId<HTMLDivElement> ('contextMenu');
const shapesButton = byId<HTMLButtonElement> ('shapesButton');
const srStatus = byId<HTMLDivElement> ('srStatus');

function announce (message: string): void
{
    // Clear first so repeated identical announcements are still spoken.
    if (srStatus.textContent === message)
    {
        srStatus.textContent = '';
        window.setTimeout (() => { srStatus.textContent = message; }, 20);
    }
    else
    {
        srStatus.textContent = message;
    }
}

//==============================================================================
// Constants & types

const speedNames = ['1/4', '1/2', 'x1', 'x2', 'x4'];
const startNames = ['Start immediately', 'Start on next bar'];
const storageKeys = {
    state: 'chessmate-web-state-v1',
    games: 'chessmate-web-games-v1',
    presets: 'chessmate-web-presets-v1',
};

interface AppState
{
    transpose: number;
    mode: number;
    mapping: number;
    speedIndex: number;
    triplet: boolean;
    startNextBar: boolean;
    split: boolean;
    steps: boolean[];
    envelope: EnvelopePoint[];
    showNotes: boolean;
    bpm: number;
    gameName: string;
    pgnText: string;
}

interface PresetData
{
    transpose: number;
    mode: number;
    mapping: number;
    speedIndex: number;
    triplet: boolean;
    startNextBar: boolean;
    split: boolean;
    steps: boolean[];
    envelope: EnvelopePoint[];
    showNotes?: boolean;
    bpm?: number;
}

const defaultPgn = builtinGames[2].pgn;
const defaultGameName = builtinGames[2].name;

function freshState (): AppState
{
    return {
        transpose: 0,
        mode: 0,
        mapping: Mapping.normal,
        speedIndex: 2,
        triplet: false,
        startNextBar: false,
        split: false,
        steps: new Array<boolean> (numSteps).fill (true),
        envelope: defaultEnvelope(),
        showNotes: false,
        bpm: 120,
        gameName: defaultGameName,
        pgnText: defaultPgn,
    };
}

//==============================================================================
// Persistence

function safeReadJson<T> (key: string, fallback: T): T
{
    try
    {
        const raw = window.localStorage.getItem (key);
        if (raw === null)
            return fallback;
        return JSON.parse (raw) as T;
    }
    catch
    {
        return fallback;
    }
}

function safeWriteJson (key: string, value: unknown): void
{
    try
    {
        window.localStorage.setItem (key, JSON.stringify (value));
    }
    catch
    {
        // Storage might be unavailable (private mode / quota); the app still works.
    }
}

function clampInt (value: number, low: number, high: number): number
{
    const n = Math.round (Number.isFinite (value) ? value : low);
    return Math.max (low, Math.min (high, n));
}

function resolveRepositoryUrl (): string
{
    const host = window.location.hostname.toLowerCase ();
    if (host.endsWith ('.github.io'))
    {
        const owner = host.slice (0, -'.github.io'.length);
        if (owner.length > 0)
        {
            const segment = window.location.pathname.split ('/').filter (part => part.length > 0)[0];
            const repo = segment !== undefined ? decodeURIComponent (segment) : `${owner}.github.io`;
            return `https://github.com/${owner}/${repo}`;
        }
    }
    return __REPOSITORY_URL__;
}

function sanitizeState (candidate: Partial<AppState> | null): AppState
{
    const base = freshState();
    if (candidate === null || typeof candidate !== 'object')
        return base;

    if (typeof candidate.transpose === 'number')
        base.transpose = clampInt (candidate.transpose, -36, 36);
    if (typeof candidate.mode === 'number')
        base.mode = clampInt (candidate.mode, 0, numModes - 1);
    if (typeof candidate.mapping === 'number')
        base.mapping = clampInt (candidate.mapping, 0, numMappings - 1);
    if (typeof candidate.speedIndex === 'number')
        base.speedIndex = clampInt (candidate.speedIndex, 0, 4);
    if (typeof candidate.triplet === 'boolean')
        base.triplet = candidate.triplet;
    if (typeof candidate.startNextBar === 'boolean')
        base.startNextBar = candidate.startNextBar;
    if (typeof candidate.split === 'boolean')
        base.split = candidate.split;
    if (Array.isArray (candidate.steps) && candidate.steps.length === numSteps)
        base.steps = candidate.steps.map (Boolean);
    if (Array.isArray (candidate.envelope))
    {
        const pts = candidate.envelope
            .filter ((p): p is EnvelopePoint => p !== null && typeof p === 'object' && typeof (p as EnvelopePoint).x === 'number' && typeof (p as EnvelopePoint).y === 'number')
            .map (p => ({ x: Math.max (0, Math.min (1, p.x)), y: Math.max (0, Math.min (1, p.y)) }));
        base.envelope = pts.length > 0 ? normalizeEnvelope (pts) : defaultEnvelope();
    }
    if (typeof candidate.showNotes === 'boolean')
        base.showNotes = candidate.showNotes;
    if (typeof candidate.bpm === 'number')
        base.bpm = clampInt (candidate.bpm, 20, 300);
    if (typeof candidate.gameName === 'string')
        base.gameName = candidate.gameName;
    if (typeof candidate.pgnText === 'string')
        base.pgnText = candidate.pgnText.replace (/\r\n/g, '\n').replace (/\r/g, '\n');

    return base;
}

let state: AppState = sanitizeState (safeReadJson<Partial<AppState> | null> (storageKeys.state, null));
let savedGames: Record<string, string> = safeReadJson<Record<string, string>> (storageKeys.games, {});
let savedPresets: Record<string, PresetData> = safeReadJson<Record<string, PresetData>> (storageKeys.presets, {});

function saveState (): void
{
    safeWriteJson (storageKeys.state, state);
}

//==============================================================================
// Views

const boardView = new BoardView (boardEl);

let engine!: SequencerEngine;

const patternView = new PatternView (patternCanvas, {
    getSteps: () => state.steps,
    setStep: (step, on) =>
    {
        state.steps[step] = on;
        saveState();
        envelopeView.refresh();
    },
    onAnnounce: announce,
});

engine = new SequencerEngine ({
    getParams,
    getGame: () => game,
    getPlies: () => plies,
    onUpdate: handleEngineUpdate,
    onPlayingChange: updatePlayButton,
});

const envelopeView = new EnvelopeView (envelopeCanvas, appEl, contextMenu, shapesButton, {
    getEnvelope: () => state.envelope,
    setEnvelope: (points, _notify) =>
    {
        state.envelope = normalizeEnvelope (points);
        saveState();
        envelopeView.refresh();
    },
    getSteps: () => state.steps,
    getCurrentStep: () => engine.getUI ().currentStep,
    getPatternHeight: () => patternCanvas.clientHeight || 44,
    onAnnounce: announce,
});

//==============================================================================
// Game state

let game: Game | null = null;
let plies: PlyInfo[] = [];
let gameVersion = 0;
let debounceTimer: number | null = null;
let currentHighlight: { start: number; end: number; error: boolean } | null = null;
let lastShownPly = -1;
let lastShownGameVersion = -1;
let lastNoteSignature = '';
let lastHighlightKey = '';
let midiDragUrl: string | null = null;

function currentPlyFromEngine (): number
{
    return engine !== undefined ? engine.getUI ().currentPly : 0;
}

//==============================================================================
// PGN highlight backdrop

function clampRange (start: number, end: number, length: number): [number, number]
{
    const a = Math.max (0, Math.min (length, start));
    const b = Math.max (a, Math.min (length, end));
    return [a, b];
}

function renderBackdrop (text: string, highlight: { start: number; end: number; error: boolean } | null): void
{
    pgnBackdrop.textContent = '';
    if (highlight === null)
    {
        pgnBackdrop.textContent = text + '\n';
        return;
    }
    const [a, b] = clampRange (highlight.start, highlight.end, text.length);
    pgnBackdrop.appendChild (document.createTextNode (text.slice (0, a)));
    if (b > a)
    {
        const span = document.createElement ('span');
        span.className = 'hl' + (highlight.error ? ' err' : '');
        span.textContent = text.slice (a, b);
        pgnBackdrop.appendChild (span);
    }
    pgnBackdrop.appendChild (document.createTextNode (text.slice (b) + '\n'));
}

function updateHighlightDisplay (): void
{
    const focused = document.activeElement === pgnEditor;
    const allowHighlight = !focused && debounceTimer === null;
    pgnWrap.classList.toggle ('focused', focused);
    pgnWrap.classList.toggle ('show-highlight', !focused);

    const hl = allowHighlight ? currentHighlight : null;
    renderBackdrop (pgnEditor.value, hl);
    pgnBackdrop.scrollTop = pgnEditor.scrollTop;
    pgnBackdrop.scrollLeft = pgnEditor.scrollLeft;
}

function setHighlight (highlight: { start: number; end: number; error: boolean } | null): void
{
    const key = highlight === null ? '' : `${highlight.start}:${highlight.end}:${highlight.error}`;
    if (key === lastHighlightKey && pgnEditor.value === pgnBackdrop.textContent?.replace (/\n$/, ''))
    {
        // still make sure class state is current (focus may have changed)
        updateHighlightDisplay ();
        return;
    }
    lastHighlightKey = key;
    currentHighlight = highlight;
    updateHighlightDisplay ();
}

//==============================================================================
// Status line

function updateStatus (ply: number): void
{
    let text = '';
    let colourClass = '';
    let tooltip = '';

    if (game === null || (game.plies.length === 0 && game.error.length === 0))
    {
        text = 'No game loaded';
    }
    else if (game.error.length > 0 && ply === 0)
    {
        text = 'Error: ' + game.error;
        colourClass = 'error';
    }
    else if (ply === 0)
    {
        if (game.white.length > 0 || game.black.length > 0)
            text += `${game.white} vs ${game.black}  ·  `;
        text += `${game.plies.length} moves`;
        if (game.warnings.length > 0)
        {
            const n = game.warnings.length;
            text += `  ·  ${n} ${n === 1 ? 'correction' : 'corrections'}`;
            colourClass = 'warning';
            tooltip = 'Corrected moves:\n' + game.warnings.join ('\n');
        }
    }
    else
    {
        const p = game.plies[ply - 1];
        text = `Move ${p.moveNumber}${p.white ? '. ' : '... '}${p.san}   (${ply} / ${game.plies.length})`;
        colourClass = 'active';
        if (ply === game.plies.length && game.result.length > 0)
            text += `  ·  ${game.result}`;
    }

    statusLabel.textContent = text;
    statusLabel.className = 'status' + (colourClass.length > 0 ? ' ' + colourClass : '');
    statusLabel.title = tooltip || (game !== null && game.warnings.length > 0
        ? 'Corrected moves:\n' + game.warnings.join ('\n')
        : '');
}

//==============================================================================
// Board / notes

function updateNoteNames (ui: EngineUIState): void
{
    const signature = `${state.mapping}|${state.mode}|${state.transpose}|${ui.currentChord}|${ui.materialShift}|${state.showNotes ? 1 : 0}`;
    if (signature === lastNoteSignature)
        return;
    lastNoteSignature = signature;

    const names: string[] = new Array<string> (64).fill ('');
    const m = state.mapping;
    const withOctave = squareFixesOctave (m);
    if (squareFixesPitchClass (m))
    {
        for (let square = 0; square < 64; square++)
        {
            const note = noteForSquareForDisplay (square, ui.currentChord, ui.materialShift, m);
            names[square] = withOctave ? noteName (note) : noteName (note, false);
        }
    }
    boardView.setNoteNames (names);
}

function noteForSquareForDisplay (square: number, chord: number, materialShift: number, mapping: number): number
{
    const selectedMode = mappingModeFor (mapping, state.mode, materialShift);
    const degree = degreeForSquareValue (mapping, square, 'P', chord);
    return noteForDegree (degree, selectedMode, state.transpose);
}

// small local wrappers to avoid importing name conflicts; both imported functions are pure
import { degreeForSquare as degreeForSquareValue, modeFor as mappingModeFor } from './core/mappings';

function showPly (ply: number): void
{
    if (game === null)
        return;

    if (ply > 0)
    {
        const p = game.plies[ply - 1];
        boardView.setPosition (p.boardAfter, p.from, p.to);
        if (debounceTimer === null)
            setHighlight ({ start: p.textStart, end: p.textEnd, error: false });
    }
    else
    {
        boardView.setPosition (game.initial, -1, -1);
        if (debounceTimer === null)
        {
            if (game.errorStart >= 0)
                setHighlight ({ start: game.errorStart, end: game.errorEnd, error: true });
            else
                setHighlight (null);
        }
    }

    updateStatus (ply);
}

//==============================================================================
// Engine callback

let lastUI: EngineUIState = { currentStep: -1, currentPly: 0, currentChord: 0, materialShift: 0 };

function handleEngineUpdate (ui: EngineUIState): void
{
    lastUI = ui;

    patternView.update (ui.currentStep);
    envelopeView.update (ui.currentStep);

    const ply = game !== null ? Math.min (ui.currentPly, game.plies.length) : 0;
    if (ply !== lastShownPly || gameVersion !== lastShownGameVersion)
    {
        lastShownPly = ply;
        lastShownGameVersion = gameVersion;
        showPly (ply);
    }

    updateNoteNames (ui);
}

function updatePlayButton (playing: boolean): void
{
    playButton.textContent = playing ? '⏸ Pause' : '▶ Play';
    playButton.classList.toggle ('playing', playing);
    playButton.classList.toggle ('active', playing);
}

function getParams (): SequencerParams
{
    return {
        bpm: state.bpm,
        steps: state.steps,
        speedIndex: state.speedIndex,
        triplet: state.triplet,
        startNextBar: state.startNextBar,
        mapping: state.mapping,
        mode: state.mode,
        transpose: state.transpose,
        split: state.split,
        envelope: state.envelope,
    };
}

//==============================================================================
// Game loading / saving

function buildGameList (): void
{
    const previous = gameBox.value;
    gameBox.innerHTML = '';
    const placeholder = document.createElement ('option');
    placeholder.value = '';
    placeholder.textContent = 'Load game...';
    placeholder.disabled = true;
    placeholder.hidden = true;
    gameBox.appendChild (placeholder);

    const legendary = document.createElement ('optgroup');
    legendary.label = 'Legendary games';
    for (let i = 0; i < numGames; i++)
    {
        const opt = document.createElement ('option');
        opt.value = `builtin:${i}`;
        opt.textContent = builtinGames[i].name;
        legendary.appendChild (opt);
    }
    gameBox.appendChild (legendary);

    const names = Object.keys (savedGames).sort ((a, b) => a.localeCompare (b));
    if (names.length > 0)
    {
        const mine = document.createElement ('optgroup');
        mine.label = 'My games';
        for (const name of names)
        {
            const opt = document.createElement ('option');
            opt.value = `user:${name}`;
            opt.textContent = name;
            mine.appendChild (opt);
        }
        gameBox.appendChild (mine);
    }

    if (previous.length > 0)
        gameBox.value = previous;
    updateGameBoxText (false);
    gameBox.classList.toggle ('placeholder', gameBox.value === '');
}

function updateGameBoxText (preserveSelection = true): void
{
    let name = state.gameName;
    if (name.length === 0 && game !== null && game.plies.length > 0 && (game.white.length > 0 || game.black.length > 0))
        name = `${game.white} vs ${game.black}`;

    const oldTemp = gameBox.querySelector<HTMLOptionElement> ('option[data-temp-current]');
    if (oldTemp !== null)
        oldTemp.remove ();

    if (name.length === 0)
    {
        gameBox.value = '';
        gameBox.title = '';
    }
    else
    {
        // Find matching option by displayed text
        let match: HTMLOptionElement | null = null;
        for (const opt of Array.from (gameBox.options))
        {
            if (opt.textContent === name)
            {
                match = opt;
                break;
            }
        }
        if (match !== null)
        {
            gameBox.value = match.value;
        }
        else
        {
            const temp = document.createElement ('option');
            temp.value = '__current__';
            temp.textContent = name;
            temp.dataset.tempCurrent = '1';
            gameBox.insertBefore (temp, gameBox.options[1] ?? null);
            gameBox.value = '__current__';
        }
        gameBox.title = name;
    }
    gameBox.classList.toggle ('placeholder', gameBox.value === '');
    void preserveSelection;
}

function refreshPresetList (selectedName?: string): void
{
    const previous = selectedName ?? presetBox.value;
    presetBox.innerHTML = '';
    const placeholder = document.createElement ('option');
    placeholder.value = '';
    placeholder.textContent = 'Load preset...';
    placeholder.disabled = true;
    placeholder.hidden = true;
    presetBox.appendChild (placeholder);

    const names = Object.keys (savedPresets).sort ((a, b) => a.localeCompare (b));
    for (const name of names)
    {
        const opt = document.createElement ('option');
        opt.value = name;
        opt.textContent = name;
        presetBox.appendChild (opt);
    }

    if (previous.length > 0 && Object.prototype.hasOwnProperty.call (savedPresets, previous))
        presetBox.value = previous;
    else
        presetBox.value = '';
    presetBox.classList.toggle ('placeholder', presetBox.value === '');
}

function applyPgn (rawText: string, name: string, updateEditor: boolean): void
{
    const text = rawText.replace (/\r\n/g, '\n').replace (/\r/g, '\n');
    const parsed = parsePgn (text);
    game = parsed;
    plies = analyse (parsed);
    state.pgnText = text;
    state.gameName = name;

    if (debounceTimer !== null)
    {
        window.clearTimeout (debounceTimer);
        debounceTimer = null;
    }
    if (updateEditor)
    {
        pgnEditor.value = text;
        pgnEditor.scrollTop = 0;
        pgnBackdrop.scrollTop = 0;
        lastHighlightKey = '__reset__';
        currentHighlight = null;
    }

    gameVersion++;
    lastShownPly = -1;
    lastShownGameVersion = -1;
    lastNoteSignature = '';

    updateGameBoxText ();
    engine.requestRestart ();
    saveState ();
    updateHighlightDisplay ();
}

function loadGameFromList (): void
{
    const value = gameBox.value;
    if (value.startsWith ('builtin:'))
    {
        const index = Number (value.slice ('builtin:'.length));
        if (Number.isInteger (index) && index >= 0 && index < numGames)
            applyPgn (builtinGames[index].pgn, builtinGames[index].name, true);
    }
    else if (value.startsWith ('user:'))
    {
        const name = value.slice ('user:'.length);
        if (Object.prototype.hasOwnProperty.call (savedGames, name))
            applyPgn (savedGames[name], name, true);
    }
}

function saveGame (): void
{
    let suggested = 'Game';
    if (game !== null && (game.white.length > 0 || game.black.length > 0))
        suggested = `${game.white} vs ${game.black}`;
    const input = window.prompt ('Save game (name):', suggested);
    if (input === null)
        return;
    const name = input.trim ();
    if (name.length === 0)
        return;

    savedGames[name] = pgnEditor.value;
    safeWriteJson (storageKeys.games, savedGames);
    state.gameName = name;
    saveState ();
    buildGameList ();
    updateGameBoxText ();
}

function savePreset (): void
{
    const input = window.prompt ('Save preset (name):', 'My preset');
    if (input === null)
        return;
    const name = input.trim ();
    if (name.length === 0)
        return;

    savedPresets[name] = capturePreset ();
    safeWriteJson (storageKeys.presets, savedPresets);
    refreshPresetList (name);
}

function capturePreset (): PresetData
{
    return {
        transpose: state.transpose,
        mode: state.mode,
        mapping: state.mapping,
        speedIndex: state.speedIndex,
        triplet: state.triplet,
        startNextBar: state.startNextBar,
        split: state.split,
        steps: state.steps.slice (),
        envelope: state.envelope.map (p => ({ ...p })),
        showNotes: state.showNotes,
        bpm: state.bpm,
    };
}

function loadPreset (preset: PresetData): void
{
    if (typeof preset.transpose === 'number')
        state.transpose = clampInt (preset.transpose, -36, 36);
    if (typeof preset.mode === 'number')
        state.mode = clampInt (preset.mode, 0, numModes - 1);
    if (typeof preset.mapping === 'number')
        state.mapping = clampInt (preset.mapping, 0, numMappings - 1);
    if (typeof preset.speedIndex === 'number')
        state.speedIndex = clampInt (preset.speedIndex, 0, 4);
    if (typeof preset.triplet === 'boolean')
        state.triplet = preset.triplet;
    if (typeof preset.startNextBar === 'boolean')
        state.startNextBar = preset.startNextBar;
    if (typeof preset.split === 'boolean')
        state.split = preset.split;
    if (Array.isArray (preset.steps) && preset.steps.length === numSteps)
        state.steps = preset.steps.map (Boolean);
    if (Array.isArray (preset.envelope) && preset.envelope.length > 0)
        state.envelope = normalizeEnvelope (preset.envelope);
    if (typeof preset.showNotes === 'boolean')
        state.showNotes = preset.showNotes;
    if (typeof preset.bpm === 'number')
        state.bpm = clampInt (preset.bpm, 20, 300);

    syncControlsFromState ();
    patternView.redraw ();
    envelopeView.refresh ();
    engine.onTimingChanged ();
    lastNoteSignature = '';
    handleEngineUpdate (engine.getUI ());
    saveState ();
}

//==============================================================================
// Controls synchronization

function formatRangeAndRoot (): void
{
    const root = ((state.transpose % 12) + 12) % 12;
    rootBox.value = String (root);
    const range = degreeRange (state.mapping);
    const low = noteForDegree (range[0], state.mode, state.transpose);
    const high = noteForDegree (range[1], state.mode, state.transpose);
    rangeLabel.textContent = `${noteName (low)} – ${noteName (high)}`;
}

// "Chords" is a single entry in the mapping dropdown; the progression is chosen in a second one
const chordsValue = 'chords';

function syncMappingBoxes (): void
{
    const chords = isChords (state.mapping);
    const title = 'Note mapping: ' + mappingDescription (state.mapping);
    mappingBox.value = chords ? chordsValue : String (state.mapping);
    mappingBox.title = title;
    mappingBox.classList.toggle ('with-chords', chords);
    chordBox.hidden = ! chords;
    chordBox.title = title;
    if (chords)
        chordBox.value = String (state.mapping);
}

function syncControlsFromState (): void
{
    modeBox.value = String (state.mode);
    syncMappingBoxes ();
    speedBox.value = String (state.speedIndex);
    startBox.value = state.startNextBar ? '1' : '0';
    tripletButton.classList.toggle ('active', state.triplet);
    splitButton.classList.toggle ('active', state.split);
    notesButton.classList.toggle ('active', state.showNotes);
    boardView.setShowNotes (state.showNotes);
    bpmInput.value = String (state.bpm);
    formatRangeAndRoot ();
    presetBox.classList.toggle ('placeholder', presetBox.value === '');
}

function setTranspose (semitones: number): void
{
    state.transpose = clampInt (semitones, -36, 36);
    formatRangeAndRoot ();
    lastNoteSignature = '';
    handleEngineUpdate (engine.getUI ());
    saveState ();
}

function populateSelects (): void
{
    for (let i = 0; i < rootNames.length; i++)
    {
        const opt = document.createElement ('option');
        opt.value = String (i);
        opt.textContent = rootNames[i];
        rootBox.appendChild (opt);
    }
    for (let i = 0; i < modeNames.length; i++)
    {
        const opt = document.createElement ('option');
        opt.value = String (i);
        opt.textContent = modeNames[i];
        modeBox.appendChild (opt);
    }
    for (let i = 0; i < speedNames.length; i++)
    {
        const opt = document.createElement ('option');
        opt.value = String (i);
        opt.textContent = speedNames[i];
        speedBox.appendChild (opt);
    }
    for (let i = 0; i < startNames.length; i++)
    {
        const opt = document.createElement ('option');
        opt.value = String (i);
        opt.textContent = startNames[i];
        startBox.appendChild (opt);
    }
    const mapNames = mappingNames ();
    for (let i = 0; i < mapNames.length; i++)
    {
        if (isChords (i) && i !== Mapping.chordsPop)
            continue;
        const opt = document.createElement ('option');
        opt.value = isChords (i) ? chordsValue : String (i);
        opt.textContent = isChords (i) ? 'Chords' : mapNames[i];
        mappingBox.appendChild (opt);
    }
    for (const { mapping } of chordProgressions)
    {
        const opt = document.createElement ('option');
        opt.value = String (mapping);
        opt.textContent = mapNames[mapping].replace ('Chords ', '');
        chordBox.appendChild (opt);
    }
}

//==============================================================================
// Editor interactions

function handleEditorInput (): void
{
    if (debounceTimer !== null)
        window.clearTimeout (debounceTimer);
    gameBox.value = '';
    gameBox.classList.add ('placeholder');
    updateHighlightDisplay ();
    debounceTimer = window.setTimeout (() =>
    {
        debounceTimer = null;
        applyPgn (pgnEditor.value, '', false);
    }, 400);
}

function formatGameText (): void
{
    const parsed = parsePgn (pgnEditor.value);
    if (parsed.error.length > 0)
    {
        statusLabel.textContent = 'Fix this error first: ' + parsed.error;
        statusLabel.className = 'status error';
        statusLabel.title = '';
        if (parsed.errorStart >= 0)
        {
            currentHighlight = { start: parsed.errorStart, end: parsed.errorEnd, error: true };
            lastHighlightKey = '';
            updateHighlightDisplay ();
        }
        return;
    }
    if (parsed.plies.length === 0)
        return;

    const formatted = formatPgn (parsed);
    pgnEditor.value = formatted;
    pgnEditor.scrollTop = 0;
    pgnBackdrop.scrollTop = 0;
    applyPgn (formatted, state.gameName, false);
}

async function copyPgn (): Promise<void>
{
    const text = pgnEditor.value;
    try
    {
        if (navigator.clipboard !== undefined)
        {
            await navigator.clipboard.writeText (text);
            return;
        }
    }
    catch
    {
        // fall through to legacy path
    }
    try
    {
        pgnEditor.focus ();
        pgnEditor.select ();
        document.execCommand ('copy');
        pgnEditor.setSelectionRange (0, 0);
        pgnEditor.blur ();
    }
    catch
    {
        // ignore
    }
}

async function pastePgn (): Promise<void>
{
    try
    {
        if (navigator.clipboard !== undefined)
        {
            const text = await navigator.clipboard.readText ();
            pgnEditor.value = text;
            handleEditorInput ();
            return;
        }
    }
    catch
    {
        // permission denied or unavailable
    }
    pgnEditor.focus ();
}

//==============================================================================
// MIDI export / download / drag

function createMidiBlob (): { blob: Blob; filename: string } | null
{
    if (game === null || game.plies.length === 0)
        return null;
    const bytes = buildMidiFile ({
        game,
        plies,
        bpm: state.bpm,
        steps: state.steps,
        envelope: state.envelope,
        speedIndex: state.speedIndex,
        triplet: state.triplet,
        split: state.split,
        mapping: state.mapping,
        mode: state.mode,
        transpose: state.transpose,
    });
    if (bytes.length === 0)
        return null;
    const copy = new Uint8Array (bytes.length);
    copy.set (bytes);
    return { blob: new Blob ([copy.buffer], { type: 'audio/midi' }), filename: midiFileName (game) };
}

function downloadMidi (): void
{
    const result = createMidiBlob ();
    if (result === null)
        return;
    const url = URL.createObjectURL (result.blob);
    const a = document.createElement ('a');
    a.href = url;
    a.download = result.filename;
    document.body.appendChild (a);
    a.click();
    a.remove();
    window.setTimeout (() => URL.revokeObjectURL (url), 2000);
}

//==============================================================================
// Event wiring

presetBox.addEventListener ('change', () =>
{
    const name = presetBox.value;
    presetBox.classList.toggle ('placeholder', name === '');
    if (name.length > 0 && Object.prototype.hasOwnProperty.call (savedPresets, name))
        loadPreset (savedPresets[name]);
});

savePresetButton.addEventListener ('click', savePreset);

notesButton.addEventListener ('click', () =>
{
    state.showNotes = !state.showNotes;
    notesButton.classList.toggle ('active', state.showNotes);
    boardView.setShowNotes (state.showNotes);
    lastNoteSignature = '';
    handleEngineUpdate (engine.getUI ());
    saveState ();
});

helpButton.addEventListener ('click', () =>
{
    helpOverlay.classList.remove ('hidden');
});
helpCloseButton.addEventListener ('click', () =>
{
    helpOverlay.classList.add ('hidden');
});
helpOverlay.addEventListener ('pointerdown', event =>
{
    if (event.target === helpOverlay)
        helpOverlay.classList.add ('hidden');
});

const togglePlayback = (): void =>
{
    if (engine.isPlaying ())
        engine.stop ();
    else
        void engine.start ();
};

playButton.addEventListener ('click', togglePlayback);

bpmInput.addEventListener ('change', () =>
{
    state.bpm = clampInt (Number (bpmInput.value), 20, 300);
    bpmInput.value = String (state.bpm);
    engine.onTimingChanged ();
    saveState ();
});
bpmInput.addEventListener ('input', () =>
{
    const value = Number (bpmInput.value);
    if (Number.isFinite (value) && value >= 20 && value <= 300)
    {
        state.bpm = Math.round (value);
        engine.onTimingChanged ();
        saveState ();
    }
});

boardEl.addEventListener ('contextmenu', event => event.preventDefault ());

// On touch devices in landscape compact mode the page itself does not scroll:
// the right-hand panel does. Let vertical swipes over the board drive that
// panel's scroll, with a small momentum tail after the finger lifts, and let a
// downward pull at the top of the panel (or on the board) refresh the page,
// like mobile browsers do.
const landscapeTouch = window.matchMedia (
    '(orientation: landscape) and (hover: none) and (pointer: coarse) and (max-width: 900px), ' +
    '(orientation: landscape) and (hover: none) and (pointer: coarse) and (max-width: 1100px) and (max-height: 560px)');

const pullRefreshEl = byId<HTMLDivElement> ('pullRefresh');
const pullRefreshLabel = byId<HTMLSpanElement> ('pullRefreshLabel');
const PULL_REFRESH_THRESHOLD = 64;
const PULL_REFRESH_MAX = 96;
const PULL_REFRESH_RESISTANCE = 0.6;

let boardSwipePointer: number | null = null;
let boardSwipeLastY = 0;
let boardSwipeLastTime = 0;
let boardSwipeVelocity = 0;
let boardMomentumFrame = 0;
let boardPullRaw = 0;

let rightPullTouchId: number | null = null;
let rightPullStartY = 0;

let pullDistance = 0;
let pullRefreshTriggered = false;

function updatePullRefresh (rawDistance: number): void
{
    pullDistance = Math.min (PULL_REFRESH_MAX, Math.max (0, rawDistance * PULL_REFRESH_RESISTANCE));
    pullRefreshEl.classList.add ('active');
    pullRefreshEl.classList.remove ('refreshing');
    pullRefreshEl.classList.toggle ('ready', pullDistance >= PULL_REFRESH_THRESHOLD);
    pullRefreshEl.style.height = `${pullDistance.toFixed (1)}px`;
    pullRefreshLabel.textContent = pullDistance >= PULL_REFRESH_THRESHOLD
        ? 'Release to refresh'
        : 'Pull to refresh';
}

function resetPullRefresh (): void
{
    pullDistance = 0;
    pullRefreshEl.classList.remove ('active', 'ready', 'refreshing');
    pullRefreshEl.style.height = '0px';
    pullRefreshLabel.textContent = 'Pull to refresh';
}

function triggerPullRefresh (): void
{
    if (pullRefreshTriggered)
        return;
    pullRefreshTriggered = true;
    pullDistance = 0;
    pullRefreshEl.classList.remove ('active', 'ready');
    pullRefreshEl.classList.add ('refreshing');
    pullRefreshEl.style.height = '30px';
    pullRefreshLabel.textContent = 'Refreshing…';
    window.setTimeout (() => window.location.reload (), 180);
}

function stopBoardMomentum (): void
{
    if (boardMomentumFrame !== 0)
    {
        cancelAnimationFrame (boardMomentumFrame);
        boardMomentumFrame = 0;
    }
}

function findTouch (list: TouchList, id: number): Touch | null
{
    for (let i = 0; i < list.length; i++)
    {
        if (list[i].identifier === id)
            return list[i];
    }
    return null;
}

boardEl.addEventListener ('pointerdown', event =>
{
    if (!landscapeTouch.matches || event.pointerType !== 'touch' || !event.isPrimary)
        return;
    stopBoardMomentum ();
    boardSwipePointer = event.pointerId;
    boardSwipeLastY = event.clientY;
    boardSwipeLastTime = performance.now ();
    boardSwipeVelocity = 0;
    boardPullRaw = 0;
    if (pullDistance > 0)
        resetPullRefresh ();
    try
    {
        boardEl.setPointerCapture (event.pointerId);
    }
    catch
    {
        // Pointer capture is best-effort.
    }
});

boardEl.addEventListener ('pointermove', event =>
{
    if (boardSwipePointer !== event.pointerId)
        return;
    const now = performance.now ();
    const dy = boardSwipeLastY - event.clientY;
    const dt = Math.max (1, now - boardSwipeLastTime);
    const before = rightEl.scrollTop;
    rightEl.scrollTop += dy;
    const applied = rightEl.scrollTop - before;
    const unused = dy - applied;
    if (unused < -0.01)
    {
        boardPullRaw += -unused;
        updatePullRefresh (boardPullRaw);
        boardSwipeVelocity = 0;
    }
    else
    {
        if (boardPullRaw > 0 || pullDistance > 0)
        {
            boardPullRaw = 0;
            resetPullRefresh ();
        }
        boardSwipeVelocity = dy / dt;
    }
    boardSwipeLastY = event.clientY;
    boardSwipeLastTime = now;
    event.preventDefault ();
});

function endBoardSwipe (event: PointerEvent): void
{
    if (boardSwipePointer !== event.pointerId)
        return;
    boardSwipePointer = null;
    if (pullDistance > 0)
    {
        if (event.type === 'pointerup' && pullDistance >= PULL_REFRESH_THRESHOLD)
        {
            boardPullRaw = 0;
            triggerPullRefresh ();
            return;
        }
        boardPullRaw = 0;
        resetPullRefresh ();
        return;
    }
    boardPullRaw = 0;
    if (Math.abs (boardSwipeVelocity) < 0.05)
        return;

    let velocity = Math.max (-4, Math.min (4, boardSwipeVelocity));
    let last = performance.now ();
    const step = (now: number): void =>
    {
        const dt = Math.min (32, Math.max (1, now - last));
        last = now;
        const before = rightEl.scrollTop;
        rightEl.scrollTop += velocity * dt;
        if (rightEl.scrollTop === before)
        {
            boardMomentumFrame = 0;
            return;
        }
        velocity *= Math.pow (0.94, dt / 16.67);
        if (Math.abs (velocity) > 0.02 && boardSwipePointer === null)
            boardMomentumFrame = requestAnimationFrame (step);
        else
            boardMomentumFrame = 0;
    };
    boardMomentumFrame = requestAnimationFrame (step);
}

boardEl.addEventListener ('pointerup', endBoardSwipe);
boardEl.addEventListener ('pointercancel', endBoardSwipe);
boardEl.addEventListener ('lostpointercapture', event =>
{
    if (boardSwipePointer === event.pointerId)
        endBoardSwipe (event);
});

// Pull-to-refresh for downward swipes starting inside the right panel. The
// interactive canvases and draggable export handle their own touch gestures.
function isRightPullBlockedTarget (target: EventTarget | null): boolean
{
    return target instanceof Element
        && target.closest ('canvas, [draggable="true"]') !== null;
}

function finishRightPull (cancelled: boolean): void
{
    if (rightPullTouchId === null)
        return;
    rightPullTouchId = null;
    if (!cancelled && pullDistance >= PULL_REFRESH_THRESHOLD)
    {
        triggerPullRefresh ();
        return;
    }
    if (pullDistance > 0)
        resetPullRefresh ();
}

rightEl.addEventListener ('touchstart', event =>
{
    if (!landscapeTouch.matches || pullRefreshTriggered || event.touches.length !== 1)
        return;
    if (isRightPullBlockedTarget (event.target))
        return;
    const touch = event.touches[0];
    rightPullTouchId = touch.identifier;
    rightPullStartY = touch.clientY;
}, { passive: true });

rightEl.addEventListener ('touchmove', event =>
{
    if (rightPullTouchId === null)
        return;
    if (pullRefreshTriggered || !landscapeTouch.matches)
    {
        rightPullTouchId = null;
        resetPullRefresh ();
        return;
    }
    const touch = findTouch (event.touches, rightPullTouchId);
    if (touch === null)
        return;
    if (event.touches.length > 1)
    {
        rightPullTouchId = null;
        resetPullRefresh ();
        return;
    }
    if (rightEl.scrollTop > 0)
    {
        // Native scrolling is still bringing the panel back to the top; once
        // it reaches 0, any further downward drag starts the pull gesture.
        rightPullStartY = touch.clientY;
        if (pullDistance > 0)
            resetPullRefresh ();
        return;
    }
    const deltaY = touch.clientY - rightPullStartY;
    if (deltaY <= 0)
    {
        if (pullDistance > 0)
            resetPullRefresh ();
        return;
    }
    if (deltaY > 4)
    {
        updatePullRefresh (deltaY - 4);
        if (event.cancelable)
            event.preventDefault ();
    }
}, { passive: false });

rightEl.addEventListener ('touchend', event =>
{
    if (rightPullTouchId === null)
        return;
    let ended = false;
    for (const touch of Array.from (event.changedTouches))
    {
        if (touch.identifier === rightPullTouchId)
        {
            ended = true;
            break;
        }
    }
    if (ended)
        finishRightPull (false);
}, { passive: true });

rightEl.addEventListener ('touchcancel', () => finishRightPull (true), { passive: true });

landscapeTouch.addEventListener ('change', () =>
{
    if (landscapeTouch.matches)
        return;
    rightPullTouchId = null;
    boardPullRaw = 0;
    resetPullRefresh ();
});

gameBox.addEventListener ('change', loadGameFromList);
saveGameButton.addEventListener ('click', saveGame);

pgnEditor.addEventListener ('input', handleEditorInput);
pgnEditor.addEventListener ('focus', updateHighlightDisplay);
pgnEditor.addEventListener ('blur', updateHighlightDisplay);
pgnEditor.addEventListener ('scroll', () =>
{
    pgnBackdrop.scrollTop = pgnEditor.scrollTop;
    pgnBackdrop.scrollLeft = pgnEditor.scrollLeft;
});

copyButton.addEventListener ('click', () => { void copyPgn (); });
pasteButton.addEventListener ('click', () => { void pastePgn (); });
clearButton.addEventListener ('click', () =>
{
    pgnEditor.value = '';
    handleEditorInput ();
});
formatButton.addEventListener ('click', formatGameText);

rootBox.addEventListener ('change', () =>
{
    const root = Number (rootBox.value);
    if (!Number.isFinite (root))
        return;
    const t = state.transpose;
    const octaveBase = t - (((t % 12) + 12) % 12);
    setTranspose (octaveBase + root);
});
modeBox.addEventListener ('change', () =>
{
    state.mode = clampInt (Number (modeBox.value), 0, numModes - 1);
    formatRangeAndRoot ();
    lastNoteSignature = '';
    handleEngineUpdate (engine.getUI ());
    saveState ();
});

downOctave.addEventListener ('click', () => setTranspose (state.transpose - 12));
downSemi.addEventListener ('click', () => setTranspose (state.transpose - 1));
upSemi.addEventListener ('click', () => setTranspose (state.transpose + 1));
upOctave.addEventListener ('click', () => setTranspose (state.transpose + 12));

speedBox.addEventListener ('change', () =>
{
    state.speedIndex = clampInt (Number (speedBox.value), 0, 4);
    engine.onTimingChanged ();
    saveState ();
});

tripletButton.addEventListener ('click', () =>
{
    state.triplet = !state.triplet;
    tripletButton.classList.toggle ('active', state.triplet);
    engine.onTimingChanged ();
    saveState ();
});

startBox.addEventListener ('change', () =>
{
    state.startNextBar = startBox.value === '1';
    saveState ();
});

restartButton.addEventListener ('click', () =>
{
    engine.restart ();
});

function setMapping (mapping: number): void
{
    state.mapping = clampInt (mapping, 0, numMappings - 1);
    syncMappingBoxes ();
    formatRangeAndRoot ();
    lastNoteSignature = '';
    handleEngineUpdate (engine.getUI ());
    saveState ();
}

mappingBox.addEventListener ('change', () =>
{
    // chordBox keeps the last progression used
    setMapping (Number (mappingBox.value === chordsValue ? chordBox.value : mappingBox.value));
});

chordBox.addEventListener ('change', () => setMapping (Number (chordBox.value)));

splitButton.addEventListener ('click', () =>
{
    state.split = !state.split;
    splitButton.classList.toggle ('active', state.split);
    saveState ();
});

dragMidi.addEventListener ('click', downloadMidi);
dragMidi.addEventListener ('dragstart', event =>
{
    const result = createMidiBlob ();
    if (result === null)
    {
        event.preventDefault ();
        return;
    }
    midiDragUrl = URL.createObjectURL (result.blob);
    event.dataTransfer?.setData ('DownloadURL', `${result.blob.type}:${result.filename}:${midiDragUrl}`);
    if (event.dataTransfer !== null)
        event.dataTransfer.effectAllowed = 'copy';
});
dragMidi.addEventListener ('dragend', () =>
{
    if (midiDragUrl !== null)
    {
        URL.revokeObjectURL (midiDragUrl);
        midiDragUrl = null;
    }
});
dragMidi.addEventListener ('dragover', event => event.preventDefault ());

document.addEventListener ('keydown', event =>
{
    const target = event.target as HTMLElement | null;
    const typing = target !== null && (
        target.tagName === 'INPUT'
        || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT'
        || target.isContentEditable
    );

    if (event.defaultPrevented)
        return;
    if (event.key === 'Escape' && !helpOverlay.classList.contains ('hidden'))
    {
        helpOverlay.classList.add ('hidden');
        return;
    }
    const interactive = target !== null && target.closest (
        'button, a, input, select, textarea, canvas, [role="menuitem"], [contenteditable="true"]') !== null;
    if (event.code === 'Space' && !typing && !interactive && helpOverlay.classList.contains ('hidden'))
    {
        event.preventDefault ();
        togglePlayback ();
    }
});

//==============================================================================
// Layout scaling

// Keep in sync with the compact layout media query in styles.css.
const compactLayout = window.matchMedia (
    '(max-width: 900px), (max-width: 1100px) and (max-height: 560px)');

function fitToWindow (): void
{
    // On phones, small tablets and short landscape screens the CSS switches to
    // a stacked, scrollable layout, so the fixed design surface must not be
    // scaled down any more.
    if (compactLayout.matches)
    {
        appEl.style.transform = '';
        viewportEl.style.width = '';
        viewportEl.style.height = '';
        return;
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    const scale = Math.min (width / 1036, height / 820, 1.35);
    const safeScale = Math.max (0.2, scale);
    appEl.style.transform = `scale(${safeScale})`;
    viewportEl.style.width = `${Math.round (1036 * safeScale)}px`;
    viewportEl.style.height = `${Math.round (820 * safeScale)}px`;
}

//==============================================================================
// Initialization

function init (): void
{
    repositoryLink.href = resolveRepositoryUrl ();

    populateSelects ();
    renderHelp (helpText);
    refreshPresetList ();
    buildGameList ();
    syncControlsFromState ();
    pgnEditor.value = state.pgnText;
    updateHighlightDisplay ();

    fitToWindow ();
    window.addEventListener ('resize', fitToWindow);
    compactLayout.addEventListener ('change', fitToWindow);

    // Parse initial game and show it.
    game = parsePgn (state.pgnText);
    plies = analyse (game);
    gameVersion++;
    lastShownPly = -1;
    lastShownGameVersion = -1;
    updateGameBoxText ();
    engine.requestRestart ();
    updateHighlightDisplay ();
    saveState ();

    // Make sure the play button ref is the active cloned element.
    // (already wired above)
}

init ();
