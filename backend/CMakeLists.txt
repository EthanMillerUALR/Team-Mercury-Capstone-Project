cmake_minimum_required(VERSION 3.16)
project(youth_jobs_backend LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(POLICY CMP0135)
  cmake_policy(SET CMP0135 NEW)
endif()

# Everything below is downloaded and built by CMake itself, so no system
# packages (and no Linux) are needed. The first configure needs internet.
include(FetchContent)

# Web server and JSON (header-only)
FetchContent_Declare(httplib GIT_REPOSITORY https://github.com/yhirose/cpp-httplib.git GIT_TAG v0.18.3)
FetchContent_Declare(json    GIT_REPOSITORY https://github.com/nlohmann/json.git       GIT_TAG v3.11.3)

# Password hashing: libsodium wrapped in CMake so it builds on Windows, macOS and Linux
set(SODIUM_DISABLE_TESTS ON CACHE BOOL "" FORCE)
FetchContent_Declare(sodium GIT_REPOSITORY https://github.com/robinlinden/libsodium-cmake.git GIT_TAG master)

# SQLite: the official single-file "amalgamation", compiled as part of our build
FetchContent_Declare(sqlite URL https://www.sqlite.org/2024/sqlite-amalgamation-3450100.zip)

FetchContent_MakeAvailable(httplib json sodium sqlite)

find_package(Threads REQUIRED)
add_library(sqlite3_lib STATIC ${sqlite_SOURCE_DIR}/sqlite3.c)
target_include_directories(sqlite3_lib PUBLIC ${sqlite_SOURCE_DIR})
target_compile_definitions(sqlite3_lib PRIVATE SQLITE_OMIT_LOAD_EXTENSION)
target_link_libraries(sqlite3_lib PUBLIC Threads::Threads)

# To add a feature, create src/<feature>.cpp and list it here.
add_executable(backend
  src/main.cpp
  src/database.cpp
  src/users.cpp
  src/listings.cpp
  src/applications.cpp)

target_include_directories(backend PRIVATE src)

# The program finds schema.sql, public/ and app.db relative to this folder,
# so it works no matter where you launch it from.
target_compile_definitions(backend PRIVATE APP_ROOT="${CMAKE_CURRENT_SOURCE_DIR}")

target_link_libraries(backend PRIVATE httplib::httplib nlohmann_json::nlohmann_json sodium sqlite3_lib)

if(WIN32)
  target_compile_definitions(backend PRIVATE _WIN32_WINNT=0x0A00)
  target_link_libraries(backend PRIVATE ws2_32)
endif()

# Put the program in the same place on every OS: <build folder>/bin/backend
set_target_properties(backend PROPERTIES RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
foreach(cfg DEBUG RELEASE RELWITHDEBINFO MINSIZEREL)
  set_target_properties(backend PROPERTIES RUNTIME_OUTPUT_DIRECTORY_${cfg} ${CMAKE_BINARY_DIR}/bin)
endforeach()
