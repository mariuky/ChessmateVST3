# Chessmate

**Turn chess games into music.** Chessmate is a free, open-source VST3 plugin that reads a chess game in PGN format and plays it as MIDI, in sync with your DAW. Every move becomes a note, and you can watch the game unfold on the board as it plays.

![Chessmate](docs/screenshot.png)

## Features

- **Every move is a note.** The note comes from the destination square of each move, for both White and Black. When castling, the king's destination square is used.
- **Squares follow a scale.** a1 is the root. Each file to the right and each rank upwards goes one scale degree higher, so h1 and a8 are the octave and h8 is two octaves up. The default is C major, from C3 to C5.
- **21 seven-note scales.** The 7 Greek modes plus all the modes of harmonic minor and melodic minor, in any key. The ±1 semitone and ±12 octave buttons transpose live.
- **16-step pattern.** It works like a classic step sequencer. On an active step the next move is played. On an inactive step the game waits and the previous note keeps sounding.
- **Velocity envelope.** Draw the velocity of the 16 steps as an Ableton-style breakpoint envelope under the pattern: click to add a point, drag to move it, double-click to delete it, right-click for ready-made shapes.
- **Synced to your DAW.** It follows play, stop and tempo. Speed goes from 1/4 to x4, with an optional triplet feel, and the game can start immediately or on the next bar.
- **Resume or restart.** Press play and the game continues from the move where it stopped, wherever the playhead is, so you can bring it in halfway through a song. The **Restart** button (circular arrows) takes it back to the first move. When the game ends, the plugin stops sending MIDI.
- **Resizable window.** The whole interface scales, and the size is saved with your project.
- **Live board view.** The current move is shown on the board and highlighted in the PGN text. The **Notes** button shows the note each square plays.
- **20 note mappings.** Choose how the squares turn into notes:
  - **Normal** and **Flip sides** (read from Black's side).
  - **Smooth**: the nearest octave, so there are no big leaps.
  - **Thirds** and **Fourths**: grid layouts where pawn pushes play arpeggios.
  - **Square colour**: light squares are chord tones, dark squares are passing tones.
  - **Chords**: only chord tones, with the chord changing every pattern cycle. Ten progressions in their own submenu: 1-5-6-4, 2-5-1, 1-4-5-4, 1-6-4-5, 1-4-6-5, 1-7-6-5, 1-6-2-5, 1-3-4-5, 1-3-6-4, 1-7-4-1.
  - **Motion**: moving forward goes up, moving back goes down.
  - **Piece register**: each piece type plays in its own octave.
  - **Hilbert curve**: neighbouring squares play neighbouring notes.
  - **Material**: the mode brightens or darkens with the material balance.
- **Split pieces into MIDI tracks.** Each piece type gets its own MIDI channel (pawns 1, rooks 2, knights 3, bishops 4, queen 5, king 6), so each one can play a different instrument.
- **Drag MIDI.** Drag the whole game into your DAW as a `.mid` file. With split pieces enabled, the file has one track per piece.
- **Forgiving PGN reader.**
  - Accepts moves without spaces (`1.e4e52.Nf3`), castling written `0-0` or `o-o`, figurine notation (`♘f3`), long notation (`e2-e4`) and annotations.
  - Fixes small mistakes when exactly one legal move fits, and lists every correction.
  - The **Format** button rewrites the game as clean, standard PGN.
- **Built-in legendary games**, including the Immortal Game, the Opera Game, Byrne vs Fischer (1956), Fischer vs Spassky (1972), Deep Blue vs Kasparov (1997), Kasparov vs Topalov (1999) and Carlsen vs Gukesh (2025).
- **Saving and presets.** Save your own games, and save presets with the key, mode, note mapping, pattern, velocity envelope, speed and options. Your DAW project stores everything, including the game.

## Installation

Download `Chessmate.vst3` from the [Releases](../../releases) page, or build it yourself (see below). Then copy it to your VST3 folder:

| OS | VST3 folder |
|---|---|
| Windows | `C:\Program Files\Common Files\VST3` |
| macOS | `~/Library/Audio/Plug-Ins/VST3` |

Rescan plugins in your DAW. Chessmate shows up as an **instrument** that outputs MIDI. It makes no sound by itself.

### Routing the MIDI to an instrument

- **Ableton Live:** put Chessmate on a MIDI track. On a second MIDI track with your instrument, set *MIDI From* to the Chessmate track and *Monitor* to *In*. With *Split pieces into MIDI tracks*, create one track per piece and select the matching channel on each.
- **FL Studio:** load Chessmate in the Channel Rack, set a *MIDI output port* in its wrapper settings, and set the same *input port* on the instrument that should play.
- **Reaper / Bitwig / Cubase:** route the plugin's MIDI output to an instrument track as usual.
- **Any DAW:** use **Drag MIDI** to drop the game into the arrangement as a MIDI clip.

## Quick start

1. Choose a game from **Load game...**, or paste a PGN into the text box. You can copy one from chess.com or lichess.
2. Pick a key and a mode, and switch pattern steps on or off.
3. Press play in your DAW.

Click **?** in the plugin for the full guide.

## Web version

A browser version is available in [`web/`](web/). It ports the same UI and musical engine, runs with a built-in Web Audio synth, and can export MIDI.

- Demo (GitHub Pages): https://mariuky.github.io/ChessmateVST3/ (after enabling **Settings → Pages → Source: GitHub Actions**)
- Local run / details: [`web/README.md`](web/README.md)

## Building from source

Requirements:

- CMake 3.22 or newer
- A C++17 compiler: Visual Studio 2022 with *Desktop development with C++* on Windows, or Xcode on macOS
- Git

```bash
git clone --recursive https://github.com/<your-user>/Chessmate.git
cd Chessmate
cmake -B build
cmake --build build --config Release
```

The plugin is built at `build/Chessmate_artefacts/Release/VST3/Chessmate.vst3`.

If you cloned without `--recursive`, fetch JUCE with:

```bash
git submodule update --init
```

### Tests

```bash
cmake -B build -DCHESSMATE_BUILD_TESTS=ON
cmake --build build --config Release
./build/ChessmateTests_artefacts/Release/ChessmateTests
```

The tests check PGN parsing (including the built-in games), scales, sequencer timing, MIDI export and the UI.

## Project structure

```
Source/
  PluginProcessor.*      Sequencer, DAW sync, parameters, state, MIDI export
  PluginEditor.*         User interface
  Chess/ChessGame.*      Chess rules and the PGN reader
  Scales.h               The 21 seven-note modes
  BuiltinGames.h         Built-in legendary games
  UI/                    Board, step pattern and help window
Resources/pieces/        Chess piece artwork (SVG)
Tests/                   Test program
JUCE/                    JUCE framework (git submodule)
```

## Credits

- Built with [JUCE](https://juce.com).
- Chess pieces: the *cburnett* set by Colin M.L. Burnett, licensed GPLv2+ (see [Resources/pieces/LICENSE.md](Resources/pieces/LICENSE.md)).

## License

Chessmate is open source. It uses JUCE under the **GNU AGPLv3** and chess pieces licensed **GPLv2+**, so the project is distributed under the **GNU AGPLv3**. See [LICENSE](LICENSE).

## AI USE

AI has been used to code the plugin following a 100% human design
