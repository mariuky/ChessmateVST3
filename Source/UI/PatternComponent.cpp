#include "PatternComponent.h"
#include "../PluginProcessor.h"

PatternComponent::PatternComponent (juce::AudioProcessorValueTreeState& state)
{
    for (int i = 0; i < numSteps; ++i)
        params[(size_t) i] = state.getParameter (ChessmateAudioProcessor::stepParamId (i));
}

bool PatternComponent::isOn (int step) const
{
    return params[(size_t) step]->getValue() > 0.5f;
}

void PatternComponent::update (int step)
{
    juce::uint32 mask = 0;
    for (int i = 0; i < numSteps; ++i)
        if (isOn (i))
            mask |= (1u << i);

    if (mask != lastMask || step != currentStep)
    {
        lastMask = mask;
        currentStep = step;
        repaint();
    }
}

juce::Rectangle<float> PatternComponent::cellBounds (int step) const
{
    const float gap = 12.0f, groupGap = 30.0f, ledHeight = 5.0f;
    const float h = (float) getHeight() - ledHeight - 6.0f;
    const float w = juce::jmin (h * 1.3f, ((float) getWidth() - 3 * groupGap - 12 * gap) / numSteps);
    const float total = numSteps * w + 12 * gap + 3 * groupGap;
    const float x0 = ((float) getWidth() - total) * 0.5f;
    const float x = x0 + step * (w + gap) + (step / 4) * (groupGap - gap);
    return { x, ledHeight + 6.0f, w, h };
}

int PatternComponent::stepAt (juce::Point<float> p) const
{
    for (int i = 0; i < numSteps; ++i)
    {
        auto r = cellBounds (i);
        if (p.x >= r.getX() - 6.0f && p.x <= r.getRight() + 6.0f)
            return i;
    }
    return -1;
}

void PatternComponent::setStep (int step, bool on)
{
    auto* p = params[(size_t) step];
    p->beginChangeGesture();
    p->setValueNotifyingHost (on ? 1.0f : 0.0f);
    p->endChangeGesture();
    update (currentStep);
}

void PatternComponent::paint (juce::Graphics& g)
{
    for (int i = 0; i < numSteps; ++i)
    {
        const auto r = cellBounds (i);
        const bool groupB = (i / 4) % 2 == 1;

        // LED del paso actual
        auto led = juce::Rectangle<float> (r.getX() + 4.0f, 0.0f, r.getWidth() - 8.0f, 5.0f);
        g.setColour (i == currentStep ? juce::Colour (0xffffb340) : juce::Colour (0xff3a3835));
        g.fillRoundedRectangle (led, 2.0f);

        // caja
        const auto off = groupB ? juce::Colour (0xff4b3f3d) : juce::Colour (0xff3f3d3a);
        if (isOn (i))
        {
            g.setColour (juce::Colour (0xff81b64c));
            g.fillRoundedRectangle (r, 4.0f);
            g.setColour (juce::Colour (0xffa3d160));
            g.fillRoundedRectangle (r.reduced (r.getWidth() * 0.18f, r.getHeight() * 0.18f), 3.0f);
        }
        else
        {
            g.setColour (off);
            g.fillRoundedRectangle (r, 4.0f);
            g.setColour (juce::Colours::black.withAlpha (0.25f));
            g.drawRoundedRectangle (r.reduced (0.5f), 4.0f, 1.0f);
        }

        if (i == currentStep)
        {
            g.setColour (juce::Colours::white.withAlpha (0.35f));
            g.drawRoundedRectangle (r.reduced (1.0f), 4.0f, 2.0f);
        }
    }
}

void PatternComponent::mouseDown (const juce::MouseEvent& e)
{
    const int s = stepAt (e.position);
    if (s < 0)
        return;
    paintValue = ! isOn (s);
    lastPainted = s;
    setStep (s, paintValue);
}

void PatternComponent::mouseDrag (const juce::MouseEvent& e)
{
    const int s = stepAt (e.position);
    if (s >= 0 && s != lastPainted)
    {
        lastPainted = s;
        if (isOn (s) != paintValue)
            setStep (s, paintValue);
    }
}

void PatternComponent::mouseUp (const juce::MouseEvent&)
{
    lastPainted = -1;
}
