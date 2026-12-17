import { numSteps as stepCount } from '../core/envelope';

const designWidth = 1004;
const designHeight = 44;
const scaleFactor = 2;

export interface PatternCallbacks
{
    getSteps (): boolean[];
    setStep (step: number, on: boolean): void;
}

export interface CellRect
{
    x: number;
    y: number;
    w: number;
    h: number;
    cx: number;
    cy: number;
}

export function patternCellBounds (step: number): CellRect
{
    const gap = 12.0;
    const groupGap = 30.0;
    const ledHeight = 5.0;
    const h = designHeight - ledHeight - 6.0;
    const w = Math.min (h * 1.3, (designWidth - 3 * groupGap - 12 * gap) / stepCount);
    const total = stepCount * w + 12 * gap + 3 * groupGap;
    const x0 = (designWidth - total) * 0.5;
    const x = x0 + step * (w + gap) + Math.floor (step / 4) * (groupGap - gap);
    return { x, y: ledHeight + 6.0, w, h, cx: x + w / 2, cy: ledHeight + 6.0 + h / 2 };
}

export class PatternView
{
    private readonly canvas: HTMLCanvasElement;
    private readonly ctx: CanvasRenderingContext2D;
    private readonly callbacks: PatternCallbacks;
    private currentStep = -1;
    private paintValue = true;
    private lastPainted = -1;

    constructor (canvas: HTMLCanvasElement, callbacks: PatternCallbacks)
    {
        this.canvas = canvas;
        this.callbacks = callbacks;
        const ctx = canvas.getContext ('2d');
        if (ctx === null)
            throw new Error ('2D canvas not supported');
        this.ctx = ctx;
        this.canvas.width = designWidth * scaleFactor;
        this.canvas.height = designHeight * scaleFactor;

        this.canvas.addEventListener ('pointerdown', this.onPointerDown);
        this.canvas.addEventListener ('pointermove', this.onPointerMove);
        this.canvas.addEventListener ('pointerup', this.onPointerUp);
        this.canvas.addEventListener ('pointercancel', this.onPointerUp);
        this.redraw();
    }

    update (step: number): void
    {
        if (step === this.currentStep)
            return;
        this.currentStep = step;
        this.redraw();
    }

    private clientToDesign (clientX: number): { x: number; y: number }
    {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: ((clientX - rect.left) / Math.max (1, rect.width)) * designWidth,
            y: 0,
        };
    }

    private stepAt (x: number): number
    {
        for (let i = 0; i < stepCount; i++)
        {
            const r = patternCellBounds (i);
            if (x >= r.x - 6 && x <= r.x + r.w + 6)
                return i;
        }
        return -1;
    }

    private onPointerDown = (event: PointerEvent): void =>
    {
        if (event.button !== 0)
            return;
        const pos = this.clientToDesign (event.clientX);
        const step = this.stepAt (pos.x);
        if (step < 0)
            return;
        event.preventDefault();
        this.canvas.setPointerCapture (event.pointerId);
        this.paintValue = !this.callbacks.getSteps()[step];
        this.lastPainted = step;
        this.callbacks.setStep (step, this.paintValue);
        this.redraw();
    };

    private onPointerMove = (event: PointerEvent): void =>
    {
        if (this.lastPainted < 0)
            return;
        const pos = this.clientToDesign (event.clientX);
        const step = this.stepAt (pos.x);
        if (step >= 0 && step !== this.lastPainted)
        {
            this.lastPainted = step;
            if (this.callbacks.getSteps()[step] !== this.paintValue)
            {
                this.callbacks.setStep (step, this.paintValue);
                this.redraw();
            }
        }
    };

    private onPointerUp = (): void =>
    {
        this.lastPainted = -1;
    };

    redraw (): void
    {
        const ctx = this.ctx;
        ctx.setTransform (scaleFactor, 0, 0, scaleFactor, 0, 0);
        ctx.clearRect (0, 0, designWidth, designHeight);

        const steps = this.callbacks.getSteps();

        for (let i = 0; i < stepCount; i++)
        {
            const r = patternCellBounds (i);
            const groupB = Math.floor (i / 4) % 2 === 1;

            // LED
            const ledX = r.x + 4;
            const ledW = r.w - 8;
            ctx.fillStyle = i === this.currentStep ? '#ffb340' : '#3a3835';
            this.roundRect (ctx, ledX, 0, ledW, 5, 2);
            ctx.fill();

            // Box
            if (steps[i])
            {
                ctx.fillStyle = '#81b64c';
                this.roundRect (ctx, r.x, r.y, r.w, r.h, 4);
                ctx.fill();
                ctx.fillStyle = '#a3d160';
                this.roundRect (
                    ctx,
                    r.x + r.w * 0.18,
                    r.y + r.h * 0.18,
                    r.w * 0.64,
                    r.h * 0.64,
                    3
                );
                ctx.fill();
            }
            else
            {
                ctx.fillStyle = groupB ? '#4b3f3d' : '#3f3d3a';
                this.roundRect (ctx, r.x, r.y, r.w, r.h, 4);
                ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,0.25)';
                ctx.lineWidth = 1;
                this.roundRect (ctx, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 4);
                ctx.stroke();
            }

            if (i === this.currentStep)
            {
                ctx.strokeStyle = 'rgba(255,255,255,0.35)';
                ctx.lineWidth = 2;
                this.roundRect (ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 4);
                ctx.stroke();
            }
        }
    }

    private roundRect (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void
    {
        const radius = Math.min (r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo (x + radius, y);
        ctx.arcTo (x + w, y, x + w, y + h, radius);
        ctx.arcTo (x + w, y + h, x, y + h, radius);
        ctx.arcTo (x, y + h, x, y, radius);
        ctx.arcTo (x, y, x + w, y, radius);
        ctx.closePath();
    }
}
