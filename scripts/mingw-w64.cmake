# The Windows distribution uses GCC probes that only produce object files.
# The compiler still links the complete server as a normal executable.
set(CMAKE_C_COMPILER gcc)
set(CMAKE_CXX_COMPILER g++)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)
set(CMAKE_C_COMPILER_ID_FLAGS_ALWAYS "-c")
set(CMAKE_CXX_COMPILER_ID_FLAGS_ALWAYS "-c")

