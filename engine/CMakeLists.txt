cmake_minimum_required(VERSION 3.24)
project(earo_engine LANGUAGES C CXX)

set(STRATUS_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../external/stratus" CACHE PATH "Stratus source folder")
find_program(SLANGC slangc NO_CMAKE_FIND_ROOT_PATH REQUIRED)
if(NOT EXISTS "${STRATUS_DIR}/CMakeLists.txt")
    message(FATAL_ERROR "Stratus is missing. Run: git submodule update --init")
endif()

set(CMAKE_CXX_STANDARD 20)
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release)
endif()
set(STRATUS_WEBGL ON CACHE BOOL "" FORCE)
add_subdirectory("${STRATUS_DIR}" stratus EXCLUDE_FROM_ALL)

set(source "${CMAKE_CURRENT_SOURCE_DIR}/shaders/scene.hlsl")
set(shaders "")
foreach(entry vsMain:vertex vsOutline:vertex psBasic:fragment psStandard:fragment psToon:fragment
        psOutline:fragment psSky:fragment psHill:fragment
        psCity:fragment psSeat:fragment psBubble:fragment psWater:fragment psCatcher:fragment
        psBackdrop:fragment psPainted:fragment psDepth:fragment
        psStage:fragment psPvToon:fragment psPvWater:fragment)
    string(REPLACE ":" ";" parts ${entry})
    list(GET parts 0 name)
    list(GET parts 1 stage)
    set(output "${CMAKE_CURRENT_BINARY_DIR}/shaders/${name}.wgsl")
    add_custom_command(
        OUTPUT "${output}"
        COMMAND "${CMAKE_COMMAND}" -E make_directory "${CMAKE_CURRENT_BINARY_DIR}/shaders"
        COMMAND "${SLANGC}" "${source}" -target wgsl -entry ${name} -stage ${stage}
                -matrix-layout-column-major -o "${output}"
        DEPENDS "${source}"
        VERBATIM)
    list(APPEND shaders "${output}")
    set(output "${CMAKE_CURRENT_BINARY_DIR}/shaders/${name}.spv")
    add_custom_command(
        OUTPUT "${output}"
        COMMAND "${SLANGC}" "${source}" -target spirv -profile spirv_1_5 -fvk-use-entrypoint-name
                -DSR_WEBGL -entry ${name} -stage ${stage} -matrix-layout-column-major -o "${output}"
        DEPENDS "${source}"
        VERBATIM)
    list(APPEND shaders "${output}")
endforeach()
add_custom_target(earo_shaders DEPENDS ${shaders})

add_executable(engine bridge.cpp)
add_dependencies(engine earo_shaders)
target_link_libraries(engine PRIVATE stratus::stratus)
set_target_properties(engine PROPERTIES
    SUFFIX .js
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/../src/render/engine"
    LINK_DEPENDS "${shaders}")
target_link_options(engine PRIVATE
    --no-entry
    -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web
    "-sEXPORTED_FUNCTIONS=_malloc,_free"
    -sEXPORTED_RUNTIME_METHODS=ccall,HEAPU8,HEAPU32,HEAPF32
    "--embed-file=${CMAKE_CURRENT_BINARY_DIR}/shaders@/shaders")
