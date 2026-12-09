#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "Chess/ChessGame.h"

class ChessmateAudioProcessor : public juce::AudioProcessor
{
public:
    static constexpr int numSteps = 16;
    static constexpr int baseNote = 60;      // a1 sin transponer = C3 (convención Ableton/Cubase)
    static constexpr int midiChannel = 1;
    static constexpr juce::uint8 velocity = 100;

    ChessmateAudioProcessor();
    ~ChessmateAudioProcessor() override = default;

    //==============================================================================
    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout&) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "Chessmate"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return true; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    //==============================================================================
    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    juce::AudioProcessorValueTreeState apvts;

    static juce::String stepParamId (int step) { return "step" + juce::String (step + 1); }
    static const juce::StringArray& speedNames();

    // Partida (hilo de mensajes)
    void setPgnText (const juce::String& text);
    juce::String getPgnText() const;
    std::shared_ptr<const chess::Game> getGame() const;
    int getGameVersion() const noexcept { return gameVersion.load(); }

    // Estado de reproducción para la interfaz
    int getCurrentPly() const noexcept { return uiPly.load(); }
    void requestRestart(); // vuelve a la primera jugada (en el siguiente bloque de audio)

    // Tamaño de la ventana (se guarda con el proyecto)
    int getEditorWidth() const noexcept { return editorWidth.load(); }
    void setEditorWidth (int w) noexcept { editorWidth = w; }
    int getCurrentStep() const noexcept { return uiStep.load(); }
    bool isHostPlaying() const noexcept { return hostPlaying.load(); }

    int getTranspose() const noexcept;
    int getMode() const noexcept;
    int noteForSquare (int square) const noexcept;      // tiene en cuenta Flip sides
    int channelForPiece (char piece) const noexcept;    // tiene en cuenta Split channels

    // Split channels: peones CH1, torres CH2, caballos CH3, alfiles CH4, dama CH5, rey CH6
    static int splitChannel (char piece) noexcept;
    static juce::String pieceGroupName (char piece);

    // Presets: solo parámetros (sin la partida)
    bool savePreset (const juce::File& file);
    bool loadPreset (const juce::File& file);

    // Genera la partida completa como archivo .mid (para arrastrar al DAW)
    juce::File exportMidiFile() const;

    static juce::File getUserFolder();
    static juce::File getGamesFolder()   { return getUserFolder().getChildFile ("Games"); }
    static juce::File getPresetsFolder() { return getUserFolder().getChildFile ("Presets"); }

private:
    double stepLengthPpq() const noexcept;
    bool isStepOn (int step) const noexcept;
    void stopSoundingNote (juce::MidiBuffer& midi, int sampleOffset);
    void resetPlayback();

    // Partida para la interfaz
    mutable juce::CriticalSection gameLock;
    std::shared_ptr<const chess::Game> game;
    juce::String pgnText;
    std::atomic<int> gameVersion { 0 };

    // Casillas de destino para el hilo de audio (intercambio protegido, sin reservas de memoria en audio)
    juce::SpinLock audioLock;
    struct AudioPly
    {
        int square;
        char piece;
    };
    std::vector<AudioPly> audioPlies;
    std::atomic<bool> restartRequested { false };

    // Parámetros
    std::atomic<float>* transposeParam = nullptr;
    std::atomic<float>* modeParam = nullptr;
    std::atomic<float>* speedParam = nullptr;
    std::atomic<float>* startParam = nullptr;
    std::atomic<float>* tripletParam = nullptr;
    std::atomic<float>* flipParam = nullptr;
    std::atomic<float>* splitParam = nullptr;
    std::array<std::atomic<float>*, numSteps> stepParams {};

    // Estado del secuenciador (hilo de audio)
    double currentSampleRate = 44100.0;
    bool wasPlaying = false;
    double nextStepPpq = 0.0;
    double expectedPpq = 0.0;
    juce::int64 stepCounter = 0;
    int plyIndex = 0;
    int soundingNote = -1;
    int soundingChannel = midiChannel;

    std::atomic<int> uiPly { 0 };
    std::atomic<int> uiStep { -1 };
    std::atomic<bool> hostPlaying { false };
    std::atomic<double> lastBpm { 120.0 };
    std::atomic<int> editorWidth { 1036 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (ChessmateAudioProcessor)
};
