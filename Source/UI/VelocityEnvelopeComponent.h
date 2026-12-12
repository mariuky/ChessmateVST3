#pragma once

#include <juce_gui_basics/juce_gui_basics.h>
#include "PatternComponent.h"
#include "../PluginProcessor.h"

// Envolvente de velocity estilo Ableton, alineada con los 16 pasos del pattern:
// clic para añadir un punto, arrastrar para moverlo (Shift = ajuste fino),
// doble clic para borrarlo, clic derecho para formas predefinidas.
// Cada paso usa el valor de la envolvente en su centro.
class VelocityEnvelopeComponent : public juce::Component,
                                  public juce::SettableTooltipClient
{
public:
    VelocityEnvelopeComponent (ChessmateAudioProcessor&, const PatternComponent&);

    void update (int currentStep);   // llamado desde el temporizador del editor
    void paint (juce::Graphics&) override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override;
    void mouseMove (const juce::MouseEvent&) override;
    void mouseExit (const juce::MouseEvent&) override;

private:
    using Envelope = ChessmateAudioProcessor::Envelope;
    static constexpr int numSteps = PatternComponent::numSteps;

    juce::Rectangle<float> plotArea() const;
    float xToPixel (float x) const;
    float pixelToX (float px) const;
    float yToPixel (float y) const;
    float pixelToY (float py) const;
    juce::Point<float> pointPosition (int index) const;
    int pointAt (juce::Point<float> p) const;
    void commit (bool notifyHost);
    void showShapesMenu();

    ChessmateAudioProcessor& processor;
    const PatternComponent& pattern;

    Envelope points;
    int shownVersion = -1;
    int currentStep = -1;
    juce::uint32 lastMask = 0;
    int dragIndex = -1, hoverIndex = -1;
    juce::Point<float> dragOffset;
    float dragStartY = 0.0f, dragStartLevel = 0.0f;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (VelocityEnvelopeComponent)
};
