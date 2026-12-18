import type { Board } from '../core/chess';

interface SquareRefs
{
    el: HTMLDivElement;
    piece: HTMLImageElement;
    note: HTMLSpanElement;
}

export class BoardView
{
    private readonly root: HTMLElement;
    private readonly squares: SquareRefs[] = [];
    private showNotes = false;
    private noteNames: string[] = new Array (64).fill ('');

    constructor (root: HTMLElement)
    {
        this.root = root;
        this.root.innerHTML = '';

        for (let displayRank = 7; displayRank >= 0; displayRank--)
        {
            for (let file = 0; file < 8; file++)
            {
                const square = displayRank * 8 + file;
                const light = ((displayRank + file) % 2) === 1;

                const el = document.createElement ('div');
                el.className = 'square ' + (light ? 'light' : 'dark');
                el.dataset.square = String (square);

                if (file === 0)
                {
                    const coord = document.createElement ('span');
                    coord.className = 'coord rank';
                    coord.textContent = String (displayRank + 1);
                    el.appendChild (coord);
                }
                if (displayRank === 0)
                {
                    const coord = document.createElement ('span');
                    coord.className = 'coord file';
                    coord.textContent = String.fromCharCode (97 + file);
                    el.appendChild (coord);
                }

                const piece = document.createElement ('img');
                piece.className = 'piece';
                piece.alt = '';
                piece.draggable = false;
                piece.style.display = 'none';
                el.appendChild (piece);

                const note = document.createElement ('span');
                note.className = 'note-name';
                note.style.display = 'none';
                el.appendChild (note);

                this.root.appendChild (el);
                this.squares[square] = { el, piece, note };
            }
        }
    }

    setPosition (board: Board, lastFrom: number, lastTo: number): void
    {
        for (let square = 0; square < 64; square++)
        {
            const refs = this.squares[square];
            const piece = board[square] ?? '.';

            const highlighted = square === lastFrom || square === lastTo;
            refs.el.classList.toggle ('highlight', highlighted);

            if (piece === '.')
            {
                refs.piece.style.display = 'none';
                refs.piece.removeAttribute ('src');
                refs.el.classList.remove ('has-piece');
            }
            else
            {
                const white = piece >= 'A' && piece <= 'Z';
                const type = white ? piece : piece.toUpperCase();
                const src = `./pieces/${white ? 'w' : 'b'}${type}.svg`;
                if (refs.piece.getAttribute ('src') !== src)
                    refs.piece.setAttribute ('src', src);
                refs.piece.style.display = 'block';
                refs.piece.alt = (white ? 'White ' : 'Black ') + type;
                refs.el.classList.toggle ('has-piece', piece !== '.');
            }
        }
        this.applyNoteNames();
    }

    setNoteNames (names: string[]): void
    {
        this.noteNames = names.slice();
        this.applyNoteNames();
    }

    setShowNotes (show: boolean): void
    {
        if (show === this.showNotes)
            return;
        this.showNotes = show;
        this.applyNoteNames();
    }

    private applyNoteNames (): void
    {
        for (let square = 0; square < 64; square++)
        {
            const refs = this.squares[square];
            const name = this.showNotes ? this.noteNames[square] ?? '' : '';
            if (name.length > 0)
            {
                refs.note.textContent = name;
                refs.note.style.display = 'flex';
            }
            else
            {
                refs.note.textContent = '';
                refs.note.style.display = 'none';
            }
        }
    }
}
