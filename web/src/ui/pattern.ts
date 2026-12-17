import { numSteps as stepCount } from '../core/envelope';

const designWidth = 1004;
const designHeight = 44;

export interface PatternCallbacks
{
    getSteps (): boolean[];
    setStep (step: number, on: boolean): void;
    onAnnounce? (message: string): void;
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

export interface PatternLayout
{
    width: number;
    height: number;
    ledHeight: number;
    gap: number;
    groupGap: number;
    cells: CellRect[];
}

// Computes step geometry for a given logical (CSS pixel) size. The desktop
// 1004x44 size produces exactly the original layout; narrower/mobile layouts
// scale the gaps down so all 16 steps remain usable across the full width.
export function computePatternLayout (width: number, height: number): PatternLayout
{
    const compact = width < 900;
    const gap = compact ? Math.max (2.5, Math.min (6, width * 0.008)) : 12;
    const groupGap = compact ? gap * 2.5 : 30;
    const ledHeight = compact ? 6 : 5;
    const verticalGap = 6;
    const h = Math.max (8, height - ledHeight - verticalGap);
    const availableWidth = width - 12 * gap - 3 * groupGap;
    const w = Math.max (2, Math.min (h * 1.3, availableWidth / stepCount));
    const total = stepCount * w + 12 * gap + 3 * groupGap;
    const x0 = Math.max (0, (width - total) * 0.5);
    const cells: CellRect[] = [];
    for (let step = 0; step < stepCount; step++)
    {
        const x = x0 + step * (w + gap) + Math.floor (step / 4) * (groupGap - gap);
        const y = ledHeight + verticalGap;
        cells.push ({ x, y, w, h, cx: x + w / 2, cy: y + h / 2 });
    }
    return { width, height, ledHeight, gap, groupGap, cells };
}

// Kept for compatibility: geometry of a cell at the original desktop size.
export function patternCellBounds (step: number): CellRect
{
    return computePatternLayout (designWidth, designHeight).cells[step];
}

function backingScale (): number
{
    return Math.min (3, Math.max (2, window.devicePixelRatio || 1));
}

export class PatternView
{
    private readonly canvas: HTMLCanvasElement;
    private readonly ctx: CanvasRenderingContext2D;
    private readonly callbacks: PatternCallbacks;
    private currentStep = -1;
    private paintValue = true;
    private lastPainted = -1;
    private layoutWidth = designWidth;
    private layoutHeight = designHeight;
    private layout: PatternLayout = computePatternLayout (designWidth, designHeight);
    private scale = 2;
    private focusStep = 0;
    private focused = false;
    private keyboardMode = false;

    constructor (canvas: HTMLCanvasElement, callbacks: PatternCallbacks)
    {
        this.canvas = canvas;
        this.callbacks = callbacks;
        const ctx = canvas.getContext ('2d');
        if (ctx === null)
            throw new Error ('2D canvas not supported');
        this.ctx = ctx;
        this.updateLayout();

        this.canvas.addEventListener ('pointerdown', this.onPointerDown);
        this.canvas.addEventListener ('pointermove', this.onPointerMove);
        this.canvas.addEventListener ('pointerup', this.onPointerUp);
        this.canvas.addEventListener ('pointercancel', this.onPointerUp);
        this.canvas.addEventListener ('contextmenu', event => event.preventDefault ());
        this.canvas.addEventListener ('keydown', this.onKeyDown);
        this.canvas.addEventListener ('focus', this.onFocus);
        this.canvas.addEventListener ('blur', this.onBlur);

        if (typeof ResizeObserver !== 'undefined')
        {
            const observer = new ResizeObserver (() =>
            {
                if (this.updateLayout())
                    this.redraw();
            });
            observer.observe (this.canvas);
        }
        window.addEventListener ('resize', () =>
        {
            if (this.updateLayout())
                this.redraw();
        });

        this.redraw();
    }

    getLayout (): PatternLayout
    {
        return this.layout;
    }

    private updateLayout (): boolean
    {
        const cssWidth = Math.round (this.canvas.clientWidth) || designWidth;
        const cssHeight = Math.round (this.canvas.clientHeight) || designHeight;
        const scale = backingScale();
        const changed = cssWidth !== this.layoutWidth
            || cssHeight !== this.layoutHeight
            || scale !== this.scale;
        if (!changed)
            return false;

        this.layoutWidth = cssWidth;
        this.layoutHeight = cssHeight;
        this.layout = computePatternLayout (cssWidth, cssHeight);
        this.scale = scale;
        const pw = Math.max (1, Math.round (cssWidth * scale));
        const ph = Math.max (1, Math.round (cssHeight * scale));
        if (this.canvas.width !== pw)
            this.canvas.width = pw;
        if (this.canvas.height !== ph)
            this.canvas.height = ph;
        return true;
    }

    update (step: number): void
    {
        if (step === this.currentStep)
            return;
        this.currentStep = step;
        this.redraw();
    }

    private clientToLogical (clientX: number, clientY: number): { x: number; y: number }
    {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: ((clientX - rect.left) / Math.max (1, rect.width)) * this.layoutWidth,
            y: ((clientY - rect.top) / Math.max (1, rect.height)) * this.layoutHeight,
        };
    }

    private stepAt (x: number): number
    {
        const cells = this.layout.cells;
        let best = -1;
        let bestDistance = Infinity;
        const maxDistance = Math.max (this.layout.gap * 0.75, 8);
        for (let i = 0; i < cells.length; i++)
        {
            const r = cells[i];
            const distance = x < r.x ? r.x - x : x > r.x + r.w ? x - (r.x + r.w) : 0;
            if (distance < bestDistance)
            {
                bestDistance = distance;
                best = i;
            }
        }
        return bestDistance <= maxDistance ? best : -1;
    }

    private toggleStep (step: number, on: boolean, announce: boolean): void
    {
        if (step < 0 || step >= stepCount)
            return;
        this.callbacks.setStep (step, on);
        if (announce)
            this.callbacks.onAnnounce?.(`Step ${step + 1} ${on ? 'on' : 'off'}`);
        this.redraw();
    }

    private onPointerDown = (event: PointerEvent): void =>
    {
        if (event.pointerType === 'mouse' && event.button !== 0)
            return;
        if (event.button !== 0 && event.pointerType !== 'touch' && event.pointerType !== 'pen')
            return;
        const pos = this.clientToLogical (event.clientX, event.clientY);
        const step = this.stepAt (pos.x);
        if (step < 0)
            return;
        event.preventDefault();
        this.keyboardMode = false;
        this.focusStep = step;
        this.canvas.focus ({ preventScroll: true });
        try
        {
            this.canvas.setPointerCapture (event.pointerId);
        }
        catch
        {
            // Pointer capture is best-effort.
        }
        this.paintValue = !this.callbacks.getSteps()[step];
        this.lastPainted = step;
        this.toggleStep (step, this.paintValue, true);
    };

    private onPointerMove = (event: PointerEvent): void =>
    {
        if (this.lastPainted < 0)
            return;
        if (event.cancelable)
            event.preventDefault();
        const pos = this.clientToLogical (event.clientX, event.clientY);
        const step = this.stepAt (pos.x);
        if (step >= 0 && step !== this.lastPainted)
        {
            this.lastPainted = step;
            if (this.callbacks.getSteps()[step] !== this.paintValue)
                this.toggleStep (step, this.paintValue, false);
        }
    };

    private onPointerUp = (): void =>
    {
        this.lastPainted = -1;
    };

    private onKeyDown = (event: KeyboardEvent): void =>
    {
        if (event.altKey || event.ctrlKey || event.metaKey)
            return;
        let handled = true;
        switch (event.key)
        {
            case 'ArrowLeft':
                this.focusStep = Math.max (0, this.focusStep - 1);
                break;
            case 'ArrowRight':
                this.focusStep = Math.min (stepCount - 1, this.focusStep + 1);
                break;
            case 'ArrowUp':
                this.focusStep = Math.max (0, this.focusStep - 4);
                break;
            case 'ArrowDown':
                this.focusStep = Math.min (stepCount - 1, this.focusStep + 4);
                break;
            case 'Home':
                this.focusStep = 0;
                break;
            case 'End':
                this.focusStep = stepCount - 1;
                break;
            case ' ':
            case 'Enter':
                this.toggleStep (this.focusStep, !this.callbacks.getSteps()[this.focusStep], true);
                break;
            default:
                handled = false;
                break;
        }
        if (!handled)
            return;
        event.preventDefault();
        event.stopPropagation();
        this.keyboardMode = true;
        this.redraw();
        if (event.key !== ' ' && event.key !== 'Enter')
        {
            const on = this.callbacks.getSteps()[this.focusStep];
            this.callbacks.onAnnounce?.(`Step ${this.focusStep + 1} of ${stepCount}, ${on ? 'on' : 'off'}`);
        }
    };

    private onFocus = (): void =>
    {
        this.focused = true;
        this.keyboardMode = this.canvas.matches (':focus-visible');
        this.redraw();
    };

    private onBlur = (): void =>
    {
        this.focused = false;
        this.keyboardMode = false;
        this.redraw();
    };

    redraw (): void
    {
        const ctx = this.ctx;
        ctx.setTransform (this.scale, 0, 0, this.scale, 0, 0);
        ctx.clearRect (0, 0, this.layoutWidth, this.layoutHeight);

        const steps = this.callbacks.getSteps();
        const cells = this.layout.cells;
        const compact = this.layoutWidth < 900;
        const radius = compact ? 5 : 4;

        for (let i = 0; i < stepCount; i++)
        {
            const r = cells[i];
            const groupB = Math.floor (i / 4) % 2 === 1;

            // LED
            const ledX = r.x + 4;
            const ledW = Math.max (2, r.w - 8);
            ctx.fillStyle = i === this.currentStep ? '#ffb340' : '#3a3835';
            this.roundRect (ctx, ledX, 0, ledW, this.layout.ledHeight, 2);
            ctx.fill();

            // Box
            if (steps[i])
            {
                ctx.fillStyle = '#81b64c';
                this.roundRect (ctx, r.x, r.y, r.w, r.h, radius);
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
                this.roundRect (ctx, r.x, r.y, r.w, r.h, radius);
                ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,0.25)';
                ctx.lineWidth = 1;
                this.roundRect (ctx, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, radius);
                ctx.stroke();
            }

            if (i === this.currentStep)
            {
                ctx.strokeStyle = 'rgba(255,255,255,0.35)';
                ctx.lineWidth = 2;
                this.roundRect (ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, radius);
                ctx.stroke();
            }

            if (this.focused && this.keyboardMode && i === this.focusStep)
            {
                ctx.save();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = compact ? 2.5 : 2;
                ctx.setLineDash ([4, 3]);
                this.roundRect (ctx, r.x - 1, r.y - 1, r.w + 2, r.h + 2, radius + 1);
                ctx.stroke();
                ctx.restore();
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
