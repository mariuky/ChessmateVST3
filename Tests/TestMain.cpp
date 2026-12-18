// Pruebas de Chessmate: lectura de PGN, reproducción simulada, exportación MIDI y captura de la interfaz.
// Uso: ChessmateTests [ruta_captura.png]

#include <juce_audio_utils/juce_audio_utils.h>
#include "PluginProcessor.h"
#include "PluginEditor.h"
#include "BuiltinGames.h"
#include "Scales.h"

namespace
{
int failures = 0;

void check (bool ok, const juce::String& what)
{
    std::cout << (ok ? "  OK    " : "  FALLO ") << what << std::endl;
    if (! ok)
        ++failures;
}

struct FakePlayHead : juce::AudioPlayHead
{
    PositionInfo info;
    juce::Optional<PositionInfo> getPosition() const override { return info; }
};

void testParser()
{
    std::cout << "Lectura de PGN" << std::endl;

    for (auto& g : builtin::games)
    {
        const auto game = chess::parsePgn (juce::String::fromUTF8 (g.pgn));
        check (game.error.isEmpty() && ! game.plies.empty(),
               juce::String::fromUTF8 (g.name) + ": " + juce::String ((int) game.plies.size()) + " medios movimientos"
                   + (game.error.isNotEmpty() ? " ERROR " + game.error : juce::String()));
    }

    // Comentarios, variantes, NAGs, números pegados, enroques, captura al paso y coronación
    const auto tricky = chess::parsePgn (R"([White "A"] [Black "B"]
1.e4 {comentario} e6 2.e5 d5 3.exd6 $1 (3.Nf3 (3.d4) c5) Bxd6 4.Nf3 Nf6 5.Bc4 O-O 6.O-O b5
7.Bxb5 a6 8.Ba4 c5 9.b4 c4 10.b5 c3 11.b6 cxd2 12.b7 dxc1=N!? 13.bxa8=Q+ *)");
    check (tricky.error.isEmpty(), "Partida con reglas especiales " + tricky.error);
    check (tricky.plies.size() == 25, "  25 medios movimientos (" + juce::String ((int) tricky.plies.size()) + ")");
    if (tricky.plies.size() > 24)
        check (tricky.plies[24].boardAfter[56] == 'Q', "  coronación a dama bxa8=Q");
    check (tricky.white == "A" && tricky.black == "B", "  etiquetas White/Black");
    if (tricky.plies.size() > 4)
        check (tricky.plies[4].boardAfter[(size_t) (4 * 8 + 3)] == '.' && tricky.plies[4].to == 5 * 8 + 3, "  captura al paso exd6");
    if (tricky.plies.size() > 10)
        check (tricky.plies[10].to == 6 && tricky.plies[10].boardAfter[5] == 'R', "  enroque corto blancas: rey g1, torre f1");
    if (tricky.plies.size() > 23)
        check (tricky.plies[23].boardAfter[2] == 'n', "  coronación a caballo dxc1=N");

    // PGN sin espacios (copiado de algunas webs)
    const auto packed = chess::parsePgn ("1.d4Nf62.Nc3d53.Bf4c54.e3Bg45.Be2Bxe26.Ncxe2Nc67.Nf3e68.c3Be79.Ng3O-O10.Qe2h611.Rd1Qa512.a3Rfd813.h4Qa414.Ne5Nxe515.Bxe5Nd716.Bf4Qa617.Qf3Bd618.Nh5Bxf419.Qxf4e520.Qg3Qg621.Qxg6fxg622.Ng3exd423.cxd4c424.Ne2b525.Nc3Nf626.Rb1Rab827.f3a528.b4cxb329.Rxb3b430.axb4Rxb431.Ra3Re832.Kd2Rb2+33.Kd3Rxg234.Rxa5Rg335.Rf1g536.hxg5Rxg537.Rfa1h538.Ra8Rxa839.Rxa8+Kh740.e4dxe4+41.fxe4h442.e5h343.exf6h244.f7Rg3+45.Kd2h1=Q46.f8=QQh6+47.Kc2Qg6+48.Kb2Qb6+49.Ka2Rg2+50.Ka3Qb2+51.Ka4Qxc352.Qh8+Kg653.Ra6+Kf554.Qf8+Ke455.Re6+1-0");
    check (packed.error.isEmpty() && packed.plies.size() == 109, "PGN sin espacios: " + juce::String ((int) packed.plies.size()) + " medios movimientos " + packed.error);
    if (packed.plies.size() == 109)
        check (packed.plies[1].san == "Nf6" && packed.plies[17].san == "O-O" && packed.plies[89].san == "h1=Q" && packed.plies[108].san == "Re6+",
               "  jugadas separadas correctamente (Nf6, O-O, h1=Q, Re6+)");

    // Errores pequeños y variantes de notación
    const auto messy = chess::parsePgn (juce::String::fromUTF8 (
        "1. e4 e5 2. nf3 ♞c6 3. Nb5 a6 4. Ba4 Nf6 5. 0-0 Be7 6. Re1 b5 7. Bb3 d6 8. c3 o-o 9. h3 Na5 10. Bc2 c5 11. d2-d4 *"));
    check (messy.error.isEmpty() && messy.plies.size() == 21, "Notacion variada (minusculas, figuras, 0-0, o-o, d2-d4): "
                                                               + juce::String ((int) messy.plies.size()) + " " + messy.error);
    check (messy.warnings.size() == 2, "  correcciones: " + messy.warnings.joinIntoString (" | "));
    if (messy.plies.size() > 4)
        check (messy.plies[4].san == "Bb5", "  3. Nb5 (imposible) corregida a Bb5");

    // Formatear: el texto limpio se vuelve a leer igual y sin correcciones
    const auto clean = chess::formatPgn (packed);
    const auto reparsed = chess::parsePgn (clean);
    check (reparsed.error.isEmpty() && reparsed.plies.size() == packed.plies.size() && reparsed.warnings.isEmpty(),
           "Formatear: PGN limpio equivalente (" + juce::String ((int) reparsed.plies.size()) + " jugadas)");
    std::cout << "    " << clean.substring (0, 80) << " ..." << std::endl;

    const auto bad = chess::parsePgn ("1. e4 e5 2. Ke3 Nc6");
    check (bad.plies.size() == 2 && bad.error.contains ("Ke3"), "Jugada ilegal detectada: " + bad.error);

    const auto ambiguous = chess::parsePgn ("1. a4 a5 2. h4 h5 3. Ra3 Ra6 4. Rhh3 Rhh6 5. Re3");
    check (ambiguous.error.contains ("ambiguous"), "Jugada ambigua detectada: " + ambiguous.error);
}

void testScales()
{
    std::cout << "Escalas" << std::endl;
    check (scales::semitonesForDegree (0, 7) == 12 && scales::semitonesForDegree (0, 14) == 24, "Mayor: octava y doble octava");
    check (scales::semitonesForDegree (1, 2) == 3, "Dorico: tercera menor");
    check (scales::semitonesForDegree (11, 1) == 1 && scales::semitonesForDegree (11, 2) == 4, "Frigio dominante: b2 y 3M");
    check (scales::semitonesForDegree (20, 3) == 4, "Alterada: cuarto grado = 4 st");
    check (scales::degreeForSquare (7) == 7 && scales::degreeForSquare (56) == 7 && scales::degreeForSquare (63) == 14, "h1 = a8 = octava, h8 = 2 octavas");
}

void testPlayback (ChessmateAudioProcessor& proc)
{
    std::cout << "Reproduccion simulada" << std::endl;

    proc.setPgnText (juce::String::fromUTF8 (builtin::games[2].pgn)); // Ópera: 33 medios movimientos
    const auto game = proc.getGame();
    const int numPlies = (int) game->plies.size();

    // patrón: pasos 1 y 3 de cada grupo de 4 (corcheas)
    for (int i = 0; i < 16; ++i)
        proc.apvts.getParameter (ChessmateAudioProcessor::stepParamId (i))->setValueNotifyingHost (i % 2 == 0 ? 1.0f : 0.0f);

    FakePlayHead ph;
    ph.info.setBpm (120.0);
    ph.info.setTimeSignature (juce::AudioPlayHead::TimeSignature { 4, 4 });
    proc.setPlayHead (&ph);

    const double sr = 48000.0;
    const int block = 512;
    proc.prepareToPlay (sr, block);

    juce::AudioBuffer<float> buffer (2, block);
    juce::MidiBuffer midi;
    std::vector<std::pair<juce::int64, juce::MidiMessage>> events;

    auto run = [&] (int blocks, bool playing, juce::int64& samplePos)
    {
        for (int b = 0; b < blocks; ++b)
        {
            ph.info.setIsPlaying (playing);
            ph.info.setTimeInSamples (samplePos);
            ph.info.setPpqPosition ((double) samplePos / sr * 2.0);
            midi.clear();
            proc.processBlock (buffer, midi);
            for (const auto m : midi)
                events.emplace_back (samplePos + m.samplePosition, m.getMessage());
            if (playing)
                samplePos += block;
        }
    };

    juce::int64 pos = 0;
    run (1500, true, pos); // 16 s: de sobra para 33 jugadas a corcheas (33 * 0.25 s)

    int ons = 0, offs = 0;
    for (auto& [t, m] : events)
    {
        if (m.isNoteOn()) ++ons;
        if (m.isNoteOff()) ++offs;
    }
    check (ons == numPlies, "Note-on por jugada: " + juce::String (ons) + " / " + juce::String (numPlies));
    check (offs == ons, "Cada nota termina (note-off tras la ultima): " + juce::String (offs));

    // primera nota: 1. e4 -> e4 = columna 4 + fila 3 = grado 7 -> C4 (72) en Do mayor
    check (! events.empty() && events[0].second.getNoteNumber() == 72 && events[0].first == 0,
           "1. e4 suena C4 (72) en la muestra 0");
    // segunda nota en la siguiente corchea (paso 3): 0.25 s = 12000 muestras
    check (events.size() > 2 && events[2].first == 12000, "2a nota en el paso 3 (12000 muestras): " + juce::String (events.size() > 2 ? events[2].first : -1));
    check (proc.getCurrentPly() == numPlies, "Ply final en la interfaz: " + juce::String (proc.getCurrentPly()));

    // partida terminada + play: se queda en silencio
    events.clear();
    run (2, false, pos);
    run (20, true, pos);
    int onsAfterEnd = 0;
    for (auto& [t, m] : events)
        onsAfterEnd += m.isNoteOn() ? 1 : 0;
    check (onsAfterEnd == 0 && proc.getCurrentPly() == numPlies, "Partida terminada + Play: sigue parada en la posicion final");

    // ... y el boton Restart la devuelve al inicio
    run (1, false, pos);
    proc.requestRestart();
    events.clear();
    run (1, true, pos);
    check (proc.getCurrentPly() == 1 && ! events.empty() && events.back().second.getNoteNumber() == 72,
           "Partida terminada + Restart: vuelve a 1. e4");

    // +1 st cambia la tonalidad dinamicamente
    auto* tp = proc.apvts.getParameter ("transpose");
    tp->setValueNotifyingHost (tp->convertTo0to1 (1.0f));
    check (proc.noteForSquare (0) == 61, "+1 st: a1 = C#3 (61)");
    tp->setValueNotifyingHost (tp->convertTo0to1 (0.0f));

    // Stop a mitad de partida + Play: continúa desde la jugada en la que se quedó
    proc.requestRestart();
    run (1, false, pos);
    run (60, true, pos);                     // ~30700 muestras -> 3 jugadas (0, 12000, 24000)
    const int pausedAt = proc.getCurrentPly();
    run (1, false, pos);
    juce::int64 elsewhere = (juce::int64) (sr * 30.0); // el cursor del DAW se mueve a otro sitio
    events.clear();
    run (1, true, elsewhere);
    check (pausedAt == 3 && proc.getCurrentPly() == 4, "Stop + Play continua: jugada " + juce::String (pausedAt) + " -> " + juce::String (proc.getCurrentPly()));
    check (! events.empty() && events.back().second.getNoteNumber() == proc.noteForSquare (game->plies[3].to), "  suena la jugada 4 (2... d6)");

    // Restart en pausa: vuelve a la jugada 1
    run (1, false, elsewhere);
    proc.requestRestart();
    run (1, false, elsewhere);
    check (proc.getCurrentPly() == 0, "Restart en pausa: posicion inicial");
    events.clear();
    run (1, true, elsewhere);
    check (proc.getCurrentPly() == 1 && ! events.empty() && events.back().second.getNoteNumber() == 72, "Play tras Restart: suena 1. e4");

    // Restart mientras suena: vuelve a la jugada 1 en ese mismo momento
    run (20, true, elsewhere);
    proc.requestRestart();
    events.clear();
    run (1, true, elsewhere);
    check (proc.getCurrentPly() == 1 && ! events.empty() && events.back().second.getNoteNumber() == 72, "Restart durante la reproduccion: vuelve a 1. e4");

    // Flip sides: a1 suena como h8 (dos octavas) y viceversa
    auto* mapping = proc.apvts.getParameter ("mapping");
    mapping->setValueNotifyingHost (mapping->convertTo0to1 ((float) mappings::flipSides));
    check (proc.noteForSquare (0) == 84 && proc.noteForSquare (63) == 60, "Flip sides: a1 = C5 (84), h8 = C3 (60)");
    mapping->setValueNotifyingHost (mapping->convertTo0to1 ((float) mappings::normal));

    // Split channels: cada pieza a su canal
    auto* split = proc.apvts.getParameter ("split");
    split->setValueNotifyingHost (1.0f);
    run (1, false, pos);
    proc.requestRestart();
    events.clear();
    run (200, true, pos);
    int wrong = 0, ons2 = 0;
    for (auto& [t, m] : events)
        if (m.isNoteOn())
        {
            const auto& gp = game->plies[(size_t) ons2++];
            wrong += m.getChannel() != ChessmateAudioProcessor::splitChannel (gp.piece) ? 1 : 0;
        }
    check (ons2 > 5 && wrong == 0, "Split channels: " + juce::String (ons2) + " notas en el canal de su pieza");
    check (proc.exportMidiFile().existsAsFile(), "Split channels: exportacion multipista");
    {
        juce::FileInputStream in (proc.exportMidiFile());
        juce::MidiFile mf;
        mf.readFrom (in);
        check (mf.getNumTracks() == 6, "  una pista por pieza: " + juce::String (mf.getNumTracks()));
    }
    split->setValueNotifyingHost (0.0f);

    // tresillos: x1 con tresillo = 1/16 * 2/3 -> pasos cada 4000 muestras (notas cada 8000 con el patrón alterno)
    proc.apvts.getParameter ("triplet")->setValueNotifyingHost (1.0f);
    run (1, false, pos);
    events.clear();
    run (40, true, pos);
    check (events.size() > 2 && events[2].first - events[0].first == 8000, "Tresillos: 2a nota a 8000 muestras");
    proc.apvts.getParameter ("triplet")->setValueNotifyingHost (0.0f);

    // inicio en compás: arrancando a mitad de compás espera al siguiente
    proc.apvts.getParameter ("start")->setValueNotifyingHost (1.0f);
    run (1, false, pos);
    events.clear();
    juce::int64 midBar = (juce::int64) (sr * 0.5); // tiempo 2 del compás 1
    ph.info.setPpqPositionOfLastBarStart (0.0);
    run (200, true, midBar);
    check (! events.empty() && events[0].first == (juce::int64) (sr * 2.0), "Inicio en compas: primera nota en el compas 2 ("
                                                                             + juce::String (events.empty() ? -1 : events[0].first) + ")");
    proc.apvts.getParameter ("start")->setValueNotifyingHost (0.0f);
    proc.setPlayHead (nullptr);
}

void testExport (ChessmateAudioProcessor& proc)
{
    std::cout << "Exportacion MIDI" << std::endl;
    const auto file = proc.exportMidiFile();
    check (file.existsAsFile(), "Archivo creado: " + file.getFullPathName());

    juce::FileInputStream in (file);
    juce::MidiFile mf;
    check (in.openedOk() && mf.readFrom (in), "Se puede leer como MIDI");
    int ons = 0;
    if (mf.getNumTracks() > 0)
        for (auto* e : *mf.getTrack (0))
            ons += e->message.isNoteOn() ? 1 : 0;
    check (ons == (int) proc.getGame()->plies.size(), "Notas exportadas: " + juce::String (ons));
}

void testVelocityEnvelope (ChessmateAudioProcessor& proc)
{
    using P = ChessmateAudioProcessor;
    check (proc.getStepVelocity (0) == P::defaultVelocity && proc.getStepVelocity (15) == P::defaultVelocity, "Velocity por defecto 100");

    proc.setVelocityEnvelope ({ { 0.0f, 0.0f }, { 1.0f, 1.0f } }, false);
    check (proc.getStepVelocity (0) < proc.getStepVelocity (8) && proc.getStepVelocity (8) < proc.getStepVelocity (15), "Rampa ascendente");
    check (P::evaluateEnvelope ({ { 0.25f, 0.2f }, { 0.75f, 0.6f } }, 0.0f) == 0.2f
           && P::evaluateEnvelope ({ { 0.25f, 0.2f }, { 0.75f, 0.6f } }, 1.0f) == 0.6f, "Envolvente plana fuera de los puntos");

    // se guarda en el estado del proyecto y en los presets
    juce::MemoryBlock state;
    proc.getStateInformation (state);
    const int v3 = proc.getStepVelocity (3);
    proc.setVelocityEnvelope (P::defaultEnvelope(), false);
    proc.setStateInformation (state.getData(), (int) state.getSize());
    check (proc.getStepVelocity (3) == v3, "Envolvente restaurada con el estado: " + juce::String (proc.getStepVelocity (3)));

    const auto preset = juce::File::createTempFile (".xml");
    check (proc.savePreset (preset), "Preset guardado");
    proc.setVelocityEnvelope (P::defaultEnvelope(), false);
    check (proc.loadPreset (preset) && proc.getStepVelocity (3) == v3, "Envolvente restaurada con el preset");
    preset.deleteFile();

    // la velocity se aplica a las notas exportadas
    const auto file = proc.exportMidiFile();
    juce::FileInputStream in (file);
    juce::MidiFile mf;
    int firstVelocity = -1;
    if (in.openedOk() && mf.readFrom (in) && mf.getNumTracks() > 0)
        for (auto* e : *mf.getTrack (0))
            if (e->message.isNoteOn()) { firstVelocity = e->message.getVelocity(); break; }
    check (firstVelocity == proc.getStepVelocity (0), "Velocity exportada: " + juce::String (firstVelocity));

    // nombre de la partida guardado con el proyecto
    proc.setPgnText (proc.getPgnText(), juce::String::fromUTF8 (builtin::games[2].name));
    proc.setShowNotes (true);
    proc.getStateInformation (state);
    proc.setPgnText (proc.getPgnText());
    proc.setShowNotes (false);
    proc.setStateInformation (state.getData(), (int) state.getSize());
    check (proc.getGameName() == juce::String::fromUTF8 (builtin::games[2].name) && proc.getShowNotes(), "Nombre de partida y Notes restaurados");
}

void testMappings (ChessmateAudioProcessor& proc)
{
    using namespace mappings;
    check (scales::semitonesForDegree (0, -1) == -1 && scales::semitonesForDegree (0, -7) == -12
           && scales::semitonesForDegree (0, -3) == -5, "Grados negativos: B2, C2, G2");
    check (degreeForSquare (thirds, 8) == 2 && degreeForSquare (thirds, 63) == 21, "Thirds: a2 = 3a, h8 = 3 octavas");
    check (degreeForSquare (fourths, 0) == -7 && degreeForSquare (fourths, 8) == -4, "Fourths: a1 = octava grave, a2 = 4a por encima");

    // Square colour: claras = 1-3-5, oscuras = 2-4-6-7
    bool colourOk = true;
    for (int sq = 0; sq < 64; ++sq)
    {
        const int pc = ((degreeForSquare (squareColour, sq) % 7) + 7) % 7;
        const bool light = (chess::fileOf (sq) + chess::rankOf (sq)) % 2 == 1;
        colourOk = colourOk && (light == (pc == 0 || pc == 2 || pc == 4));
    }
    check (colourOk, "Square colour: claras = notas del acorde");

    // Hilbert: recorre las 64 casillas y casillas consecutivas de la curva son vecinas en el tablero
    std::array<int, 64> bySquare {};
    for (int sq = 0; sq < 64; ++sq)
        bySquare[(size_t) hilbertIndex (sq)] = sq;
    bool hilbertOk = true;
    for (int d = 1; d < 64; ++d)
        hilbertOk = hilbertOk && std::abs (chess::fileOf (bySquare[(size_t) d]) - chess::fileOf (bySquare[(size_t) d - 1]))
                                   + std::abs (chess::rankOf (bySquare[(size_t) d]) - chess::rankOf (bySquare[(size_t) d - 1])) == 1;
    check (hilbertOk, "Hilbert: curva continua");

    check (degreeForSquare (chordsPop, 0, 'P', 0) == 0 && degreeForSquare (chordsPop, 0, 'P', 1) == -3
           && degreeForSquare (chordsPop, 0, 'P', 3) == 3, "Chords 1-5-6-4: raices por vuelta");
    check (chordRoot (chordsAndalusian, 0) == 0 && chordRoot (chordsAndalusian, 3) == -3 && chordRoot (chordsModal, 2) == -4,
           "Chords nuevos: raices por vuelta");
    bool rootsOk = true; // las raices coinciden con el nombre del modo
    for (const auto& p : chordProgressions)
    {
        const auto steps = juce::StringArray::fromTokens (names()[p.mapping].fromFirstOccurrenceOf (" ", false, false), "-", "");
        for (int i = 0; i < steps.size(); ++i)
            rootsOk = rootsOk && ((p.roots[(size_t) i] % 7) + 7) % 7 == steps[i].getIntValue() - 1;
    }
    check (rootsOk, "Chords: raices iguales al nombre");
    check (names().size() == numMappings && (int) chordsPop == 6 && (int) material == 11, "Los modos antiguos conservan su numero");
    check (degreeForSquare (pieceRegister, 0, 'P') == 0 && degreeForSquare (pieceRegister, 0, 'N') == 7
           && degreeForSquare (pieceRegister, 0, 'K') == 14, "Piece register: octava segun la pieza");
    check (modeFor (material, 0, 1) == 3 && modeFor (material, 0, -2) == 1 && modeFor (material, 8, 2) == 8,
           "Material: Jonico -> Lidio / Dorico; otras escalas sin cambio");

    // Partida completa: rangos, Smooth sin saltos mayores de media octava, Motion dentro del rango
    const auto game = chess::parsePgn (juce::String::fromUTF8 (builtin::games[0].pgn));
    const auto infos = analyse (game);
    bool smoothOk = true, motionOk = true;
    for (size_t i = 0; i < infos.size(); ++i)
    {
        smoothOk = smoothOk && infos[i].smoothDegree >= 0 && infos[i].smoothDegree <= 14
                   && (i == 0 || std::abs (infos[i].smoothDegree - infos[i - 1].smoothDegree) <= 4
                       || infos[i - 1].smoothDegree <= 2 || infos[i - 1].smoothDegree >= 12); // vuelta de octava en los bordes
        motionOk = motionOk && infos[i].motionDegree >= 0 && infos[i].motionDegree <= 14;
    }
    check (! infos.empty() && smoothOk, "Smooth: saltos de 4 grados como maximo (salvo en los bordes)");
    check (motionOk, "Motion: dentro de dos octavas");
    check (infos.size() > 2 && infos[0].motionDegree == 9, "Motion: 1. e4 sube dos grados");

    for (int m = 0; m < numMappings; ++m)
    {
        const auto range = degreeRange (m);
        bool inRange = true;
        for (int sq = 0; sq < 64; ++sq)
            for (const char piece : { 'P', 'N', 'B', 'R', 'Q', 'K' })
                for (int chord = 0; chord < 4; ++chord)
                {
                    const int d = degreeForSquare (m, sq, piece, chord);
                    inRange = inRange && d >= range.first && d <= range.second;
                }
        check (inRange, "Rango correcto: " + names()[m]);
    }

    // Proyectos antiguos con Flip sides activado -> modo Flip sides
    auto* mapping = proc.apvts.getParameter ("mapping");
    juce::MemoryBlock state;
    proc.getStateInformation (state);
    auto xml = juce::AudioProcessor::getXmlFromBinary (state.getData(), (int) state.getSize());
    if (auto* m = xml->getChildByAttribute ("id", "mapping"))
        xml->removeChildElement (m, true);
    auto* flip = xml->createNewChildElement ("PARAM");
    flip->setAttribute ("id", "flip");
    flip->setAttribute ("value", 1.0);
    juce::MemoryBlock old;
    juce::AudioProcessor::copyXmlToBinary (*xml, old);
    proc.setStateInformation (old.getData(), (int) old.getSize());
    check (proc.getMapping() == flipSides, "Estado antiguo con Flip sides: modo Flip sides");

    // cada modo exporta la partida completa
    for (int m = 0; m < numMappings; ++m)
    {
        mapping->setValueNotifyingHost (mapping->convertTo0to1 ((float) m));
        juce::FileInputStream in (proc.exportMidiFile());
        juce::MidiFile mf;
        int ons = 0;
        if (in.openedOk() && mf.readFrom (in) && mf.getNumTracks() > 0)
            for (auto* e : *mf.getTrack (0))
                ons += e->message.isNoteOn() ? 1 : 0;
        check (ons == (int) proc.getGame()->plies.size(), "Exporta con " + names()[m]);
    }

    // Desplegable: con el submenu Chords, el orden del menu no es el del parametro
    {
        std::unique_ptr<juce::AudioProcessorEditor> editor (proc.createEditor());
        juce::ComboBox* box = nullptr;
        for (auto* child : editor->getChildren())
            if (auto* c = dynamic_cast<juce::ComboBox*> (child))
                if (c->getTooltip().startsWith ("Note mapping"))
                    box = c;
        bool menuOk = box != nullptr && box->getNumItems() == numMappings;
        for (int m = 0; menuOk && m < numMappings; ++m)
        {
            mapping->setValueNotifyingHost (mapping->convertTo0to1 ((float) m)); // parametro -> menu
            menuOk = box->getText() == names()[m];
            const int other = (m + 7) % numMappings; // menu -> parametro
            box->setSelectedId (other + 1, juce::sendNotificationSync);
            menuOk = menuOk && proc.getMapping() == other;
        }
        check (menuOk, "Desplegable de modos y parametro sincronizados");

        int submenus = 0, chordItems = 0;
        if (box != nullptr)
            for (juce::PopupMenu::MenuItemIterator it (*box->getRootMenu()); it.next();)
                if (it.getItem().subMenu != nullptr)
                {
                    ++submenus;
                    chordItems = it.getItem().text == "Chords" ? it.getItem().subMenu->getNumItems() : 0;
                }
        check (submenus == 1 && chordItems == 10, "Submenu Chords con 10 progresiones");
    }
    mapping->setValueNotifyingHost (mapping->convertTo0to1 ((float) chordsAndalusian));
}

void snapshot (ChessmateAudioProcessor& proc, const juce::File& out)
{
    std::unique_ptr<juce::AudioProcessorEditor> editor (proc.createEditor());
    if (auto* e = dynamic_cast<ChessmateAudioProcessorEditor*> (editor.get()))
        e->refreshNow();
    const auto image = editor->createComponentSnapshot (editor->getLocalBounds(), true, 1.0f);
    out.deleteFile();
    juce::FileOutputStream stream (out);
    juce::PNGImageFormat png;
    check (png.writeImageToStream (image, stream), "Captura de la interfaz: " + out.getFullPathName());

    if (auto* e = dynamic_cast<ChessmateAudioProcessorEditor*> (editor.get()))
    {
        // ventana agrandada: todo escala
        editor->setSize (ChessmateAudioProcessorEditor::baseWidth * 3 / 2, ChessmateAudioProcessorEditor::baseHeight * 3 / 2);
        const auto bigFile = out.getSiblingFile (out.getFileNameWithoutExtension() + "_big.png");
        bigFile.deleteFile();
        juce::FileOutputStream bigStream (bigFile);
        png.writeImageToStream (editor->createComponentSnapshot (editor->getLocalBounds(), true, 1.0f), bigStream);
        check (proc.getEditorWidth() == ChessmateAudioProcessorEditor::baseWidth * 3 / 2, "Tamano de ventana guardado: " + juce::String (proc.getEditorWidth()));

        e->showHelp();
        const auto helpFile = out.getSiblingFile (out.getFileNameWithoutExtension() + "_help.png");
        helpFile.deleteFile();
        juce::FileOutputStream helpStream (helpFile);
        png.writeImageToStream (editor->createComponentSnapshot (editor->getLocalBounds(), true, 1.0f), helpStream);
    }
}
} // namespace

int main (int argc, char* argv[])
{
    juce::ScopedJuceInitialiser_GUI gui;

    testParser();
    testScales();

    ChessmateAudioProcessor proc;
    testPlayback (proc);
    testExport (proc);
    testVelocityEnvelope (proc);
    testMappings (proc);

    if (argc > 1)
        snapshot (proc, juce::File (juce::String (argv[1])));

    std::cout << (failures == 0 ? "\nTODO OK" : "\nFALLOS: " + std::to_string (failures)) << std::endl;
    return failures == 0 ? 0 : 1;
}
