#include "HelpOverlay.h"

namespace
{
    // Líneas que empiezan por "# " son títulos de sección
    const char* const helpText = u8R"(# WHAT IT DOES
Chessmate turns a chess game into a MIDI melody. Every move (White's and Black's) is one note: the destination square of the piece that moves is played. When castling, the king's destination square is played.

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
• Chords (submenu): only the notes of the current chord are played. Ten progressions: 1-5-6-4, 2-5-1, 1-4-5-4, 1-6-4-5, 1-4-6-5, 1-7-6-5, 1-6-2-5, 1-3-4-5, 1-3-6-4 and 1-7-4-1. The numbers are the degrees of the scale where each chord starts. The chord changes on every pattern cycle (16 steps) and the progression starts again when you press play.
• Motion: the melody follows the piece. Moving forward goes up and moving back goes down, from each side's point of view; sideways moves add steps. It bounces back at the edges of the range.
• Piece register: the square chooses the note name and the piece the octave: pawns low; knights, bishops and rooks in the middle; queen and king high.
• Hilbert curve: the squares are ordered along a Hilbert curve, so neighbouring squares play neighbouring notes.
• Material: Normal notes, but the mode brightens when White is ahead in material and darkens when Black is (Lydian, Ionian, Mixolydian, Dorian, Aeolian, Phrygian, Locrian), starting from the selected mode. Only with the 7 Greek modes.
• The mapping can be changed while playing; it applies from the next note.

# KEY
• Root and mode: 21 seven-note scales (the 7 Greek modes plus the modes of harmonic minor and melodic minor).
• -1 st / +1 st change the root by one semitone; -12 / +12 move one octave down or up. Changes apply live, from the next note.

# PATTERN (16 STEPS)
• Click a box to switch it on or off; drag to paint several in a row.
• On an active step the next move is played. On an inactive step the game waits and the previous note keeps sounding.
• Every note lasts until the next one starts.

# VELOCITY ENVELOPE
• The panel under the pattern sets the velocity of each step, like an automation envelope in Ableton Live. The bar under each step shows the velocity it plays.
• Click to add a point and drag it to move it; hold Shift while dragging for fine adjustment. Double-click a point to delete it.
• Right-click for ready-made shapes: flat, ramp up, ramp down and an accent on every beat.
• The envelope is saved with presets and with your project.

# TEMPO
• Follows the DAW's play, stop and tempo. The game is independent of the DAW timeline: pressing play continues from the move where it stopped, wherever the playhead is, so you can start the game in the middle of a song.
• Restart (the circular-arrows button under OPTIONS) takes the game back to the first move, whether the DAW is playing or stopped.
• When the game ends, Chessmate stops sending MIDI and stays on the final position until you press Restart or load another game.
• Speed: at x1 each step is a 16th note; 1/4 and 1/2 are slower, x2 and x4 faster.
• Triplets: 3 steps in the time of 2.
• Start immediately / Start on next bar: begin right when you press play or wait for the next bar.

# GAMES
• Paste a PGN game into the text box, or use the Paste button. Tags [...], comments {...}, variations (...) and move numbers are ignored.
• Load game: the built-in legendary games and your saved games (Documents\Chessmate\Games). The name of the loaded game stays in the box (a pasted game shows White vs Black); hover over it to read the full name.
• Save: stores the text as a .txt file in that folder.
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

# WINDOW SIZE
• Drag the bottom-right corner to resize the window. The whole interface scales; the size is saved with your project.

# DRAG MIDI
• Drag the whole game into your DAW as a .mid file, using the current pattern, speed, key and note mapping.

# PRESETS
• Presets store the key, mode, note mapping, pattern, velocity envelope, speed and options (not the game) in Documents\Chessmate\Presets.

# USING IT IN ABLETON LIVE
• Load Chessmate on a MIDI track. On another track with an instrument, set "MIDI From" to Chessmate and the monitor to "In".
• With Split pieces into MIDI tracks, create one track per piece and pick the matching channel on each (Chessmate | Ch. 1, Ch. 2...).)";
}

HelpOverlay::HelpOverlay()
{
    text.setMultiLine (true, true);
    text.setReadOnly (true);
    text.setCaretVisible (false);
    text.setScrollbarsShown (true);
    text.setIndents (16, 12);
    text.setColour (juce::TextEditor::backgroundColourId, juce::Colour (0xff262421));
    text.setColour (juce::TextEditor::outlineColourId, juce::Colours::transparentBlack);
    text.setColour (juce::TextEditor::focusedOutlineColourId, juce::Colours::transparentBlack);

    const juce::Font body (juce::FontOptions (15.0f));
    const juce::Font heading (juce::FontOptions (14.0f, juce::Font::bold));
    const auto bodyColour = juce::Colour (0xffe8e6e3);
    const auto headingColour = juce::Colour (0xff81b64c);

    juce::StringArray lines;
    lines.addLines (juce::String::fromUTF8 (helpText));
    for (int i = 0; i < lines.size(); ++i)
    {
        const auto& line = lines[i];
        const bool isHeading = line.startsWith ("# ");
        text.setFont (isHeading ? heading : body);
        text.setColour (juce::TextEditor::textColourId, isHeading ? headingColour : bodyColour);
        text.insertTextAtCaret ((isHeading ? line.substring (2) : line) + "\n");
    }
    text.moveCaretToTop (false);
    addAndMakeVisible (text);

    closeButton.onClick = [this] { setVisible (false); };
    addAndMakeVisible (closeButton);
}

juce::Rectangle<int> HelpOverlay::panelBounds() const
{
    return getLocalBounds().reduced (90, 40);
}

void HelpOverlay::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colours::black.withAlpha (0.6f));

    const auto panel = panelBounds().toFloat();
    g.setColour (juce::Colour (0xff262421));
    g.fillRoundedRectangle (panel, 10.0f);
    g.setColour (juce::Colour (0xff45423e));
    g.drawRoundedRectangle (panel.reduced (0.5f), 10.0f, 1.0f);

    g.setColour (juce::Colour (0xffe8e6e3));
    g.setFont (juce::FontOptions (22.0f, juce::Font::bold));
    g.drawText ("HELP", panelBounds().reduced (20, 14).removeFromTop (30), juce::Justification::centredLeft);
}

void HelpOverlay::resized()
{
    auto panel = panelBounds().reduced (20, 14);
    auto top = panel.removeFromTop (30);
    closeButton.setBounds (top.removeFromRight (90));
    panel.removeFromTop (10);
    text.setBounds (panel);
}

void HelpOverlay::mouseDown (const juce::MouseEvent& e)
{
    if (! panelBounds().contains (e.getPosition()))
        setVisible (false); // clic fuera del panel: cerrar
}
