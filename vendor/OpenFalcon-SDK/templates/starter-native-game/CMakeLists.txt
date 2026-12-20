cmake_minimum_required(VERSION 3.16)
project(starter_native_game LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(starter_native_game src/main.cpp)

if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/third_party/openfalcon/include/openfalcon_game.h")
    set(OF_NATIVE_INCLUDE "${CMAKE_CURRENT_SOURCE_DIR}/third_party/openfalcon/include")
elseif(DEFINED ENV{OPENFALCON_SDK_DIR} AND EXISTS "$ENV{OPENFALCON_SDK_DIR}/native/include/openfalcon_game.h")
    set(OF_NATIVE_INCLUDE "$ENV{OPENFALCON_SDK_DIR}/native/include")
else()
    get_filename_component(OF_NATIVE_INCLUDE "${CMAKE_CURRENT_SOURCE_DIR}/../../native/include" ABSOLUTE)
endif()
target_include_directories(starter_native_game PRIVATE "${OF_NATIVE_INCLUDE}")

target_link_libraries(starter_native_game PRIVATE m pthread dl)
