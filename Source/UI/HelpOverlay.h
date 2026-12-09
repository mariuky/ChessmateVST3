#pragma once

#include <juce_gui_basics/juce_gui_basics.h>

// Ventana de ayuda que se superpone a la interfaz del plugin.
class HelpOverlay : public juce::Component
{
public:
    HelpOverlay();

    void paint (juce::Graphics&) override;
    void resized() override;
    void mouseDown (const juce::MouseEvent&) override;

private:
    juce::Rectangle<int> panelBounds() const;

    juce::TextEditor text;
    juce::TextButton closeButton { "Close" };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (HelpOverlay)
};
