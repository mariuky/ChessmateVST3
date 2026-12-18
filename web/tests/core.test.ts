import { describe, it, expect } from 'vitest';
import { parsePgn, formatPgn, startingBoard, squareName, fileOf, rankOf } from '../src/core/chess.ts';
import { degreeForSquare as scaleDegreeForSquare, semitonesForDegree, modeNames, numModes, rootNames } from '../src/core/scales.ts';
import * as mappings from '../src/core/mappings.ts';
import { games, numGames } from '../src/core/games.ts';

describe('builtin games', () => {
  it('has 9 built-in games', () => {
    expect(numGames).toBe(9);
    expect(games.length).toBe(9);
  });

  for (const g of games) {
    it(`parses cleanly: ${g.name}`, () => {
      const game = parsePgn(g.pgn);
      expect(game.error).toBe('');
      expect(game.plies.length).toBeGreaterThan(0);
    });
  }
});

describe('parser', () => {
  it('handles comments, variations, NAGs, glued numbers, castling, en passant, promotion', () => {
    const tricky = parsePgn(`[White "A"] [Black "B"]
1.e4 {comentario} e6 2.e5 d5 3.exd6 $1 (3.Nf3 (3.d4) c5) Bxd6 4.Nf3 Nf6 5.Bc4 O-O 6.O-O b5
7.Bxb5 a6 8.Ba4 c5 9.b4 c4 10.b5 c3 11.b6 cxd2 12.b7 dxc1=N!? 13.bxa8=Q+ *)`);
    expect(tricky.error).toBe('');
    expect(tricky.plies.length).toBe(25);
    expect(tricky.plies[24].boardAfter[56]).toBe('Q'); // bxa8=Q
    expect(tricky.white).toBe('A');
    expect(tricky.black).toBe('B');
    // en passant exd6
    expect(tricky.plies[4].boardAfter[4 * 8 + 3]).toBe('.');
    expect(tricky.plies[4].to).toBe(5 * 8 + 3);
    // castling white short: king g1, rook f1
    expect(tricky.plies[10].to).toBe(6);
    expect(tricky.plies[10].boardAfter[5]).toBe('R');
    // underpromotion dxc1=N
    expect(tricky.plies[23].boardAfter[2]).toBe('n');
  });

  it('parses packed PGN without spaces', () => {
    const packed = parsePgn('1.d4Nf62.Nc3d53.Bf4c54.e3Bg45.Be2Bxe26.Ncxe2Nc67.Nf3e68.c3Be79.Ng3O-O10.Qe2h611.Rd1Qa512.a3Rfd813.h4Qa414.Ne5Nxe515.Bxe5Nd716.Bf4Qa617.Qf3Bd618.Nh5Bxf419.Qxf4e520.Qg3Qg621.Qxg6fxg622.Ng3exd423.cxd4c424.Ne2b525.Nc3Nf626.Rb1Rab827.f3a528.b4cxb329.Rxb3b430.axb4Rxb431.Ra3Re832.Kd2Rb2+33.Kd3Rxg234.Rxa5Rg335.Rf1g536.hxg5Rxg537.Rfa1h538.Ra8Rxa839.Rxa8+Kh740.e4dxe4+41.fxe4h442.e5h343.exf6h244.f7Rg3+45.Kd2h1=Q46.f8=QQh6+47.Kc2Qg6+48.Kb2Qb6+49.Ka2Rg2+50.Ka3Qb2+51.Ka4Qxc352.Qh8+Kg653.Ra6+Kf554.Qf8+Ke455.Re6+1-0');
    expect(packed.error).toBe('');
    expect(packed.plies.length).toBe(109);
    expect(packed.plies[1].san).toBe('Nf6');
    expect(packed.plies[17].san).toBe('O-O');
    expect(packed.plies[89].san).toBe('h1=Q');
    expect(packed.plies[108].san).toBe('Re6+');
  });

  it('tolerates messy notation and records warnings', () => {
    const messy = parsePgn(
      '1. e4 e5 2. nf3 ♞c6 3. Nb5 a6 4. Ba4 Nf6 5. 0-0 Be7 6. Re1 b5 7. Bb3 d6 8. c3 o-o 9. h3 Na5 10. Bc2 c5 11. d2-d4 *'
    );
    expect(messy.error).toBe('');
    expect(messy.plies.length).toBe(21);
    expect(messy.warnings.length).toBe(2);
    expect(messy.plies[4].san).toBe('Bb5'); // 3.Nb5 impossible -> corrected to Bb5
    // warnings contain arrow
    expect(messy.warnings[0]).toContain('→');
  });

  it('formats PGN and roundtrips cleanly', () => {
    const packed = parsePgn('1.d4Nf62.Nc3d53.Bf4c54.e3Bg45.Be2Bxe26.Ncxe2Nc67.Nf3e68.c3Be79.Ng3O-O10.Qe2h611.Rd1Qa512.a3Rfd813.h4Qa414.Ne5Nxe515.Bxe5Nd716.Bf4Qa617.Qf3Bd618.Nh5Bxf419.Qxf4e520.Qg3Qg621.Qxg6fxg622.Ng3exd423.cxd4c424.Ne2b525.Nc3Nf626.Rb1Rab827.f3a528.b4cxb329.Rxb3b430.axb4Rxb431.Ra3Re832.Kd2Rb2+33.Kd3Rxg234.Rxa5Rg335.Rf1g536.hxg5Rxg537.Rfa1h538.Ra8Rxa839.Rxa8+Kh740.e4dxe4+41.fxe4h442.e5h343.exf6h244.f7Rg3+45.Kd2h1=Q46.f8=QQh6+47.Kc2Qg6+48.Kb2Qb6+49.Ka2Rg2+50.Ka3Qb2+51.Ka4Qxc352.Qh8+Kg653.Ra6+Kf554.Qf8+Ke455.Re6+1-0');
    const clean = formatPgn(packed);
    const reparsed = parsePgn(clean);
    expect(reparsed.error).toBe('');
    expect(reparsed.plies.length).toBe(packed.plies.length);
    expect(reparsed.warnings.length).toBe(0);
    // formatted output starts with moves and is readable
    expect(clean.startsWith('1. d4 Nf6')).toBe(true);
  });

  it('detects illegal moves', () => {
    const bad = parsePgn('1. e4 e5 2. Ke3 Nc6');
    expect(bad.plies.length).toBe(2);
    expect(bad.error).toContain('Ke3');
    expect(bad.error).toContain('illegal move');
  });

  it('detects ambiguous moves', () => {
    const ambiguous = parsePgn('1. a4 a5 2. h4 h5 3. Ra3 Ra6 4. Rhh3 Rhh6 5. Re3');
    expect(ambiguous.error).toContain('ambiguous');
  });

  it('preserves tags and result', () => {
    const game = parsePgn(`[Event "Test"]\n[Site "Here"]\n[Result "1/2-1/2"]\n\n1. e4 e5 1/2-1/2`);
    expect(game.event).toBe('Test');
    expect(game.result).toBe('1/2-1/2');
    expect(game.tags.find(t => t[0] === 'Site')?.[1]).toBe('Here');
  });

  it('boardAfter works', () => {
    const game = parsePgn('1. e4 e5 2. Nf3 *');
    expect(game.boardAfter(0)).toEqual(game.initial);
    expect(game.boardAfter(1)).toEqual(game.plies[0].boardAfter);
    expect(game.boardAfter(99)).toEqual(game.plies[game.plies.length - 1].boardAfter);
  });
});

describe('scales', () => {
  it('has expected names and roots', () => {
    expect(numModes).toBe(21);
    expect(modeNames.length).toBe(21);
    expect(modeNames[0]).toBe('Ionian (Major)');
    expect(modeNames[20]).toBe('Altered');
    expect(rootNames).toEqual(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);
  });

  it('computes semitones for degrees', () => {
    expect(semitonesForDegree(0, 7)).toBe(12);
    expect(semitonesForDegree(0, 14)).toBe(24);
    expect(semitonesForDegree(1, 2)).toBe(3); // Dorian minor third
    expect(semitonesForDegree(11, 1)).toBe(1); // Phrygian dominant b2
    expect(semitonesForDegree(11, 2)).toBe(4); // Phrygian dominant 3M
    expect(semitonesForDegree(20, 3)).toBe(4); // Altered 4th degree = 4 st
  });

  it('handles negative degrees (C++ truncation semantics)', () => {
    expect(semitonesForDegree(0, -1)).toBe(-1);
    expect(semitonesForDegree(0, -7)).toBe(-12);
    expect(semitonesForDegree(0, -3)).toBe(-5);
  });

  it('maps board squares to degrees', () => {
    expect(scaleDegreeForSquare(0)).toBe(0);  // a1
    expect(scaleDegreeForSquare(7)).toBe(7);  // h1
    expect(scaleDegreeForSquare(56)).toBe(7); // a8
    expect(scaleDegreeForSquare(63)).toBe(14); // h8
  });
});

describe('mappings', () => {
  it('exposes names and ranges', () => {
    expect(mappings.numMappings).toBe(20);
    expect(mappings.names().length).toBe(20);
    expect(mappings.names()[0]).toBe('Normal');
    expect(mappings.names()[11]).toBe('Material');
  });

  it('degreeRange basics', () => {
    expect(mappings.degreeRange(mappings.Mapping.normal)).toEqual([0, 14]);
    expect(mappings.degreeRange(mappings.Mapping.thirds)).toEqual([0, 21]);
    expect(mappings.degreeRange(mappings.Mapping.fourths)).toEqual([-7, 21]);
    expect(mappings.degreeRange(mappings.Mapping.chordsPop)).toEqual([-3, 17]);
    expect(mappings.degreeRange(mappings.Mapping.chordsJazz)).toEqual([-3, 15]);
    expect(mappings.degreeRange(mappings.Mapping.pieceRegister)).toEqual([0, 20]);
  });

  it('specific mapping values', () => {
    expect(mappings.degreeForSquare(mappings.Mapping.thirds, 8)).toBe(2);   // a2
    expect(mappings.degreeForSquare(mappings.Mapping.thirds, 63)).toBe(21); // h8
    expect(mappings.degreeForSquare(mappings.Mapping.fourths, 0)).toBe(-7); // a1
    expect(mappings.degreeForSquare(mappings.Mapping.fourths, 8)).toBe(-4); // a2
    expect(mappings.degreeForSquare(mappings.Mapping.chordsPop, 0, 'P', 0)).toBe(0);
    expect(mappings.degreeForSquare(mappings.Mapping.chordsPop, 0, 'P', 1)).toBe(-3);
    expect(mappings.degreeForSquare(mappings.Mapping.chordsPop, 0, 'P', 3)).toBe(3);
    expect(mappings.chordProgressions.length).toBe(10);
    for (const { mapping, roots } of mappings.chordProgressions) { // roots match the name
      const steps = mappings.names()[mapping].replace('Chords ', '').split('-').map(Number);
      steps.forEach((step, i) => expect(((roots[i] % 7) + 7) % 7).toBe(step - 1));
    }
    expect(mappings.degreeForSquare(mappings.Mapping.pieceRegister, 0, 'P')).toBe(0);
    expect(mappings.degreeForSquare(mappings.Mapping.pieceRegister, 0, 'N')).toBe(7);
    expect(mappings.degreeForSquare(mappings.Mapping.pieceRegister, 0, 'K')).toBe(14);
  });

  it('square colour: light squares = chord tones', () => {
    for (let sq = 0; sq < 64; ++sq) {
      const pc = ((mappings.degreeForSquare(mappings.Mapping.squareColour, sq) % 7) + 7) % 7;
      const light = (fileOf(sq) + rankOf(sq)) % 2 === 1;
      expect(light).toBe(pc === 0 || pc === 2 || pc === 4);
    }
  });

  it('hilbert curve is continuous and covers all squares', () => {
    const bySquare = Array<number>(64).fill(0);
    for (let sq = 0; sq < 64; ++sq) bySquare[mappings.hilbertIndex(sq)] = sq;
    // permutation
    expect(new Set(bySquare).size).toBe(64);
    for (let d = 1; d < 64; ++d) {
      const a = bySquare[d];
      const b = bySquare[d - 1];
      const dist = Math.abs(fileOf(a) - fileOf(b)) + Math.abs(rankOf(a) - rankOf(b));
      expect(dist).toBe(1);
    }
  });

  it('modeFor material behavior', () => {
    // Ionian (0) brighter by 1 -> Lydian (3), darker by 2 -> Dorian (1)
    expect(mappings.modeFor(mappings.Mapping.material, 0, 1)).toBe(3);
    expect(mappings.modeFor(mappings.Mapping.material, 0, -2)).toBe(1);
    // non-material or non-greek mode unchanged
    expect(mappings.modeFor(mappings.Mapping.normal, 0, 2)).toBe(0);
    expect(mappings.modeFor(mappings.Mapping.material, 8, 2)).toBe(8);
  });

  it('materialBalance of starting board is 0', () => {
    expect(mappings.materialBalance(startingBoard())).toBe(0);
  });

  it('analyse produces smooth/motion/material info within ranges', () => {
    const game = parsePgn(games[0].pgn); // Immortal Game
    const infos = mappings.analyse(game);
    expect(infos.length).toBe(game.plies.length);
    for (let i = 0; i < infos.length; ++i) {
      expect(infos[i].smoothDegree).toBeGreaterThanOrEqual(0);
      expect(infos[i].smoothDegree).toBeLessThanOrEqual(14);
      expect(infos[i].motionDegree).toBeGreaterThanOrEqual(0);
      expect(infos[i].motionDegree).toBeLessThanOrEqual(14);
      // Smooth: jumps <= 4 except at edges
      if (i > 0) {
        const jump = Math.abs(infos[i].smoothDegree - infos[i - 1].smoothDegree);
        const edge = infos[i - 1].smoothDegree <= 2 || infos[i - 1].smoothDegree >= 12;
        expect(jump <= 4 || edge).toBe(true);
      }
    }
    // Motion: 1. e4 goes up two degrees (from 7 to 9)
    expect(infos[0].motionDegree).toBe(9);
  });

  it('all mapping degrees stay within declared ranges', () => {
    const allPieces = ['P', 'N', 'B', 'R', 'Q', 'K'];
    for (let m = 0; m < mappings.numMappings; ++m) {
      const [lo, hi] = mappings.degreeRange(m);
      for (let sq = 0; sq < 64; ++sq) {
        for (const piece of allPieces) {
          for (let chord = 0; chord < 4; ++chord) {
            const d = mappings.degreeForSquare(m, sq, piece, chord);
            expect(d).toBeGreaterThanOrEqual(lo);
            expect(d).toBeLessThanOrEqual(hi);
          }
        }
      }
    }
  });
});

describe('helpers', () => {
  it('squareName/fileOf/rankOf', () => {
    expect(squareName(0)).toBe('a1');
    expect(squareName(63)).toBe('h8');
    expect(squareName(4)).toBe('e1');
    expect(fileOf(0)).toBe(0);
    expect(rankOf(0)).toBe(0);
    expect(fileOf(63)).toBe(7);
    expect(rankOf(63)).toBe(7);
  });
});
