#pragma once

#include <juce_gui_basics/juce_gui_basics.h>
#include "../Chess/ChessGame.h"

// Tablero dibujado en estilo clásico verde/crema con piezas cburnett.
class BoardComponent : public juce::Component
{
public:
    BoardComponent();

    void setPosition (const chess::Board& newBoard, int lastFrom, int lastTo);
    void paint (juce::Graphics&) override;

    static inline const juce::Colour lightSquare { 0xffebecd0 };
    static inline const juce::Colour darkSquare  { 0xff739552 };

private:
    chess::Board board = chess::startingBoard();
    int fromSquare = -1, toSquare = -1;
    std::map<char, std::unique_ptr<juce::Drawable>> pieces;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (BoardComponent)
};
