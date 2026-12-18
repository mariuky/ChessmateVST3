#include "PluginEditor.h"
#include "BuiltinGames.h"
#include "Scales.h"

namespace
{
    const juce::Colour background   { 0xff302e2b };
    const juce::Colour panel        { 0xff262421 };
    const juce::Colour accent       { 0xff81b64c };
    const juce::Colour textColour   { 0xffe8e6e3 };
    const juce::Colour dimText      { 0xff9e9b98 };
    const juce::Colour errorColour  { 0xffe5534b };

    juce::String utf8 (const char* s) { return juce::String::fromUTF8 (s); }

    juce::String noteName (int midiNote) // C3 = 60
    {
        return juce::MidiMessage::getMidiNoteName (juce::jlimit (0, 127, midiNote), true, true, 3);
    }
}

//==============================================================================
ChessmateLookAndFeel::ChessmateLookAndFeel()
{
    setColour (juce::ResizableWindow::backgroundColourId, background);
    setColour (juce::ComboBox::backgroundColourId, panel);
    setColour (juce::ComboBox::outlineColourId, juce::Colour (0xff45423e));
    setColour (juce::ComboBox::textColourId, textColour);
    setColour (juce::ComboBox::arrowColourId, dimText);
    setColour (juce::PopupMenu::backgroundColourId, panel);
    setColour (juce::PopupMenu::highlightedBackgroundColourId, accent);
    setColour (juce::PopupMenu::textColourId, textColour);
    setColour (juce::TextButton::buttonColourId, juce::Colour (0xff45423e));
    setColour (juce::TextButton::textColourOffId, textColour);
    setColour (juce::TextEditor::backgroundColourId, panel);
    setColour (juce::TextEditor::textColourId, textColour);
    setColour (juce::TextEditor::outlineColourId, juce::Colour (0xff45423e));
    setColour (juce::TextEditor::focusedOutlineColourId, accent);
    setColour (juce::TextEditor::highlightColourId, accent.withAlpha (0.85f));
    setColour (juce::TextEditor::highlightedTextColourId, juce::Colours::white);
    setColour (juce::CaretComponent::caretColourId, textColour);
    setColour (juce::Label::textColourId, textColour);
    setColour (juce::ScrollBar::thumbColourId, juce::Colour (0xff5a5753));
}

juce::Font ChessmateLookAndFeel::getTextButtonFont (juce::TextButton&, int buttonHeight)
{
    return juce::FontOptions (juce::jmin (15.0f, buttonHeight * 0.55f), juce::Font::bold);
}

void ChessmateLookAndFeel::drawButtonBackground (juce::Graphics& g, juce::Button& button, const juce::Colour& bg,
                                                 bool isMouseOver, bool isDown)
{
    auto r = button.getLocalBounds().toFloat().reduced (0.5f);
    if (isDown)
        r = r.reduced (1.5f); // se "hunde" al pulsar

    auto colour = button.getToggleState() ? accent : bg;
    if (isDown)
        colour = accent.darker (0.25f);
    else if (isMouseOver)
        colour = colour.brighter (0.18f);

    g.setColour (colour);
    g.fillRoundedRectangle (r, 5.0f);

    if (isDown)
    {
        g.setColour (juce::Colours::black.withAlpha (0.25f));
        g.drawRoundedRectangle (r.reduced (0.5f), 5.0f, 1.0f);
    }
}

void ChessmateLookAndFeel::drawButtonText (juce::Graphics& g, juce::TextButton& button, bool, bool isDown)
{
    g.setFont (getTextButtonFont (button, button.getHeight()));
    g.setColour (juce::Colours::white.withAlpha (button.isEnabled() ? 1.0f : 0.5f));
    auto r = button.getLocalBounds();
    if (isDown)
        r = r.translated (0, 1);
    g.drawFittedText (button.getButtonText(), r.reduced (4, 2), juce::Justification::centred, 1);
}

juce::Font ChessmateLookAndFeel::getComboBoxFont (juce::ComboBox&) { return juce::FontOptions (14.0f); }
juce::Font ChessmateLookAndFeel::getPopupMenuFont()                { return juce::FontOptions (15.0f); }

void ChessmateLookAndFeel::drawLabel (juce::Graphics& g, juce::Label& label)
{
    // Texto de los desplegables: una sola línea, sin comprimir; si no cabe se corta con "..."
    if (dynamic_cast<juce::ComboBox*> (label.getParentComponent()) != nullptr && ! label.isBeingEdited())
    {
        g.fillAll (label.findColour (juce::Label::backgroundColourId));
        g.setColour (label.findColour (juce::Label::textColourId).withMultipliedAlpha (label.isEnabled() ? 1.0f : 0.5f));
        g.setFont (getLabelFont (label));
        const auto area = getLabelBorderSize (label).subtractedFrom (label.getLocalBounds());
        g.drawText (label.getText(), area, label.getJustificationType().getOnlyHorizontalFlags() | juce::Justification::verticallyCentred, true);
        return;
    }
    LookAndFeel_V4::drawLabel (g, label);
}

//==============================================================================
void RestartButton::paintButton (juce::Graphics& g, bool isMouseOver, bool isButtonDown)
{
    getLookAndFeel().drawButtonBackground (g, *this, findColour (juce::TextButton::buttonColourId), isMouseOver, isButtonDown);

    // dos flechas en círculo
    const auto area = getLocalBounds().toFloat().reduced (getHeight() * 0.2f);
    const auto c = area.getCentre();
    const float radius = juce::jmin (area.getWidth(), area.getHeight()) * 0.5f;
    const float stroke = juce::jmax (1.8f, radius * 0.22f);
    const float head = radius * 0.8f;

    g.setColour (juce::Colours::white.withAlpha (isEnabled() ? 1.0f : 0.5f));
    for (int i = 0; i < 2; ++i)
    {
        const float start = juce::MathConstants<float>::pi * (0.15f + (float) i);
        const float end = start + juce::MathConstants<float>::pi * 0.62f;

        juce::Path arc;
        arc.addCentredArc (c.x, c.y, radius, radius, 0.0f, start, end, true);
        g.strokePath (arc, juce::PathStrokeType (stroke, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));

        // punta de flecha al final del arco, en dirección tangente
        const juce::Point<float> tip (c.x + radius * std::sin (end), c.y - radius * std::cos (end));
        const float tangent = end + juce::MathConstants<float>::halfPi;
        const juce::Point<float> dir (std::sin (tangent), -std::cos (tangent));
        const juce::Point<float> normal (-dir.y, dir.x);

        juce::Path arrow;
        arrow.addTriangle (tip + dir * head * 0.9f, tip + normal * head * 0.6f, tip - normal * head * 0.6f);
        g.fillPath (arrow);
    }
}

void DragMidiComponent::paint (juce::Graphics& g)
{
    auto r = getLocalBounds().toFloat().reduced (1.0f);
    const bool hot = isMouseOver() || dragging;

    g.setColour (hot ? accent.withAlpha (0.25f) : panel);
    g.fillRoundedRectangle (r, 8.0f);

    g.setColour (hot ? accent : juce::Colour (0xff6a6662));
    g.drawRoundedRectangle (r.reduced (0.5f), 8.0f, 1.5f);

    g.setColour (textColour);
    g.setFont (juce::FontOptions (20.0f, juce::Font::bold));
    g.drawText ("DRAG MIDI", r, juce::Justification::centred);
}

void DragMidiComponent::mouseDrag (const juce::MouseEvent& e)
{
    if (dragging || e.getDistanceFromDragStart() < 6 || createFile == nullptr)
        return;

    dragging = true;
    const auto file = createFile();
    if (file.existsAsFile())
        juce::DragAndDropContainer::performExternalDragDropOfFiles ({ file.getFullPathName() }, false, this,
                                                                    [this] { dragging = false; repaint(); });
    else
        dragging = false;
}

//==============================================================================
ChessmateAudioProcessorEditor::ChessmateAudioProcessorEditor (ChessmateAudioProcessor& p)
    : AudioProcessorEditor (&p),
      processorRef (p),
      pattern (p.apvts),
      velocityEnvelope (p, pattern)
{
    setLookAndFeel (&lookAndFeel);

    addAndMakeVisible (pattern);
    velocityEnvelope.setTooltip ("Velocity envelope: click to add a point, drag to move it (Shift = fine), double-click to delete, right-click for shapes");
    addAndMakeVisible (velocityEnvelope);
    addAndMakeVisible (board);

    // Partidas
    gameBox.setTextWhenNothingSelected ("Load game...");
    gameBox.onChange = [this] { loadGameFromList (gameBox.getSelectedId()); };
    addAndMakeVisible (gameBox);
    saveGameButton.onClick = [this] { saveGame(); };
    addAndMakeVisible (saveGameButton);

    pgnEditor.setMultiLine (true, true);
    pgnEditor.setReturnKeyStartsNewLine (true);
    pgnEditor.setScrollbarsShown (true);
    pgnEditor.setFont (juce::FontOptions (15.0f));
    pgnEditor.setIndents (8, 6);
    pgnEditor.setTextToShowWhenEmpty ("Paste a PGN game here...", dimText);
    pgnEditor.onTextChange = [this]
    {
        if (! settingTextProgrammatically)
        {
            debounceTicks = 12; // ~0,4 s tras dejar de escribir
            gameBox.setSelectedId (0, juce::dontSendNotification); // texto propio: deja de ser la partida de la lista
        }
    };
    addAndMakeVisible (pgnEditor);

    statusLabel.setFont (juce::FontOptions (14.0f));
    statusLabel.setMinimumHorizontalScale (0.7f);
    addAndMakeVisible (statusLabel);

    copyButton.onClick  = [this] { juce::SystemClipboard::copyTextToClipboard (pgnEditor.getText()); };
    pasteButton.onClick = [this] { pgnEditor.setText (juce::SystemClipboard::getTextFromClipboard(), true); };
    clearButton.onClick = [this] { pgnEditor.setText ({}, true); gameBox.setSelectedId (0, juce::dontSendNotification); };
    formatButton.onClick = [this] { formatGameText(); };
    formatButton.setTooltip ("Rewrites the text as clean, standard PGN (with corrections applied)");
    for (auto* b : { &copyButton, &pasteButton, &clearButton, &formatButton })
        addAndMakeVisible (b);

    restartButton.setTooltip ("Restart: back to the first move");
    restartButton.onClick = [this] { processorRef.requestRestart(); };
    addAndMakeVisible (restartButton);

    helpButton.setTooltip ("Help");
    helpButton.onClick = [this] { showHelp(); };
    addAndMakeVisible (helpButton);

    // Tonalidad
    for (auto* l : { &keyHeading, &tempoHeading, &optionsHeading })
    {
        l->setFont (juce::FontOptions (12.5f, juce::Font::bold));
        l->setColour (juce::Label::textColourId, dimText);
        addAndMakeVisible (l);
    }
    keyHeading.setText ("KEY", juce::dontSendNotification);
    tempoHeading.setText ("TEMPO", juce::dontSendNotification);
    optionsHeading.setText ("OPTIONS", juce::dontSendNotification);

    // Modo de distribución de las notas en el tablero (Flip sides es uno de ellos)
    // Las progresiones de acordes van juntas en el submenú Chords. Id de cada opción = modo + 1
    const auto mappingNames = mappings::names();
    juce::PopupMenu chordsMenu;
    for (const auto& progression : mappings::chordProgressions)
        chordsMenu.addItem (progression.mapping + 1, mappingNames[progression.mapping]);
    for (int m = 0; m < mappings::numMappings; ++m)
    {
        if (! mappings::isChords (m))
            mappingBox.addItem (mappingNames[m], m + 1);
        else if (m == mappings::chordsPop)
            mappingBox.getRootMenu()->addSubMenu ("Chords", chordsMenu);
    }
    addAndMakeVisible (mappingBox);
    mappingAttachment = std::make_unique<juce::ParameterAttachment> (*p.apvts.getParameter ("mapping"), [this] (float value)
    {
        const int m = juce::roundToInt (value);
        mappingBox.setSelectedId (m + 1, juce::dontSendNotification);
        mappingBox.setTooltip ("Note mapping: " + mappings::description (m));
    });
    mappingBox.onChange = [this] { mappingAttachment->setValueAsCompleteGesture ((float) (mappingBox.getSelectedId() - 1)); };
    mappingAttachment->sendInitialUpdate();

    splitButton.setTooltip ("Each piece on its own MIDI channel: pawns CH1, rooks CH2, knights CH3, bishops CH4, queen CH5, king CH6");
    splitButton.setClickingTogglesState (true);
    addAndMakeVisible (splitButton);
    splitAttachment = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment> (p.apvts, "split", splitButton);

    rootBox.addItemList (scales::rootNames(), 1);
    rootBox.onChange = [this]
    {
        const int root = rootBox.getSelectedId() - 1;
        if (root < 0)
            return;
        const int t = processorRef.getTranspose();
        const int octaveBase = t - (((t % 12) + 12) % 12);
        setTranspose (octaveBase + root);
    };
    addAndMakeVisible (rootBox);

    modeBox.addItemList (scales::modeNames(), 1);
    addAndMakeVisible (modeBox);
    modeAttachment = std::make_unique<ComboAttachment> (p.apvts, "mode", modeBox);

    downOctave.onClick = [this] { setTranspose (processorRef.getTranspose() - 12); };
    downSemi.onClick   = [this] { setTranspose (processorRef.getTranspose() - 1); };
    upSemi.onClick     = [this] { setTranspose (processorRef.getTranspose() + 1); };
    upOctave.onClick   = [this] { setTranspose (processorRef.getTranspose() + 12); };
    for (auto* b : { &downOctave, &downSemi, &upSemi, &upOctave })
        addAndMakeVisible (b);

    rangeLabel.setJustificationType (juce::Justification::centred);
    rangeLabel.setFont (juce::FontOptions (14.0f));
    addAndMakeVisible (rangeLabel);

    // Tempo
    speedBox.addItemList (ChessmateAudioProcessor::speedNames(), 1);
    addAndMakeVisible (speedBox);
    speedAttachment = std::make_unique<ComboAttachment> (p.apvts, "speed", speedBox);

    startBox.addItemList ({ "Start immediately", "Start on next bar" }, 1);
    addAndMakeVisible (startBox);
    startAttachment = std::make_unique<ComboAttachment> (p.apvts, "start", startBox);

    tripletButton.setClickingTogglesState (true);
    tripletButton.setTooltip ("Triplets: 3 steps in the time of 2");
    addAndMakeVisible (tripletButton);
    tripletAttachment = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment> (p.apvts, "triplet", tripletButton);

    // Presets
    presetBox.setTextWhenNothingSelected ("Load preset...");
    presetBox.onChange = [this]
    {
        const int idx = presetBox.getSelectedId() - 1;
        if (juce::isPositiveAndBelow (idx, presetFiles.size()))
            processorRef.loadPreset (presetFiles[idx]);
    };
    addAndMakeVisible (presetBox);
    savePresetButton.onClick = [this] { savePreset(); };
    addAndMakeVisible (savePresetButton);

    notesButton.setClickingTogglesState (true);
    notesButton.setToggleState (p.getShowNotes(), juce::dontSendNotification);
    notesButton.setTooltip ("Shows the note each square plays");
    notesButton.onClick = [this]
    {
        processorRef.setShowNotes (notesButton.getToggleState());
        board.setShowNotes (notesButton.getToggleState());
    };
    addAndMakeVisible (notesButton);
    board.setShowNotes (p.getShowNotes());

    dragMidi.createFile = [this] { return processorRef.exportMidiFile(); };
    addAndMakeVisible (dragMidi);

    refreshGameList();
    refreshPresetList();

    addChildComponent (helpOverlay);

    // ventana redimensionable manteniendo la proporción
    setResizable (true, true);
    setResizeLimits (baseWidth * 6 / 10, baseHeight * 6 / 10, baseWidth * 2, baseHeight * 2);
    getConstrainer()->setFixedAspectRatio ((double) baseWidth / (double) baseHeight);
    const int width = juce::jlimit (baseWidth * 6 / 10, baseWidth * 2, processorRef.getEditorWidth());
    setSize (width, juce::roundToInt (width * (double) baseHeight / baseWidth));

    timerCallback();
    startTimerHz (30);
}

ChessmateAudioProcessorEditor::~ChessmateAudioProcessorEditor()
{
    stopTimer();
    setLookAndFeel (nullptr);
}

//==============================================================================
void ChessmateAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (background);
    g.addTransform (juce::AffineTransform::scale (uiScale()));

    auto header = juce::Rectangle<int> (baseWidth, baseHeight).reduced (16).removeFromTop (32);
    g.setColour (textColour);
    g.setFont (juce::FontOptions (26.0f, juce::Font::bold));
    g.drawText ("CHESSMATE", header, juce::Justification::centredRight);
}

void ChessmateAudioProcessorEditor::resized()
{
    processorRef.setEditorWidth (getWidth());

    // Todo se coloca en coordenadas de diseño (baseWidth x baseHeight) y luego se escala
    const juce::Rectangle<int> bounds (baseWidth, baseHeight);
    auto area = bounds.reduced (16);

    // Barra superior: presets arriba a la izquierda
    auto header = area.removeFromTop (32);
    presetBox.setBounds (header.removeFromLeft (240).reduced (0, 1));
    header.removeFromLeft (6);
    savePresetButton.setBounds (header.removeFromLeft (84).reduced (0, 1));
    header.removeFromLeft (6);
    notesButton.setBounds (header.removeFromLeft (84).reduced (0, 1));
    header.removeFromLeft (6);
    helpButton.setBounds (header.removeFromLeft (32).reduced (0, 1));
    helpOverlay.setBounds (bounds);

    area.removeFromTop (14);
    pattern.setBounds (area.removeFromTop (44));
    area.removeFromTop (8);
    velocityEnvelope.setBounds (area.removeFromTop (68));
    area.removeFromTop (16);

    board.setBounds (area.removeFromLeft (area.getHeight()));
    area.removeFromLeft (20);

    auto right = area;
    auto row = [&right] (int h, int gapAfter = 6) { auto r = right.removeFromTop (h); right.removeFromTop (gapAfter); return r; };

    auto r = row (30);
    saveGameButton.setBounds (r.removeFromRight (84));
    r.removeFromRight (6);
    gameBox.setBounds (r);

    pgnEditor.setBounds (row (192, 4));
    statusLabel.setBounds (row (26));

    r = row (30, 16);
    const int quarter = (r.getWidth() - 18) / 4;
    copyButton.setBounds (r.removeFromLeft (quarter));
    r.removeFromLeft (6);
    pasteButton.setBounds (r.removeFromLeft (quarter));
    r.removeFromLeft (6);
    clearButton.setBounds (r.removeFromLeft (quarter));
    r.removeFromLeft (6);
    formatButton.setBounds (r);

    keyHeading.setBounds (row (18, 2));
    r = row (30);
    rootBox.setBounds (r.removeFromLeft (76));
    r.removeFromLeft (6);
    modeBox.setBounds (r);

    r = row (30, 16);
    const int bw = 56;
    downOctave.setBounds (r.removeFromLeft (bw));
    r.removeFromLeft (4);
    downSemi.setBounds (r.removeFromLeft (bw));
    upOctave.setBounds (r.removeFromRight (bw));
    r.removeFromRight (4);
    upSemi.setBounds (r.removeFromRight (bw));
    rangeLabel.setBounds (r);

    tempoHeading.setBounds (row (18, 2));
    r = row (30, 16);
    speedBox.setBounds (r.removeFromLeft (84));
    r.removeFromLeft (6);
    tripletButton.setBounds (r.removeFromLeft (96));
    r.removeFromLeft (6);
    startBox.setBounds (r);

    optionsHeading.setBounds (row (18, 2));
    r = row (30, 16);
    restartButton.setBounds (r.removeFromLeft (40));
    r.removeFromLeft (6);
    mappingBox.setBounds (r.removeFromLeft (150));
    r.removeFromLeft (6);
    splitButton.setBounds (r);

    dragMidi.setBounds (right);

    const auto scale = juce::AffineTransform::scale (uiScale());
    for (auto* child : getChildren())
        if (dynamic_cast<juce::TooltipWindow*> (child) == nullptr && dynamic_cast<juce::ResizableCornerComponent*> (child) == nullptr)
            child->setTransform (scale);
}

//==============================================================================
void ChessmateAudioProcessorEditor::timerCallback()
{
    // Texto editado por el usuario: aplicar tras una pausa
    if (debounceTicks > 0 && --debounceTicks == 0)
        processorRef.setPgnText (pgnEditor.getText());

    // Partida nueva (desde la interfaz o restaurada por el DAW)
    const int version = processorRef.getGameVersion();
    if (version != shownVersion)
    {
        shownVersion = version;
        game = processorRef.getGame();

        const auto text = processorRef.getPgnText();
        if (text != pgnEditor.getText() && debounceTicks == 0)
        {
            const juce::ScopedValueSetter<bool> svs (settingTextProgrammatically, true);
            pgnEditor.setText (text, false);
        }
        shownPly = -1;
        updateGameBoxText();
    }

    const int ply = game != nullptr ? juce::jmin (processorRef.getCurrentPly(), (int) game->plies.size()) : 0;
    if (ply != shownPly)
        showPly (ply);

    pattern.update (processorRef.getCurrentStep());
    velocityEnvelope.update (processorRef.getCurrentStep());
    updateNoteNames();

    const int t = processorRef.getTranspose();
    const int modeIndex = processorRef.getMode();
    const int mapping = processorRef.getMapping();
    const int stamp = (t * 100 + modeIndex) * 100 + mapping;
    if (stamp != shownTranspose)
    {
        shownTranspose = stamp;
        rootBox.setSelectedId ((((t % 12) + 12) % 12) + 1, juce::dontSendNotification);
        const auto range = mappings::degreeRange (mapping);
        const int low = processorRef.noteForDegree (range.first, modeIndex);
        const int high = processorRef.noteForDegree (range.second, modeIndex);
        rangeLabel.setText (noteName (low) + utf8 (" – ") + noteName (high), juce::dontSendNotification);
    }
}

void ChessmateAudioProcessorEditor::updateNoteNames()
{
    // Depende del modo de distribución, la tonalidad y, en algunos modos, del acorde o del material actual.
    // Sin octava cuando esta depende de la jugada; vacío si el modo no decide la nota por casilla (Motion).
    std::array<juce::String, 64> names;
    for (int square = 0; square < 64; ++square)
    {
        bool withOctave = true;
        const int note = processorRef.displayNoteForSquare (square, withOctave);
        if (note >= 0)
            names[(size_t) square] = withOctave ? noteName (note) : juce::MidiMessage::getMidiNoteName (note, true, false, 3);
    }
    board.setNoteNames (names); // solo repinta si algo ha cambiado
}

void ChessmateAudioProcessorEditor::updateGameBoxText()
{
    // Nombre en el desplegable: el de la lista si se cargó de ahí; si no, "Blancas vs Negras"
    auto name = processorRef.getGameName();
    if (name.isEmpty() && game != nullptr && ! game->plies.empty() && (game->white.isNotEmpty() || game->black.isNotEmpty()))
        name = game->white + " vs " + game->black;

    if (name.isEmpty())
        gameBox.setSelectedId (0, juce::dontSendNotification);
    else
        gameBox.setText (name, juce::dontSendNotification); // selecciona el elemento si coincide con uno de la lista

    gameBox.setTooltip (name);
}

void ChessmateAudioProcessorEditor::showPly (int ply)
{
    shownPly = ply;
    if (game == nullptr)
        return;

    if (ply > 0)
    {
        const auto& p = game->plies[(size_t) ply - 1];
        board.setPosition (p.boardAfter, p.from, p.to);

        // seguimiento en el texto (sin molestar si el usuario está escribiendo)
        if (! pgnEditor.hasKeyboardFocus (true) && debounceTicks == 0)
            pgnEditor.setHighlightedRegion ({ p.textStart, p.textEnd });
    }
    else
    {
        board.setPosition (game->initial, -1, -1);
        if (! pgnEditor.hasKeyboardFocus (true) && debounceTicks == 0)
        {
            // si hay un error, se selecciona la jugada que no se ha podido leer
            if (game->errorStart >= 0)
                pgnEditor.setHighlightedRegion ({ game->errorStart, game->errorEnd });
            else
                pgnEditor.setHighlightedRegion ({});
        }
    }

    updateStatus (ply);
}

void ChessmateAudioProcessorEditor::formatGameText()
{
    const auto parsed = chess::parsePgn (pgnEditor.getText());
    if (parsed.error.isNotEmpty())
    {
        statusLabel.setText ("Fix this error first: " + parsed.error, juce::dontSendNotification);
        statusLabel.setColour (juce::Label::textColourId, errorColour);
        if (parsed.errorStart >= 0)
            pgnEditor.setHighlightedRegion ({ parsed.errorStart, parsed.errorEnd });
        return;
    }
    if (parsed.plies.empty())
        return;

    const auto formatted = chess::formatPgn (parsed);
    {
        const juce::ScopedValueSetter<bool> svs (settingTextProgrammatically, true);
        pgnEditor.setText (formatted, false);
    }
    debounceTicks = 0;
    processorRef.setPgnText (formatted, processorRef.getGameName());
}

void ChessmateAudioProcessorEditor::updateStatus (int ply)
{
    juce::String text;
    auto colour = dimText;

    if (game == nullptr || (game->plies.empty() && game->error.isEmpty()))
    {
        text = "No game loaded";
    }
    else if (game->error.isNotEmpty() && ply == 0)
    {
        text = "Error: " + game->error;
        colour = errorColour;
    }
    else if (ply == 0)
    {
        if (game->white.isNotEmpty() || game->black.isNotEmpty())
            text << game->white << " vs " << game->black << utf8 ("  ·  ");
        text << (int) game->plies.size() << " moves";
        if (! game->warnings.isEmpty())
        {
            const int n = game->warnings.size();
            text << utf8 ("  ·  ") << n << (n == 1 ? " correction" : " corrections");
            colour = juce::Colour (0xffe6b34d);
        }
    }
    else
    {
        const auto& p = game->plies[(size_t) ply - 1];
        text << "Move " << p.moveNumber << (p.white ? ". " : "... ") << p.san
             << "   (" << ply << " / " << (int) game->plies.size() << ")";
        colour = textColour;
        if (ply == (int) game->plies.size())
            text << (game->result.isNotEmpty() ? utf8 ("  ·  ") + game->result : juce::String());
    }

    statusLabel.setText (text, juce::dontSendNotification);
    statusLabel.setColour (juce::Label::textColourId, colour);
    statusLabel.setTooltip (game != nullptr && ! game->warnings.isEmpty()
                                ? "Corrected moves:\n" + game->warnings.joinIntoString ("\n")
                                : juce::String());
}

void ChessmateAudioProcessorEditor::setTranspose (int semitones)
{
    if (auto* param = processorRef.apvts.getParameter ("transpose"))
    {
        param->beginChangeGesture();
        param->setValueNotifyingHost (param->convertTo0to1 ((float) juce::jlimit (-36, 36, semitones)));
        param->endChangeGesture();
    }
}

//==============================================================================
void ChessmateAudioProcessorEditor::refreshGameList()
{
    gameBox.clear (juce::dontSendNotification);

    gameBox.addSectionHeading ("Legendary games");
    for (int i = 0; i < builtin::numGames; ++i)
        gameBox.addItem (utf8 (builtin::games[i].name), i + 1);

    gameFiles = ChessmateAudioProcessor::getGamesFolder().findChildFiles (juce::File::findFiles, false, "*.txt;*.pgn");
    gameFiles.sort();
    if (! gameFiles.isEmpty())
    {
        gameBox.addSeparator();
        gameBox.addSectionHeading ("My games");
        for (int i = 0; i < gameFiles.size(); ++i)
            gameBox.addItem (gameFiles[i].getFileNameWithoutExtension(), userGameIdOffset + i);
    }

    updateGameBoxText();
}

void ChessmateAudioProcessorEditor::refreshPresetList()
{
    presetBox.clear (juce::dontSendNotification);
    presetFiles = ChessmateAudioProcessor::getPresetsFolder().findChildFiles (juce::File::findFiles, false, "*.xml");
    presetFiles.sort();
    for (int i = 0; i < presetFiles.size(); ++i)
        presetBox.addItem (presetFiles[i].getFileNameWithoutExtension(), i + 1);
}

void ChessmateAudioProcessorEditor::loadGameFromList (int itemId)
{
    juce::String text;
    if (itemId >= 1 && itemId <= builtin::numGames)
        text = utf8 (builtin::games[itemId - 1].pgn);
    else if (juce::isPositiveAndBelow (itemId - userGameIdOffset, gameFiles.size()))
        text = gameFiles[itemId - userGameIdOffset].loadFileAsString();
    else
        return;

    {
        const juce::ScopedValueSetter<bool> svs (settingTextProgrammatically, true);
        pgnEditor.setText (text, false);
    }
    debounceTicks = 0;
    processorRef.setPgnText (pgnEditor.getText(), gameBox.getItemText (gameBox.indexOfItemId (itemId)));
}

void ChessmateAudioProcessorEditor::saveGame()
{
    auto folder = ChessmateAudioProcessor::getGamesFolder();
    folder.createDirectory();

    juce::String name = "Game";
    if (game != nullptr && (game->white.isNotEmpty() || game->black.isNotEmpty()))
        name = game->white + " vs " + game->black;

    chooser = std::make_unique<juce::FileChooser> ("Save game",
                                                   folder.getChildFile (juce::File::createLegalFileName (name) + ".txt"),
                                                   "*.txt");
    chooser->launchAsync (juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::canSelectFiles
                              | juce::FileBrowserComponent::warnAboutOverwriting,
                          [this] (const juce::FileChooser& fc)
                          {
                              auto file = fc.getResult();
                              if (file == juce::File())
                                  return;
                              file = file.withFileExtension ("txt");
                              file.replaceWithText (pgnEditor.getText());
                              processorRef.setGameName (file.getFileNameWithoutExtension());
                              refreshGameList();
                          });
}

void ChessmateAudioProcessorEditor::savePreset()
{
    auto folder = ChessmateAudioProcessor::getPresetsFolder();
    folder.createDirectory();

    chooser = std::make_unique<juce::FileChooser> ("Save preset", folder.getChildFile ("My preset.xml"), "*.xml");
    chooser->launchAsync (juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::canSelectFiles
                              | juce::FileBrowserComponent::warnAboutOverwriting,
                          [this] (const juce::FileChooser& fc)
                          {
                              auto file = fc.getResult();
                              if (file == juce::File())
                                  return;
                              file = file.withFileExtension ("xml");
                              if (processorRef.savePreset (file))
                              {
                                  refreshPresetList();
                                  for (int i = 0; i < presetFiles.size(); ++i)
                                      if (presetFiles[i] == file)
                                          presetBox.setSelectedId (i + 1, juce::dontSendNotification);
                              }
                          });
}
