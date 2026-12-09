#include "ChessGame.h"
#include <regex>

namespace chess
{
namespace
{
    bool isWhitePiece (char c) noexcept { return c >= 'A' && c <= 'Z'; }
    bool isBlackPiece (char c) noexcept { return c >= 'a' && c <= 'z'; }
    char typeOf (char c) noexcept { return isBlackPiece (c) ? (char) (c - 'a' + 'A') : c; }
    bool onBoard (int f, int r) noexcept { return f >= 0 && f < 8 && r >= 0 && r < 8; }

    struct Position
    {
        Board b = startingBoard();
        bool whiteToMove = true;
        bool wk = true, wq = true, bk = true, bq = true;
        int ep = -1;
    };

    //==============================================================================
    // Reglas
    bool isAttacked (const Board& b, int sq, bool byWhite)
    {
        const int f = fileOf (sq), r = rankOf (sq);
        auto own = [byWhite] (char c, char type) { return c == (byWhite ? type : (char) (type - 'A' + 'a')); };

        const int pr = byWhite ? r - 1 : r + 1;
        for (int df : { -1, 1 })
            if (onBoard (f + df, pr) && own (b[(size_t) (pr * 8 + f + df)], 'P'))
                return true;

        static const int kn[8][2] = { { 1, 2 }, { 2, 1 }, { 2, -1 }, { 1, -2 }, { -1, -2 }, { -2, -1 }, { -2, 1 }, { -1, 2 } };
        for (auto& d : kn)
            if (onBoard (f + d[0], r + d[1]) && own (b[(size_t) ((r + d[1]) * 8 + f + d[0])], 'N'))
                return true;

        for (int df = -1; df <= 1; ++df)
            for (int dr = -1; dr <= 1; ++dr)
                if ((df != 0 || dr != 0) && onBoard (f + df, r + dr) && own (b[(size_t) ((r + dr) * 8 + f + df)], 'K'))
                    return true;

        auto ray = [&] (int df, int dr, char slider)
        {
            for (int x = f + df, y = r + dr; onBoard (x, y); x += df, y += dr)
            {
                const char c = b[(size_t) (y * 8 + x)];
                if (c == '.')
                    continue;
                return own (c, slider) || own (c, 'Q');
            }
            return false;
        };

        return ray (1, 0, 'R') || ray (-1, 0, 'R') || ray (0, 1, 'R') || ray (0, -1, 'R')
            || ray (1, 1, 'B') || ray (1, -1, 'B') || ray (-1, 1, 'B') || ray (-1, -1, 'B');
    }

    int findKing (const Board& b, bool white)
    {
        for (int i = 0; i < 64; ++i)
            if (b[(size_t) i] == (white ? 'K' : 'k'))
                return i;
        return -1;
    }

    bool pathClear (const Board& b, int from, int to)
    {
        const int df = juce::jlimit (-1, 1, fileOf (to) - fileOf (from));
        const int dr = juce::jlimit (-1, 1, rankOf (to) - rankOf (from));
        for (int x = fileOf (from) + df, y = rankOf (from) + dr; y * 8 + x != to; x += df, y += dr)
            if (b[(size_t) (y * 8 + x)] != '.')
                return false;
        return true;
    }

    bool canReach (const Board& b, char type, int from, int to)
    {
        const int adf = std::abs (fileOf (to) - fileOf (from));
        const int adr = std::abs (rankOf (to) - rankOf (from));
        switch (type)
        {
            case 'N': return (adf == 1 && adr == 2) || (adf == 2 && adr == 1);
            case 'K': return adf <= 1 && adr <= 1 && (adf + adr) > 0;
            case 'R': return (adf == 0) != (adr == 0) && pathClear (b, from, to);
            case 'B': return adf == adr && adf > 0 && pathClear (b, from, to);
            case 'Q': return ((adf == 0) != (adr == 0) || (adf == adr && adf > 0)) && pathClear (b, from, to);
            default:  return false;
        }
    }

    // Movimiento normal (sin enroque) que respeta la forma de mover de la pieza
    bool isPseudoLegal (const Position& p, int from, int to)
    {
        const auto& b = p.b;
        const char pc = b[(size_t) from];
        if (pc == '.' || isWhitePiece (pc) != p.whiteToMove || from == to)
            return false;

        const char target = b[(size_t) to];
        if (target != '.' && isWhitePiece (target) == p.whiteToMove)
            return false;

        const char t = typeOf (pc);
        if (t != 'P')
            return canReach (b, t, from, to);

        const bool w = p.whiteToMove;
        const int dir = w ? 1 : -1;
        const int fileDiff = fileOf (to) - fileOf (from);
        const int rankDiff = rankOf (to) - rankOf (from);

        if (fileDiff == 0)
        {
            if (target != '.')
                return false;
            return rankDiff == dir
                || (rankDiff == 2 * dir && rankOf (from) == (w ? 1 : 6) && b[(size_t) (from + 8 * dir)] == '.');
        }

        return std::abs (fileDiff) == 1 && rankDiff == dir && (target != '.' || to == p.ep);
    }

    void applyMove (Position& p, int from, int to, char promo)
    {
        auto& b = p.b;
        const char pc = b[(size_t) from];
        const bool w = isWhitePiece (pc);
        const char t = typeOf (pc);

        if (t == 'P' && to == p.ep && b[(size_t) to] == '.')
            b[(size_t) (to + (w ? -8 : 8))] = '.'; // captura al paso

        b[(size_t) to] = pc;
        b[(size_t) from] = '.';

        if (t == 'P' && (rankOf (to) == 7 || rankOf (to) == 0))
        {
            const char pt = promo != 0 ? promo : 'Q';
            b[(size_t) to] = w ? pt : (char) (pt - 'A' + 'a');
        }

        if (t == 'K' && std::abs (fileOf (to) - fileOf (from)) == 2) // enroque: mover la torre
        {
            const int base = rankOf (from) * 8;
            if (fileOf (to) == 6) { b[(size_t) (base + 5)] = b[(size_t) (base + 7)]; b[(size_t) (base + 7)] = '.'; }
            else                  { b[(size_t) (base + 3)] = b[(size_t) (base + 0)]; b[(size_t) (base + 0)] = '.'; }
        }

        if (t == 'K')
        {
            if (w) p.wk = p.wq = false;
            else   p.bk = p.bq = false;
        }

        auto touch = [&p] (int s)
        {
            if (s == 0)  p.wq = false;
            if (s == 7)  p.wk = false;
            if (s == 56) p.bq = false;
            if (s == 63) p.bk = false;
        };
        touch (from);
        touch (to);

        p.ep = (t == 'P' && std::abs (to - from) == 16) ? (from + to) / 2 : -1;
        p.whiteToMove = ! p.whiteToMove;
    }

    bool leavesKingSafe (const Position& p, int from, int to, char promo)
    {
        Position copy = p;
        applyMove (copy, from, to, promo);
        const int k = findKing (copy.b, p.whiteToMove);
        return k >= 0 && ! isAttacked (copy.b, k, ! p.whiteToMove);
    }

    bool isLegal (const Position& p, int from, int to)
    {
        return isPseudoLegal (p, from, to) && leavesKingSafe (p, from, to, 'Q');
    }

    bool hasAnyLegalMove (const Position& p)
    {
        for (int from = 0; from < 64; ++from)
        {
            const char pc = p.b[(size_t) from];
            if (pc == '.' || isWhitePiece (pc) != p.whiteToMove)
                continue;
            for (int to = 0; to < 64; ++to)
                if (isLegal (p, from, to))
                    return true;
        }
        return false;
    }

    juce::String castleError (const Position& p, bool kingSide, int& from, int& to)
    {
        const auto& b = p.b;
        const bool w = p.whiteToMove;
        from = w ? 4 : 60;
        to = from + (kingSide ? 2 : -2);
        const bool rights = w ? (kingSide ? p.wk : p.wq) : (kingSide ? p.bk : p.bq);
        if (! rights || b[(size_t) from] != (w ? 'K' : 'k'))
            return "castling not allowed";
        if (! pathClear (b, from, kingSide ? from + 3 : from - 4))
            return "castling blocked";
        const int step = kingSide ? 1 : -1;
        for (int s = from; s != to + step; s += step)
            if (isAttacked (b, s, ! w))
                return "castling through check";
        return {};
    }

    //==============================================================================
    // Notación
    juce::String withoutAnnotations (juce::String s)
    {
        if (s.endsWithIgnoreCase ("e.p."))
            s = s.dropLastCharacters (4).trimEnd();
        while (s.isNotEmpty() && juce::String ("+#!?").containsChar (s.getLastCharacter()))
            s = s.dropLastCharacters (1);
        return s;
    }

    // Variantes habituales -> SAN estándar (figuras, guiones largos, enroques con ceros o minúsculas)
    juce::String normaliseSan (const juce::String& raw)
    {
        juce::String s;
        for (auto c : raw)
        {
            switch (c)
            {
                case 0x2654: case 0x265A: s << 'K'; break;
                case 0x2655: case 0x265B: s << 'Q'; break;
                case 0x2656: case 0x265C: s << 'R'; break;
                case 0x2657: case 0x265D: s << 'B'; break;
                case 0x2658: case 0x265E: s << 'N'; break;
                case 0x2659: case 0x265F: break; // peón: sin letra
                case 0x2013: case 0x2014: case 0x2212: s << '-'; break;
                default: s << juce::String::charToString (c); break;
            }
        }

        s = withoutAnnotations (s.trim());
        const auto upper = s.toUpperCase().replaceCharacter ('0', 'O');
        if (upper == "O-O" || upper == "OO")       return "O-O";
        if (upper == "O-O-O" || upper == "OOO")    return "O-O-O";
        return s;
    }

    bool looksLikeSingleSan (const juce::String& normalised)
    {
        static const std::regex pattern ("^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?[x:-]?[a-h][1-8](=?[QRBN])?)$");
        return std::regex_match (normalised.toStdString(), pattern);
    }

    // Traduce una jugada SAN estricta a (origen, destino, coronación). Devuelve un mensaje de error o "".
    juce::String resolveSan (const Position& p, const juce::String& rawSan, int& from, int& to, char& promo)
    {
        const auto& b = p.b;
        const bool w = p.whiteToMove;
        promo = 0;

        const auto san = normaliseSan (rawSan);
        if (! looksLikeSingleSan (san))
            return "unrecognised move";

        if (san == "O-O" || san == "O-O-O")
            return castleError (p, san == "O-O", from, to);

        std::string s = san.toStdString();

        const auto eq = s.find ('=');
        if (eq != std::string::npos)
        {
            promo = s[eq + 1];
            s.resize (eq);
        }
        else if (std::strchr ("QRBN", s.back()) != nullptr)
        {
            promo = s.back();
            s.pop_back();
        }

        const char df = s[s.size() - 2], dr = s[s.size() - 1];
        to = (dr - '1') * 8 + (df - 'a');

        std::string rest = s.substr (0, s.size() - 2);
        char type = 'P';
        if (! rest.empty() && std::strchr ("KQRBN", rest[0]) != nullptr)
        {
            type = rest[0];
            rest.erase (0, 1);
        }

        int disFile = -1, disRank = -1;
        for (char c : rest)
        {
            if (c >= 'a' && c <= 'h')       disFile = c - 'a';
            else if (c >= '1' && c <= '8')  disRank = c - '1';
        }

        if (promo != 0 && (type != 'P' || (rankOf (to) != 7 && rankOf (to) != 0)))
            return "invalid promotion";

        const char mine = w ? type : (char) (type - 'A' + 'a');
        int found = 0;
        for (int sq = 0; sq < 64; ++sq)
        {
            if (b[(size_t) sq] != mine) continue;
            if (disFile >= 0 && fileOf (sq) != disFile) continue;
            if (disRank >= 0 && rankOf (sq) != disRank) continue;
            if (! isPseudoLegal (p, sq, to) || ! leavesKingSafe (p, sq, to, promo)) continue;
            from = sq;
            ++found;
        }

        if (found == 0) return "illegal move";
        if (found > 1)  return "ambiguous move";
        if (type == 'P' && (rankOf (to) == 7 || rankOf (to) == 0) && promo == 0)
            promo = 'Q';
        return {};
    }

    // Corrección de errores pequeños: si solo hay una jugada legal posible hacia la casilla
    // de destino escrita (con la pieza indicada, o con cualquier pieza), se acepta.
    bool resolveTolerant (const Position& p, const juce::String& rawSan, int& from, int& to, char& promo)
    {
        auto san = normaliseSan (rawSan);

        // pieza en minúscula: "nf3" -> "Nf3" ('b' no, porque es la columna b)
        if (san.length() >= 3 && juce::String ("kqrn").containsChar (san[0]))
            if (resolveSan (p, san.substring (0, 1).toUpperCase() + san.substring (1), from, to, promo).isEmpty())
                return true;

        // casilla de destino: la última pareja letra+número
        int dest = -1;
        for (int i = san.length() - 2; i >= 0 && dest < 0; --i)
            if (san[i] >= 'a' && san[i] <= 'h' && san[i + 1] >= '1' && san[i + 1] <= '8')
                dest = (san[i + 1] - '1') * 8 + (san[i] - 'a');
        if (dest < 0)
            return false;

        const auto first = san.isNotEmpty() ? san[0] : 0;
        const char hint = juce::String ("KQRBN").containsChar (first) ? (char) first : 0;

        std::vector<int> all, matching;
        for (int sq = 0; sq < 64; ++sq)
        {
            if (! isLegal (p, sq, dest))
                continue;
            all.push_back (sq);
            if (hint != 0 && typeOf (p.b[(size_t) sq]) == hint)
                matching.push_back (sq);
        }

        const auto& chosen = matching.size() == 1 ? matching : all;
        if (chosen.size() != 1)
            return false;

        from = chosen[0];
        to = dest;
        promo = 0;
        if (typeOf (p.b[(size_t) from]) == 'P' && (rankOf (to) == 7 || rankOf (to) == 0))
        {
            const auto last = san.getLastCharacter();
            promo = juce::String ("QRBN").containsChar (last) ? (char) last : 'Q';
        }
        return true;
    }

    // SAN estándar para una jugada ya validada
    juce::String toSan (const Position& p, int from, int to, char promo)
    {
        const auto& b = p.b;
        const char pc = b[(size_t) from];
        const char t = typeOf (pc);
        juce::String s;

        if (t == 'K' && std::abs (fileOf (to) - fileOf (from)) == 2)
        {
            s = fileOf (to) == 6 ? "O-O" : "O-O-O";
        }
        else
        {
            const bool capture = b[(size_t) to] != '.' || (t == 'P' && fileOf (to) != fileOf (from));
            const auto fileChar = [] (int sq) { return juce::String::charToString ((juce::juce_wchar) ('a' + fileOf (sq))); };

            if (t == 'P')
            {
                if (capture)
                    s << fileChar (from) << "x";
                s << squareName (to);
                if (rankOf (to) == 7 || rankOf (to) == 0)
                    s << "=" << juce::String::charToString ((juce::juce_wchar) (promo != 0 ? promo : 'Q'));
            }
            else
            {
                s << juce::String::charToString ((juce::juce_wchar) t);
                bool others = false, sameFile = false, sameRank = false;
                for (int sq = 0; sq < 64; ++sq)
                {
                    if (sq == from || b[(size_t) sq] != pc || ! isLegal (p, sq, to))
                        continue;
                    others = true;
                    sameFile = sameFile || fileOf (sq) == fileOf (from);
                    sameRank = sameRank || rankOf (sq) == rankOf (from);
                }
                if (others)
                {
                    if (! sameFile)       s << fileChar (from);
                    else if (! sameRank)  s << juce::String (rankOf (from) + 1);
                    else                  s << squareName (from);
                }
                if (capture)
                    s << "x";
                s << squareName (to);
            }
        }

        Position after = p;
        applyMove (after, from, to, promo);
        const int king = findKing (after.b, after.whiteToMove);
        if (king >= 0 && isAttacked (after.b, king, ! after.whiteToMove))
            s << (hasAnyLegalMove (after) ? "+" : "#");
        return s;
    }

    bool isResultToken (const juce::String& t)
    {
        return t == "1-0" || t == "0-1" || t == "1/2-1/2" || t == "*" || t == juce::String::fromUTF8 ("½-½");
    }
} // namespace

//==============================================================================
Board startingBoard()
{
    Board b;
    b.fill ('.');
    const char* back = "RNBQKBNR";
    for (int f = 0; f < 8; ++f)
    {
        b[(size_t) f] = back[f];
        b[(size_t) (8 + f)] = 'P';
        b[(size_t) (48 + f)] = 'p';
        b[(size_t) (56 + f)] = (char) (back[f] - 'A' + 'a');
    }
    return b;
}

juce::String squareName (int square)
{
    if (square < 0 || square > 63)
        return "-";
    return juce::String::charToString ((juce::juce_wchar) ('a' + fileOf (square)))
         + juce::String (rankOf (square) + 1);
}

const Board& Game::boardAfter (int pliesPlayed) const
{
    if (pliesPlayed <= 0 || plies.empty())
        return initial;
    return plies[(size_t) juce::jmin (pliesPlayed, (int) plies.size()) - 1].boardAfter;
}

Game parsePgn (const juce::String& text)
{
    Game game;
    Position pos;

    const int len = text.length();
    auto ch = [&text, len] (int i) -> juce::juce_wchar { return i >= 0 && i < len ? text[i] : 0; };
    auto isDelimiter = [] (juce::juce_wchar c) { return juce::CharacterFunctions::isWhitespace (c) || juce::String ("{}()[];").containsChar (c); };
    auto isDigit = [] (juce::juce_wchar c) { return c >= '0' && c <= '9'; };

    int i = 0;
    bool finished = false;

    while (i < len && ! finished && game.error.isEmpty())
    {
        const auto c = ch (i);

        if (juce::CharacterFunctions::isWhitespace (c)) { ++i; continue; }

        if (c == '[') // etiqueta: [Nombre "Valor"]
        {
            const int end = text.indexOfChar (i, ']');
            const auto tag = text.substring (i + 1, end < 0 ? len : end).trim();
            const auto name = tag.upToFirstOccurrenceOf (" ", false, false).trim();
            const auto value = tag.fromFirstOccurrenceOf ("\"", false, false).upToLastOccurrenceOf ("\"", false, false);
            if (name.isNotEmpty())
            {
                game.tags.push_back ({ name, value });
                if (name == "White")  game.white = value;
                if (name == "Black")  game.black = value;
                if (name == "Event")  game.event = value;
                if (name == "Date")   game.date = value;
                if (name == "Result") game.result = value;
            }
            i = end < 0 ? len : end + 1;
            continue;
        }

        if (c == '{') { const int end = text.indexOfChar (i, '}'); i = end < 0 ? len : end + 1; continue; }
        if (c == ';') { const int end = text.indexOfChar (i, '\n'); i = end < 0 ? len : end + 1; continue; }

        if (c == '(') // variante (pueden anidarse)
        {
            int depth = 0;
            for (; i < len; ++i)
            {
                const auto v = ch (i);
                if (v == '{') { const int end = text.indexOfChar (i, '}'); i = end < 0 ? len - 1 : end; continue; }
                if (v == '(') ++depth;
                if (v == ')' && --depth == 0) { ++i; break; }
            }
            continue;
        }

        if (c == ')' || c == ']' || c == '}') { ++i; continue; }

        // token (puede contener varias jugadas pegadas: "1.d4Nf62.Nc3d5")
        const int start = i;
        while (i < len && ! isDelimiter (ch (i)))
            ++i;
        const int end = i;

        int p = start;
        while (p < end)
        {
            // número de jugada: "12." "12..."
            int k = p;
            while (k < end && isDigit (ch (k))) ++k;
            if (k > p && k < end && ch (k) == '.')
            {
                while (k < end && ch (k) == '.') ++k;
                p = k;
                continue;
            }
            if (ch (p) == '.') { ++p; continue; }
            if (ch (p) == '$') { ++p; while (p < end && isDigit (ch (p))) ++p; continue; }

            const auto rest = text.substring (p, end);
            if (isResultToken (rest))
            {
                if (game.result.isEmpty())
                    game.result = rest;
                finished = true;
                break;
            }

            Ply ply;
            ply.white = pos.whiteToMove;
            ply.moveNumber = (int) game.plies.size() / 2 + 1;
            char promo = 0;
            bool corrected = false;

            auto tryMove = [&] (int a, int b) { return resolveSan (pos, text.substring (a, b), ply.from, ply.to, promo).isEmpty(); };

            int sanEnd = -1;
            if (tryMove (p, end))
            {
                sanEnd = end; // caso normal: el token es exactamente una jugada
            }
            else
            {
                // 1) jugadas pegadas: la jugada legal más corta (enroque largo antes que corto)
                const auto upper = rest.toUpperCase().replaceCharacter ('0', 'O');
                if (upper.startsWith ("O-O-O"))      sanEnd = tryMove (p, p + 5) ? p + 5 : -1;
                else if (upper.startsWith ("O-O"))   sanEnd = tryMove (p, p + 3) ? p + 3 : -1;
                else
                {
                    for (int n = 2; n <= 6 && p + n <= end; ++n)
                    {
                        if (! isDigit (ch (p + n - 1)) || ! tryMove (p, p + n))
                            continue;
                        sanEnd = p + n;
                        // coronación pegada: "h1=Q" o "h1Q"
                        if (ch (sanEnd) == '=' && juce::String ("QRBN").containsChar (ch (sanEnd + 1)) && tryMove (p, sanEnd + 2))
                            sanEnd += 2;
                        else if (promo != 0 && juce::String ("QRBN").containsChar (ch (sanEnd)) && tryMove (p, sanEnd + 1))
                            sanEnd += 1;
                        tryMove (p, sanEnd);
                        break;
                    }
                }

                // 2) errores pequeños en una jugada suelta
                if (sanEnd < 0 && end - p <= 10 && resolveTolerant (pos, rest, ply.from, ply.to, promo))
                {
                    sanEnd = end;
                    corrected = true;
                }
            }

            if (sanEnd < 0)
            {
                int from = -1, to = -1;
                char pr = 0;
                auto err = resolveSan (pos, rest, from, to, pr);
                game.error = "move " + juce::String (ply.moveNumber) + (ply.white ? ". " : "... ")
                           + rest.substring (0, 12) + ": " + err;
                game.errorStart = p;
                game.errorEnd = end;
                break;
            }

            // +, # y anotaciones !? pegadas a la jugada (el resaltado incluye + y #, no !?)
            while (sanEnd < end && (ch (sanEnd) == '+' || ch (sanEnd) == '#'))
                ++sanEnd;
            int markEnd = sanEnd;
            while (sanEnd < end && juce::String ("!?").containsChar (ch (sanEnd)))
                ++sanEnd;
            while (markEnd > p && juce::String ("!?").containsChar (ch (markEnd - 1)))
                --markEnd;

            ply.san = toSan (pos, ply.from, ply.to, promo);
            ply.textStart = p;
            ply.textEnd = markEnd;
            ply.piece = typeOf (pos.b[(size_t) ply.from]);

            if (corrected)
                game.warnings.add (juce::String (ply.moveNumber) + (ply.white ? ". " : "... ")
                                   + text.substring (p, markEnd) + juce::String::fromUTF8 (" → ") + ply.san);

            applyMove (pos, ply.from, ply.to, promo);
            ply.boardAfter = pos.b;
            game.plies.push_back (std::move (ply));
            p = sanEnd;
        }
    }

    return game;
}

juce::String formatPgn (const Game& game)
{
    juce::String out;
    for (auto& [name, value] : game.tags)
        out << "[" << name << " \"" << value << "\"]\n";
    if (! game.tags.empty())
        out << "\n";

    juce::String line;
    auto addWord = [&] (const juce::String& word)
    {
        if (line.isNotEmpty() && line.length() + word.length() + 1 > 80)
        {
            out << line << "\n";
            line.clear();
        }
        line << (line.isEmpty() ? "" : " ") << word;
    };

    for (auto& p : game.plies)
        addWord (p.white ? juce::String (p.moveNumber) + ". " + p.san : p.san);

    if (game.result.isNotEmpty())
        addWord (game.result);

    return out + line;
}
} // namespace chess
