// Help text ported from Source/UI/HelpOverlay.cpp, adapted lightly for the web version.
const helpText = `# WHAT IT DOES
Chessmate turns a chess game into a melody. Every move (White's and Black's) is one note: the destination square of the piece that moves is played. When castling, the king's destination square is played.

# HOW THE SQUARES SOUND
• Normal mapping: a1 is the root. Each file to the right and each rank upwards goes one scale degree higher.
• h1 and a8 are the octave; h8 is two octaves above a1.
• Default: C major, from C3 (a1) to C5 (h8).
• Notes (top bar): shows on every square, faded, the note it plays with the current key, scale and mapping. Without an octave when the octave depends on the move; empty in Motion.

# NOTE MAPPING (dropdown under OPTIONS)
• Normal: as described above.
• Flip sides: Normal read from Black's side (h8 is the lowest note and a1 the highest).
• Smooth: the same note names as Normal, each in the octave closest to the previous note, so there are no big leaps.
• Thirds: files go up one degree, ranks go up a third. Pawn pushes and rook lifts play arpeggios. Range: three octaves.
• Fourths: files go up one degree, ranks go up a fourth, like an isomorphic pad layout. Wide, open lines starting an octave lower.
• Square colour: light squares play chord tones (1, 3, 5), dark squares play passing tones (2, 4, 6, 7). Each bishop stays on its colour: one always sounds stable, the other tense.
• Chords (a second dropdown appears to choose the progression): only the notes of the current chord are played. Ten progressions: 1-5-6-4, 2-5-1, 1-4-5-4, 1-6-4-5, 1-4-6-5, 1-7-6-5, 1-6-2-5, 1-3-4-5, 1-3-6-4 and 1-7-4-1. The numbers are the degrees of the scale where each chord starts. The chord changes on every pattern cycle (16 steps) and the progression starts again when you press play.
• Motion: the melody follows the piece. Moving forward goes up and moving back goes down, from each side's point of view; sideways moves add steps. It bounces back at the edges of the range.
• Piece register: the square chooses the note name and the piece the octave: pawns low; knights, bishops and rooks in the middle; queen and king high.
• Hilbert curve: the squares are ordered along a Hilbert curve, so neighbouring squares play neighbouring notes.
• Material: Normal notes, but the mode brightens when White is ahead in material and darkens when Black is (Lydian, Ionian, Mixolydian, Dorian, Aeolian, Phrygian, Locrian), starting from the selected mode. Only with the 7 Greek modes.
• The mapping can be changed while playing; it applies from the next note.

# KEY
• Root and mode: 21 seven-note scales (the 7 Greek modes plus the modes of harmonic minor and melodic minor).
• -1 st / +1 st change the root by one semitone; -12 / +12 move one octave down or up. Changes apply live, from the next note.

# PATTERN (16 STEPS)
• Click or tap a box to switch it on or off; drag to paint several in a row. The canvas captures touch drags so the page does not scroll.
• Keyboard: Tab to the pattern. Left/Right choose a step (Up/Down jump a beat, Home/End go to the ends); Space or Enter switch the focused step on or off. A live region announces the step state.
• On an active step the next move is played. On an inactive step the game waits and the previous note keeps sounding.
• Every note lasts until the next one starts.

# VELOCITY ENVELOPE
• The panel under the pattern sets the velocity of each step, like an automation envelope in Ableton Live. The bar under each step shows the velocity it plays.
• Click or tap to add a point and drag it to move it; hold Shift while dragging for fine adjustment. On touch screens the points have generous hit areas. Double-click (or double-tap on touch) an existing point to delete it.
• Shapes: on touch devices, use the Shapes button in the top bar (click/tap, or Enter/Space when focused), or right-click the envelope. On desktop, right-click the envelope or press the Menu key on the focused envelope. In the menu use Up/Down and Enter, Home/End, and Escape/Tab to close. Ready-made shapes: flat, ramp up, ramp down and an accent on every beat.
• Keyboard: Tab to the envelope. Left/Right select a point, Up/Down change its velocity by 1 (Shift: 10), Shift+Left/Right move it in time, Enter/Space add a point, Delete/Backspace remove it, and the Menu key opens the shapes menu.
• The envelope is saved with presets.

# TEMPO & PLAYBACK IN THE BROWSER
• Use the ▶ Play button (or the Space bar) to start and pause. In the browser, Chessmate plays through a built-in synth and follows the BPM field instead of a DAW transport.
• Start immediately / Start on next bar: begin right when you press play or wait for the next bar.
• Restart (the circular-arrows button under OPTIONS) takes the game back to the first move, whether playing or paused.
• When the game ends, Chessmate stops sounding and stays on the final position until you press Restart or load another game.
• Speed: at x1 each step is a 16th note; 1/4 and 1/2 are slower, x2 and x4 faster.
• Triplets: 3 steps in the time of 2.

# GAMES
• Paste a PGN game into the text box, or use the Paste button. Tags [...], comments {...}, variations (...) and move numbers are ignored.
• Load game: the built-in legendary games and your saved games (stored in this browser).
• Save: stores the current text in this browser under a name.
• While playing, the current move is highlighted on the board and in the text.

# PASTING GAMES WITH ERRORS OR ODD SPACING
• Accepted: moves without spaces (1.e4e52.Nf3Nc6), castling written 0-0 or o-o, promotions without "=" (e8Q), lowercase pieces (nf3), figurine symbols (♘f3), long notation (e2-e4), captures without "x" and annotations (+ # ! ? e.p.).
• Small mistakes (wrong piece letter, wrong disambiguation...): if exactly one legal move fits the written destination square, it is fixed automatically. The number of corrections is shown below the text; hover over it to see the list.
• If a move cannot be understood it is shown in red, selected in the text, and the game plays up to the previous move.
• Format: rewrites the text as clean, standard PGN with the corrections applied, so you can see exactly what the plugin understood.
• Moves must use English notation (K Q R B N), as exported by chess.com and lichess.

# SPLIT PIECES INTO MIDI TRACKS
• Every piece is sent on its own MIDI channel: pawns CH1, rooks CH2, knights CH3, bishops CH4, queen CH5, king CH6, so you can give each piece its own instrument.
• With Drag MIDI, the exported file contains one track per piece.

# DRAG MIDI
• Click or drag the whole game button to download a .mid file of the game, using the current pattern, BPM, speed, key and note mapping.

# PRESETS
• Presets store the key, mode, note mapping, pattern, velocity envelope, speed and options (not the game) in this browser.`;

export function renderHelp (container: HTMLElement): void
{
    container.innerHTML = '';
    const lines = helpText.split ('\n');
    for (const line of lines)
    {
        if (line.startsWith ('# '))
        {
            const h = document.createElement ('h3');
            h.textContent = line.slice (2);
            container.appendChild (h);
        }
        else if (line.length > 0)
        {
            const p = document.createElement ('p');
            p.textContent = line;
            container.appendChild (p);
        }
    }
}
