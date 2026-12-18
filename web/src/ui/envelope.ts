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
import { computePatternLayout, type CellRect } from './pattern';

const designWidth = 1004;
const designHeight = 68;

const panelColour = '#262421';
const outlineColour = '#45423e';
const lineColour = '#81b64c';
const barColour = '#ffb340';
const dimText = '#9e9b98';

function clamp01 (value: number): number
{
    return Math.max (0, Math.min (1, value));
}

function backingScale (): number
{
    return Math.min (3, Math.max (2, window.devicePixelRatio || 1));
}

export interface EnvelopeCallbacks
{
    getEnvelope (): EnvelopePoint[];
    setEnvelope (points: EnvelopePoint[], notify: boolean): void;
    getSteps (): boolean[];
    getCurrentStep (): number;
    getPatternHeight? (): number;
    onAnnounce? (message: string): void;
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
    private readonly trigger: HTMLElement;

    private points: EnvelopePoint[] = [];
    private currentStep = -1;
    private lastMask = -1;
    private dragIndex = -1;
    private hoverIndex = -1;
    private focusIndex = 0;
    private focused = false;
    private keyboardMode = false;
    private dragOffsetX = 0;
    private dragOffsetY = 0;
    private dragStartY = 0;
    private dragStartLevel = 0;
    private menuOpen = false;
    private menuItems: HTMLButtonElement[] = [];
    private menuReturnFocus: HTMLElement | null = null;
    private lastTapTime = 0;
    private lastTapIndex = -1;
    private lastTapWasExisting = false;

    private layoutWidth = designWidth;
    private layoutHeight = designHeight;
    private patternHeight = 44;
    private scale = 2;
    private compact = false;
    private cells: CellRect[] = computePatternLayout (designWidth, designHeight).cells;
    private initialized = false;

    constructor (
        canvas: HTMLCanvasElement,
        app: HTMLElement,
        menu: HTMLElement,
        trigger: HTMLElement,
        callbacks: EnvelopeCallbacks
    )
    {
        this.canvas = canvas;
        this.app = app;
        this.menu = menu;
        this.trigger = trigger;
        this.callbacks = callbacks;
        const ctx = canvas.getContext ('2d');
        if (ctx === null)
            throw new Error ('2D canvas not supported');
        this.ctx = ctx;

        this.points = normalizeEnvelope (callbacks.getEnvelope());
        this.currentStep = callbacks.getCurrentStep();
        this.updateLayout();

        this.canvas.addEventListener ('pointerdown', this.onPointerDown);
        this.canvas.addEventListener ('pointermove', this.onPointerMove);
        this.canvas.addEventListener ('pointerup', this.onPointerUp);
        this.canvas.addEventListener ('pointercancel', this.onPointerUp);
        this.canvas.addEventListener ('pointerleave', this.onPointerLeave);
        this.canvas.addEventListener ('dblclick', this.onDoubleClick);
        this.canvas.addEventListener ('contextmenu', this.onContextMenu);
        this.canvas.addEventListener ('keydown', this.onCanvasKeyDown);
        this.canvas.addEventListener ('focus', this.onFocus);
        this.canvas.addEventListener ('blur', this.onBlur);

        this.trigger.addEventListener ('click', this.onTriggerClick);
        this.trigger.addEventListener ('keydown', this.onTriggerKeyDown);
        this.menu.addEventListener ('keydown', this.onMenuKeyDown);

        document.addEventListener ('pointerdown', this.onDocumentPointerDown, true);
        document.addEventListener ('keydown', this.onDocumentKeyDown, true);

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

    private updateLayout (): boolean
    {
        const cssWidth = Math.round (this.canvas.clientWidth) || designWidth;
        const cssHeight = Math.round (this.canvas.clientHeight) || designHeight;
        const scale = backingScale();
        const coarsePointer = typeof window.matchMedia === 'function'
            && window.matchMedia ('(hover: none) and (pointer: coarse)').matches;
        const fallbackPatternHeight = cssWidth < 900 ? 56 : 44;
        const patternHeight = Math.round (this.callbacks.getPatternHeight?.() ?? fallbackPatternHeight) || fallbackPatternHeight;
        const changed = !this.initialized
            || cssWidth !== this.layoutWidth
            || cssHeight !== this.layoutHeight
            || patternHeight !== this.patternHeight
            || scale !== this.scale;
        if (!changed)
            return false;

        this.initialized = true;
        this.layoutWidth = cssWidth;
        this.layoutHeight = cssHeight;
        this.patternHeight = patternHeight;
        this.scale = scale;
        this.compact = cssWidth < 900 || cssHeight > 100 || coarsePointer;
        this.cells = computePatternLayout (cssWidth, patternHeight).cells;
        const pw = Math.max (1, Math.round (cssWidth * scale));
        const ph = Math.max (1, Math.round (cssHeight * scale));
        if (this.canvas.width !== pw)
            this.canvas.width = pw;
        if (this.canvas.height !== ph)
            this.canvas.height = ph;
        return true;
    }

    refresh (): void
    {
        if (this.dragIndex < 0)
        {
            this.points = normalizeEnvelope (this.callbacks.getEnvelope());
            if (this.focusIndex >= this.points.length)
                this.focusIndex = Math.max (0, this.points.length - 1);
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

    private get pointRadius (): number
    {
        return this.compact ? 6.5 : 4.5;
    }

    private get hitRadius (): number
    {
        return this.compact ? 20 : this.pointRadius + 4;
    }

    // Geometry mirrors VelocityEnvelopeComponent.cpp at desktop size and
    // stretches the plot vertically in the compact/mobile layout.
    private plotArea (): PlotArea
    {
        const first = this.cells[0];
        const last = this.cells[stepCount - 1];
        const x = first.x;
        const w = last.x + last.w - first.x;
        if (this.compact)
        {
            const y = 24;
            const h = Math.max (20, this.layoutHeight - y - 10);
            return { x, y, w, h, bottom: y + h, right: x + w };
        }
        const y = 8;
        const h = this.layoutHeight - 16;
        return { x, y, w, h, bottom: y + h, right: x + w };
    }

    private xToPixel (x: number): number
    {
        const u = Math.max (0, Math.min (1, x)) * stepCount - 0.5;
        if (u <= 0)
        {
            const r = this.cells[0];
            return r.cx + u * r.w;
        }
        if (u >= stepCount - 1)
        {
            const r = this.cells[stepCount - 1];
            return r.cx + (u - (stepCount - 1)) * r.w;
        }
        const i = Math.floor (u);
        const a = this.cells[i].cx;
        const b = this.cells[i + 1].cx;
        return a + (b - a) * (u - i);
    }

    private pixelToX (px: number): number
    {
        const first = this.cells[0];
        const last = this.cells[stepCount - 1];

        let u: number;
        if (px <= first.cx)
            u = (px - first.cx) / first.w;
        else if (px >= last.cx)
            u = (stepCount - 1) + (px - last.cx) / last.w;
        else
        {
            let i = 0;
            while (i < stepCount - 2 && px > this.cells[i + 1].cx)
                i++;
            const a = this.cells[i].cx;
            const b = this.cells[i + 1].cx;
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
        let bestDistance = this.hitRadius;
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

    private clientToLogical (clientX: number, clientY: number): { x: number; y: number }
    {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: ((clientX - rect.left) / Math.max (1, rect.width)) * this.layoutWidth,
            y: ((clientY - rect.top) / Math.max (1, rect.height)) * this.layoutHeight,
        };
    }

    private commit (notify: boolean): void
    {
        this.callbacks.setEnvelope (this.points.map (p => ({ ...p })), notify);
        this.redraw();
    }

    private announcePoint (prefix = ''): void
    {
        if (this.points.length === 0)
            return;
        const i = Math.max (0, Math.min (this.points.length - 1, this.focusIndex));
        const p = this.points[i];
        const velocity = velocityForLevel (p.y);
        const position = Math.round (p.x * 100);
        const base = `Point ${i + 1} of ${this.points.length}, position ${position}%, velocity ${velocity}`;
        this.callbacks.onAnnounce?.(prefix.length > 0 ? `${prefix}: ${base}` : base);
    }

    private onPointerDown = (event: PointerEvent): void =>
    {
        if (event.button === 2)
            return; // handled by contextmenu
        if (event.pointerType === 'mouse' && event.button !== 0)
            return;
        event.preventDefault();
        this.hideMenu (false);
        this.canvas.focus ({ preventScroll: true });
        this.keyboardMode = false;
        const pos = this.clientToLogical (event.clientX, event.clientY);

        let index = this.pointAt (pos.x, pos.y);

        if (event.pointerType !== 'mouse' && index >= 0)
        {
            const now = performance.now();
            if (this.lastTapWasExisting && this.lastTapIndex === index
                && now - this.lastTapTime < 350 && this.points.length > 1)
            {
                this.points.splice (index, 1);
                this.dragIndex = -1;
                this.hoverIndex = -1;
                this.focusIndex = Math.min (index, this.points.length - 1);
                this.lastTapIndex = -1;
                this.lastTapWasExisting = false;
                this.commit (true);
                this.callbacks.onAnnounce?.('Point removed');
                return;
            }
            this.lastTapTime = now;
            this.lastTapIndex = index;
            this.lastTapWasExisting = true;
        }
        else if (event.pointerType !== 'mouse')
        {
            this.lastTapTime = performance.now();
            this.lastTapIndex = -1;
            this.lastTapWasExisting = false;
        }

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
            if (event.pointerType !== 'mouse')
            {
                this.lastTapIndex = -1;
                this.lastTapWasExisting = false;
            }
        }

        this.focusIndex = index;
        this.dragIndex = index;
        const pointPos = this.pointPosition (index);
        this.dragOffsetX = pointPos.x - pos.x;
        this.dragOffsetY = pointPos.y - pos.y;
        this.dragStartY = pos.y;
        this.dragStartLevel = this.points[index].y;
        try
        {
            this.canvas.setPointerCapture (event.pointerId);
        }
        catch
        {
            // Pointer capture is best-effort.
        }
        this.commit (false);
    };

    private onPointerMove = (event: PointerEvent): void =>
    {
        const pos = this.clientToLogical (event.clientX, event.clientY);
        if (this.dragIndex >= 0 && this.dragIndex < this.points.length)
        {
            if (event.cancelable)
                event.preventDefault();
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
            this.focusIndex = this.dragIndex;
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
            this.focusIndex = this.dragIndex;
            this.dragIndex = -1;
            const pos = this.clientToLogical (event.clientX, event.clientY);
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
        const pos = this.clientToLogical (event.clientX, event.clientY);
        const index = this.pointAt (pos.x, pos.y);
        if (index >= 0 && this.points.length > 1)
        {
            this.points.splice (index, 1);
            this.dragIndex = -1;
            this.hoverIndex = -1;
            this.focusIndex = Math.min (index, this.points.length - 1);
            this.commit (true);
            this.callbacks.onAnnounce?.('Point removed');
        }
    };

    private onContextMenu = (event: MouseEvent): void =>
    {
        event.preventDefault();
        // Only an actual right-click opens the menu; keyboard-generated
        // contextmenu events (e.g. Shift+F10) are ignored.
        if (event.button !== 2)
            return;
        this.openMenuAtPoint (event.clientX, event.clientY, this.canvas);
    };

    //==========================================================================
    // Keyboard interaction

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

    private onCanvasKeyDown = (event: KeyboardEvent): void =>
    {
        if (event.altKey || event.ctrlKey || event.metaKey)
            return;
        if (this.menuOpen)
            return;
        if (this.points.length === 0)
            return;

        if (event.key === 'ContextMenu')
        {
            event.preventDefault();
            event.stopPropagation();
            this.openMenuAnchoredToTrigger (this.canvas);
            return;
        }

        let handled = true;
        switch (event.key)
        {
            case 'ArrowLeft':
                if (event.shiftKey)
                    this.moveFocusedPoint (-1 / 64);
                else
                    this.selectPoint (-1);
                break;
            case 'ArrowRight':
                if (event.shiftKey)
                    this.moveFocusedPoint (1 / 64);
                else
                    this.selectPoint (1);
                break;
            case 'ArrowUp':
                this.adjustFocusedLevel ((event.shiftKey ? 10 : 1) / 126);
                break;
            case 'ArrowDown':
                this.adjustFocusedLevel (-(event.shiftKey ? 10 : 1) / 126);
                break;
            case 'Home':
                this.focusIndex = 0;
                this.announcePoint ('Selected');
                break;
            case 'End':
                this.focusIndex = this.points.length - 1;
                this.announcePoint ('Selected');
                break;
            case ' ':
            case 'Enter':
                this.addPoint();
                break;
            case 'Delete':
            case 'Backspace':
                this.deleteFocusedPoint();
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
        this.hoverIndex = -1;
        this.redraw();
    };

    private selectPoint (delta: number): void
    {
        const next = Math.max (0, Math.min (this.points.length - 1, this.focusIndex + delta));
        if (next !== this.focusIndex)
        {
            this.focusIndex = next;
            this.announcePoint ('Selected');
        }
        else
        {
            this.announcePoint ('Selected');
        }
    }

    private adjustFocusedLevel (delta: number): void
    {
        const p = this.points[this.focusIndex];
        if (p === undefined)
            return;
        p.y = clamp01 (p.y + delta);
        this.commit (true);
        this.announcePoint ('Adjusted');
    }

    private moveFocusedPoint (delta: number): void
    {
        const p = this.points[this.focusIndex];
        if (p === undefined)
            return;
        const minX = this.focusIndex > 0 ? this.points[this.focusIndex - 1].x : 0;
        const maxX = this.focusIndex < this.points.length - 1 ? this.points[this.focusIndex + 1].x : 1;
        p.x = clamp01 (Math.max (minX, Math.min (maxX, p.x + delta)));
        this.commit (true);
        this.announcePoint ('Moved');
    }

    private addPoint (): void
    {
        let bestGap = -1;
        let bestX = 0.5;
        let insertAt = this.points.length;
        let prev = 0;
        for (let i = 0; i < this.points.length; i++)
        {
            const gap = this.points[i].x - prev;
            if (gap > bestGap)
            {
                bestGap = gap;
                bestX = (prev + this.points[i].x) / 2;
                insertAt = i;
            }
            prev = this.points[i].x;
        }
        const lastGap = 1 - prev;
        if (lastGap > bestGap)
        {
            bestGap = lastGap;
            bestX = (prev + 1) / 2;
            insertAt = this.points.length;
        }
        const y = evaluateEnvelope (this.points, bestX);
        this.points.splice (insertAt, 0, { x: bestX, y });
        this.focusIndex = insertAt;
        this.commit (true);
        this.callbacks.onAnnounce?.(
            `Point added at ${Math.round (bestX * 100)}%, velocity ${velocityForLevel (y)}`);
    }

    private deleteFocusedPoint (): void
    {
        if (this.points.length <= 1)
        {
            this.callbacks.onAnnounce?.('At least one envelope point is required');
            return;
        }
        const i = Math.max (0, Math.min (this.points.length - 1, this.focusIndex));
        this.points.splice (i, 1);
        this.focusIndex = Math.min (i, this.points.length - 1);
        this.commit (true);
        this.callbacks.onAnnounce?.('Point removed');
    }

    //==========================================================================
    // Shapes menu (right-click, visible Shapes button and keyboard)

    private buildMenu (): void
    {
        this.menu.innerHTML = '';
        this.menuItems = [];

        const header = document.createElement ('div');
        header.className = 'menu-header';
        header.textContent = 'Velocity shapes';
        header.setAttribute ('role', 'presentation');
        this.menu.appendChild (header);

        const entries: Array<[string, () => EnvelopePoint[]]> = [
            ['Flat (100)', shapeFlat],
            ['Ramp up', shapeRampUp],
            ['Ramp down', shapeRampDown],
            ['Accent every beat', shapeAccentEveryBeat],
        ];

        for (const [label, shapeFn] of entries)
        {
            const item = document.createElement ('button');
            item.type = 'button';
            item.className = 'menu-item';
            item.setAttribute ('role', 'menuitem');
            item.textContent = label;
            item.addEventListener ('click', () =>
            {
                this.points = shapeFn();
                this.focusIndex = 0;
                this.hoverIndex = -1;
                this.dragIndex = -1;
                this.hideMenu (true);
                this.commit (true);
                this.callbacks.onAnnounce?.(`Velocity shape: ${label}`);
            });
            this.menu.appendChild (item);
            this.menuItems.push (item);
        }
    }

    private openMenuAtPoint (clientX: number, clientY: number, returnFocus: HTMLElement): void
    {
        this.menuReturnFocus = returnFocus;
        this.buildMenu();
        this.showMenu();
        this.positionMenu (clientX, clientY, null);
        this.focusFirstMenuItem();
    }

    private openMenuAnchoredToTrigger (returnFocus: HTMLElement = this.trigger): void
    {
        this.menuReturnFocus = returnFocus;
        this.buildMenu();
        this.showMenu();
        this.positionMenu (0, 0, this.trigger.getBoundingClientRect());
        this.focusFirstMenuItem();
    }

    private showMenu (): void
    {
        this.menu.classList.remove ('hidden');
        this.menu.style.left = '0px';
        this.menu.style.top = '0px';
        this.menuOpen = true;
        this.trigger.setAttribute ('aria-expanded', 'true');
    }

    private focusFirstMenuItem (): void
    {
        if (this.menuItems.length > 0)
            this.menuItems[0].focus ({ preventScroll: true });
    }

    private positionMenu (clientX: number, clientY: number, anchorRect: DOMRect | null): void
    {
        const appRect = this.app.getBoundingClientRect();
        const layoutWidth = this.app.offsetWidth || 1036;
        const layoutHeight = this.app.offsetHeight || 820;
        const scale = appRect.width / layoutWidth || 1;
        const menuWidth = this.menu.offsetWidth || 200;
        const menuHeight = this.menu.offsetHeight || 160;
        const menuWidthViewport = menuWidth * scale;
        const menuHeightViewport = menuHeight * scale;

        let vx: number;
        let vy: number;
        if (anchorRect !== null)
        {
            vx = anchorRect.left;
            const belowY = anchorRect.bottom + 4;
            const aboveY = anchorRect.top - menuHeightViewport - 4;
            vy = (belowY + menuHeightViewport <= window.innerHeight - 4 || aboveY < 4)
                ? belowY
                : aboveY;
        }
        else
        {
            vx = clientX;
            vy = clientY;
            if (vy + menuHeightViewport > window.innerHeight - 4)
                vy = Math.max (4, vy - menuHeightViewport);
        }

        let localX = (vx - appRect.left) / scale;
        let localY = (vy - appRect.top) / scale;

        // Keep the menu inside both the app surface and the visible viewport.
        const minX = Math.max (0, (4 - appRect.left) / scale);
        const maxX = Math.min (
            layoutWidth - menuWidth,
            (window.innerWidth - 4 - appRect.left) / scale - menuWidth
        );
        const minY = Math.max (0, (4 - appRect.top) / scale);
        const maxY = Math.min (
            layoutHeight - menuHeight,
            (window.innerHeight - 4 - appRect.top) / scale - menuHeight
        );
        localX = Math.max (minX, Math.min (Math.max (minX, maxX), localX));
        localY = Math.max (minY, Math.min (Math.max (minY, maxY), localY));

        this.menu.style.left = `${Math.round (localX)}px`;
        this.menu.style.top = `${Math.round (localY)}px`;
    }

    private hideMenu (restoreFocus: boolean): void
    {
        if (!this.menuOpen)
            return;
        this.menuOpen = false;
        this.menu.classList.add ('hidden');
        this.trigger.setAttribute ('aria-expanded', 'false');
        if (restoreFocus && this.menuReturnFocus !== null)
            this.menuReturnFocus.focus ({ preventScroll: true });
    }

    private onTriggerClick = (): void =>
    {
        if (this.menuOpen)
            this.hideMenu (false);
        else
            this.openMenuAnchoredToTrigger (this.trigger);
    };

    private onTriggerKeyDown = (event: KeyboardEvent): void =>
    {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
        {
            event.preventDefault();
            event.stopPropagation();
            this.openMenuAnchoredToTrigger (this.trigger);
        }
        else if (event.key === 'Escape' && this.menuOpen)
        {
            event.preventDefault();
            this.hideMenu (false);
        }
    };

    private onMenuKeyDown = (event: KeyboardEvent): void =>
    {
        if (this.menuItems.length === 0)
            return;
        const current = document.activeElement as HTMLElement | null;
        const index = current !== null ? this.menuItems.indexOf (current as HTMLButtonElement) : -1;
        let next = index;
        switch (event.key)
        {
            case 'ArrowDown':
                next = index < 0 ? 0 : (index + 1) % this.menuItems.length;
                break;
            case 'ArrowUp':
                next = index < 0 ? this.menuItems.length - 1
                    : (index - 1 + this.menuItems.length) % this.menuItems.length;
                break;
            case 'Home':
                next = 0;
                break;
            case 'End':
                next = this.menuItems.length - 1;
                break;
            case 'Tab':
                event.preventDefault();
                event.stopPropagation();
                this.hideMenu (true);
                return;
            default:
                return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.menuItems[next].focus();
    };

    private onDocumentPointerDown = (event: PointerEvent): void =>
    {
        if (!this.menuOpen)
            return;
        const target = event.target as Node | null;
        if (target === null)
            return;
        if (!this.menu.contains (target) && !this.trigger.contains (target))
            this.hideMenu (false);
    };

    private onDocumentKeyDown = (event: KeyboardEvent): void =>
    {
        if (this.menuOpen && event.key === 'Escape')
        {
            event.preventDefault();
            event.stopPropagation();
            this.hideMenu (true);
        }
    };

    redraw (): void
    {
        const ctx = this.ctx;
        ctx.setTransform (this.scale, 0, 0, this.scale, 0, 0);
        ctx.clearRect (0, 0, this.layoutWidth, this.layoutHeight);

        // Panel
        ctx.fillStyle = panelColour;
        roundRect (ctx, 0, 0, this.layoutWidth, this.layoutHeight, 6);
        ctx.fill();
        ctx.strokeStyle = outlineColour;
        ctx.lineWidth = 1;
        roundRect (ctx, 0.5, 0.5, this.layoutWidth - 1, this.layoutHeight - 1, 6);
        ctx.stroke();

        const area = this.plotArea();

        if (this.compact)
        {
            ctx.save();
            ctx.fillStyle = dimText;
            ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText ('VELOCITY', area.x + 8, 12);
            ctx.restore();
        }
        else
        {
            // Title "VELOCITY" rotated in the left margin
            ctx.save();
            const marginCentre = area.x * 0.5;
            ctx.translate (marginCentre, this.layoutHeight / 2);
            ctx.rotate (-Math.PI / 2);
            ctx.fillStyle = dimText;
            ctx.font = '700 10.5px system-ui, -apple-system, "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText ('VELOCITY', 0, 0);
            ctx.restore();
        }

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
            const cell = this.cells[i];
            if (i === this.currentStep)
            {
                ctx.fillStyle = 'rgba(255,255,255,0.06)';
                ctx.fillRect (cell.x, area.y, cell.w, area.h);
            }

            const level = evaluateEnvelope (this.points, (i + 0.5) / stepCount);
            const top = this.yToPixel (level);
            const barWidth = this.compact ? Math.max (4, cell.w * 0.32) : Math.max (3, cell.w * 0.22);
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
            ctx.lineWidth = this.compact ? 2.5 : 2;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.stroke();

            const kbActive = this.focused && this.keyboardMode
                && this.focusIndex >= 0 && this.focusIndex < this.points.length;
            const active = this.dragIndex >= 0
                ? this.dragIndex
                : kbActive
                    ? this.focusIndex
                    : this.hoverIndex;
            const radius = this.pointRadius;

            for (let i = 0; i < this.points.length; i++)
            {
                const c = this.pointPosition (i);
                const hot = i === this.dragIndex || (this.dragIndex < 0 && i === active);
                ctx.beginPath();
                ctx.arc (c.x, c.y, radius, 0, Math.PI * 2);
                ctx.fillStyle = hot ? '#ffffff' : panelColour;
                ctx.fill();
                ctx.strokeStyle = lineColour;
                ctx.lineWidth = this.compact ? 2 : 1.8;
                ctx.stroke();

                if (kbActive && i === this.focusIndex)
                {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc (c.x, c.y, radius + (this.compact ? 5 : 4), 0, Math.PI * 2);
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash ([3, 2]);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            if (active >= 0 && active < this.points.length)
            {
                const c = this.pointPosition (active);
                const text = String (velocityForLevel (this.points[active].y));
                const above = c.y - area.y > 20;
                let labelY = c.y + (above ? -15 : 15);
                labelY = Math.max (2 + 8, Math.min (this.layoutHeight - 2 - 8, labelY));
                const labelHalfW = this.compact ? 18 : 16;
                const labelHalfH = this.compact ? 9 : 8;
                const labelX = Math.max (2 + labelHalfW, Math.min (this.layoutWidth - 2 - labelHalfW, c.x));

                ctx.fillStyle = 'rgba(0,0,0,0.7)';
                roundRect (ctx, labelX - labelHalfW, labelY - labelHalfH, labelHalfW * 2, labelHalfH * 2, 3);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = this.compact
                    ? '700 13px system-ui, -apple-system, "Segoe UI", sans-serif'
                    : '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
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
