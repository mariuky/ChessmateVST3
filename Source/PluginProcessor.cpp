#include "PluginProcessor.h"
#include "PluginEditor.h"
#include "Scales.h"

namespace
{
    constexpr double speedMultipliers[] = { 0.25, 0.5, 1.0, 2.0, 4.0 };
    constexpr int defaultSpeedIndex = 2; // x1
}

//==============================================================================
ChessmateAudioProcessor::ChessmateAudioProcessor()
    : AudioProcessor (BusesProperties().withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "PARAMETERS", createParameterLayout())
{
    transposeParam = apvts.getRawParameterValue ("transpose");
    modeParam      = apvts.getRawParameterValue ("mode");
    speedParam     = apvts.getRawParameterValue ("speed");
    startParam     = apvts.getRawParameterValue ("start");
    tripletParam   = apvts.getRawParameterValue ("triplet");
    mappingParam   = apvts.getRawParameterValue ("mapping");
    splitParam     = apvts.getRawParameterValue ("split");
    for (int i = 0; i < numSteps; ++i)
        stepParams[(size_t) i] = apvts.getRawParameterValue (stepParamId (i));

    game = std::make_shared<chess::Game>();
    loadEnvelopeFromState();
}

const juce::StringArray& ChessmateAudioProcessor::speedNames()
{
    static const juce::StringArray names { "1/4", "1/2", "x1", "x2", "x4" };
    return names;
}

juce::AudioProcessorValueTreeState::ParameterLayout ChessmateAudioProcessor::createParameterLayout()
{
    juce::AudioProcessorValueTreeState::ParameterLayout layout;

    layout.add (std::make_unique<juce::AudioParameterInt> (
        juce::ParameterID { "transpose", 1 }, "Transpose", -36, 36, 0,
        juce::AudioParameterIntAttributes().withLabel ("st")));

    layout.add (std::make_unique<juce::AudioParameterChoice> (
        juce::ParameterID { "mode", 1 }, "Mode", scales::modeNames(), 0));

    layout.add (std::make_unique<juce::AudioParameterChoice> (
        juce::ParameterID { "speed", 1 }, "Speed", speedNames(), defaultSpeedIndex));

    layout.add (std::make_unique<juce::AudioParameterChoice> (
        juce::ParameterID { "start", 1 }, "Start",
        juce::StringArray { "Immediately", "Next bar" }, 0));

    for (int i = 0; i < numSteps; ++i)
        layout.add (std::make_unique<juce::AudioParameterBool> (
            juce::ParameterID { stepParamId (i), 1 }, "Step " + juce::String (i + 1), true));

    layout.add (std::make_unique<juce::AudioParameterBool> (
        juce::ParameterID { "triplet", 1 }, "Triplets", false));

    layout.add (std::make_unique<juce::AudioParameterChoice> (
        juce::ParameterID { "mapping", 1 }, "Mapping", mappings::names(), mappings::normal));

    layout.add (std::make_unique<juce::AudioParameterBool> (
        juce::ParameterID { "split", 1 }, "Split pieces into MIDI tracks", false));

    return layout;
}

bool ChessmateAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    // Salida de audio silenciosa (para que los DAW lo carguen como instrumento)
    const auto& out = layouts.getMainOutputChannelSet();
    return out == juce::AudioChannelSet::stereo() || out == juce::AudioChannelSet::mono()
        || out == juce::AudioChannelSet::disabled();
}

//==============================================================================
int ChessmateAudioProcessor::getTranspose() const noexcept { return (int) std::lround (transposeParam->load()); }
int ChessmateAudioProcessor::getMode() const noexcept      { return (int) std::lround (modeParam->load()); }

int ChessmateAudioProcessor::getMapping() const noexcept
{
    return juce::jlimit (0, (int) mappings::numMappings - 1, (int) std::lround (mappingParam->load()));
}

int ChessmateAudioProcessor::noteForDegree (int degree, int mode) const noexcept
{
    return juce::jlimit (0, 127, baseNote + getTranspose() + scales::semitonesForDegree (mode, degree));
}

int ChessmateAudioProcessor::noteForPly (const mappings::PlyInfo& ply, int chordIndex) const noexcept
{
    const int m = getMapping();
    return noteForDegree (mappings::degreeForPly (m, ply, chordIndex), mappings::modeFor (m, getMode(), ply.materialShift));
}

int ChessmateAudioProcessor::noteForSquare (int square, char piece) const noexcept
{
    const int m = getMapping();
    return noteForDegree (mappings::degreeForSquare (m, square, piece, uiChord.load()),
                          mappings::modeFor (m, getMode(), uiMaterialShift.load()));
}

int ChessmateAudioProcessor::displayNoteForSquare (int square, bool& withOctave) const noexcept
{
    const int m = getMapping();
    withOctave = mappings::squareFixesOctave (m);
    return mappings::squareFixesPitchClass (m) ? noteForSquare (square) : -1;
}

int ChessmateAudioProcessor::splitChannel (char piece) noexcept
{
    switch (piece)
    {
        case 'P': return 1;
        case 'R': return 2;
        case 'N': return 3;
        case 'B': return 4;
        case 'Q': return 5;
        case 'K': return 6;
        default:  return 1;
    }
}

juce::String ChessmateAudioProcessor::pieceGroupName (char piece)
{
    switch (piece)
    {
        case 'P': return "Pawns";
        case 'R': return "Rooks";
        case 'N': return "Knights";
        case 'B': return "Bishops";
        case 'Q': return "Queen";
        case 'K': return "King";
        default:  return "Chessmate";
    }
}

int ChessmateAudioProcessor::channelForPiece (char piece) const noexcept
{
    return splitParam->load() > 0.5f ? splitChannel (piece) : midiChannel;
}

double ChessmateAudioProcessor::stepLengthPpq() const noexcept
{
    const int idx = juce::jlimit (0, 4, (int) std::lround (speedParam->load()));
    const double straight = 0.25 / speedMultipliers[idx];  // x1 = semicorchea
    return tripletParam->load() > 0.5f ? straight * 2.0 / 3.0 : straight; // tresillo: 3 pasos en el tiempo de 2
}

bool ChessmateAudioProcessor::isStepOn (int step) const noexcept
{
    return stepParams[(size_t) step]->load() > 0.5f;
}

//==============================================================================
void ChessmateAudioProcessor::prepareToPlay (double sampleRate, int)
{
    currentSampleRate = sampleRate;
    wasPlaying = false;
}

void ChessmateAudioProcessor::stopSoundingNote (juce::MidiBuffer& midi, int sampleOffset)
{
    if (soundingNote >= 0)
    {
        midi.addEvent (juce::MidiMessage::noteOff (soundingChannel, soundingNote), sampleOffset);
        soundingNote = -1;
    }
}

void ChessmateAudioProcessor::resetPlayback()
{
    plyIndex = 0;
    stepCounter = 0;
    uiPly = 0;
    uiMaterialShift = 0;
}

void ChessmateAudioProcessor::requestRestart()
{
    restartRequested = true;
    uiPly = 0;
    uiMaterialShift = 0;
}

void ChessmateAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi)
{
    juce::ScopedNoDenormals noDenormals;
    buffer.clear();
    midi.clear(); // el MIDI de entrada no se usa

    const int numSamples = buffer.getNumSamples();

    juce::Optional<juce::AudioPlayHead::PositionInfo> pos;
    if (auto* ph = getPlayHead())
        pos = ph->getPosition();

    const bool playing = pos.hasValue() && pos->getIsPlaying();
    hostPlaying = playing;

    if (! playing)
    {
        // Stop: la partida se queda en la jugada actual (el siguiente play continúa desde ahí)
        if (wasPlaying)
        {
            stopSoundingNote (midi, 0);
            wasPlaying = false;
        }

        if (restartRequested.exchange (false)) // Restart o partida nueva estando parado
            resetPlayback();

        uiStep = -1;
        return;
    }

    const double bpm = juce::jmax (1.0, pos->getBpm().orFallback (120.0));
    lastBpm = bpm;

    double ppq = 0.0;
    if (auto p = pos->getPpqPosition())
        ppq = *p;
    else if (auto t = pos->getTimeInSeconds())
        ppq = *t * bpm / 60.0;

    const double samplesPerPpq = currentSampleRate * 60.0 / bpm;
    const double blockEndPpq = ppq + numSamples / samplesPerPpq;

    const juce::SpinLock::ScopedLockType lock (audioLock);
    const int numPlies = (int) audioPlies.size();
    const bool restart = restartRequested.exchange (false);

    if (! wasPlaying || restart)
    {
        // Play: continúa desde la jugada en la que se quedó (una partida terminada sigue en silencio).
        // El botón de reinicio (o una partida nueva) la devuelve a la primera jugada.
        // El pattern siempre arranca desde el paso 1.
        stopSoundingNote (midi, 0);
        if (restart)
            resetPlayback();
        stepCounter = 0;
        nextStepPpq = ppq;

        if (std::lround (startParam->load()) == 1) // esperar al siguiente compás
        {
            const auto sig = pos->getTimeSignature().orFallback (juce::AudioPlayHead::TimeSignature {});
            const double barLen = juce::jmax (0.25, sig.numerator * 4.0 / juce::jmax (1, sig.denominator));
            const double barStart = pos->getPpqPositionOfLastBarStart().orFallback (std::floor (ppq / barLen) * barLen);
            const double intoBar = ppq - barStart;
            if (intoBar > 1.0e-6)
                nextStepPpq = barStart + barLen * std::ceil (intoBar / barLen - 1.0e-9);
        }

        wasPlaying = true;
    }
    else if (std::abs (ppq - expectedPpq) > 1.0e-3)
    {
        // Salto de posición (bucle o cursor movido): la partida sigue, la rejilla se realinea
        nextStepPpq = ppq;
    }

    expectedPpq = blockEndPpq;

    while (nextStepPpq < blockEndPpq)
    {
        const int offset = juce::jlimit (0, numSamples - 1, (int) std::lround ((nextStepPpq - ppq) * samplesPerPpq));
        const int step = (int) (stepCounter % numSteps);
        const int chord = (int) ((stepCounter / numSteps) % 4); // los modos Chords cambian de acorde en cada vuelta del pattern
        uiStep = step;
        uiChord = chord;

        if (isStepOn (step))
        {
            if (plyIndex < numPlies)
            {
                stopSoundingNote (midi, offset);
                const auto& ply = audioPlies[(size_t) plyIndex];
                soundingNote = noteForPly (ply, chord);
                uiMaterialShift = ply.materialShift;
                soundingChannel = channelForPiece (ply.piece);
                midi.addEvent (juce::MidiMessage::noteOn (soundingChannel, soundingNote, (juce::uint8) getStepVelocity (step)), offset);
                uiPly = ++plyIndex;
            }
            else
            {
                stopSoundingNote (midi, offset); // fin de la partida: silencio
            }
        }

        ++stepCounter;
        nextStepPpq += stepLengthPpq();
    }
}

//==============================================================================
void ChessmateAudioProcessor::setPgnText (const juce::String& rawText, const juce::String& name)
{
    // saltos de línea normalizados para que las posiciones coincidan con el editor de texto
    const auto text = rawText.replace ("\r\n", "\n").replaceCharacter ('\r', '\n');
    auto parsed = std::make_shared<chess::Game> (chess::parsePgn (text));

    auto plies = mappings::analyse (*parsed);

    {
        const juce::SpinLock::ScopedLockType lock (audioLock);
        std::swap (audioPlies, plies);
    }
    restartRequested = true;

    {
        const juce::ScopedLock sl (gameLock);
        game = std::move (parsed);
        pgnText = text;
        gameName = name;
    }
    uiPly = 0;
    ++gameVersion;
}

juce::String ChessmateAudioProcessor::getPgnText() const
{
    const juce::ScopedLock sl (gameLock);
    return pgnText;
}

std::shared_ptr<const chess::Game> ChessmateAudioProcessor::getGame() const
{
    const juce::ScopedLock sl (gameLock);
    return game;
}

juce::String ChessmateAudioProcessor::getGameName() const
{
    const juce::ScopedLock sl (gameLock);
    return gameName;
}

void ChessmateAudioProcessor::setGameName (const juce::String& name)
{
    {
        const juce::ScopedLock sl (gameLock);
        gameName = name;
    }
    ++gameVersion;
}

//==============================================================================
float ChessmateAudioProcessor::evaluateEnvelope (const Envelope& points, float x) noexcept
{
    if (points.empty())
        return levelForVelocity (defaultVelocity);
    if (x <= points.front().x)
        return points.front().y;
    if (x >= points.back().x)
        return points.back().y;

    for (size_t i = 1; i < points.size(); ++i)
    {
        const auto& a = points[i - 1];
        const auto& b = points[i];
        if (x < b.x)
        {
            const float span = b.x - a.x;
            return span <= 0.0f ? b.y : a.y + (b.y - a.y) * (x - a.x) / span;
        }
    }
    return points.back().y;
}

juce::String ChessmateAudioProcessor::envelopeToString (const Envelope& points)
{
    juce::StringArray parts;
    for (auto& p : points)
        parts.add (juce::String (p.x, 4) + "," + juce::String (p.y, 4));
    return parts.joinIntoString (";");
}

ChessmateAudioProcessor::Envelope ChessmateAudioProcessor::envelopeFromString (const juce::String& text)
{
    Envelope points;
    for (auto& part : juce::StringArray::fromTokens (text, ";", {}))
    {
        const auto xy = juce::StringArray::fromTokens (part, ",", {});
        if (xy.size() == 2)
            points.push_back ({ juce::jlimit (0.0f, 1.0f, xy[0].getFloatValue()),
                                juce::jlimit (0.0f, 1.0f, xy[1].getFloatValue()) });
    }
    std::stable_sort (points.begin(), points.end(), [] (auto& a, auto& b) { return a.x < b.x; });
    return points.empty() ? defaultEnvelope() : points;
}

ChessmateAudioProcessor::Envelope ChessmateAudioProcessor::getVelocityEnvelope() const
{
    return envelope;
}

void ChessmateAudioProcessor::setVelocityEnvelope (Envelope points, bool notifyHost)
{
    if (points.empty())
        points = defaultEnvelope();
    envelope = std::move (points);

    // velocity de cada paso: la envolvente en el centro del paso
    for (int i = 0; i < numSteps; ++i)
        stepVelocities[(size_t) i] = velocityForLevel (evaluateEnvelope (envelope, ((float) i + 0.5f) / (float) numSteps));

    apvts.state.setProperty ("velocityEnvelope", envelopeToString (envelope), nullptr);
    ++envelopeVersion;

    if (notifyHost)
        updateHostDisplay (ChangeDetails().withNonParameterStateChanged (true));
}

void ChessmateAudioProcessor::loadEnvelopeFromState()
{
    // presets antiguos sin envolvente: velocity fija (100)
    setVelocityEnvelope (envelopeFromString (apvts.state.getProperty ("velocityEnvelope").toString()), false);
}

//==============================================================================
void ChessmateAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    if (auto xml = apvts.copyState().createXml())
    {
        xml->createNewChildElement ("PGN")->addTextElement (getPgnText());
        xml->setAttribute ("uiWidth", editorWidth.load());
        xml->setAttribute ("showNotes", showNotes.load());
        xml->setAttribute ("gameName", getGameName());
        copyXmlToBinary (*xml, destData);
    }
}

void ChessmateAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    if (auto xml = getXmlFromBinary (data, sizeInBytes))
    {
        if (! xml->hasTagName (apvts.state.getType()))
            return;

        juce::String pgn;
        if (auto* pgnElement = xml->getChildByName ("PGN"))
        {
            pgn = pgnElement->getAllSubText();
            xml->removeChildElement (pgnElement, true);
        }

        editorWidth = xml->getIntAttribute ("uiWidth", editorWidth.load());
        showNotes = xml->getBoolAttribute ("showNotes", showNotes.load());
        const auto name = xml->getStringAttribute ("gameName");
        for (auto* attribute : { "uiWidth", "showNotes", "gameName" })
            xml->removeAttribute (attribute);
        upgradeState (*xml);

        apvts.replaceState (juce::ValueTree::fromXml (*xml));
        loadEnvelopeFromState();
        setPgnText (pgn, name);
    }
}

bool ChessmateAudioProcessor::savePreset (const juce::File& file)
{
    if (auto xml = apvts.copyState().createXml())
    {
        file.getParentDirectory().createDirectory();
        return xml->writeTo (file);
    }
    return false;
}

bool ChessmateAudioProcessor::loadPreset (const juce::File& file)
{
    if (auto xml = juce::XmlDocument::parse (file))
    {
        if (xml->hasTagName (apvts.state.getType()))
        {
            upgradeState (*xml);
            apvts.replaceState (juce::ValueTree::fromXml (*xml));
            loadEnvelopeFromState();
            return true;
        }
    }
    return false;
}

void ChessmateAudioProcessor::upgradeState (juce::XmlElement& xml)
{
    // Versiones anteriores: "flip" era un botón; ahora Flip sides es un modo de distribución
    if (auto* flip = xml.getChildByAttribute ("id", "flip"))
    {
        if (xml.getChildByAttribute ("id", "mapping") == nullptr)
        {
            auto* mapping = xml.createNewChildElement ("PARAM");
            mapping->setAttribute ("id", "mapping");
            mapping->setAttribute ("value", flip->getDoubleAttribute ("value") > 0.5 ? (int) mappings::flipSides : (int) mappings::normal);
        }
        xml.removeChildElement (flip, true);
    }
}

juce::File ChessmateAudioProcessor::getUserFolder()
{
    return juce::File::getSpecialLocation (juce::File::userDocumentsDirectory).getChildFile ("Chessmate");
}

//==============================================================================
juce::File ChessmateAudioProcessor::exportMidiFile() const
{
    const auto g = getGame();
    if (g == nullptr || g->plies.empty())
        return {};

    bool anyStep = false;
    for (int i = 0; i < numSteps; ++i)
        anyStep = anyStep || isStepOn (i);
    if (! anyStep)
        return {};

    const auto infos = mappings::analyse (*g);

    constexpr int ticksPerQuarter = 960;
    const double stepTicks = stepLengthPpq() * ticksPerQuarter;

    // Con Split channels se exporta una pista por pieza (cada una en su canal);
    // si no, una sola pista en el canal 1.
    const bool split = splitParam->load() > 0.5f;
    const juce::String pieceOrder = split ? "PRNBQK" : "P";
    std::array<juce::MidiMessageSequence, 6> tracks;
    auto trackFor = [&] (char piece) -> juce::MidiMessageSequence& { return tracks[(size_t) (split ? pieceOrder.indexOfChar (piece) : 0)]; };

    int ply = 0, note = -1, channel = midiChannel;
    char lastPiece = 'P';
    for (juce::int64 k = 0;; ++k)
    {
        if (! isStepOn ((int) (k % numSteps)))
            continue;

        const double t = (double) k * stepTicks;
        if (note >= 0)
            trackFor (lastPiece).addEvent (juce::MidiMessage::noteOff (channel, note), t);

        if (ply >= (int) g->plies.size())
            break;

        const auto& p = g->plies[(size_t) ply];
        note = noteForPly (infos[(size_t) ply++], (int) ((k / numSteps) % 4));
        channel = channelForPiece (p.piece);
        lastPiece = p.piece;
        trackFor (lastPiece).addEvent (juce::MidiMessage::noteOn (channel, note, (juce::uint8) getStepVelocity ((int) (k % numSteps))), t);
    }

    juce::MidiFile mf;
    mf.setTicksPerQuarterNote (ticksPerQuarter);

    juce::MidiMessageSequence conductor;
    conductor.addEvent (juce::MidiMessage::tempoMetaEvent ((int) std::lround (60000000.0 / lastBpm.load())));
    conductor.addEvent (juce::MidiMessage::timeSignatureMetaEvent (4, 4));

    for (int i = 0; i < pieceOrder.length(); ++i)
    {
        auto& seq = tracks[(size_t) i];
        if (seq.getNumEvents() == 0)
            continue;

        auto trackName = juce::MidiMessage::textMetaEvent (3, split ? pieceGroupName ((char) pieceOrder[i]) : juce::String ("Chessmate"));
        trackName.setTimeStamp (0);
        seq.addEvent (trackName);
        if (mf.getNumTracks() == 0)
            seq.addSequence (conductor, 0.0);
        seq.updateMatchedPairs();
        mf.addTrack (seq);
    }

    juce::String name = "Chessmate";
    if (g->white.isNotEmpty() || g->black.isNotEmpty())
        name << " - " << g->white << " vs " << g->black;

    auto dir = juce::File::getSpecialLocation (juce::File::tempDirectory).getChildFile ("Chessmate");
    dir.createDirectory();
    auto file = dir.getChildFile (juce::File::createLegalFileName (name) + ".mid");
    file.deleteFile();

    juce::FileOutputStream out (file);
    if (! out.openedOk() || ! mf.writeTo (out))
        return {};
    out.flush();
    return file;
}

//==============================================================================
juce::AudioProcessorEditor* ChessmateAudioProcessor::createEditor()
{
    return new ChessmateAudioProcessorEditor (*this);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new ChessmateAudioProcessor();
}
