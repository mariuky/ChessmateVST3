import type { Game } from '../core/chess';
import type { PlyInfo } from '../core/mappings';
import { evaluateEnvelope, velocityForLevel, type EnvelopePoint } from '../core/envelope';
import { channelForPiece, noteForPly } from '../core/notes';
import { Synth, type Voice } from './synth';

export interface SequencerParams
{
    bpm: number;
    steps: boolean[];
    speedIndex: number;
    triplet: boolean;
    startNextBar: boolean;
    mapping: number;
    mode: number;
    transpose: number;
    split: boolean;
    envelope: EnvelopePoint[];
}

export interface EngineUIState
{
    currentStep: number;
    currentPly: number;
    currentChord: number;
    materialShift: number;
}

export interface EngineCallbacks
{
    getParams (): SequencerParams;
    getGame (): Game | null;
    getPlies (): PlyInfo[];
    onUpdate (ui: EngineUIState): void;
    onPlayingChange (playing: boolean): void;
}

interface ScheduledEvent
{
    time: number;
    step: number;
    chord: number;
    newPly?: number;
    materialShift?: number;
}

const speedMultipliers = [0.25, 0.5, 1.0, 2.0, 4.0];
const lookahead = 0.12;
const timerIntervalMs = 25;

export class SequencerEngine
{
    private readonly synth = new Synth();
    private readonly callbacks: EngineCallbacks;

    private playing = false;
    private timer: number | null = null;
    private nextStepTime = 0;
    private stepCounter = 0;
    private scheduledPly = 0;
    private committedPly = 0;
    private queue: ScheduledEvent[] = [];
    private lastVoice: Voice | null = null;

    private beatAnchor = 0;
    private beatTimeAnchor = 0;

    private ui: EngineUIState = { currentStep: -1, currentPly: 0, currentChord: 0, materialShift: 0 };

    constructor (callbacks: EngineCallbacks)
    {
        this.callbacks = callbacks;
    }

    isPlaying (): boolean
    {
        return this.playing;
    }

    getUI (): EngineUIState
    {
        return { ...this.ui };
    }

    private stepLengthPpq (params: SequencerParams): number
    {
        const idx = Math.max (0, Math.min (4, Math.round (params.speedIndex)));
        const straight = 0.25 / speedMultipliers[idx];
        return params.triplet ? straight * 2.0 / 3.0 : straight;
    }

    private currentBeat (now: number): number
    {
        if (!this.playing)
            return this.beatAnchor;
        const params = this.callbacks.getParams();
        return this.beatAnchor + ((now - this.beatTimeAnchor) * params.bpm) / 60;
    }

    private waitingTimeForNextBar (now: number, params: SequencerParams): number
    {
        if (!params.startNextBar)
            return 0;
        const beat = this.currentBeat (now);
        const intoBar = ((beat % 4) + 4) % 4;
        if (intoBar < 1e-6)
            return 0;
        return (4 - intoBar) * 60 / Math.max (1, params.bpm);
    }

    private emit (): void
    {
        this.callbacks.onUpdate (this.getUI());
    }

    async start (): Promise<void>
    {
        if (this.playing)
            return;

        const ctx = await this.synth.resume();
        const now = ctx.currentTime;
        const params = this.callbacks.getParams();

        this.playing = true;
        this.stepCounter = 0;
        this.scheduledPly = this.committedPly;
        this.queue = [];
        this.lastVoice = null;

        this.beatAnchor = this.beatAnchor;
        this.beatTimeAnchor = now;
        const wait = this.waitingTimeForNextBar (now, params);
        this.nextStepTime = now + wait;

        this.callbacks.onPlayingChange (true);
        this.tick();
        this.timer = window.setInterval (() => this.tick(), timerIntervalMs);
    }

    stop (): void
    {
        if (!this.playing)
            return;

        const now = this.synth.currentTime;
        this.drainQueue (now);
        this.beatAnchor = this.currentBeat (now);
        this.beatTimeAnchor = now;

        this.playing = false;
        if (this.timer !== null)
        {
            window.clearInterval (this.timer);
            this.timer = null;
        }

        this.synth.stopAll();
        this.queue = [];
        this.lastVoice = null;
        this.scheduledPly = this.committedPly;

        this.ui.currentStep = -1;
        this.ui.currentPly = this.committedPly;
        this.callbacks.onPlayingChange (false);
        this.emit();
    }

    toggle (): void
    {
        if (this.playing)
            this.stop();
        else
            void this.start();
    }

    /** Restart button: back to the first move, whether playing or stopped. */
    restart (): void
    {
        if (!this.playing)
        {
            this.resetState();
            this.emit();
            return;
        }

        const ctx = this.synth.context;
        const now = ctx.currentTime;
        const params = this.callbacks.getParams();

        this.beatAnchor = this.currentBeat (now);
        this.beatTimeAnchor = now;
        this.synth.stopAll();
        this.queue = [];
        this.lastVoice = null;
        this.resetState();

        this.scheduledPly = 0;
        this.stepCounter = 0;
        const wait = this.waitingTimeForNextBar (now, params);
        this.nextStepTime = now + wait;
        this.emit();
    }

    private resetState (): void
    {
        this.committedPly = 0;
        this.scheduledPly = 0;
        this.ui = { currentStep: -1, currentPly: 0, currentChord: 0, materialShift: 0 };
    }

    /** Called when the game text/list changes. */
    requestRestart (): void
    {
        this.restart();
    }

    /** Called when tempo/timing parameters change while playing. */
    onTimingChanged (): void
    {
        // Future steps are scheduled with the new values automatically. Re-anchor the
        // beat counter so "Start on next bar" stays consistent after a BPM change.
        if (this.playing)
        {
            const now = this.synth.currentTime;
            this.beatAnchor = this.currentBeat (now);
            this.beatTimeAnchor = now;
        }
    }

    private drainQueue (now: number): boolean
    {
        let changed = false;
        while (this.queue.length > 0 && this.queue[0].time <= now + 0.006)
        {
            const ev = this.queue.shift()!;
            this.ui.currentStep = ev.step;
            this.ui.currentChord = ev.chord;
            if (ev.newPly !== undefined)
            {
                this.committedPly = ev.newPly;
                this.ui.currentPly = ev.newPly;
            }
            if (ev.materialShift !== undefined)
                this.ui.materialShift = ev.materialShift;
            changed = true;
        }
        return changed;
    }

    private tick (): void
    {
        if (!this.playing)
            return;

        const ctx = this.synth.context;
        const now = ctx.currentTime;

        const dueChanged = this.drainQueue (now);
        if (dueChanged)
            this.emit();

        const params = this.callbacks.getParams();
        const game = this.callbacks.getGame();
        const plies = this.callbacks.getPlies();
        const horizon = now + lookahead;

        while (this.nextStepTime < horizon)
        {
            const step = this.stepCounter % 16;
            const chord = Math.floor (this.stepCounter / 16) % 4;
            const event: ScheduledEvent = { time: this.nextStepTime, step, chord };

            if (params.steps[step])
            {
                const numPlies = game !== null ? game.plies.length : 0;
                if (this.scheduledPly < numPlies && game !== null && this.scheduledPly < plies.length)
                {
                    if (this.lastVoice !== null)
                        this.lastVoice.stopAt (this.nextStepTime);

                    const ply = game.plies[this.scheduledPly];
                    const info = plies[this.scheduledPly];
                    const note = noteForPly (params.mapping, params.mode, params.transpose, info, chord);
                    const channel = channelForPiece (ply.piece, params.split);
                    const velocity = velocityForLevel (
                        evaluateEnvelope (params.envelope, (step + 0.5) / 16)
                    );

                    this.lastVoice = this.synth.createVoice (this.nextStepTime, note, velocity, channel);
                    this.scheduledPly++;
                    event.newPly = this.scheduledPly;
                    event.materialShift = info.materialShift;
                }
                else if (this.lastVoice !== null)
                {
                    this.lastVoice.stopAt (this.nextStepTime);
                    this.lastVoice = null;
                }
            }

            this.queue.push (event);
            this.stepCounter++;
            const stepLength = this.stepLengthPpq (params);
            const secondsPerStep = stepLength * 60 / Math.max (1, params.bpm);
            this.nextStepTime += secondsPerStep;
        }
    }

    /** Play a note preview using the current instrument channel. */
    previewNote (note: number, channel = 1): void
    {
        this.synth.preview (note, 100, channel);
    }

    /** Current synth audio time, for UI sync if needed. */
    get audioTime (): number
    {
        return this.synth.currentTime;
    }

    dispose (): void
    {
        this.stop();
    }
}
