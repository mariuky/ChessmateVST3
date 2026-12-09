#pragma once

#include <juce_core/juce_core.h>
#include <array>
#include <vector>

namespace chess
{
// Índice de casilla = fila * 8 + columna  (a1 = 0, h1 = 7, a8 = 56, h8 = 63)
// '.' vacía, mayúsculas = blancas (KQRBNP), minúsculas = negras.
using Board = std::array<char, 64>;

Board startingBoard();
juce::String squareName (int square);

inline int fileOf (int square) noexcept { return square & 7; }
inline int rankOf (int square) noexcept { return square >> 3; }

struct Ply
{
    int from = -1;
    int to = -1;            // casilla de destino: es la que suena
    char piece = 'P';       // pieza que se mueve: P N B R Q K (en el enroque, K)
    bool white = true;
    int moveNumber = 1;
    juce::String san;
    int textStart = 0;      // posición de la jugada en el texto PGN original
    int textEnd = 0;
    Board boardAfter {};
};

struct Game
{
    juce::String white, black, event, date, result;
    std::vector<std::pair<juce::String, juce::String>> tags;   // etiquetas en su orden original
    std::vector<Ply> plies;
    juce::String error;             // vacío si la partida se ha leído completa sin errores
    int errorStart = -1, errorEnd = -1; // posición en el texto de la jugada con error
    juce::StringArray warnings;     // jugadas corregidas automáticamente ("12. nf3 → Nf3")
    Board initial = startingBoard();

    // 0 = posición inicial, n = tras n medios movimientos
    const Board& boardAfter (int pliesPlayed) const;
};

// Lee una partida en formato PGN. Ignora etiquetas [..], comentarios {..} y ;
// variantes (..), NAGs ($n), números de jugada y resultado final.
// Si encuentra una jugada inválida, devuelve las jugadas válidas anteriores y rellena `error`.
Game parsePgn (const juce::String& text);

// Reescribe la partida en PGN limpio: etiquetas + jugadas numeradas en SAN estándar.
juce::String formatPgn (const Game& game);
} // namespace chess
