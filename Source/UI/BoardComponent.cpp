#include "BoardComponent.h"
#include "BinaryData.h"

BoardComponent::BoardComponent()
{
    for (const char* p = "KQRBNPkqrbnp"; *p != 0; ++p)
    {
        const char c = *p;
        const bool white = c >= 'A' && c <= 'Z';
        const char type = white ? c : (char) (c - 'a' + 'A');
        const juce::String resourceName = juce::String (white ? "w" : "b") + juce::String::charToString (type) + "_svg";

        int size = 0;
        if (auto* data = BinaryData::getNamedResource (resourceName.toRawUTF8(), size))
            pieces[c] = juce::Drawable::createFromSVGString (juce::String::fromUTF8 (data, size));
    }
}

void BoardComponent::setPosition (const chess::Board& newBoard, int lastFrom, int lastTo)
{
    board = newBoard;
    fromSquare = lastFrom;
    toSquare = lastTo;
    repaint();
}

void BoardComponent::setNoteNames (const std::array<juce::String, 64>& names)
{
    if (names != noteNames)
    {
        noteNames = names;
        if (showNotes)
            repaint();
    }
}

void BoardComponent::setShowNotes (bool show)
{
    if (show != showNotes)
    {
        showNotes = show;
        repaint();
    }
}

void BoardComponent::paint (juce::Graphics& g)
{
    const float side = (float) juce::jmin (getWidth(), getHeight());
    const float sq = side / 8.0f;
    const juce::Font coordFont (juce::FontOptions (sq * 0.2f, juce::Font::bold));
    g.setFont (coordFont);

    for (int rank = 0; rank < 8; ++rank)
    {
        for (int file = 0; file < 8; ++file)
        {
            const int index = rank * 8 + file;
            const bool light = ((rank + file) % 2) == 1;
            const juce::Rectangle<float> r (file * sq, (7 - rank) * sq, sq, sq);

            g.setColour (light ? lightSquare : darkSquare);
            g.fillRect (r);

            if (index == fromSquare || index == toSquare)
            {
                g.setColour (juce::Colour (0xfff5f682).withAlpha (light ? 0.75f : 0.6f));
                g.fillRect (r);
            }

            // coordenadas: números en la columna a, letras en la fila 1
            g.setColour (light ? darkSquare : lightSquare);
            const auto pad = r.reduced (sq * 0.05f, sq * 0.03f);
            if (file == 0)
                g.drawText (juce::String (rank + 1), pad, juce::Justification::topLeft, false);
            if (rank == 0)
                g.drawText (juce::String::charToString ((juce::juce_wchar) ('a' + file)), pad, juce::Justification::bottomRight, false);

            const char piece = board[(size_t) index];
            if (piece != '.')
            {
                auto it = pieces.find (piece);
                if (it != pieces.end() && it->second != nullptr)
                    it->second->drawWithin (g, r.reduced (sq * 0.02f), juce::RectanglePlacement::centred, 1.0f);
            }
        }
    }

    // nombres de las notas encima de todo, con opacidad media
    if (showNotes)
    {
        g.setFont (juce::FontOptions (sq * 0.26f, juce::Font::bold));
        for (int index = 0; index < 64; ++index)
        {
            if (noteNames[(size_t) index].isEmpty())
                continue;
            const int rank = index / 8, file = index % 8;
            const bool light = ((rank + file) % 2) == 1;
            const juce::Rectangle<float> r (file * sq, (7 - rank) * sq, sq, sq);
            if (board[(size_t) index] != '.')
            {
                // sobre una pieza: pastilla oscura translúcida para que se pueda leer
                const auto pill = r.withSizeKeepingCentre (sq * 0.5f, sq * 0.3f);
                g.setColour (juce::Colours::black.withAlpha (0.4f));
                g.fillRoundedRectangle (pill, sq * 0.08f);
                g.setColour (juce::Colours::white.withAlpha (0.75f));
            }
            else
            {
                g.setColour ((light ? darkSquare.darker (0.6f) : lightSquare).withAlpha (0.55f));
            }
            g.drawText (noteNames[(size_t) index], r, juce::Justification::centred, false);
        }
    }
}
