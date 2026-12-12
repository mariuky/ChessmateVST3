cmake_minimum_required(VERSION 3.22)

project(Chessmate VERSION 1.0.0)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

option(CHESSMATE_BUILD_TESTS "Compilar el programa de pruebas" OFF)

add_subdirectory(JUCE)

# Piezas cburnett (GPLv2+, ver Resources/pieces/LICENSE.md)
juce_add_binary_data(ChessmateAssets
    SOURCES
        Resources/pieces/wK.svg Resources/pieces/wQ.svg Resources/pieces/wR.svg
        Resources/pieces/wB.svg Resources/pieces/wN.svg Resources/pieces/wP.svg
        Resources/pieces/bK.svg Resources/pieces/bQ.svg Resources/pieces/bR.svg
        Resources/pieces/bB.svg Resources/pieces/bN.svg Resources/pieces/bP.svg)

set(CHESSMATE_SOURCES
    Source/PluginProcessor.cpp
    Source/PluginEditor.cpp
    Source/Chess/ChessGame.cpp
    Source/UI/BoardComponent.cpp
    Source/UI/PatternComponent.cpp
    Source/UI/VelocityEnvelopeComponent.cpp
    Source/UI/HelpOverlay.cpp)

set(CHESSMATE_DEFINITIONS
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0)

# Se carga como instrumento (salida de audio silenciosa + salida MIDI) para que
# funcione en todos los DAW, incluido Ableton Live, que no admite efectos MIDI VST3.
juce_add_plugin(Chessmate
    COMPANY_NAME "Chessmate"
    PLUGIN_MANUFACTURER_CODE Chsm
    PLUGIN_CODE Chm1
    FORMATS VST3
    PRODUCT_NAME "Chessmate"
    ICON_BIG Resources/icon.svg            # icono de la carpeta .vst3 en Windows (desktop.ini + Plugin.ico)
    IS_SYNTH TRUE
    NEEDS_MIDI_INPUT TRUE
    NEEDS_MIDI_OUTPUT TRUE
    IS_MIDI_EFFECT FALSE
    VST3_CATEGORIES Instrument Generator
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE)         # TRUE copia el .vst3 a C:/Program Files/Common Files/VST3 (requiere admin)

target_sources(Chessmate PRIVATE ${CHESSMATE_SOURCES})
target_compile_definitions(Chessmate PUBLIC ${CHESSMATE_DEFINITIONS})
target_compile_options(Chessmate PRIVATE $<$<CXX_COMPILER_ID:MSVC>:/utf-8>)

target_link_libraries(Chessmate
    PRIVATE
        ChessmateAssets
        juce::juce_audio_utils
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags)

if(CHESSMATE_BUILD_TESTS)
    juce_add_console_app(ChessmateTests PRODUCT_NAME "ChessmateTests")
    target_sources(ChessmateTests PRIVATE Tests/TestMain.cpp ${CHESSMATE_SOURCES})
    target_include_directories(ChessmateTests PRIVATE Source)
    target_compile_definitions(ChessmateTests PRIVATE ${CHESSMATE_DEFINITIONS} JUCE_STANDALONE_APPLICATION=1)
    target_compile_options(ChessmateTests PRIVATE $<$<CXX_COMPILER_ID:MSVC>:/utf-8>)
    target_link_libraries(ChessmateTests
        PRIVATE
            ChessmateAssets
            juce::juce_audio_utils
            juce::juce_recommended_config_flags
            juce::juce_recommended_warning_flags)
endif()
