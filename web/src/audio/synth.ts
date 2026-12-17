// Built-in Web Audio synth so Chessmate can be played directly in the browser
// without a DAW. The original plugin only emits MIDI; the browser version uses
// the same note/channel/velocity events and turns them into a soft synth.

interface Timbre
{
    wave: OscillatorType;
    harmonic: number;
    harmonicMix: number;
    cutoff: number;
}

const timbres: Record<number, Timbre> = {
    1: { wave: 'triangle', harmonic: 2, harmonicMix: 0.16, cutoff: 2400 }, // Pawns
    2: { wave: 'sawtooth', harmonic: 1, harmonicMix: 0.08, cutoff: 1900 }, // Rooks
    3: { wave: 'square', harmonic: 2, harmonicMix: 0.10, cutoff: 1700 },   // Knights
    4: { wave: 'sine', harmonic: 3, harmonicMix: 0.14, cutoff: 3000 },     // Bishops
    5: { wave: 'triangle', harmonic: 2, harmonicMix: 0.28, cutoff: 3200 }, // Queen
    6: { wave: 'sine', harmonic: 2, harmonicMix: 0.22, cutoff: 2800 },     // King
};

function midiToFreq (note: number): number
{
    return 440 * Math.pow (2, (note - 69) / 12);
}

export class Voice
{
    private readonly ctx: AudioContext;
    private readonly osc1: OscillatorNode;
    private readonly osc2: OscillatorNode;
    private readonly filter: BiquadFilterNode;
    private readonly gain: GainNode;
    private readonly level: number;
    private readonly startTime: number;
    private stopped = false;
    private readonly release = 0.085;
    private readonly onEnded: (() => void) | undefined;

    constructor (
        ctx: AudioContext,
        destination: AudioNode,
        startTime: number,
        note: number,
        velocity: number,
        channel: number,
        onEnded?: () => void
    )
    {
        this.ctx = ctx;
        this.startTime = startTime;
        this.onEnded = onEnded;
        const timbre = timbres[channel] ?? timbres[1];
        const freq = midiToFreq (note);

        this.osc1 = ctx.createOscillator();
        this.osc1.type = timbre.wave;
        this.osc1.frequency.setValueAtTime (freq, startTime);

        this.osc2 = ctx.createOscillator();
        this.osc2.type = 'sine';
        this.osc2.frequency.setValueAtTime (freq * timbre.harmonic, startTime);

        const harmonicGain = ctx.createGain();
        harmonicGain.gain.value = timbre.harmonicMix;

        this.filter = ctx.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.setValueAtTime (timbre.cutoff, startTime);
        this.filter.Q.value = 0.7;

        this.gain = ctx.createGain();
        this.level = Math.max (0.0002, (Math.max (1, Math.min (127, velocity)) / 127) * 0.28);
        this.gain.gain.setValueAtTime (0.0001, startTime);
        this.gain.gain.linearRampToValueAtTime (this.level, startTime + 0.012);

        this.osc1.connect (this.filter);
        this.osc2.connect (harmonicGain);
        harmonicGain.connect (this.filter);
        this.filter.connect (this.gain);
        this.gain.connect (destination);

        this.osc1.start (startTime);
        this.osc2.start (startTime);

        const cleanup = () =>
        {
            try
            {
                this.osc1.disconnect();
                this.osc2.disconnect();
                this.filter.disconnect();
                this.gain.disconnect();
            }
            catch
            {
                // Nodes may already be disconnected.
            }
            this.onEnded?.();
        };
        this.osc1.onended = cleanup;
    }

    /** Schedule the note-off at an absolute AudioContext time. */
    stopAt (time: number): void
    {
        if (this.stopped)
            return;
        this.stopped = true;

        const now = this.ctx.currentTime;
        if (time <= now + 0.005)
        {
            this.stopNow();
            return;
        }

        const releaseStart = Math.max (time, this.startTime + 0.013);
        const releaseEnd = releaseStart + this.release;
        this.gain.gain.setValueAtTime (this.level, releaseStart);
        this.gain.gain.linearRampToValueAtTime (0.0001, releaseEnd);
        this.osc1.stop (releaseEnd + 0.02);
        this.osc2.stop (releaseEnd + 0.02);
    }

    stopNow (): void
    {
        if (this.stopped && this.osc1.onended === null)
            return;
        this.stopped = true;
        const now = this.ctx.currentTime;
        try
        {
            this.gain.gain.cancelScheduledValues (now);
            this.gain.gain.setValueAtTime (Math.max (0.0001, this.gain.gain.value), now);
            this.gain.gain.exponentialRampToValueAtTime (0.0001, now + 0.04);
            this.osc1.stop (now + 0.05);
            this.osc2.stop (now + 0.05);
        }
        catch
        {
            // Already stopped.
        }
    }
}

export class Synth
{
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private compressor: DynamicsCompressorNode | null = null;
    private activeVoices = new Set<Voice>();

    private ensureContext (): AudioContext
    {
        if (this.ctx === null)
        {
            const AudioCtx: typeof AudioContext = window.AudioContext
                ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            this.ctx = new AudioCtx();

            this.compressor = this.ctx.createDynamicsCompressor();
            this.compressor.threshold.value = -16;
            this.compressor.knee.value = 18;
            this.compressor.ratio.value = 4;
            this.compressor.attack.value = 0.004;
            this.compressor.release.value = 0.18;

            this.master = this.ctx.createGain();
            this.master.gain.value = 0.8;
            this.master.connect (this.compressor);
            this.compressor.connect (this.ctx.destination);
        }
        return this.ctx;
    }

    async resume (): Promise<AudioContext>
    {
        const ctx = this.ensureContext();
        if (ctx.state === 'suspended')
        {
            try
            {
                await ctx.resume();
            }
            catch
            {
                // Will still try to schedule; user gesture normally resolves this.
            }
        }
        return ctx;
    }

    get currentTime (): number
    {
        return this.ctx !== null ? this.ctx.currentTime : 0;
    }

    get context (): AudioContext
    {
        return this.ensureContext();
    }

    createVoice (startTime: number, note: number, velocity: number, channel: number): Voice
    {
        const ctx = this.ensureContext();
        const voice: Voice = new Voice (ctx, this.master!, startTime, note, velocity, channel, () =>
        {
            this.activeVoices.delete (voice);
        });
        this.activeVoices.add (voice);
        return voice;
    }

    stopAll (): void
    {
        for (const voice of this.activeVoices)
            voice.stopNow();
        this.activeVoices.clear();
    }

    /** Short preview blip used when changing a control. */
    preview (note: number, velocity = 100, channel = 1): void
    {
        void this.resume().then (ctx =>
        {
            const voice = this.createVoice (ctx.currentTime + 0.01, note, velocity, channel);
            voice.stopAt (ctx.currentTime + 0.28);
        });
    }
}
