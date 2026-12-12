#pragma once

#include <juce_core/juce_core.h>
#include <array>

// Escalas de 7 notas: los 7 modos griegos y los modos de la menor armónica y la menor melódica.
namespace scales
{
constexpr int numModes = 21;

inline const char* const modeNamesUtf8[numModes] = {
    "Ionian (Major)", "Dorian", "Phrygian", "Lydian", "Mixolydian", "Aeolian (Natural minor)", "Locrian",
    "Harmonic minor", "Locrian #6", "Ionian #5", "Dorian #4", "Phrygian dominant", "Lydian #2", "Super Locrian bb7",
    "Melodic minor", "Dorian b2", "Lydian augmented", "Lydian dominant", "Mixolydian b6", "Locrian #2", "Altered"
};

inline juce::StringArray modeNames()
{
    juce::StringArray names;
    for (auto* n : modeNamesUtf8)
        names.add (juce::String::fromUTF8 (n));
    return names;
}

inline juce::StringArray rootNames()
{
    return { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };
}

// Semitonos sobre la tónica para un grado (0 = tónica, 7 = octava, 14 = dos octavas; negativo = por debajo)
inline int semitonesForDegree (int mode, int degree) noexcept
{
    static constexpr int parents[3][7] = {
        { 0, 2, 4, 5, 7, 9, 11 }, // mayor
        { 0, 2, 3, 5, 7, 8, 11 }, // menor armónica
        { 0, 2, 3, 5, 7, 9, 11 }, // menor melódica
    };

    mode = juce::jlimit (0, numModes - 1, mode);
    const auto& parent = parents[mode / 7];
    const int rot = mode % 7;
    const int octave = degree >= 0 ? degree / 7 : -((6 - degree) / 7);
    const int d = degree - 7 * octave;
    const int interval = (parent[(d + rot) % 7] - parent[rot] + 12) % 12;
    return interval + 12 * octave;
}

// a1 = grado 0. Cada columna y cada fila suben un grado: h1 = a8 = octava, h8 = dos octavas.
inline int degreeForSquare (int square) noexcept
{
    return (square & 7) + (square >> 3);
}
} // namespace scales
