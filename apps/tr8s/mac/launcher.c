// The packaged app's program: starts the Python inside the bundle on app.py, in this same process, so that macOS shows
// the app under its own name and icon. (Starting a python3 program instead would show it as "Python".)
#include <dlfcn.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef int (*Main)(int, char **);

static void fail(const char *what) {
  fprintf(stderr, "Could not start: %s\n", what);
  exit(1);
}

static void join(char *out, const char *dir, const char *rest) {
  if (snprintf(out, PATH_MAX, "%s/%s", dir, rest) >= PATH_MAX) fail("the path is too long");
}

// The bundle's Contents folder: two up from this program.
static void contents(char *out) {
  char raw[PATH_MAX];
  uint32_t size = sizeof raw;
  if (_NSGetExecutablePath(raw, &size) || !realpath(raw, out)) fail("where is this app?");
  for (int up = 0; up < 2; up++) {
    char *slash = strrchr(out, '/');
    if (!slash) fail("this is not inside an app");
    *slash = 0;
  }
}

int main(int argc, char **argv) {
  char here[PATH_MAX], home[PATH_MAX], lib[PATH_MAX], script[PATH_MAX];
  contents(here);
  join(home, here, "Resources/python");
  join(lib, home, "lib/libpython3.12.dylib");
  join(script, here, "Resources/app/src/app.py");
  setenv("PYTHONHOME", home, 1);
  unsetenv("PYTHONPATH"); // only what is in the bundle
  setenv("PYTHONNOUSERSITE", "1", 1);
  setenv("PYTHONDONTWRITEBYTECODE", "1", 1); // a file written into the bundle would break its signature

  void *python = dlopen(lib, RTLD_NOW | RTLD_GLOBAL);
  Main run = python ? (Main)dlsym(python, "Py_BytesMain") : NULL;
  if (!run) fail(dlerror());
  char **args = calloc(argc + 2, sizeof *args);
  if (!args) fail("out of memory");
  args[0] = argv[0];
  args[1] = script;
  for (int i = 1; i < argc; i++) args[i + 1] = argv[i];
  return run(argc + 1, args);
}
