#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_gui_basics/juce_gui_basics.h>

// Secuenciador de 16 pasos estilo step sequencer: clic para activar/desactivar,
// arrastrar para "pintar" varios pasos con el mismo estado.
class PatternComponent : public juce::Component
{
public:
    explicit PatternComponent (juce::AudioProcessorValueTreeState& state);

    void update (int currentStep);   // llamado desde el temporizador del editor
    void paint (juce::Graphics&) override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override;

    static constexpr int numSteps = 16;

    // Geometría y estado compartidos con la envolvente de velocity (misma x y ancho)
    juce::Rectangle<float> cellBounds (int step) const;
    bool isOn (int step) const;

private:
    int stepAt (juce::Point<float> p) const;
    void setStep (int step, bool on);

    std::array<juce::RangedAudioParameter*, numSteps> params {};
    int currentStep = -1;
    juce::uint32 lastMask = 0;
    bool paintValue = true;
    int lastPainted = -1;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (PatternComponent)
};
