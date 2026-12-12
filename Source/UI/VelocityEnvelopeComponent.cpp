#include "VelocityEnvelopeComponent.h"

namespace
{
    const juce::Colour panelColour { 0xff262421 };
    const juce::Colour outlineColour { 0xff45423e };
    const juce::Colour lineColour { 0xff81b64c };
    const juce::Colour barColour { 0xffffb340 };
    const juce::Colour dimText { 0xff9e9b98 };
    constexpr float pointRadius = 4.5f;
}

VelocityEnvelopeComponent::VelocityEnvelopeComponent (ChessmateAudioProcessor& p, const PatternComponent& pat)
    : processor (p), pattern (pat)
{
    setRepaintsOnMouseActivity (false);
}

void VelocityEnvelopeComponent::update (int step)
{
    juce::uint32 mask = 0;
    for (int i = 0; i < numSteps; ++i)
        if (pattern.isOn (i))
            mask |= (1u << i);

    const int version = processor.getEnvelopeVersion();
    if (version != shownVersion && dragIndex < 0)
    {
        shownVersion = version;
        points = processor.getVelocityEnvelope();
        hoverIndex = -1;
        repaint();
    }

    if (step != currentStep || mask != lastMask)
    {
        currentStep = step;
        lastMask = mask;
        repaint();
    }
}

//==============================================================================
// Eje x: 0 = borde izquierdo del paso 1, 1 = borde derecho del paso 16.
// El centro de cada paso cae exactamente en (i + 0,5) / 16, aunque haya huecos entre grupos.
juce::Rectangle<float> VelocityEnvelopeComponent::plotArea() const
{
    const auto first = pattern.cellBounds (0);
    const auto last = pattern.cellBounds (numSteps - 1);
    return { first.getX(), 8.0f, last.getRight() - first.getX(), (float) getHeight() - 16.0f };
}

float VelocityEnvelopeComponent::xToPixel (float x) const
{
    const float u = juce::jlimit (0.0f, 1.0f, x) * numSteps - 0.5f; // en unidades de paso, 0 = centro del paso 1
    if (u <= 0.0f)
    {
        const auto r = pattern.cellBounds (0);
        return r.getCentreX() + u * r.getWidth();
    }
    if (u >= numSteps - 1)
    {
        const auto r = pattern.cellBounds (numSteps - 1);
        return r.getCentreX() + (u - (numSteps - 1)) * r.getWidth();
    }
    const int i = (int) u;
    const float a = pattern.cellBounds (i).getCentreX();
    const float b = pattern.cellBounds (i + 1).getCentreX();
    return a + (b - a) * (u - (float) i);
}

float VelocityEnvelopeComponent::pixelToX (float px) const
{
    const auto first = pattern.cellBounds (0);
    const auto last = pattern.cellBounds (numSteps - 1);

    float u;
    if (px <= first.getCentreX())
        u = (px - first.getCentreX()) / first.getWidth();
    else if (px >= last.getCentreX())
        u = (numSteps - 1) + (px - last.getCentreX()) / last.getWidth();
    else
    {
        int i = 0;
        while (i < numSteps - 2 && px > pattern.cellBounds (i + 1).getCentreX())
            ++i;
        const float a = pattern.cellBounds (i).getCentreX();
        const float b = pattern.cellBounds (i + 1).getCentreX();
        u = (float) i + (px - a) / (b - a);
    }
    return juce::jlimit (0.0f, 1.0f, (u + 0.5f) / numSteps);
}

float VelocityEnvelopeComponent::yToPixel (float y) const
{
    const auto area = plotArea();
    return area.getBottom() - y * area.getHeight();
}

float VelocityEnvelopeComponent::pixelToY (float py) const
{
    const auto area = plotArea();
    return juce::jlimit (0.0f, 1.0f, (area.getBottom() - py) / area.getHeight());
}

juce::Point<float> VelocityEnvelopeComponent::pointPosition (int index) const
{
    const auto& p = points[(size_t) index];
    return { xToPixel (p.x), yToPixel (p.y) };
}

int VelocityEnvelopeComponent::pointAt (juce::Point<float> pos) const
{
    int best = -1;
    float bestDistance = pointRadius + 4.0f;
    for (int i = 0; i < (int) points.size(); ++i)
    {
        const float d = pointPosition (i).getDistanceFrom (pos);
        if (d <= bestDistance)
        {
            best = i;
            bestDistance = d;
        }
    }
    return best;
}

void VelocityEnvelopeComponent::commit (bool notifyHost)
{
    processor.setVelocityEnvelope (points, notifyHost);
    shownVersion = processor.getEnvelopeVersion();
    repaint();
}

//==============================================================================
void VelocityEnvelopeComponent::paint (juce::Graphics& g)
{
    const auto bounds = getLocalBounds().toFloat();
    g.setColour (panelColour);
    g.fillRoundedRectangle (bounds, 6.0f);
    g.setColour (outlineColour);
    g.drawRoundedRectangle (bounds.reduced (0.5f), 6.0f, 1.0f);

    const auto area = plotArea();

    // título vertical en el margen izquierdo
    {
        juce::Graphics::ScopedSaveState save (g);
        const float marginCentre = area.getX() * 0.5f;
        g.addTransform (juce::AffineTransform::rotation (-juce::MathConstants<float>::halfPi, marginCentre, bounds.getCentreY()));
        g.setColour (dimText);
        g.setFont (juce::FontOptions (10.5f, juce::Font::bold));
        g.drawText ("VELOCITY", juce::Rectangle<float> (bounds.getHeight(), 14.0f).withCentre ({ marginCentre, bounds.getCentreY() }),
                    juce::Justification::centred, false);
    }

    // líneas guía horizontales
    g.setColour (juce::Colours::white.withAlpha (0.05f));
    for (float level : { 0.25f, 0.5f, 0.75f })
        g.drawHorizontalLine (juce::roundToInt (yToPixel (level)), area.getX(), area.getRight());

    // barras: velocity resultante de cada paso (más tenue si el paso está apagado)
    for (int i = 0; i < numSteps; ++i)
    {
        const auto cell = pattern.cellBounds (i);
        auto column = juce::Rectangle<float> (cell.getX(), area.getY(), cell.getWidth(), area.getHeight());
        if (i == currentStep)
        {
            g.setColour (juce::Colours::white.withAlpha (0.06f));
            g.fillRect (column);
        }

        const float level = ChessmateAudioProcessor::evaluateEnvelope (points, ((float) i + 0.5f) / numSteps);
        const float top = yToPixel (level);
        const float barWidth = juce::jmax (3.0f, cell.getWidth() * 0.22f);
        const juce::Rectangle<float> bar (cell.getCentreX() - barWidth * 0.5f, top, barWidth, area.getBottom() - top);
        g.setColour (barColour.withAlpha (pattern.isOn (i) ? (i == currentStep ? 0.9f : 0.45f) : 0.15f));
        g.fillRect (bar);
    }

    // envolvente: se prolonga en horizontal antes del primer punto y después del último
    if (! points.empty())
    {
        juce::Path line;
        line.startNewSubPath (area.getX(), yToPixel (points.front().y));
        for (int i = 0; i < (int) points.size(); ++i)
            line.lineTo (pointPosition (i));
        line.lineTo (area.getRight(), yToPixel (points.back().y));

        juce::Path fill (line);
        fill.lineTo (area.getRight(), area.getBottom());
        fill.lineTo (area.getX(), area.getBottom());
        fill.closeSubPath();
        g.setColour (lineColour.withAlpha (0.12f));
        g.fillPath (fill);

        g.setColour (lineColour);
        g.strokePath (line, juce::PathStrokeType (2.0f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));

        for (int i = 0; i < (int) points.size(); ++i)
        {
            const auto c = pointPosition (i);
            const bool hot = i == dragIndex || (dragIndex < 0 && i == hoverIndex);
            const auto circle = juce::Rectangle<float> (pointRadius * 2.0f, pointRadius * 2.0f).withCentre (c);
            g.setColour (hot ? juce::Colours::white : panelColour);
            g.fillEllipse (circle);
            g.setColour (lineColour);
            g.drawEllipse (circle, 1.8f);
        }

        // valor del punto activo
        const int active = dragIndex >= 0 ? dragIndex : hoverIndex;
        if (juce::isPositiveAndBelow (active, (int) points.size()))
        {
            const auto c = pointPosition (active);
            const auto text = juce::String (ChessmateAudioProcessor::velocityForLevel (points[(size_t) active].y));
            g.setFont (juce::FontOptions (12.0f, juce::Font::bold));
            auto label = juce::Rectangle<float> (32.0f, 16.0f).withCentre (c.translated (0.0f, c.y - area.getY() > 20.0f ? -15.0f : 15.0f));
            label = label.constrainedWithin (bounds.reduced (2.0f));
            g.setColour (juce::Colours::black.withAlpha (0.7f));
            g.fillRoundedRectangle (label, 3.0f);
            g.setColour (juce::Colours::white);
            g.drawText (text, label, juce::Justification::centred, false);
        }
    }
}

//==============================================================================
void VelocityEnvelopeComponent::mouseDown (const juce::MouseEvent& e)
{
    if (e.mods.isPopupMenu())
    {
        showShapesMenu();
        return;
    }

    int index = pointAt (e.position);
    if (index < 0)
    {
        // clic en una zona vacía: nuevo punto
        const ChessmateAudioProcessor::EnvelopePoint p { pixelToX (e.position.x), pixelToY (e.position.y) };
        auto it = std::upper_bound (points.begin(), points.end(), p.x, [] (float x, auto& q) { return x < q.x; });
        index = (int) std::distance (points.begin(), points.insert (it, p));
    }

    dragIndex = index;
    dragOffset = pointPosition (index) - e.position;
    dragStartY = e.position.y;
    dragStartLevel = points[(size_t) index].y;
    commit (false);
}

void VelocityEnvelopeComponent::mouseDrag (const juce::MouseEvent& e)
{
    if (! juce::isPositiveAndBelow (dragIndex, (int) points.size()))
        return;

    const auto pos = e.position + dragOffset;
    auto& p = points[(size_t) dragIndex];

    // no puede adelantar a sus vecinos
    const float minX = dragIndex > 0 ? points[(size_t) dragIndex - 1].x : 0.0f;
    const float maxX = dragIndex < (int) points.size() - 1 ? points[(size_t) dragIndex + 1].x : 1.0f;
    p.x = juce::jlimit (minX, maxX, pixelToX (pos.x));

    if (e.mods.isShiftDown()) // ajuste fino del valor
        p.y = juce::jlimit (0.0f, 1.0f, dragStartLevel - (e.position.y - dragStartY) / plotArea().getHeight() * 0.15f);
    else
    {
        p.y = pixelToY (pos.y);
        dragStartY = e.position.y;
        dragStartLevel = p.y;
    }

    commit (false);
}

void VelocityEnvelopeComponent::mouseUp (const juce::MouseEvent& e)
{
    if (dragIndex >= 0)
    {
        dragIndex = -1;
        hoverIndex = pointAt (e.position);
        commit (true);
    }
}

void VelocityEnvelopeComponent::mouseDoubleClick (const juce::MouseEvent& e)
{
    // doble clic sobre un punto: se borra (siempre queda al menos uno)
    const int index = pointAt (e.position);
    if (index >= 0 && points.size() > 1)
    {
        points.erase (points.begin() + index);
        dragIndex = -1;
        hoverIndex = -1;
        commit (true);
    }
}

void VelocityEnvelopeComponent::mouseMove (const juce::MouseEvent& e)
{
    const int index = pointAt (e.position);
    if (index != hoverIndex)
    {
        hoverIndex = index;
        setMouseCursor (index >= 0 ? juce::MouseCursor::DraggingHandCursor : juce::MouseCursor::NormalCursor);
        repaint();
    }
}

void VelocityEnvelopeComponent::mouseExit (const juce::MouseEvent&)
{
    if (hoverIndex >= 0)
    {
        hoverIndex = -1;
        repaint();
    }
}

void VelocityEnvelopeComponent::showShapesMenu()
{
    const auto level = ChessmateAudioProcessor::levelForVelocity;
    juce::PopupMenu menu;
    menu.addSectionHeader ("Velocity shapes");
    menu.addItem (1, "Flat (100)");
    menu.addItem (2, "Ramp up");
    menu.addItem (3, "Ramp down");
    menu.addItem (4, "Accent every beat");

    menu.showMenuAsync (juce::PopupMenu::Options().withTargetComponent (this).withMousePosition(),
                        [safe = juce::Component::SafePointer<VelocityEnvelopeComponent> (this), level] (int result)
                        {
                            if (safe == nullptr || result == 0)
                                return;

                            Envelope shape;
                            switch (result)
                            {
                                case 1: shape = ChessmateAudioProcessor::defaultEnvelope(); break;
                                case 2: shape = { { 0.0f, level (40) }, { 1.0f, level (127) } }; break;
                                case 3: shape = { { 0.0f, level (127) }, { 1.0f, level (40) } }; break;
                                case 4:
                                    for (int beat = 0; beat < 4; ++beat)
                                    {
                                        const float start = beat / 4.0f;
                                        shape.push_back ({ start, level (127) });
                                        shape.push_back ({ start + 1.0f / numSteps, level (127) });
                                        shape.push_back ({ start + 1.0f / numSteps, level (80) });
                                        shape.push_back ({ start + 1.0f / 4.0f, level (80) });
                                    }
                                    break;
                                default: return;
                            }

                            safe->points = shape;
                            safe->commit (true);
                        });
}
