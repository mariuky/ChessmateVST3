// Port of Source/Chess/ChessGame.h/.cpp
// Index = rank * 8 + file (a1 = 0, h1 = 7, a8 = 56, h8 = 63)
// '.' empty, uppercase = white (KQRBNP), lowercase = black.

export type Board = string[]; // length 64

export interface Ply {
  from: number;
  to: number; // destination square: the one that sounds
  piece: string; // piece that moves: P N B R Q K (castling = K)
  white: boolean;
  moveNumber: number;
  san: string;
  textStart: number; // position in original PGN text
  textEnd: number;
  boardAfter: Board;
}

export interface Game {
  white: string;
  black: string;
  event: string;
  date: string;
  result: string;
  tags: Array<[string, string]>; // original order
  plies: Ply[];
  error: string; // empty if parsed completely without errors
  errorStart: number;
  errorEnd: number; // position in text of erroneous move
  warnings: string[]; // auto-corrected moves ("12. nf3 → Nf3")
  initial: Board;
  boardAfter(pliesPlayed: number): Board;
}

function isWhitePiece(c: string): boolean {
  return c >= 'A' && c <= 'Z';
}
function isBlackPiece(c: string): boolean {
  return c >= 'a' && c <= 'z';
}
function typeOf(c: string): string {
  return isBlackPiece(c) ? String.fromCharCode(c.charCodeAt(0) - 'a'.charCodeAt(0) + 'A'.charCodeAt(0)) : c;
}
function onBoard(f: number, r: number): boolean {
  return f >= 0 && f < 8 && r >= 0 && r < 8;
}

interface Position {
  b: Board;
  whiteToMove: boolean;
  wk: boolean;
  wq: boolean;
  bk: boolean;
  bq: boolean;
  ep: number;
}

function cloneBoard(b: Board): Board {
  return b.slice();
}

function clonePos(p: Position): Position {
  return { b: cloneBoard(p.b), whiteToMove: p.whiteToMove, wk: p.wk, wq: p.wq, bk: p.bk, bq: p.bq, ep: p.ep };
}

//==============================================================================
// Rules
function isAttacked(b: Board, sq: number, byWhite: boolean): boolean {
  const f = fileOf(sq);
  const r = rankOf(sq);
  const own = (c: string, type: string): boolean => c === (byWhite ? type : String.fromCharCode(type.charCodeAt(0) - 'A'.charCodeAt(0) + 'a'.charCodeAt(0)));

  const pr = byWhite ? r - 1 : r + 1;
  for (const df of [-1, 1]) {
    const ff = f + df;
    if (onBoard(ff, pr) && own(b[pr * 8 + ff], 'P')) return true;
  }

  const kn: Array<[number, number]> = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  for (const d of kn) {
    const x = f + d[0];
    const y = r + d[1];
    if (onBoard(x, y) && own(b[y * 8 + x], 'N')) return true;
  }

  for (let df = -1; df <= 1; ++df) {
    for (let dr = -1; dr <= 1; ++dr) {
      if ((df !== 0 || dr !== 0) && onBoard(f + df, r + dr) && own(b[(r + dr) * 8 + f + df], 'K')) return true;
    }
  }

  const ray = (df: number, dr: number, slider: string): boolean => {
    for (let x = f + df, y = r + dr; onBoard(x, y); x += df, y += dr) {
      const c = b[y * 8 + x];
      if (c === '.') continue;
      return own(c, slider) || own(c, 'Q');
    }
    return false;
  };

  return ray(1, 0, 'R') || ray(-1, 0, 'R') || ray(0, 1, 'R') || ray(0, -1, 'R')
    || ray(1, 1, 'B') || ray(1, -1, 'B') || ray(-1, 1, 'B') || ray(-1, -1, 'B');
}

function findKing(b: Board, white: boolean): number {
  const k = white ? 'K' : 'k';
  for (let i = 0; i < 64; ++i) if (b[i] === k) return i;
  return -1;
}

function pathClear(b: Board, from: number, to: number): boolean {
  const df = Math.sign(fileOf(to) - fileOf(from));
  const dr = Math.sign(rankOf(to) - rankOf(from));
  for (let x = fileOf(from) + df, y = rankOf(from) + dr; y * 8 + x !== to; x += df, y += dr) {
    if (b[y * 8 + x] !== '.') return false;
  }
  return true;
}

function canReach(b: Board, type: string, from: number, to: number): boolean {
  const adf = Math.abs(fileOf(to) - fileOf(from));
  const adr = Math.abs(rankOf(to) - rankOf(from));
  switch (type) {
    case 'N': return (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
    case 'K': return adf <= 1 && adr <= 1 && (adf + adr) > 0;
    case 'R': return ((adf === 0) !== (adr === 0)) && pathClear(b, from, to);
    case 'B': return adf === adr && adf > 0 && pathClear(b, from, to);
    case 'Q': return (((adf === 0) !== (adr === 0)) || (adf === adr && adf > 0)) && pathClear(b, from, to);
    default: return false;
  }
}

// Normal move (not castling) respecting piece movement shape
function isPseudoLegal(p: Position, from: number, to: number): boolean {
  const b = p.b;
  const pc = b[from];
  if (pc === '.' || isWhitePiece(pc) !== p.whiteToMove || from === to) return false;

  const target = b[to];
  if (target !== '.' && isWhitePiece(target) === p.whiteToMove) return false;

  const t = typeOf(pc);
  if (t !== 'P') return canReach(b, t, from, to);

  const w = p.whiteToMove;
  const dir = w ? 1 : -1;
  const fileDiff = fileOf(to) - fileOf(from);
  const rankDiff = rankOf(to) - rankOf(from);

  if (fileDiff === 0) {
    if (target !== '.') return false;
    return rankDiff === dir
      || (rankDiff === 2 * dir && rankOf(from) === (w ? 1 : 6) && b[from + 8 * dir] === '.');
  }

  return Math.abs(fileDiff) === 1 && rankDiff === dir && (target !== '.' || to === p.ep);
}

function applyMove(p: Position, from: number, to: number, promo: string): void {
  const b = p.b;
  const pc = b[from];
  const w = isWhitePiece(pc);
  const t = typeOf(pc);

  if (t === 'P' && to === p.ep && b[to] === '.') {
    b[to + (w ? -8 : 8)] = '.'; // en passant capture
  }

  b[to] = pc;
  b[from] = '.';

  if (t === 'P' && (rankOf(to) === 7 || rankOf(to) === 0)) {
    const pt = promo !== '' ? promo : 'Q';
    b[to] = w ? pt : String.fromCharCode(pt.charCodeAt(0) - 'A'.charCodeAt(0) + 'a'.charCodeAt(0));
  }

  if (t === 'K' && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    const base = rankOf(from) * 8;
    if (fileOf(to) === 6) { b[base + 5] = b[base + 7]; b[base + 7] = '.'; }
    else { b[base + 3] = b[base + 0]; b[base + 0] = '.'; }
  }

  if (t === 'K') {
    if (w) { p.wk = false; p.wq = false; }
    else { p.bk = false; p.bq = false; }
  }

  const touch = (s: number): void => {
    if (s === 0) p.wq = false;
    if (s === 7) p.wk = false;
    if (s === 56) p.bq = false;
    if (s === 63) p.bk = false;
  };
  touch(from);
  touch(to);

  p.ep = (t === 'P' && Math.abs(to - from) === 16) ? (from + to) / 2 : -1;
  p.whiteToMove = !p.whiteToMove;
}

function leavesKingSafe(p: Position, from: number, to: number, promo: string): boolean {
  const copy = clonePos(p);
  applyMove(copy, from, to, promo);
  const k = findKing(copy.b, p.whiteToMove);
  return k >= 0 && !isAttacked(copy.b, k, !p.whiteToMove);
}

function isLegal(p: Position, from: number, to: number): boolean {
  return isPseudoLegal(p, from, to) && leavesKingSafe(p, from, to, 'Q');
}

function hasAnyLegalMove(p: Position): boolean {
  for (let from = 0; from < 64; ++from) {
    const pc = p.b[from];
    if (pc === '.' || isWhitePiece(pc) !== p.whiteToMove) continue;
    for (let to = 0; to < 64; ++to) {
      if (isLegal(p, from, to)) return true;
    }
  }
  return false;
}

function castleError(p: Position, kingSide: boolean, ref: { from: number; to: number }): string {
  const b = p.b;
  const w = p.whiteToMove;
  ref.from = w ? 4 : 60;
  ref.to = ref.from + (kingSide ? 2 : -2);
  const rights = w ? (kingSide ? p.wk : p.wq) : (kingSide ? p.bk : p.bq);
  if (!rights || b[ref.from] !== (w ? 'K' : 'k')) return 'castling not allowed';
  if (!pathClear(b, ref.from, kingSide ? ref.from + 3 : ref.from - 4)) return 'castling blocked';
  const step = kingSide ? 1 : -1;
  for (let s = ref.from; s !== ref.to + step; s += step) {
    if (isAttacked(b, s, !w)) return 'castling through check';
  }
  return '';
}

//==============================================================================
// Notation
function withoutAnnotations(s: string): string {
  if (s.toLowerCase().endsWith('e.p.')) s = s.slice(0, -4).trimEnd();
  while (s.length > 0 && '+#!?'.includes(s[s.length - 1])) s = s.slice(0, -1);
  return s;
}

// Common variants -> standard SAN (figurines, long dashes, castling with zeros or lowercase)
function normaliseSan(raw: string): string {
  let s = '';
  for (const ch of raw) {
    const code = ch.codePointAt(0)!;
    switch (code) {
      case 0x2654: case 0x265A: s += 'K'; break;
      case 0x2655: case 0x265B: s += 'Q'; break;
      case 0x2656: case 0x265C: s += 'R'; break;
      case 0x2657: case 0x265D: s += 'B'; break;
      case 0x2658: case 0x265E: s += 'N'; break;
      case 0x2659: case 0x265F: break; // pawn: no letter
      case 0x2013: case 0x2014: case 0x2212: s += '-'; break;
      default: s += ch; break;
    }
  }

  s = withoutAnnotations(s.trim());
  const upper = s.toUpperCase().replace(/0/g, 'O');
  if (upper === 'O-O' || upper === 'OO') return 'O-O';
  if (upper === 'O-O-O' || upper === 'OOO') return 'O-O-O';
  return s;
}

function looksLikeSingleSan(normalised: string): boolean {
  return /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?[x:-]?[a-h][1-8](=?[QRBN])?)$/.test(normalised);
}

interface Resolved {
  ok: boolean;
  from: number;
  to: number;
  promo: string; // '' or 'Q'/'R'/'B'/'N'
  error: string;
}

function resolveSan(p: Position, rawSan: string): Resolved {
  const b = p.b;
  const w = p.whiteToMove;
  let promo = '';
  let from = -1;
  let to = -1;

  const san = normaliseSan(rawSan);
  if (!looksLikeSingleSan(san)) return { ok: false, from, to, promo, error: 'unrecognised move' };

  if (san === 'O-O' || san === 'O-O-O') {
    const ref = { from: -1, to: -1 };
    const err = castleError(p, san === 'O-O', ref);
    return err === '' ? { ok: true, from: ref.from, to: ref.to, promo, error: '' } : { ok: false, from: ref.from, to: ref.to, promo, error: err };
  }

  let s = san;

  const eq = s.indexOf('=');
  if (eq !== -1) {
    promo = s[eq + 1];
    s = s.slice(0, eq);
  } else if (s.length > 0 && 'QRBN'.includes(s[s.length - 1])) {
    // could be promotion like e8Q (no '=') - but only valid as promotion context; keep same as C++
    promo = s[s.length - 1];
    s = s.slice(0, -1);
  }

  if (s.length < 2) return { ok: false, from, to, promo, error: 'unrecognised move' };
  const dfc = s[s.length - 2];
  const drc = s[s.length - 1];
  to = (drc.charCodeAt(0) - '1'.charCodeAt(0)) * 8 + (dfc.charCodeAt(0) - 'a'.charCodeAt(0));

  let rest = s.slice(0, s.length - 2);
  let type = 'P';
  if (rest.length > 0 && 'KQRBN'.includes(rest[0])) {
    type = rest[0];
    rest = rest.slice(1);
  }

  let disFile = -1;
  let disRank = -1;
  for (const c of rest) {
    if (c >= 'a' && c <= 'h') disFile = c.charCodeAt(0) - 'a'.charCodeAt(0);
    else if (c >= '1' && c <= '8') disRank = c.charCodeAt(0) - '1'.charCodeAt(0);
  }

  if (promo !== '' && (type !== 'P' || (rankOf(to) !== 7 && rankOf(to) !== 0))) {
    return { ok: false, from, to, promo, error: 'invalid promotion' };
  }

  const mine = w ? type : String.fromCharCode(type.charCodeAt(0) - 'A'.charCodeAt(0) + 'a'.charCodeAt(0));
  let found = 0;
  for (let sq = 0; sq < 64; ++sq) {
    if (b[sq] !== mine) continue;
    if (disFile >= 0 && fileOf(sq) !== disFile) continue;
    if (disRank >= 0 && rankOf(sq) !== disRank) continue;
    if (!isPseudoLegal(p, sq, to) || !leavesKingSafe(p, sq, to, promo)) continue;
    from = sq;
    ++found;
  }

  if (found === 0) return { ok: false, from, to, promo, error: 'illegal move' };
  if (found > 1) return { ok: false, from, to, promo, error: 'ambiguous move' };
  if (type === 'P' && (rankOf(to) === 7 || rankOf(to) === 0) && promo === '') promo = 'Q';
  return { ok: true, from, to, promo, error: '' };
}

// Small-error correction: if only one legal move is possible to the written destination square
// (with the indicated piece, or with any piece), accept it.
function resolveTolerant(p: Position, rawSan: string): Resolved | null {
  const san = normaliseSan(rawSan);

  // lowercase piece: "nf3" -> "Nf3" ('b' no, because it's the b-file)
  if (san.length >= 3 && 'kqrn'.includes(san[0])) {
    const fixed = san.substring(0, 1).toUpperCase() + san.substring(1);
    const r = resolveSan(p, fixed);
    if (r.ok) return r;
  }

  // destination square: last letter+number pair
  let dest = -1;
  for (let i = san.length - 2; i >= 0 && dest < 0; --i) {
    const a = san[i];
    const b = san[i + 1];
    if (a >= 'a' && a <= 'h' && b >= '1' && b <= '8') {
      dest = (b.charCodeAt(0) - '1'.charCodeAt(0)) * 8 + (a.charCodeAt(0) - 'a'.charCodeAt(0));
    }
  }
  if (dest < 0) return null;

  const first = san.length > 0 ? san[0] : '';
  const hint = 'KQRBN'.includes(first) ? first : '';

  const all: number[] = [];
  const matching: number[] = [];
  for (let sq = 0; sq < 64; ++sq) {
    if (!isLegal(p, sq, dest)) continue;
    all.push(sq);
    if (hint !== '' && typeOf(p.b[sq]) === hint) matching.push(sq);
  }

  const chosen = matching.length === 1 ? matching : all;
  if (chosen.length !== 1) return null;

  const from = chosen[0];
  const to = dest;
  let promo = '';
  if (typeOf(p.b[from]) === 'P' && (rankOf(to) === 7 || rankOf(to) === 0)) {
    const last = san[san.length - 1];
    promo = 'QRBN'.includes(last) ? last : 'Q';
  }
  return { ok: true, from, to, promo, error: '' };
}

// Standard SAN for an already-validated move
function toSan(p: Position, from: number, to: number, promo: string): string {
  const b = p.b;
  const pc = b[from];
  const t = typeOf(pc);
  let s = '';

  if (t === 'K' && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    s = fileOf(to) === 6 ? 'O-O' : 'O-O-O';
  } else {
    const capture = b[to] !== '.' || (t === 'P' && fileOf(to) !== fileOf(from));
    const fileChar = (sq: number): string => String.fromCharCode('a'.charCodeAt(0) + fileOf(sq));

    if (t === 'P') {
      if (capture) s += fileChar(from) + 'x';
      s += squareName(to);
      if (rankOf(to) === 7 || rankOf(to) === 0) {
        s += '=' + (promo !== '' ? promo : 'Q');
      }
    } else {
      s += t;
      let others = false;
      let sameFile = false;
      let sameRank = false;
      for (let sq = 0; sq < 64; ++sq) {
        if (sq === from || b[sq] !== pc || !isLegal(p, sq, to)) continue;
        others = true;
        sameFile = sameFile || fileOf(sq) === fileOf(from);
        sameRank = sameRank || rankOf(sq) === rankOf(from);
      }
      if (others) {
        if (!sameFile) s += fileChar(from);
        else if (!sameRank) s += String(rankOf(from) + 1);
        else s += squareName(from);
      }
      if (capture) s += 'x';
      s += squareName(to);
    }
  }

  const after = clonePos(p);
  applyMove(after, from, to, promo);
  const king = findKing(after.b, after.whiteToMove);
  if (king >= 0 && isAttacked(after.b, king, !after.whiteToMove)) {
    s += hasAnyLegalMove(after) ? '+' : '#';
  }
  return s;
}

function isResultToken(t: string): boolean {
  return t === '1-0' || t === '0-1' || t === '1/2-1/2' || t === '*' || t === '½-½';
}

export function startingBoard(): Board {
  const b: Board = Array(64).fill('.');
  const back = 'RNBQKBNR';
  for (let f = 0; f < 8; ++f) {
    b[f] = back[f];
    b[8 + f] = 'P';
    b[48 + f] = 'p';
    b[56 + f] = back[f].toLowerCase();
  }
  return b;
}

export function squareName(square: number): string {
  if (square < 0 || square > 63) return '-';
  return String.fromCharCode('a'.charCodeAt(0) + fileOf(square)) + String(rankOf(square) + 1);
}

export function fileOf(square: number): number {
  return square & 7;
}

export function rankOf(square: number): number {
  return square >> 3;
}

function makeGame(initial: Board): Game {
  const game: Game = {
    white: '',
    black: '',
    event: '',
    date: '',
    result: '',
    tags: [],
    plies: [],
    error: '',
    errorStart: -1,
    errorEnd: -1,
    warnings: [],
    initial,
    boardAfter(pliesPlayed: number): Board {
      if (pliesPlayed <= 0 || this.plies.length === 0) return this.initial;
      return this.plies[Math.min(pliesPlayed, this.plies.length) - 1].boardAfter;
    },
  };
  return game;
}

function indexOfChar(text: string, from: number, ch: string): number {
  return text.indexOf(ch, from);
}

export function parsePgn(text: string): Game {
  const game = makeGame(startingBoard());
  const pos: Position = {
    b: startingBoard(),
    whiteToMove: true,
    wk: true, wq: true, bk: true, bq: true,
    ep: -1,
  };

  const len = text.length;
  const ch = (i: number): string => (i >= 0 && i < len ? text[i] : '\0');
  const isWhitespace = (c: string): boolean => /\s/.test(c);
  const isDelimiter = (c: string): boolean => isWhitespace(c) || '{}()[];'.includes(c);
  const isDigit = (c: string): boolean => c >= '0' && c <= '9';

  let i = 0;
  let finished = false;

  while (i < len && !finished && game.error === '') {
    const c = ch(i);

    if (isWhitespace(c)) { ++i; continue; }

    if (c === '[') { // tag: [Name "Value"]
      const end = indexOfChar(text, i, ']');
      const tag = text.substring(i + 1, end < 0 ? len : end).trim();
      const spaceIdx = tag.indexOf(' ');
      const name = (spaceIdx < 0 ? tag : tag.substring(0, spaceIdx)).trim();
      const firstQuote = tag.indexOf('"');
      const lastQuote = tag.lastIndexOf('"');
      const value = (firstQuote >= 0 && lastQuote > firstQuote) ? tag.substring(firstQuote + 1, lastQuote) : '';
      if (name !== '') {
        game.tags.push([name, value]);
        if (name === 'White') game.white = value;
        if (name === 'Black') game.black = value;
        if (name === 'Event') game.event = value;
        if (name === 'Date') game.date = value;
        if (name === 'Result') game.result = value;
      }
      i = end < 0 ? len : end + 1;
      continue;
    }

    if (c === '{') { const end = indexOfChar(text, i, '}'); i = end < 0 ? len : end + 1; continue; }
    if (c === ';') { const end = indexOfChar(text, i, '\n'); i = end < 0 ? len : end + 1; continue; }

    if (c === '(') { // variation (can nest)
      let depth = 0;
      for (; i < len; ++i) {
        const v = ch(i);
        if (v === '{') { const end = indexOfChar(text, i, '}'); i = end < 0 ? len - 1 : end; continue; }
        if (v === '(') ++depth;
        if (v === ')' && --depth === 0) { ++i; break; }
      }
      continue;
    }

    if (c === ')' || c === ']' || c === '}') { ++i; continue; }

    // token (may contain several glued moves: "1.d4Nf62.Nc3d5")
    const start = i;
    while (i < len && !isDelimiter(ch(i))) ++i;
    const end = i;

    let p = start;
    while (p < end) {
      // move number: "12." "12..."
      let k = p;
      while (k < end && isDigit(ch(k))) ++k;
      if (k > p && k < end && ch(k) === '.') {
        while (k < end && ch(k) === '.') ++k;
        p = k;
        continue;
      }
      if (ch(p) === '.') { ++p; continue; }
      if (ch(p) === '$') { ++p; while (p < end && isDigit(ch(p))) ++p; continue; }

      const rest = text.substring(p, end);
      if (isResultToken(rest)) {
        if (game.result === '') game.result = rest;
        finished = true;
        break;
      }

      const ply: Ply = {
        from: -1,
        to: -1,
        piece: 'P',
        white: pos.whiteToMove,
        moveNumber: Math.floor(game.plies.length / 2) + 1,
        san: '',
        textStart: 0,
        textEnd: 0,
        boardAfter: startingBoard(),
      };
      let promo = '';
      let corrected = false;

      const tryMove = (a: number, b2: number): boolean => {
        const r = resolveSan(pos, text.substring(a, b2));
        if (r.ok) { ply.from = r.from; ply.to = r.to; promo = r.promo; return true; }
        return false;
      };

      let sanEnd = -1;
      if (tryMove(p, end)) {
        sanEnd = end; // normal case: token is exactly one move
      } else {
        // 1) glued moves: shortest legal match (long castling before short)
        const upper = rest.toUpperCase().replace(/0/g, 'O');
        if (upper.startsWith('O-O-O')) {
          if (tryMove(p, p + 5)) sanEnd = p + 5;
          else sanEnd = -1;
        } else if (upper.startsWith('O-O')) {
          if (tryMove(p, p + 3)) sanEnd = p + 3;
          else sanEnd = -1;
        } else {
          for (let n = 2; n <= 6 && p + n <= end; ++n) {
            if (!isDigit(ch(p + n - 1)) || !tryMove(p, p + n)) continue;
            sanEnd = p + n;
            // promotion glued: "h1=Q" or "h1Q"
            if (ch(sanEnd) === '=' && 'QRBN'.includes(ch(sanEnd + 1)) && tryMove(p, sanEnd + 2)) {
              sanEnd += 2;
            } else if (promo !== '' && 'QRBN'.includes(ch(sanEnd)) && tryMove(p, sanEnd + 1)) {
              sanEnd += 1;
            }
            tryMove(p, sanEnd);
            break;
          }
        }

        // 2) small errors in a single loose move
        if (sanEnd < 0 && end - p <= 10) {
          const tol = resolveTolerant(pos, rest);
          if (tol !== null) {
            ply.from = tol.from;
            ply.to = tol.to;
            promo = tol.promo;
            sanEnd = end;
            corrected = true;
          }
        }
      }

      if (sanEnd < 0) {
        const errRes = resolveSan(pos, rest);
        game.error = 'move ' + String(ply.moveNumber) + (ply.white ? '. ' : '... ')
          + rest.substring(0, 12) + ': ' + errRes.error;
        game.errorStart = p;
        game.errorEnd = end;
        break;
      }

      // +, # and annotations !? glued to the move (highlight includes + and #, not !?)
      while (sanEnd < end && (ch(sanEnd) === '+' || ch(sanEnd) === '#')) ++sanEnd;
      let markEnd = sanEnd;
      while (sanEnd < end && '!?'.includes(ch(sanEnd))) ++sanEnd;
      while (markEnd > p && '!?'.includes(ch(markEnd - 1))) --markEnd;

      ply.san = toSan(pos, ply.from, ply.to, promo);
      ply.textStart = p;
      ply.textEnd = markEnd;
      ply.piece = typeOf(pos.b[ply.from]);

      if (corrected) {
        game.warnings.push(String(ply.moveNumber) + (ply.white ? '. ' : '... ')
          + text.substring(p, markEnd) + ' → ' + ply.san);
      }

      applyMove(pos, ply.from, ply.to, promo);
      ply.boardAfter = cloneBoard(pos.b);
      game.plies.push(ply);
      p = sanEnd;
    }
  }

  return game;
}

export function formatPgn(game: Game): string {
  let out = '';
  for (const [name, value] of game.tags) {
    out += '[' + name + ' "' + value + '"]\n';
  }
  if (game.tags.length > 0) out += '\n';

  let line = '';
  const addWord = (word: string): void => {
    if (line.length > 0 && line.length + word.length + 1 > 80) {
      out += line + '\n';
      line = '';
    }
    line += (line.length === 0 ? '' : ' ') + word;
  };

  for (const p of game.plies) {
    addWord(p.white ? String(p.moveNumber) + '. ' + p.san : p.san);
  }

  if (game.result !== '') addWord(game.result);

  return out + line;
}
