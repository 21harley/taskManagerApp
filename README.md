# Gestor de Tiempo

App Android (Expo SDK 58 + TypeScript) para gestionar tareas, eventos, dinero y tiempo de uso, funcionando sin internet y con los datos cifrados. El plan completo está en [plandetrabajo.md](plandetrabajo.md).

## Descargar el APK

| Versión | Descarga |
|---|---|
| 0.1.0 (preview, corrige el cierre al abrir) | [⬇ Descargar APK](https://expo.dev/artifacts/eas/RTQ_0PcK0e26vYlt3md31FQS4NOPo6K9iJI7fkygbzo.apk) · [página de la build](https://expo.dev/accounts/harleys-team-21/projects/gestor-tiempo/builds/29b8541a-c38a-4674-9c79-743980b7cca1) |
| Todas las builds | [expo.dev › harleys-team-21 › gestor-tiempo › Builds](https://expo.dev/accounts/harleys-team-21/projects/gestor-tiempo/builds) |

**Instalar en Android:**
1. Abre el enlace en el teléfono y pulsa **Install** (o escanea el QR de la página desde el PC).
2. Descarga el `.apk` y ábrelo. Si Android lo pide, permite **instalar apps de origen desconocido** para el navegador.
3. Si aparece **"Se bloqueó la app para proteger tu dispositivo"** (Google Play Protect), pulsa **"Instalar de todas formas"**. Sale porque el APK no viene de Google Play. Si no aparece esa opción, desactiva un momento *Play Store → tu perfil → Play Protect → ⚙ → Analizar apps con Play Protect*, instala y vuelve a activarlo.
4. Al abrir la app por primera vez, acepta las notificaciones. Los demás permisos (alarmas exactas, calendario, datos de uso, ahorro de batería) están en **Ajustes** (icono ⚙ en Hoy).

Este APK es independiente: no necesita el servidor de desarrollo ni el PC.

**Publicar una versión nueva** (en la nube de EAS, sin problemas de rutas en Windows):

```bash
npx eas-cli@latest build -p android --profile preview
```

Al terminar, añade el enlace de la nueva build a la tabla de arriba.

## Desarrollo

### Requisitos

- Node 20+ y JDK 17
- Android SDK (Android Studio) y un teléfono con depuración USB o un emulador
- **No sirve Expo Go**: SQLCipher, el calendario y el módulo de uso necesitan una *development build*.

> **Windows:** pon el proyecto en una ruta corta y sin espacios (p. ej. `C:\dev\gestor-tiempo`). Si no, la compilación nativa falla con `Filename longer than 260 characters`.

### Arrancar

```bash
npm install
npx expo run:android      # compila e instala la development build
npm start                 # solo el servidor de Metro (si la app ya está instalada)
npm run typecheck
```

APK instalable sin servidor: `npm run build:apk` (EAS, perfil `preview`) o, en local, `cd android && ./gradlew assembleRelease`.

> Si `npx expo install` falla con "Cannot find module ... npm-cli.js", es por los espacios en la ruta de la carpeta. Instala con `npm install paquete@version`, usando la versión de `node_modules/expo/bundledNativeModules.json`.

### Estructura

```
index.ts                   entrada: define la tarea en segundo plano y carga expo-router
src/app/                   pantallas (Expo Router)
  (tabs)/index.tsx         Hoy: pendientes, eventos, atrasadas, cronómetro, cierre del día
  (tabs)/calendario.tsx    vistas de mes, semana y día
  (tabs)/dinero.tsx        generación, gastos fijos y variables, balance del mes
  (tabs)/control.tsx       panel: dinero, tiempo, logradas/no logradas, uso del teléfono
  tarea/[id].tsx           crear/editar tarea o evento (también abre gestortiempo://tarea/<id>)
  dinero/[id].tsx          movimiento de dinero
  plantilla/[id].tsx       gasto fijo mensual
  ajustes.tsx              permisos, calendario, lista temporal, seguridad, copia, categorías
src/db/                    SQLCipher, migraciones versionadas y repositorios
src/services/              notificaciones, sincronización con calendario, dinero, uso, copia, segundo plano
src/ui/                    tema y componentes
modules/usage-stats/       módulo nativo Kotlin (UsageStatsManager)
```

## Cómo funciona

- **Cifrado**: toda la base va cifrada con SQLCipher. La clave (256 bits aleatorios) se guarda en SecureStore, respaldado por Android Keystore. Al arrancar se comprueba `PRAGMA cipher_version`: si el binario no trae SQLCipher, la app se detiene en vez de guardar en claro.
- **Avisos**: notificaciones locales programadas, con botones *Completar* y *Posponer 10 min*. El "modo alarma precisa" usa `setAlarmClock`, que no se retrasa por el ahorro de batería.
- **Respaldo en Google Calendar**: se decide al guardar. Se respalda si el elemento lo pide, si el ajuste es "Siempre", o si las notificaciones o las alarmas exactas están desactivadas. El evento es único, se titula `[GT-HHMM-CODE] Abrir app: tarea pendiente (HH:MM)` y no incluye el contenido real. Las operaciones pasan por una lista temporal (`sync_queue`) que solo se procesa con internet: al abrir la app, al reconectar y en segundo plano.
- **Tiempo de uso**: el módulo `usage-stats` lee `UsageStatsManager`, con el permiso "Acceso a datos de uso". Se guarda un histórico diario propio y se cruza con los intervalos del cronómetro. Bienestar digital y Family Link no tienen API pública.
- **Copia de seguridad**: `sqlcipher_export` a un archivo cifrado con una contraseña del usuario, que se comparte con el menú del sistema. La restauración reemplaza todos los datos.
