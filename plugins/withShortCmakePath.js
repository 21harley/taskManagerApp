// En Windows, CMake/ninja fallan si la ruta de un objeto supera 260 caracteres.
// Las carpetas temporales de compilación nativa (.cxx) repiten la ruta completa de cada
// fuente, así que se mueven a una ruta corta, una por subproyecto (app y librerías).
// Solo actúa en Windows; no afecta a macOS/Linux ni a EAS Build.
// Aun así, el proyecto debe estar en una ruta corta (p. ej. C:\dev\gestor-tiempo).
const { withAppBuildGradle, withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// withShortCmakePath';

function staging(target, dir) {
  return `
${MARKER}
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
${target}
}
`;
}

module.exports = function withShortCmakePath(config, { dir = 'C:/gtcx' } = {}) {
  // App: se fija al final de app/build.gradle (antes de que AGP congele el DSL).
  config = withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += staging(
        `  android.externalNativeBuild.cmake.buildStagingDirectory = new File("${dir}/app")`,
        dir
      );
    }
    return cfg;
  });

  // Librerías: se fija desde el build.gradle raíz al aplicar el plugin de Android.
  config = withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += staging(
        `  subprojects { p ->
    p.plugins.withId('com.android.library') {
      try {
        p.android.externalNativeBuild.cmake.buildStagingDirectory = new File("${dir}/" + p.name)
      } catch (Exception ignored) {
        // Subproyecto ya configurado: se deja como está.
      }
    }
  }`,
        dir
      );
    }
    return cfg;
  });

  return config;
};
