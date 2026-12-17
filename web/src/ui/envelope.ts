import {
    evaluateEnvelope,
    normalizeEnvelope,
    numSteps as stepCount,
    velocityForLevel,
    shapeFlat,
    shapeRampUp,
    shapeRampDown,
    shapeAccentEveryBeat,
    type EnvelopePoint,
} from '../core/envelope';
import { patternCellBounds } from './pattern';

const designWidth = 1004;
const designHeight = 68;
const scaleFactor = 2;
const pointRadius = 4.5;

const panelColour = '#262421';
const outlineColour = '#45423e';
const lineColour = '#81b64c';
const barColour = '#ffb340';
const dimText = '#9e9b98';

export interface EnvelopeCallbacks
{
    getEnvelope (): EnvelopePoint[];
    setEnvelope (points: EnvelopePoint[], notify: boolean): void;
    getSteps (): boolean[];
    getCurrentStep (): number;
}

interface PlotArea
{
    x: number;
    y: number;
    w: number;
    h: number;
    bottom: number;
    right: number;
}

export class EnvelopeView
{
    private readonly canvas: HTMLCanvasElement;
    private readonly ctx: CanvasRenderingContext2D;
    private readonly callbacks: EnvelopeCallbacks;
    private readonly app: HTMLElement;
    private readonly menu: HTMLElement;

    private points: EnvelopePoint[] = [];
    private currentStep = -1;
    private lastMask = -1;
    private dragIndex = -1;
    private hoverIndex = -1;
    private dragOffsetX = 0;
    private dragOffsetY = 0;
    private dragStartY = 0;
    private dragStartLevel = 0;
    private menuOpen = false;

    constructor (
        canvas: HTMLCanvasElement,
        app: HTMLElement,
        menu: HTMLElement,
        callbacks: EnvelopeCallbacks
    )
    {
        this.canvas = canvas;
        this.app = app;
        this.menu = menu;
        this.callbacks = callbacks;
        const ctx = canvas.getContext ('2d');
        if (ctx === null)
            throw new Error ('2D canvas not supported');
        this.ctx = ctx;
        this.canvas.width = designWidth * scaleFactor;
        this.canvas.height = designHeight * scaleFactor;

        this.points = normalizeEnvelope (callbacks.getEnvelope());
        this.currentStep = callbacks.getCurrentStep();

        this.canvas.addEventListener ('pointerdown', this.onPointerDown);
        this.canvas.addEventListener ('pointermove', this.onPointerMove);
        this.canvas.addEventListener ('pointerup', this.onPointerUp);
        this.canvas.addEventListener ('pointercancel', this.onPointerUp);
        this.canvas.addEventListener ('pointerleave', this.onPointerLeave);
        this.canvas.addEventListener ('dblclick', this.onDoubleClick);
        this.canvas.addEventListener ('contextmenu', this.onContextMenu);

        document.addEventListener ('pointerdown', this.onDocumentPointerDown, true);
        document.addEventListener ('keydown', this.onDocumentKeyDown, true);

        this.redraw();
    }

    refresh (): void
    {
        if (this.dragIndex < 0)
        {
            this.points = normalizeEnvelope (this.callbacks.getEnvelope());
            this.hoverIndex = -1;
            this.redraw();
        }
    }

    update (step: number): void
    {
        const steps = this.callbacks.getSteps();
        let mask = 0;
        for (let i = 0; i < stepCount; i++)
            if (steps[i])
                mask |= 1 << i;

        if (step !== this.currentStep || mask !== this.lastMask)
        {
            this.currentStep = step;
            this.lastMask = mask;
            this.redraw();
        }
    }

    // Geometry mirrors VelocityEnvelopeComponent.cpp
    private plotArea (): PlotArea
    {
        const first = patternCellBounds (0);
        const last = patternCellBounds (stepCount - 1);
        const x = first.x;
        const y = 8;
        const w = last.x + last.w - first.x;
        const h = designHeight - 16;
        return { x, y, w, h, bottom: y + h, right: x + w };
    }

    private xToPixel (x: number): number
    {
        const u = Math.max (0, Math.min (1, x)) * stepCount - 0.5;
        if (u <= 0)
        {
            const r = patternCellBounds (0);
            return r.cx + u * r.w;
        }
        if (u >= stepCount - 1)
        {
            const r = patternCellBounds (stepCount - 1);
            return r.cx + (u - (stepCount - 1)) * r.w;
        }
        const i = Math.floor (u);
        const a = patternCellBounds (i).cx;
        const b = patternCellBounds (i + 1).cx;
        return a + (b - a) * (u - i);
    }

    private pixelToX (px: number): number
    {
        const first = patternCellBounds (0);
        const last = patternCellBounds (stepCount - 1);

        let u: number;
        if (px <= first.cx)
            u = (px - first.cx) / first.w;
        else if (px >= last.cx)
            u = (stepCount - 1) + (px - last.cx) / last.w;
        else
        {
            let i = 0;
            while (i < stepCount - 2 && px > patternCellBounds (i + 1).cx)
                i++;
            const a = patternCellBounds (i).cx;
            const b = patternCellBounds (i + 1).cx;
            u = i + (px - a) / (b - a);
        }
        return Math.max (0, Math.min (1, (u + 0.5) / stepCount));
    }

    private yToPixel (y: number): number
    {
        const area = this.plotArea();
        return area.bottom - y * area.h;
    }

    private pixelToY (py: number): number
    {
        const area = this.plotArea();
        return Math.max (0, Math.min (1, (area.bottom - py) / area.h));
    }

    private pointPosition (index: number): { x: number; y: number }
    {
        const p = this.points[index];
        return { x: this.xToPixel (p.x), y: this.yToPixel (p.y) };
    }

    private pointAt (x: number, y: number): number
    {
        let best = -1;
        let bestDistance = pointRadius + 4.0;
        for (let i = 0; i < this.points.length; i++)
        {
            const pos = this.pointPosition (i);
            const d = Math.hypot (pos.x - x, pos.y - y);
            if (d <= bestDistance)
            {
                best = i;
                bestDistance = d;
            }
        }
        return best;
    }

    private clientToDesign (clientX: number, clientY: number): { x: number; y: number }
    {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: ((clientX - rect.left) / Math.max (1, rect.width)) * designWidth,
            y: ((clientY - rect.top) / Math.max (1, rect.height)) * designHeight,
        };
    }

    private commit (notify: boolean): void
    {
        this.callbacks.setEnvelope (this.points.map (p => ({ ...p })), notify);
        this.redraw();
    }

    private onPointerDown = (event: PointerEvent): void =>
    {
        if (event.button === 2)
            return; // handled by contextmenu
        if (event.button !== 0)
            return;
        event.preventDefault();
        this.hideMenu();
        const pos = this.clientToDesign (event.clientX, event.clientY);

        let index = this.pointAt (pos.x, pos.y);
        if (index < 0)
        {
            const p: EnvelopePoint = {
                x: this.pixelToX (pos.x),
                y: this.pixelToY (pos.y),
            };
            let insertAt = this.points.length;
            for (let i = 0; i < this.points.length; i++)
            {
                if (p.x < this.points[i].x)
                {
                    insertAt = i;
                    break;
                }
            }
            this.points.splice (insertAt, 0, p);
            index = insertAt;
        }

        this.dragIndex = index;
        const pointPos = this.pointPosition (index);
        this.dragOffsetX = pointPos.x - pos.x;
        this.dragOffsetY = pointPos.y - pos.y;
        this.dragStartY = pos.y;
        this.dragStartLevel = this.points[index].y;
        this.canvas.setPointerCapture (event.pointerId);
        this.commit (false);
    };

    private onPointerMove = (event: PointerEvent): void =>
    {
        const pos = this.clientToDesign (event.clientX, event.clientY);
        if (this.dragIndex >= 0 && this.dragIndex < this.points.length)
        {
            const p = this.points[this.dragIndex];
            const movableX = pos.x + this.dragOffsetX;
            const minX = this.dragIndex > 0 ? this.points[this.dragIndex - 1].x : 0;
            const maxX = this.dragIndex < this.points.length - 1 ? this.points[this.dragIndex + 1].x : 1;
            p.x = Math.max (minX, Math.min (maxX, this.pixelToX (movableX)));

            if (event.shiftKey)
            {
                const area = this.plotArea();
                p.y = Math.max (0, Math.min (1, this.dragStartLevel - ((pos.y - this.dragStartY) / area.h) * 0.15));
            }
            else
            {
                p.y = this.pixelToY (pos.y + this.dragOffsetY);
                this.dragStartY = pos.y;
                this.dragStartLevel = p.y;
            }
            this.commit (false);
        }
        else
        {
            const index = this.pointAt (pos.x, pos.y);
            if (index !== this.hoverIndex)
            {
                this.hoverIndex = index;
                this.canvas.style.cursor = index >= 0 ? 'grab' : 'default';
                this.redraw();
            }
        }
    };

    private onPointerUp = (event: PointerEvent): void =>
    {
        if (this.dragIndex >= 0)
        {
            this.dragIndex = -1;
            const pos = this.clientToDesign (event.clientX, event.clientY);
            this.hoverIndex = this.pointAt (pos.x, pos.y);
            this.commit (true);
        }
    };

    private onPointerLeave = (): void =>
    {
        if (this.hoverIndex >= 0 && this.dragIndex < 0)
        {
            this.hoverIndex = -1;
            this.redraw();
        }
    };

    private onDoubleClick = (event: MouseEvent): void =>
    {
        const pos = this.clientToDesign (event.clientX, event.clientY);
        const index = this.pointAt (pos.x, pos.y);
        if (index >= 0 && this.points.length > 1)
        {
            this.points.splice (index, 1);
            this.dragIndex = -1;
            this.hoverIndex = -1;
            this.commit (true);
        }
    };

    private onContextMenu = (event: MouseEvent): void =>
    {
        event.preventDefault();
        this.showShapesMenu (event.clientX, event.clientY);
    };

    private onDocumentPointerDown = (event: PointerEvent): void =>
    {
        if (this.menuOpen && !this.menu.contains (event.target as Node))
            this.hideMenu();
    };

    private onDocumentKeyDown = (event: KeyboardEvent): void =>
    {
        if (event.key === 'Escape')
            this.hideMenu();
    };

    private showShapesMenu (clientX: number, clientY: number): void
    {
        const appRect = this.app.getBoundingClientRect();
        const scale = appRect.width / 1036 || 1;
        let x = (clientX - appRect.left) / scale;
        let y = (clientY - appRect.top) / scale;

        this.menu.innerHTML = '';
        const header = document.createElement ('div');
        header.className = 'menu-header';
        header.textContent = 'Velocity shapes';
        this.menu.appendChild (header);

        const entries: Array<[string, () => EnvelopePoint[]]> = [
            ['Flat (100)', shapeFlat],
            ['Ramp up', shapeRampUp],
            ['Ramp down', shapeRampDown],
            ['Accent every beat', shapeAccentEveryBeat],
        ];

        for (const [label, shapeFn] of entries)
        {
            const item = document.createElement ('div');
            item.className = 'menu-item';
            item.textContent = label;
            item.addEventListener ('click', () =>
            {
                this.points = shapeFn();
                this.hideMenu();
                this.hoverIndex = -1;
                this.commit (true);
            });
            this.menu.appendChild (item);
        }

        this.menu.classList.remove ('hidden');
        const menuWidth = 200;
        const menuHeight = 150;
        x = Math.max (4, Math.min (1036 - menuWidth - 4, x));
        y = Math.max (4, Math.min (796 - menuHeight - 4, y));
        this.menu.style.left = `${x}px`;
        this.menu.style.top = `${y}px`;
        this.menuOpen = true;
    }

    private hideMenu (): void
    {
        if (!this.menuOpen)
            return;
        this.menuOpen = false;
        this.menu.classList.add ('hidden');
    }

    redraw (): void
    {
        const ctx = this.ctx;
        ctx.setTransform (scaleFactor, 0, 0, scaleFactor, 0, 0);
        ctx.clearRect (0, 0, designWidth, designHeight);

        // Panel
        ctx.fillStyle = panelColour;
        roundRect (ctx, 0, 0, designWidth, designHeight, 6);
        ctx.fill();
        ctx.strokeStyle = outlineColour;
        ctx.lineWidth = 1;
        roundRect (ctx, 0.5, 0.5, designWidth - 1, designHeight - 1, 6);
        ctx.stroke();

        const area = this.plotArea();

        // Title "VELOCITY" rotated in the left margin
        ctx.save();
        const marginCentre = area.x * 0.5;
        ctx.translate (marginCentre, designHeight / 2);
        ctx.rotate (-Math.PI / 2);
        ctx.fillStyle = dimText;
        ctx.font = '700 10.5px system-ui, -apple-system, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText ('VELOCITY', 0, 0);
        ctx.restore();

        // Guide lines
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1;
        for (const level of [0.25, 0.5, 0.75])
        {
            const y = Math.round (this.yToPixel (level)) + 0.5;
            ctx.beginPath();
            ctx.moveTo (area.x, y);
            ctx.lineTo (area.right, y);
            ctx.stroke();
        }

        // Bars for each step
        const steps = this.callbacks.getSteps();
        for (let i = 0; i < stepCount; i++)
        {
            const cell = patternCellBounds (i);
            if (i === this.currentStep)
            {
                ctx.fillStyle = 'rgba(255,255,255,0.06)';
                ctx.fillRect (cell.x, area.y, cell.w, area.h);
            }

            const level = evaluateEnvelope (this.points, (i + 0.5) / stepCount);
            const top = this.yToPixel (level);
            const barWidth = Math.max (3, cell.w * 0.22);
            const barX = cell.cx - barWidth / 2;
            const alpha = steps[i] ? (i === this.currentStep ? 0.9 : 0.45) : 0.15;
            ctx.fillStyle = hexToRgba (barColour, alpha);
            ctx.fillRect (barX, top, barWidth, area.bottom - top);
        }

        // Envelope line, fill and points
        if (this.points.length > 0)
        {
            const linePts: Array<{ x: number; y: number }> = [];
            linePts.push ({ x: area.x, y: this.yToPixel (this.points[0].y) });
            for (let i = 0; i < this.points.length; i++)
                linePts.push (this.pointPosition (i));
            linePts.push ({ x: area.right, y: this.yToPixel (this.points[this.points.length - 1].y) });

            ctx.beginPath();
            ctx.moveTo (linePts[0].x, linePts[0].y);
            for (let i = 1; i < linePts.length; i++)
                ctx.lineTo (linePts[i].x, linePts[i].y);
            ctx.lineTo (area.right, area.bottom);
            ctx.lineTo (area.x, area.bottom);
            ctx.closePath();
            ctx.fillStyle = hexToRgba (lineColour, 0.12);
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo (linePts[0].x, linePts[0].y);
            for (let i = 1; i < linePts.length; i++)
                ctx.lineTo (linePts[i].x, linePts[i].y);
            ctx.strokeStyle = lineColour;
            ctx.lineWidth = 2;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.stroke();

            for (let i = 0; i < this.points.length; i++)
            {
                const c = this.pointPosition (i);
                const hot = i === this.dragIndex || (this.dragIndex < 0 && i === this.hoverIndex);
                ctx.beginPath();
                ctx.arc (c.x, c.y, pointRadius, 0, Math.PI * 2);
                ctx.fillStyle = hot ? '#ffffff' : panelColour;
                ctx.fill();
                ctx.strokeStyle = lineColour;
                ctx.lineWidth = 1.8;
                ctx.stroke();
            }

            const active = this.dragIndex >= 0 ? this.dragIndex : this.hoverIndex;
            if (active >= 0 && active < this.points.length)
            {
                const c = this.pointPosition (active);
                const text = String (velocityForLevel (this.points[active].y));
                const above = c.y - area.y > 20;
                let labelY = c.y + (above ? -15 : 15);
                labelY = Math.max (2 + 8, Math.min (designHeight - 2 - 8, labelY));
                const labelX = Math.max (2 + 16, Math.min (designWidth - 2 - 16, c.x));

                ctx.fillStyle = 'rgba(0,0,0,0.7)';
                roundRect (ctx, labelX - 16, labelY - 8, 32, 16, 3);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText (text, labelX, labelY);
            }
        }
    }
}

function roundRect (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void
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

function hexToRgba (hex: string, alpha: number): string
{
    const value = hex.replace ('#', '');
    const r = parseInt (value.slice (0, 2), 16);
    const g = parseInt (value.slice (2, 4), 16);
    const b = parseInt (value.slice (4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
}
