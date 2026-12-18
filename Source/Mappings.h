#pragma once

#include <juce_core/juce_core.h>
#include <algorithm>
#include <array>
#include <vector>
#include "Chess/ChessGame.h"
#include "Scales.h"

// Modos de distribución de notas en el tablero.
// Todos devuelven un GRADO de la escala (0 = tónica en a1 sin transponer, 7 = octava...);
// la escala, la tonalidad y la transposición se aplican después, en tiempo real.
namespace mappings
{
enum Mapping
{
    normal,         // columna + fila (a1 = tónica, h8 = dos octavas)
    flipSides,      // igual, leído desde el lado de las negras
    smooth,         // nota de Normal en la octava más cercana a la nota anterior
    thirds,         // columna = +1 grado, fila = +2 grados (terceras)
    fourths,        // columna = +1 grado, fila = +3 grados (cuartas, estilo Push)
    squareColour,   // casillas claras = notas del acorde, oscuras = notas de paso
    chordsPop,      // solo notas del acorde; progresión 1-5-6-4, un acorde por vuelta del pattern
    chordsJazz,     // ídem con 2-5-1-1
    motion,         // la melodía sigue el movimiento de la pieza (avanzar = subir)
    pieceRegister,  // la casilla da la nota y la pieza la octava
    hilbert,        // orden de una curva de Hilbert: casillas vecinas = grados vecinos
    material,       // Normal, y el modo se aclara u oscurece según el balance de material
    // Más progresiones de acordes. Van al final para no cambiar el número de los modos ya guardados en proyectos y presets
    chordsRock,       // 1-4-5-4
    chordsFifties,    // 1-6-4-5
    chordsAnthem,     // 1-4-6-5
    chordsAndalusian, // 1-7-6-5
    chordsTurnaround, // 1-6-2-5
    chordsRising,     // 1-3-4-5
    chordsDreamy,     // 1-3-6-4
    chordsModal,      // 1-7-4-1
    numMappings
};

inline juce::StringArray names()
{
    return { "Normal", "Flip sides", "Smooth", "Thirds", "Fourths", "Square colour",
             "Chords 1-5-6-4", "Chords 2-5-1", "Motion", "Piece register", "Hilbert curve", "Material",
             "Chords 1-4-5-4", "Chords 1-6-4-5", "Chords 1-4-6-5", "Chords 1-7-6-5",
             "Chords 1-6-2-5", "Chords 1-3-4-5", "Chords 1-3-6-4", "Chords 1-7-4-1" };
}

inline juce::String description (int m)
{
    switch (m)
    {
        case normal:        return "Each file to the right and each rank up is one scale degree higher (a1 = root, h8 = two octaves)";
        case flipSides:     return "Normal, read from Black's side: h8 is the lowest note and a1 the highest";
        case smooth:        return "Same notes as Normal, but each one in the octave closest to the previous note: no big leaps";
        case thirds:        return "Files go up one degree, ranks go up a third: pawn pushes and rook lifts play arpeggios";
        case fourths:       return "Files go up one degree, ranks go up a fourth (like an isomorphic pad layout): wide, open lines";
        case squareColour:  return "Light squares play chord tones (1-3-5), dark squares play passing tones (2-4-6-7)";
        case chordsPop:     return "Only chord tones. The chord changes on every pattern cycle: 1-5-6-4";
        case chordsJazz:    return "Only chord tones. The chord changes on every pattern cycle: 2-5-1-1";
        case motion:        return "The melody follows the piece: moving forward goes up, moving back goes down, sideways moves add steps";
        case pieceRegister: return "The square chooses the note, the piece chooses the octave: pawns low, minor pieces and rooks middle, queen and king high";
        case hilbert:       return "Squares follow a Hilbert curve: neighbouring squares play neighbouring notes";
        case material:      return "Normal notes; the mode gets brighter when White is ahead in material and darker when Black is (Greek modes)";
        case chordsRock:        return "Only chord tones. The chord changes on every pattern cycle: 1-4-5-4 (classic rock)";
        case chordsFifties:     return "Only chord tones. The chord changes on every pattern cycle: 1-6-4-5 (fifties ballad)";
        case chordsAnthem:      return "Only chord tones. The chord changes on every pattern cycle: 1-4-6-5 (anthem)";
        case chordsAndalusian:  return "Only chord tones. The chord changes on every pattern cycle: 1-7-6-5 (Andalusian descent, best in minor modes)";
        case chordsTurnaround:  return "Only chord tones. The chord changes on every pattern cycle: 1-6-2-5 (jazz turnaround)";
        case chordsRising:      return "Only chord tones. The chord changes on every pattern cycle: 1-3-4-5 (always climbing)";
        case chordsDreamy:      return "Only chord tones. The chord changes on every pattern cycle: 1-3-6-4 (dreamy, melancholic)";
        case chordsModal:       return "Only chord tones. The chord changes on every pattern cycle: 1-7-4-1 (modal rock, best in Mixolydian)";
        default:            return {};
    }
}

// ¿La nota depende de la casilla sola? (para mostrarla en el tablero)
// Smooth y Piece register: la casilla fija el nombre de la nota pero no la octava. Motion: no depende de la casilla.
inline bool squareFixesPitchClass (int m) noexcept { return m != motion; }
inline bool squareFixesOctave (int m) noexcept      { return m != motion && m != smooth && m != pieceRegister; }

//==============================================================================
inline int floorDiv (int a, int b) noexcept { return a >= 0 ? a / b : -((b - 1 - a) / b); }

inline int hilbertIndex (int square) noexcept
{
    static const auto table = []
    {
        std::array<int, 64> t {};
        for (int d = 0; d < 64; ++d)
        {
            int x = 0, y = 0, rest = d;
            for (int s = 1; s < 8; s *= 2)
            {
                const int rx = 1 & (rest / 2);
                const int ry = 1 & (rest ^ rx);
                if (ry == 0)
                {
                    if (rx == 1)
                    {
                        x = s - 1 - x;
                        y = s - 1 - y;
                    }
                    std::swap (x, y);
                }
                x += s * rx;
                y += s * ry;
                rest /= 4;
            }
            t[(size_t) (y * 8 + x)] = d;
        }
        return t;
    }();
    return table[(size_t) (square & 63)];
}

inline int pieceRegisterOctave (char piece) noexcept
{
    switch (piece)
    {
        case 'P':                       return 0;
        case 'N': case 'B': case 'R':   return 1;
        default:                        return 2; // Q, K
    }
}

// Raíces de las progresiones (en grados; algunas una octava abajo para no subir demasiado)
struct ChordProgression
{
    int mapping;
    std::array<int, 4> roots;
};

// En el orden del submenú Chords
inline constexpr std::array<ChordProgression, 10> chordProgressions
{{
    { chordsPop,        { 0, -3, -2, 3 } },   // 1 5 6 4
    { chordsJazz,       { 1, -3, 0, 0 } },    // 2 5 1 1
    { chordsRock,       { 0, 3, -3, 3 } },   // 1 4 5 4
    { chordsFifties,    { 0, -2, -4, -3 } }, // 1 6 4 5
    { chordsAnthem,     { 0, -4, -2, -3 } }, // 1 4 6 5
    { chordsAndalusian, { 0, -1, -2, -3 } }, // 1 7 6 5
    { chordsTurnaround, { 0, -2, 1, -3 } },  // 1 6 2 5
    { chordsRising,     { 0, 2, 3, 4 } },    // 1 3 4 5
    { chordsDreamy,     { 0, 2, -2, -4 } },  // 1 3 6 4
    { chordsModal,      { 0, -1, -4, 0 } },  // 1 7 4 1
}};

inline const ChordProgression* findChordProgression (int m) noexcept
{
    for (const auto& p : chordProgressions)
        if (p.mapping == m)
            return &p;
    return nullptr;
}

inline bool isChords (int m) noexcept { return findChordProgression (m) != nullptr; }

inline int chordRoot (int m, int chordIndex) noexcept
{
    const auto* p = findChordProgression (m);
    return p != nullptr ? p->roots[(size_t) (((chordIndex % 4) + 4) % 4)] : 0;
}

// Grado para los modos que dependen solo de la casilla (y de la pieza o del acorde actual)
inline int degreeForSquare (int m, int square, char piece = 'P', int chordIndex = 0) noexcept
{
    const int f = chess::fileOf (square), r = chess::rankOf (square);
    const int diagonal = f + r;

    if (isChords (m))
    {
        const int n = (diagonal * 6 + 7) / 14; // 0..6: tónica, 3ª, 5ª en dos octavas y la doble octava
        return chordRoot (m, chordIndex) + 2 * (n % 3) + 7 * (n / 3);
    }

    switch (m)
    {
        case flipSides:     return 14 - diagonal;
        case thirds:        return f + 2 * r;
        case fourths:       return f + 3 * r - 7;
        case squareColour:
        {
            if (diagonal % 2 == 1) // casilla clara: 1-3-5
            {
                const int k = (diagonal - 1) / 2;
                return 2 * (k % 3) + 7 * (k / 3);
            }
            static constexpr int passing[4] = { 1, 3, 5, 6 };
            const int k = diagonal / 2;
            return passing[k % 4] + 7 * (k / 4);
        }
        case pieceRegister: return diagonal % 7 + 7 * pieceRegisterOctave (piece);
        case hilbert:
        {
            const int t = hilbertIndex (square) % 28;
            return t <= 14 ? t : 28 - t; // zigzag: sin saltos al dar la vuelta
        }
        default:            return diagonal; // normal, smooth, material, motion (respaldo)
    }
}

// Grados más grave y más agudo posibles (para la etiqueta de rango)
inline std::pair<int, int> degreeRange (int m) noexcept
{
    if (const auto* p = findChordProgression (m))
    {
        const auto& r = p->roots;
        return { *std::min_element (r.begin(), r.end()), *std::max_element (r.begin(), r.end()) + 14 };
    }

    switch (m)
    {
        case thirds:        return { 0, 21 };
        case fourths:       return { -7, 21 };
        case pieceRegister: return { 0, 20 };
        default:            return { 0, 14 };
    }
}

//==============================================================================
// Material: modos griegos ordenados de más brillante a más oscuro
inline int modeFor (int m, int selectedMode, int materialShift) noexcept
{
    if (m != material || selectedMode >= 7 || materialShift == 0)
        return selectedMode;

    static constexpr int brightness[7] = { 3, 0, 4, 1, 5, 2, 6 }; // Lidio, Jónico, Mixolidio, Dórico, Eólico, Frigio, Locrio
    int pos = 0;
    while (brightness[pos] != selectedMode)
        ++pos;
    return brightness[juce::jlimit (0, 6, pos - materialShift)];
}

inline int materialBalance (const chess::Board& board) noexcept
{
    int balance = 0;
    for (char c : board)
    {
        int v = 0;
        switch (c == '.' ? '.' : (char) (c >= 'a' ? c - 'a' + 'A' : c))
        {
            case 'P': v = 1; break;
            case 'N': case 'B': v = 3; break;
            case 'R': v = 5; break;
            case 'Q': v = 9; break;
            default: break;
        }
        balance += (c >= 'a' ? -v : v);
    }
    return balance;
}

// Lo que el hilo de audio necesita de cada jugada; lo que depende de la historia se precalcula
struct PlyInfo
{
    int to = 0;
    char piece = 'P';
    int smoothDegree = 7;
    int motionDegree = 7;
    int materialShift = 0;  // -2..2: >0 ventaja blanca
};

inline std::vector<PlyInfo> analyse (const chess::Game& game)
{
    std::vector<PlyInfo> out;
    out.reserve (game.plies.size());

    int smoothPrev = 7, motionPrev = 7;
    for (auto& p : game.plies)
    {
        PlyInfo info;
        info.to = p.to;
        info.piece = p.piece;

        // Smooth: el mismo nombre de nota que Normal, en la octava más cercana a la anterior,
        // con una ligera atracción hacia el centro (grado 7) para no quedarse pegado a los extremos.
        // Si aun así se sale de 0..14, salta una octava hacia dentro.
        const int pc = (chess::fileOf (p.to) + chess::rankOf (p.to)) % 7;
        int best = pc;
        float bestScore = 1.0e9f;
        for (int candidate = pc - 7; candidate <= pc + 14; candidate += 7)
        {
            const float score = (float) std::abs (candidate - smoothPrev) + 0.3f * (float) std::abs (candidate - 7);
            if (score < bestScore)
            {
                best = candidate;
                bestScore = score;
            }
        }
        while (best < 0)  best += 7;
        while (best > 14) best -= 7;
        info.smoothDegree = smoothPrev = best;

        // Motion: avanzar sube, retroceder baja (cada bando desde su lado); los laterales suman pasos
        if (p.from >= 0)
        {
            const int sign = p.white ? 1 : -1;
            const int dy = (chess::rankOf (p.to) - chess::rankOf (p.from)) * sign;
            const int dx = (chess::fileOf (p.to) - chess::fileOf (p.from)) * sign;
            const int delta = dy != 0 ? dy + dx / 2 : juce::jlimit (-3, 3, dx);
            int d = motionPrev + delta;
            while (d < 0 || d > 14) // rebota en los extremos del rango
                d = d < 0 ? -d : 28 - d;
            motionPrev = d;
        }
        info.motionDegree = motionPrev;

        const int balance = materialBalance (p.boardAfter);
        info.materialShift = balance >= 3 ? 2 : balance >= 1 ? 1 : balance <= -3 ? -2 : balance <= -1 ? -1 : 0;

        out.push_back (info);
    }
    return out;
}

// Grado de una jugada con el modo indicado
inline int degreeForPly (int m, const PlyInfo& info, int chordIndex) noexcept
{
    if (m == smooth) return info.smoothDegree;
    if (m == motion) return info.motionDegree;
    return degreeForSquare (m, info.to, info.piece, chordIndex);
}
} // namespace mappings
