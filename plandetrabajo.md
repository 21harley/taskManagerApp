# Plan de trabajo: Gestor de Tiempo (Android + Expo)

## 1. Objetivo

Aplicación Android para gestionar tiempo, tareas y dinero. Funciona **localmente y sin internet**, avisa con **notificaciones del teléfono**, usa **Google Calendar** como respaldo de las alertas y guarda los datos **cifrados**.

**Principios**
- Primero local: toda función principal opera sin conexión.
- Privacidad: a Google solo sale la hora y un código, nunca el contenido de la tarea ni datos de dinero.
- Sin servidor propio.

## 2. Viabilidad de lo solicitado

| Requisito | Estado | Cómo se resuelve |
|---|---|---|
| App local en el teléfono | ✅ Completo | Expo + SQLite |
| Notificaciones | ✅ Completo | Notificaciones locales programadas (suenan con la app cerrada) |
| Respaldo en Google Calendar | ✅ Completo | Evento único en el calendario de Google del teléfono |
| Lista temporal sin internet | ✅ Completo | Cola local + sincronización de Android |
| Calendario, tareas, dinero, control | ✅ Completo | Cuatro vistas |
| Datos cifrados | ✅ Completo | SQLCipher + Android Keystore |
| Tiempo de uso del teléfono | ⚠️ Parcial | `UsageStatsManager`, con permiso manual del usuario |
| Leer Bienestar digital directamente | ❌ No disponible | No se conoce una API pública (confirmar en fase 0). Se usan los datos de uso de Android |
| Control parental (Family Link) | ❌ No disponible | Mismo caso. Queda fuera del alcance |

> Las cifras de uso calculadas por la app pueden diferir un poco de las que muestra Bienestar digital.

## 3. Tecnología

| Área | Herramienta |
|---|---|
| Base | Expo (SDK 58 o la estable vigente al iniciar) + TypeScript |
| Navegación | Expo Router (pestañas inferiores) |
| Base de datos | `expo-sqlite` con `useSQLCipher` |
| ORM y migraciones | Drizzle ORM |
| Clave de cifrado | `expo-secure-store` + `expo-crypto` |
| Bloqueo de la app | `expo-local-authentication` (huella o PIN) |
| Notificaciones | `expo-notifications` |
| Calendario del teléfono y Google | `expo-calendar` |
| Estado de la red | `expo-network` |
| Tareas en segundo plano | `expo-background-task` |
| Vista de calendario | `react-native-calendars` |
| Gráficas | `react-native-gifted-charts` |
| Estado de la interfaz | Zustand |
| Tiempo de uso | Módulo nativo propio (Expo Modules API, Kotlin) |
| Compilación | Development build y EAS Build (APK) |

**Importante:** no sirve Expo Go (SQLCipher, calendario y el módulo de uso necesitan código nativo). Se trabaja con *development build* desde el primer día.

## 4. Vistas

### 4.1 Calendario
- Vistas de mes, semana y día.
- Crear, editar y eliminar **tareas** y **eventos**.
- Campos: título, descripción, fecha, hora, duración estimada, categoría, prioridad, aviso previo y "respaldar en Google Calendar".

### 4.2 Hoy (todo list)
- Tareas pendientes y eventos del día.
- Tareas atrasadas destacadas.
- Marcar como **lograda**, **no lograda** o **reprogramar**.
- Cronómetro por tarea (iniciar, pausar, terminar) y registro manual de tiempo.
- Creación rápida.
- Al cerrar el día, la app pide revisar lo que quedó sin marcar.

### 4.3 Dinero
Tres listas con total por lista y balance del mes:

1. **Generación de dinero:** actividades o ingresos; esperado y recibido.
2. **Gastos fijos:** monto, día de pago, repetición mensual y recordatorio.
3. **Gastos variables:** monto, categoría y fecha.

- Estados: pendiente o pagado/recibido.
- Un ingreso se puede vincular a una tarea para saber cuánto rinde el tiempo invertido.
- Balance = ingresos recibidos − (fijos pagados + variables).

### 4.4 Control (panel)
Filtro por día, semana, mes o rango.

- Dinero generado.
- Gasto (fijo y variable) y balance.
- Tiempo invertido en tareas, por categoría.
- Total de tareas logradas.
- Total de tareas no logradas.
- Porcentaje de cumplimiento.
- Ingreso por hora (ingresos vinculados ÷ horas registradas).
- Tiempo de uso del teléfono y apps más usadas.
- Comparación entre tiempo en tareas y tiempo en apps distractoras.

### 4.5 Ajustes
Permisos, cuenta y calendario de Google, cola pendiente, bloqueo biométrico, moneda, categorías y copia de seguridad.

## 5. Alertas y Google Calendar

### 5.1 Flujo
1. Al guardar una tarea o evento se programa la **notificación local** (canal principal).
2. Se usa el respaldo en Google Calendar si:
   - el usuario activa "respaldar en Google Calendar" en ese elemento, o
   - las notificaciones o alarmas exactas están desactivadas, o
   - el usuario elige "respaldar siempre" en Ajustes (recomendado en teléfonos que cierran apps para ahorrar batería).
3. La solicitud entra en la **cola temporal** (`sync_queue`).
4. La app crea el evento en el calendario de Google del dispositivo. Android lo sube a la nube cuando hay internet.
5. Si no se pudo crear (sin permiso, sin cuenta o con error), permanece en la cola y se reintenta al abrir la app, al recuperar la conexión o en segundo plano.

> La app no puede saber con certeza si una notificación falló mientras estaba inactiva. Por eso el respaldo se decide **antes**, al guardar.
>
> La ejecución en segundo plano la programa Android y no es inmediata. La alerta no depende de ella.

### 5.2 Formato del evento
Evento **único, sin repeticiones**:

```
Título:      [GT-1430-A7F3] Abrir app: tarea pendiente (14:30)
Descripción: Abrir Gestor de Tiempo. Tarea pendiente.
             gestortiempo://tarea/<id>
Aviso:       a la hora programada
```

- `1430` es la hora y `A7F3` un identificador corto.
- No incluye el contenido real de la tarea.
- Se guarda el ID del evento para actualizarlo o borrarlo, sin duplicados.
- Al completar o eliminar la tarea, se elimina el evento.
- En elementos repetitivos, se crea un evento solo para la próxima ocurrencia.

### 5.3 Decisión técnica
| Opción | Ventajas | Desventajas |
|---|---|---|
| **A. Calendario del dispositivo (`expo-calendar`)** ✅ | Sin inicio de sesión OAuth ni claves; funciona sin internet | Requiere cuenta de Google con sincronización activa; "creado" no confirma que ya subió a la nube |
| B. API de Google Calendar | Confirma la subida; control total | Requiere proyecto en Google Cloud, OAuth, tokens y reintentos propios |

Se implementa la **opción A**. La B queda como mejora si A no resulta suficiente.

### 5.4 Permisos de Android
- Notificaciones (Android 13+).
- Alarmas exactas (`SCHEDULE_EXACT_ALARM` o `USE_EXACT_ALARM`; desde Android 14 la primera viene denegada en instalaciones nuevas).
- Lectura y escritura de calendario.
- Acceso a datos de uso (`PACKAGE_USAGE_STATS`, se activa en Ajustes del sistema).
- Guía para excluir la app del ahorro de batería.

Cada permiso se pide cuando se necesita, con explicación. Si se niega, la app sigue funcionando sin esa función.

## 6. Base de datos

| Tabla | Campos principales |
|---|---|
| `categories` | id, nombre, color, tipo |
| `items` | id, tipo (tarea/evento), título, descripción, inicio, fin, duración estimada, prioridad, estado, categoría, aviso previo, respaldo, id de notificación |
| `time_entries` | id, item_id, inicio, fin, segundos, origen (cronómetro/manual) |
| `money_templates` | id, concepto, monto, día de pago, activo |
| `money_entries` | id, tipo (ingreso/fijo/variable), concepto, monto en centavos, fecha, estado, categoría, item_id, plantilla_id |
| `sync_queue` | id, item_id, operación (crear/actualizar/borrar), estado, intentos, último error |
| `calendar_links` | item_id, event_id, código, sincronizado en |
| `app_usage_daily` | fecha, paquete, nombre, segundos, es distractora |
| `settings` | clave, valor |

Reglas: montos como enteros, fechas en UTC y migraciones versionadas.

## 7. Seguridad

- Base de datos completa cifrada con **SQLCipher**.
- Clave aleatoria de 256 bits creada en el primer inicio y guardada en `SecureStore` (protegido por Android Keystore).
- Verificar al arrancar que el cifrado está activo (`PRAGMA cipher_version`), porque sin SQLCipher la clave se ignora sin dar error.
- Bloqueo opcional con huella o PIN.
- Sin datos sensibles en registros, notificaciones en pantalla bloqueada ni Google Calendar.
- Desactivar la copia automática de Android (`allowBackup: false`).
- **Copia de seguridad:** exportación cifrada con contraseña e importación. Sin ella, desinstalar la app o cambiar de teléfono borra todo.

## 8. Fases

La estimación supone una persona a medio tiempo.

### Fase 0: Preparación y pruebas de riesgo (1 semana)
- [ ] Crear proyecto Expo con TypeScript y development build en un teléfono real.
- [ ] Probar SQLCipher.
- [ ] Probar una notificación con la app cerrada y tras reiniciar el teléfono.
- [ ] Probar la creación de un evento y su sincronización con Google, con y sin internet.
- [ ] Probar la lectura de datos de uso y confirmar las limitaciones de Bienestar digital.

**Listo cuando:** las cuatro pruebas funcionan o tienen una alternativa decidida.

### Fase 1: Base (1–2 semanas)
- [ ] Estructura de carpetas, navegación y tema claro/oscuro.
- [ ] Base de datos cifrada, esquema y migraciones.
- [ ] Capa de repositorios y pruebas.

**Listo cuando:** los datos persisten y el archivo no se puede leer sin la clave.

### Fase 2: Calendario y Hoy (2–3 semanas)
- [ ] CRUD de tareas y eventos.
- [ ] Vistas de calendario.
- [ ] Todo list del día, estados y reprogramación.
- [ ] Cronómetro y registro de tiempo.

**Listo cuando:** se puede planificar y cerrar un día completo sin internet.

### Fase 3: Notificaciones (1–2 semanas)
- [ ] Programar, actualizar y cancelar avisos.
- [ ] Acciones en la notificación (abrir, completar, posponer).
- [ ] Permisos, alarmas exactas y guía de batería.

**Listo cuando:** los avisos llegan con la app cerrada y tras reiniciar.

### Fase 4: Google Calendar (1–2 semanas)
- [ ] Selección del calendario.
- [ ] Cola temporal, reintentos y detección de conexión.
- [ ] Formato con código, enlace a la app y control de duplicados.

**Listo cuando:** una tarea creada sin internet aparece una sola vez en Google Calendar al reconectar.

### Fase 5: Dinero (1–2 semanas)
- [ ] Tres listas, totales y balance.
- [ ] Gastos fijos recurrentes y recordatorios.
- [ ] Vínculo entre ingresos y tareas.

**Listo cuando:** los totales mensuales cuadran con una prueba manual.

### Fase 6: Control (1–2 semanas)
- [ ] Indicadores, filtros y gráficas.

**Listo cuando:** cada indicador coincide con los datos registrados.

### Fase 7: Tiempo de uso (1–2 semanas)
- [ ] Módulo Kotlin con `UsageStatsManager`.
- [ ] Marcado de apps distractoras.
- [ ] Cruce con las tareas del día según los horarios del cronómetro.
- [ ] Guardar el histórico diario.

**Listo cuando:** el panel muestra el uso diario y cuánto ocurrió durante cada tarea.

### Fase 8: Cierre y entrega (1–2 semanas)
- [ ] Bloqueo biométrico y copia de seguridad cifrada.
- [ ] Pruebas en varios teléfonos y versiones de Android.
- [ ] Icono, pantalla de inicio y APK con EAS Build.

**Total estimado:** 10 a 18 semanas.

## 9. Versiones

| Versión | Fases | Contenido |
|---|---|---|
| v0.1 (mínimo usable) | 0–3 | Calendario, Hoy, cifrado y notificaciones |
| v0.2 | 4–5 | Google Calendar y dinero |
| v1.0 | 6–8 | Control, tiempo de uso y entrega |

## 10. Riesgos

| Riesgo | Mitigación |
|---|---|
| El fabricante cierra la app (ahorro de batería) | Guía de configuración y respaldo en Google Calendar |
| Permiso de alarmas exactas denegado o revocado | Comprobarlo al abrir y activar el respaldo |
| Alertas dobles (app y Google) | Aviso informativo y opción de elegir cuándo respaldar |
| Pérdida de datos | Copia de seguridad cifrada |
| Restricciones de Google Play sobre permisos sensibles | Empezar con APK de instalación directa; revisar políticas antes de publicar |
| Cambios entre versiones de Expo | Fijar versiones y revisar la documentación al actualizar |

## 11. Fuera del alcance inicial
iOS, sincronización entre dispositivos, conexión con bancos, bloqueo de aplicaciones e integración con Family Link.

## 12. Referencias
- [Expo SDK 58](https://expo.dev/changelog/sdk-58)
- [expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/)
- [expo-calendar](https://docs.expo.dev/versions/latest/sdk/calendar/)
- [expo-notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/)
- [Alarmas exactas en Android 14](https://developer.android.com/about/versions/14/changes/schedule-exact-alarms?hl=es)
- [UsageStatsManager](https://developer.android.com/reference/android/app/usage/UsageStatsManager)

## 13. Estado de la implementación (28-11-2026)

Código escrito para las fases 1 a 8. Compila (APK de depuración, arm64) y pasa TypeScript, expo-doctor y las pruebas unitarias. **Todavía no se ha probado en un teléfono real**, así que las pruebas de la fase 0 siguen pendientes.

| Fase | Estado |
|---|---|
| 0 Pruebas de riesgo | ⏳ Pendiente en dispositivo (cifrado, avisos con la app cerrada, calendario sin internet, datos de uso) |
| 1 Base | ✅ SQLCipher + clave en SecureStore, migraciones versionadas, repositorios |
| 2 Calendario y Hoy | ✅ Mes/semana/día, CRUD, estados, reprogramar, cronómetro, tiempo manual, repetición |
| 3 Notificaciones | ✅ Avisos programados, acciones Completar/Posponer, alarmas exactas, modo alarma precisa, revisión del día |
| 4 Google Calendar | ✅ Lista temporal, envío solo con internet, código `GT-HHMM-XXXX`, enlace `gestortiempo://tarea/<id>`, sin duplicados |
| 5 Dinero | ✅ Generación, fijos (plantillas mensuales con recordatorio), variables, balance, vínculo con tareas |
| 6 Control | ✅ Indicadores con filtros de día/semana/mes, barras por categoría, ingreso por hora |
| 7 Tiempo de uso | ✅ Módulo Kotlin `modules/usage-stats`, apps distractoras, cruce con el cronómetro, histórico diario |
| 8 Cierre | 🟡 Bloqueo biométrico y copia cifrada hechos; faltan icono propio, pruebas en varios teléfonos y APK de release |

**Cambios respecto a la sección 3:**
- Sin Drizzle: SQL directo con migraciones propias (`src/db/migrations.ts`). Una dependencia menos y control total del cifrado.
- Sin gráficas externas: barras propias (`BarList`).
- Sin Zustand: un bus de cambios (`src/lib/events.ts`) y el hook `useQuery`.
- Sin web: la app es solo Android (`platforms` en `app.json`).

**Requisito de compilación en Windows:** el proyecto debe estar en una ruta corta (p. ej. `C:\dev\gestor-tiempo`). Algunos archivos de C++ de reanimated y gesture-handler superan el límite de 260 caracteres. El plugin `plugins/withShortCmakePath.js` acorta las carpetas temporales, pero no basta si la ruta del proyecto es larga.
