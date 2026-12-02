cmake_minimum_required(VERSION 3.18.1)
project("oboe_studio")

find_package(oboe REQUIRED CONFIG)

add_library(rnnoise STATIC
    rnnoise/denoise.c
    rnnoise/rnn.c
    rnnoise/rnn_data.c
    rnnoise/pitch.c
    rnnoise/kiss_fft.c
    rnnoise/celt_lpc.c
)
target_include_directories(rnnoise PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/rnnoise)
target_compile_definitions(rnnoise PRIVATE RNNOISE_BUILD FLOAT_APPROX)
target_compile_options(rnnoise PRIVATE -O3 -fno-fast-math -Wno-unused-result)

add_library(oboe_studio SHARED
    oboe_studio_engine.cpp
)
target_include_directories(oboe_studio PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/rnnoise)
target_compile_options(oboe_studio PRIVATE -O3 -std=c++17)
target_link_libraries(oboe_studio
    oboe::oboe
    rnnoise
    log
    android
)
