#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "Chess/ChessGame.h"
#include "Mappings.h"

class ChessmateAudioProcessor : public juce::AudioProcessor
{
public:
    static constexpr int numSteps = 16;
    static constexpr int baseNote = 60;      // a1 sin transponer = C3 (convención Ableton/Cubase)
    static constexpr int midiChannel = 1;
    static constexpr int defaultVelocity = 100;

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
    // name: nombre con el que se muestra en el desplegable (vacío = se usa "Blancas vs Negras")
    void setPgnText (const juce::String& text, const juce::String& name = {});
    juce::String getPgnText() const;
    juce::String getGameName() const;
    void setGameName (const juce::String& name);
    std::shared_ptr<const chess::Game> getGame() const;
    int getGameVersion() const noexcept { return gameVersion.load(); }

    // Estado de reproducción para la interfaz
    int getCurrentPly() const noexcept { return uiPly.load(); }
    void requestRestart(); // vuelve a la primera jugada (en el siguiente bloque de audio)

    // Tamaño de la ventana (se guarda con el proyecto)
    int getEditorWidth() const noexcept { return editorWidth.load(); }
    void setEditorWidth (int w) noexcept { editorWidth = w; }
    int getCurrentStep() const noexcept { return uiStep.load(); }

    // Mostrar el nombre de las notas en las casillas (preferencia de la interfaz, se guarda con el proyecto)
    bool getShowNotes() const noexcept { return showNotes.load(); }
    void setShowNotes (bool show) noexcept { showNotes = show; }

    // Envolvente de velocity (estilo Ableton): puntos con x = 0..1 a lo largo de los 16 pasos
    // e y = 0..1 (velocity 1..127). Se guarda en el estado y en los presets.
    struct EnvelopePoint
    {
        float x, y;
    };
    using Envelope = std::vector<EnvelopePoint>;
    Envelope getVelocityEnvelope() const;
    void setVelocityEnvelope (Envelope points, bool notifyHost = true); // hilo de mensajes
    int getEnvelopeVersion() const noexcept { return envelopeVersion.load(); }
    int getStepVelocity (int step) const noexcept { return stepVelocities[(size_t) step].load(); }
    static float evaluateEnvelope (const Envelope& points, float x) noexcept;
    static int velocityForLevel (float y) noexcept { return juce::jlimit (1, 127, 1 + (int) std::lround (y * 126.0f)); }
    static float levelForVelocity (int v) noexcept { return (float) (v - 1) / 126.0f; }
    static Envelope defaultEnvelope() { return { { 0.0f, levelForVelocity (defaultVelocity) }, { 1.0f, levelForVelocity (defaultVelocity) } }; }
    bool isHostPlaying() const noexcept { return hostPlaying.load(); }

    int getTranspose() const noexcept;
    int getMode() const noexcept;
    int getMapping() const noexcept;
    int noteForDegree (int degree, int mode) const noexcept;
    int noteForPly (const mappings::PlyInfo& ply, int chordIndex) const noexcept; // según el modo de distribución
    int noteForSquare (int square, char piece = 'P') const noexcept;            // modos que dependen de la casilla (acorde actual)
    // Nota que muestra el tablero en una casilla: -1 si el modo no la decide por casilla;
    // withOctave = false si la octava depende de la jugada (Smooth, Piece register)
    int displayNoteForSquare (int square, bool& withOctave) const noexcept;
    int getCurrentChord() const noexcept { return uiChord.load(); }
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
    void loadEnvelopeFromState(); // tras cargar un preset o el estado del proyecto
    static void upgradeState (juce::XmlElement&); // proyectos y presets anteriores (Flip sides era un botón)
    static juce::String envelopeToString (const Envelope&);
    static Envelope envelopeFromString (const juce::String&);

    // Partida para la interfaz
    mutable juce::CriticalSection gameLock;
    std::shared_ptr<const chess::Game> game;
    juce::String pgnText, gameName;
    std::atomic<int> gameVersion { 0 };

    // Casillas de destino para el hilo de audio (intercambio protegido, sin reservas de memoria en audio)
    juce::SpinLock audioLock;
    std::vector<mappings::PlyInfo> audioPlies;
    std::atomic<bool> restartRequested { false };

    // Parámetros
    std::atomic<float>* transposeParam = nullptr;
    std::atomic<float>* modeParam = nullptr;
    std::atomic<float>* speedParam = nullptr;
    std::atomic<float>* startParam = nullptr;
    std::atomic<float>* tripletParam = nullptr;
    std::atomic<float>* mappingParam = nullptr;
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
    std::atomic<int> uiChord { 0 };
    std::atomic<int> uiMaterialShift { 0 };
    std::atomic<bool> hostPlaying { false };
    std::atomic<double> lastBpm { 120.0 };
    std::atomic<int> editorWidth { 1036 };
    std::atomic<bool> showNotes { false };

    Envelope envelope = defaultEnvelope();                 // hilo de mensajes
    std::array<std::atomic<int>, numSteps> stepVelocities; // lectura en el hilo de audio
    std::atomic<int> envelopeVersion { 0 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (ChessmateAudioProcessor)
};
