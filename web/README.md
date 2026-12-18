# Chessmate — web version

A standalone browser port of the Chessmate VST3 plugin. It reproduces the plugin UI and
musical behaviour (PGN parsing, chess rules, scales, note mappings, patterns, velocity
envelope and MIDI export) and plays the result directly in the browser through a built-in
Web Audio synth, so no DAW or VST3 host is required.

## Demo

Live demo on GitHub Pages: **https://mariuky.github.io/ChessmateVST3/**

## Run locally

Requires Node.js 20 or newer (tested with Node.js 24).

```bash
cd web
npm install
npm run build
npm start        # serves dist/ on http://127.0.0.1:5173 (override with PORT / HOST)
```

Open <http://localhost:5173/>. The server binds to `127.0.0.1` by default, so only this
machine can reach it; set `HOST=0.0.0.0` to expose it to the network. For development with
hot reload use `npm run dev` (which listens on `0.0.0.0:5173`).

## Features

- Game input: forgiving PGN parser matching the plugin (glued moves, figurines, long
  notation, castling variants, annotations, automatic corrections and formatting), plus
  built-in legendary games and games saved in `localStorage`.
- Music controls: 21 scales with live root/octave transposition, 20 note mappings,
  16-step pattern, editable velocity envelope with ready-made shapes, speed (1/4 to x4),
  triplets, start immediately / start on next bar, and split pieces into MIDI tracks.
- Browser playback: **Play / Pause** (button or Space) and **BPM** control driven by the
  built-in Web Audio synth, with live board, PGN and note-name display.
- **DRAG MIDI**: click to download a Standard MIDI File (`.mid`), or drag it out.
- Presets stored in `localStorage`, a built-in help panel, and responsive scaling to fit
  the browser window.

## GitHub Pages

The workflow [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) runs the tests,
builds `web/dist` with Node.js 24 and deploys it to GitHub Pages on every push to `main`
that touches `web/` or the workflow, and can also be run manually from the Actions tab
(**Deploy web version to GitHub Pages** → **Run workflow**).

Enable **Settings → Pages → Source: GitHub Actions** once if the repository does not have
Pages configured. The site is then published at
`https://<owner>.github.io/ChessmateVST3/`.

## Tests

```bash
npm test          # vitest: 46 tests for chess core, mappings, envelope and MIDI exporter
npm run build     # type-check and production bundle
```

## Créditos

Versión web aportada por [rvf1-k](https://github.com/rvf1-k) (PR #1).
