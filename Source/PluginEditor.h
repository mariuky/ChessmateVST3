#pragma once

#include "PluginProcessor.h"
#include "UI/BoardComponent.h"
#include "UI/PatternComponent.h"
#include "UI/VelocityEnvelopeComponent.h"
#include "UI/HelpOverlay.h"

class ChessmateLookAndFeel : public juce::LookAndFeel_V4
{
public:
    ChessmateLookAndFeel();
    juce::Font getTextButtonFont (juce::TextButton&, int buttonHeight) override;
    void drawButtonBackground (juce::Graphics&, juce::Button&, const juce::Colour& backgroundColour,
                               bool isMouseOverButton, bool isButtonDown) override;
    void drawButtonText (juce::Graphics&, juce::TextButton&, bool isMouseOverButton, bool isButtonDown) override;
    juce::Font getComboBoxFont (juce::ComboBox&) override;
    juce::Font getPopupMenuFont() override;
    void drawLabel (juce::Graphics&, juce::Label&) override;
};

// Zona desde la que se arrastra la partida como archivo .mid al DAW
class DragMidiComponent : public juce::Component
{
public:
    std::function<juce::File()> createFile;

    void paint (juce::Graphics&) override;
    void mouseEnter (const juce::MouseEvent&) override { repaint(); }
    void mouseExit (const juce::MouseEvent&) override  { repaint(); }
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override    { dragging = false; }

private:
    bool dragging = false;
};

// Botón de reinicio con icono (dos flechas en círculo)
class RestartButton : public juce::Button
{
public:
    RestartButton() : juce::Button ("Restart") {}
    void paintButton (juce::Graphics&, bool isMouseOver, bool isButtonDown) override;
};

class ChessmateAudioProcessorEditor : public juce::AudioProcessorEditor,
                                      private juce::Timer
{
public:
    explicit ChessmateAudioProcessorEditor (ChessmateAudioProcessor&);
    ~ChessmateAudioProcessorEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

    void refreshNow() { timerCallback(); } // usado por las pruebas
    void showHelp() { helpOverlay.setVisible (true); helpOverlay.toFront (false); }

private:
    void timerCallback() override;

    void refreshGameList();
    void refreshPresetList();
    void loadGameFromList (int itemId);
    void saveGame();
    void savePreset();
    void setTranspose (int semitones);
    void showPly (int ply);
    void updateStatus (int ply);
    void formatGameText();
    void updateGameBoxText();
    void updateNoteNames();

    ChessmateAudioProcessor& processorRef;
    ChessmateLookAndFeel lookAndFeel;

    PatternComponent pattern;
    VelocityEnvelopeComponent velocityEnvelope;
    BoardComponent board;

    juce::ComboBox gameBox;
    juce::TextButton saveGameButton { "Save" };
    juce::TextEditor pgnEditor;
    juce::Label statusLabel;
    juce::TextButton copyButton { "Copy" }, pasteButton { "Paste" }, clearButton { "Clear" }, formatButton { "Format" };
    juce::TextButton helpButton { "?" };
    RestartButton restartButton;
    HelpOverlay helpOverlay;

    juce::Label keyHeading, tempoHeading, optionsHeading;
    juce::ComboBox mappingBox;
    juce::TextButton splitButton { "Split pieces into MIDI tracks" };
    juce::ComboBox rootBox, modeBox;
    juce::TextButton downOctave { "-12" }, downSemi { "-1 st" }, upSemi { "+1 st" }, upOctave { "+12" };
    juce::Label rangeLabel;
    juce::ComboBox speedBox, startBox;
    juce::TextButton tripletButton { "Triplets" };
    juce::ComboBox presetBox;
    juce::TextButton savePresetButton { "Save" };
    juce::TextButton notesButton { "Notes" };
    DragMidiComponent dragMidi;

    using ComboAttachment = juce::AudioProcessorValueTreeState::ComboBoxAttachment;
    std::unique_ptr<ComboAttachment> modeAttachment, speedAttachment, startAttachment;
    std::unique_ptr<juce::ParameterAttachment> mappingAttachment; // por id: el orden del menú no es el del parámetro
    std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> tripletAttachment, splitAttachment;
    juce::TooltipWindow tooltipWindow { this, 500 };

    std::unique_ptr<juce::FileChooser> chooser;
    juce::Array<juce::File> gameFiles, presetFiles;

    std::shared_ptr<const chess::Game> game;
    int shownVersion = -1;
    int shownPly = -1;
    int shownTranspose = std::numeric_limits<int>::min();
    int debounceTicks = 0;
    bool settingTextProgrammatically = false;

    static constexpr int userGameIdOffset = 100;

public:
    // Tamaño de diseño: la interfaz se escala de forma proporcional al redimensionar
    static constexpr int baseWidth = 1036;
    static constexpr int baseHeight = 796;

private:
    float uiScale() const noexcept { return (float) getWidth() / (float) baseWidth; }

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (ChessmateAudioProcessorEditor)
};
