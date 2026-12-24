# Sync OpLog Agent (Nuevo Sistema)

## Descripción

Implementation del sistema de sincronización basado en un Operation Log en JSON con
merge propio (`oplog-doc.ts`). Reemplaza el sistema anterior de snapshots + last-write-wins.

## Formato v2 (sin Automerge)

Hasta v1 el doc era un `Doc<OplogDocument>` de Automerge. Cada string era un Text CRDT:
con ~12 700 ops el proceso main quedaba en **~1,3 GB** de memoria WASM que no se libera
(medición en `docs/experimentos/medicion-ram.md`, rama `exp/medicion-ram`). El sync no
usaba nada propio de un CRDT, así que v2 es JSON plano:

- `oplog-doc.ts` (puro, testeado en `oplog-doc.test.ts`): `serialize/deserializeOplogDoc`
  (JSON gzip; detecta v1 por los bytes mágicos), `mergeOplogDocs` y `oplogContentHash`.
- **Merge:** unión de ops por `id` (locales en su posición, nuevos remotos al final, para
  que `replayState.lastAppliedIndex` siga siendo válido), campos de blobs rellenados (vacío
  nunca pisa; si ambos difieren gana el remoto) y unión de `tombstones`.
- **Tombstones:** `prune-deleted-media` registra el id de cada op podado. Sin ellos la
  unión con otro dispositivo los resucitaría (Automerge lo hacía propagando el `splice`).
- **Cambios sin subir:** `lastPushedHeads` guarda ahora `[oplogContentHash(doc)]`. Las heads
  de Automerge antiguas no coinciden, así que el primer arranque tras migrar sube el v2.
- **Archivos:** local `sync/oplog-v2.json.gz`, Drive `ecclesia-oplog-v2.json.gz`.

### Migración v1 → v2 (1:1, sin perder historia)

- **Decodificar v1 nunca ocurre en el proceso main.** El binario de Automerge se lee en
  un `utilityProcess` de vida corta (`apps/desktop/electron/main/oplogV1Decoder/`,
  entrada `oplogV1Decoder.js` del build de main) que devuelve el doc en JSON y termina;
  así su memoria WASM (~1 GB con el oplog real) se libera entera. La API lo recibe con
  `setLegacyOplogDecoder()` (registrado antes de `initializeHttpServer`); sin registro
  (tests, Node plano) decodifica en el propio proceso. Medido migrando el oplog real:
  footprint del main con pico de 289 MB, sin rastro de Automerge en su mapa de memoria.
- Local: si solo existe `oplog.bin`, `init()` lo convierte con los mismos ops en el mismo
  orden y lo aparta como `sync/oplog.v1.bak.bin`. **El v1 nunca se borra** (tampoco en
  `deleteOplogBinary`). Verificado con un oplog real: 12 761 ops idénticos y en orden.
- Drive: `ecclesia-oplog.bin` (v1) **solo se lee, nunca se escribe ni se borra**. El
  primer push crea `ecclesia-oplog-v2.json.gz`.
  - `downloadOplogOrLegacy()` (equipo nuevo, comprobación antes de subir un bootstrap):
    usa el v2 y, si no existe, el v1. Ignorar el v1 ahí haría que un equipo nuevo se
    inventara una historia propia.
  - **Transición:** cada `pull()` hace `pullV2()` y luego `pullLegacy()`. Este compara la
    generación del v1 con `OplogConfig.lastLegacyGeneration`; si un equipo sin actualizar
    escribió en él, lo descarga, lo decodifica en el proceso hijo, lo une al doc local,
    aplica los ops nuevos (`applyPulledEvents`, compartido con el pull normal) y marca
    `hasUnpushedChanges` para que el siguiente push los lleve al v2. Así no se pierde nada
    de lo que hagan los equipos viejos. Lo que hacen los nuevos no llega a los viejos
    hasta que se actualizan (al hacerlo, su oplog local se migra y se une sin duplicados).
  - Cuando todos estén actualizados el v1 deja de cambiar y `pullLegacy` solo hace la
    consulta de metadatos.
- Dos equipos migrando a la vez pueden crear dos v2: las búsquedas usan
  `orderBy: 'createdTime'`, así todos convergen en el más antiguo.

### Prueba diferencial contra Automerge

`oplog-doc.differential.test.ts` ejecuta historias aleatorias con semilla (2–3 equipos,
altas, rellenos de campos de blobs, podas, pull/push contra un Drive compartido) en
Automerge y en el merge propio a la vez. Exige los mismos ops nuevos en cada pull y el
mismo estado final en cada equipo y en Drive. Con rellenos conflictivos (mismo campo,
valores distintos y concurrentes) solo exige que cada sistema converja consigo mismo: el
ganador puede diferir y en la app no ocurre. 400 historias por defecto (~30 s);
`OPLOG_DIFF_RUNS` / `OPLOG_DIFF_FROM` para más o para reproducir un seed. Verificado con
3 000 historias sin diferencias.

## Archivos

| Archivo | Propósito |
|---------|-----------|
| `oplog-types.ts` | Tipos compartidos (OplogEvent, EntityType, BlobOperation, etc.) |
| `oplog-shared.ts` | Utilities compartidas: path helpers (`getSyncDir`, `getTokenFilePath`, etc.), JSON I/O (`readJsonSafe`, `writeJson`), tipos (`PersistedSyncConfig`, `SyncStatus`, `GoogleDriveSyncConfig`) |
| `oplog-drive-client.service.ts` | DriveClientService: cliente Google Drive con OAuth, singleton `driveClientService` |
| `oplog.config.ts` | Constantes de nombres de archivo en Drive |
| `oplog-state.service.ts` | Persistencia local del OpLog binario + replay state |
| `oplog-drive.service.ts` | Operaciones Drive con ifGenerationMatch (optimistic lock) |
| `oplog-utils.ts` | Utilidades: DMMF field filtering, computeSchemaHash |
| `oplog-replay.service.ts` | Replay Engine: aplica eventos a Prisma + filesystem; también genera blob deletes para media thumbnails/fallback cuando el último registro asociado se elimina |
| `oplog-blob.service.ts` | Blob sync: download/upload/delete/move + GC. Validates local blob existence by filesystem path and prunes stale manifest entries when files are missing. |
| `oplog-compaction.service.ts` | Compactación: squash de eventos a snapshot |
| `oplog-migration.service.ts` | Bootstrap: migración desde DB actual al OpLog |
| `oplog-purge.service.ts` | Poda de registros soft-deleted: `isPurgeDue()`, `purgeSoftDeleted()` con elegibilidad (age + push/pull timestamps), procesamiento por lotes de 50 |
| `oplog.service.ts` | Orquestación: pull/push/syncCycle con Automerge merge + purge automático (4ª fase cada 24h) |
| `oplog.controller.ts` | Endpoints Express: sync (pull/push/syncCycle/purge) + OAuth (configure/connect/disconnect/getSyncStatus/getAuthUrl/exchangeOAuthCode) + oplog (getStatus/bootstrap/getEvents/getPending/getPendingOps/compaction/migration/clear/reset/deleteOplogFile) |
| `oplog-logger.ts` | Logger dedicado que escribe a archivo + stderr (no eliminado por terser) |

## Persistencia diferida del oplog (latencia de guardado)

`appendEvent()` se ejecuta en el middleware de Prisma (`middleware/oplog.ts`) en **cada escritura**.
La mutación del doc Automerge en memoria (`change()`) es inmediata y ordenada, pero la serialización
completa a disco (`save()` + `writeOplogBinary()`) es O(total_eventos) y crecía sin límite, bloqueando
la respuesta de cada guardado ("micro-sincronizaciones").

**Diseño actual:** `appendEvent()` ya **no** hace `await persistLocal()`. En su lugar llama a
`schedulePersist()`, que coalesce la escritura a disco con un debounce de `PERSIST_DEBOUNCE_MS` (1500ms)
vía `drainPersist()` (un único flush en vuelo que re-verifica `persistDirty`). Esto es seguro porque
`push()`/`syncCycle()` serializan desde el doc **en memoria** (`save(this.localDoc)`), no desde el
archivo `oplog.bin` — el binario en disco solo sirve para recuperación tras reinicio.

- `flushPersist()`: fuerza la escritura inmediata de lo pendiente. Se invoca en el `before-quit` de
  Electron (`apps/desktop/electron/main/index.ts`) para garantizar durabilidad de los últimos eventos.
- `persistLocal()` sigue usándose de forma **síncrona** fuera de la ruta caliente (`init`, `pull`,
  `backfillChecksums`, `syncBlobs`), donde sí se requiere durabilidad inmediata tras merge/bootstrap.

## Coste de cada ciclo y bloqueo del proceso main

Todo esto corre en el **proceso main de Electron**, que además atiende el IPC, el servidor Express del 7777 y Socket.IO. El renderer recibe sus datos por ahí, así que **cualquier trabajo síncrono de CPU en el ciclo de sync congela la interfaz**.

Con v2, sobre el oplog real de 12 761 ops: parseo 45 ms, merge 9 ms, hash 17 ms, serializar 83 ms; footprint del proceso main ~190 MB (antes ~1,3 GB y ~2,9 s de `load()`). El texto histórico de abajo describe la etapa Automerge.

Medido sobre un oplog de 7365 eventos / 1,9 MB, el ciclo de arranque bloqueaba ~5,3 s. Correcciones aplicadas:

- **No traer el oplog remoto si no ha cambiado.** `downloadOplog(skipIfGeneration?)` compara la generación —que ya resolvía con una llamada de metadatos previa al cuerpo— y devuelve `data: null` si coincide. `pull()` le pasa `lastRemoteGeneration` y sale sin descargar, sin `load()` y sin `merge()`. Ahorra 1,9 MB de descarga y 2,18 s de CPU por ciclo.
- **No dar por pendiente todo el oplog en cada arranque.** Antes `init()` hacía `pendingEvents = [...ops]`, así que `push()` siempre creía tener trabajo: `save()` del doc entero y resubida completa. Ahora se guardan las heads del doc en cada push correcto (`OplogConfig.lastPushedHeads`) y al inicializar se comparan con `headsMatch()` (`oplog-heads.ts`, sin dependencias para poder testearlo). Sin heads guardadas se asume pendiente: es el lado seguro.
- `syncCycle()` no asignaba `result.pushed` — repetía las asignaciones de blobs de la fase anterior. El resumen mentía con `0 pushed`.

**Resuelto con v2:** el `load()` de Automerge en `init()` (~2,90 s) ya no existe salvo en el arranque que migra un v1.

**La compactación no es un atajo para esto.** `oplog-compaction.service.ts` existe pero **no lo importa nadie**, y no se puede cablear sin más: `buildSnapshot()` construye un documento nuevo con `from()`, sin historia común con el de los demás dispositivos. Dos docs Automerge sin ancestro compartido se fusionan por unión, no se reemplazan, así que adoptar un snapshot de forma unilateral duplicaría datos en el resto de equipos. Requiere un protocolo de adopción coordinada antes de poder activarse.

## Logging en producción

El logger `oplog-logger.ts` escribe a:
1. Archivo: `%TEMP%/ecclesia-oplog-sync.log` (Windows) o `/tmp/ecclesia-oplog-sync.log` (macOS/Linux),
   **en batch**: las líneas se acumulan en memoria y se vuelcan con `fs.promises.appendFile` cada
   segundo o cada 200 líneas (`flushOplogLogSync()` + `process.on('exit')` cierran el buffer). Nunca
   usar `appendFileSync` aquí: se llama desde bucles y desde cada escritura de Prisma.
2. `process.stderr`, **solo para `warn`/`error`** (visible en logs de Electron).

Esto asegura que los logs **no sean eliminados por terser** (que usa `drop_console: true` y `pure_funcs: ['console.log', 'console.info']`).

Funciones disponibles:
- `oplogLogInfo(message, data?)` — info informativo
- `oplogLogWarn(message, data?)` — advertencia
- `oplogLogError(message, data?)` — error con stack trace

Todos los archivos del módulo oplog usan este logger además de `electron-log` para máxima visibilidad en producción.

## Archivos externos relacionados

| Archivo | Propósito |
|---------|-----------|
| `apps/api/src/middleware/oplog.ts` | Prisma middleware que intercepta mutaciones y llama `appendEvent()` |
| `apps/api/src/services/oplog-scheduler.service.ts` | Scheduler: ciclo startup, periodic 5min, event-driven en cambios |
| `apps/api/src/services/oplog-schedule-policy.ts` | `evaluateCycle()` + constantes de frecuencia/diferido (módulo puro) |
| `apps/api/src/services/live-activity.service.ts` | Estado de "en vivo" derivado del relay de Socket.IO, para no sincronizar mientras se proyecta |

## Flujo de sync

1. **Prisma middleware** intercepta cada `create`/`update`/`upsert`/`delete` → llama `oplogService.appendEvent()`
2. `oplog.replay.service.ts` envuelve sus escrituras en `runWithoutOplogTracking()` para evitar duplicar eventos
3. `appendEvent()` → registra evento en Automerge CRDT, persiste localmente, dispara `onAppendEventCallback`
4. **Scheduler** recibe callback → espera 60s de debounce → consulta `evaluateCycle()` → ejecuta `syncCycle()`
5. Adicionalmente, **timer cada 5 min** ejecuta `syncCycle()` (pull + push + blob sync + GC), sujeto a
   la misma política (intervalo mínimo de 2 min y diferido mientras se proyecta)
6. En startup, ejecuta ciclo completo inmediato

## Campos nuevos y equipos atrasados

El replay descarta los campos que la versión instalada no conoce (`filterFields`) y da el op
por aplicado. Al actualizar, `init()` llama a `recoverNewFields()`: compara los campos actuales
con `OplogConfig.knownFields` y recupera los nuevos del oplog local, sin importar cuántas
versiones se saltó el equipo.

- Usa el **último op que traía cada campo**, no el último op del registro: un equipo atrasado
  pudo editarlo después sin conocer el campo.
- Entidad nueva completa: se reaplican todos sus ops.
- Sin `knownFields` (primera vez), un campo cuenta como nuevo si algún op antiguo no lo trae.
- No genera ops ni toca `updatedAt`. Si hay errores no guarda `knownFields` y reintenta en el
  siguiente arranque.

## Gotcha: settings (`Setting`) no pasan por el middleware

El middleware (`registerOplogMiddleware`) es una extensión `query.$allModels`, así que **solo
intercepta operaciones de modelo** (`prisma.model.acción`), NO `$executeRaw`/`$queryRaw`.
`SettingsService.updateSetting` escribe con `$executeRaw` (porque `Setting.key` es un enum
`SettingOptions` incompleto y el write raw evita su validación), por lo que los settings **no se
sincronizaban**. Solución:
- `updateSetting` registra el evento manualmente: `oplogService.appendEvent({ entityType: 'setting', entityId: <id>, op: 'upsert', data: { id, key, value } })`.
- En el replay (`oplog-replay.service.ts`), `setting` se aplica **por `key`** con SQL raw
  (`INSERT ... ON CONFLICT(key)`), no por `id`: la identidad real es la key, y el `id` es
  autoincremental local (colisionaría entre dispositivos). Además evita la validación del enum.

## Scheduler

`oplog-scheduler.service.ts`:
- `startOplogScheduler()`: inicia ciclo startup, timer 5min, escucha `onAppendEventCallback`
- Lee config desde `oplogStateService` o desde sync legacy
- Notifica progreso via Socket.IO `syncProgress` (throttled, ver abajo)
- Ignora ciclos si ya hay uno en curso (`isSyncing` flag)
- Consulta `oplog-schedule-policy.ts` (`evaluateCycle`) antes de cada ciclo

`oplog-schedule-policy.ts` (modulo puro, testeable sin Prisma ni Automerge):
- `MIN_SYNC_INTERVAL_MS` (2 min): suelo entre ciclos automaticos
- `PENDING_SYNC_DEBOUNCE_MS` (60 s): ventana para coalescer el disparo por escrituras
- `LIVE_RETRY_MS` / `MAX_LIVE_DEFER_MS`: reintento y tope del diferido por estar en vivo
- `startup` y `manual` no se posponen nunca

## Rendimiento: por que el sync no debe pesar (equipos lentos / en vivo)

El sync corre **dentro del proceso principal de Electron**, asi que todo lo que bloquee su
event loop se ve como tirones en la UI y en la proyeccion. Reglas que hay que mantener:

- **No `readFile` de archivos de medios.** `computeChecksum()` hashea por streaming
  (`createReadStream` + `pipeline` a `createHash`) y cachea por `path:size:mtime`. Antes
  cargaba el archivo entero en memoria y lo hasheaba de una sola pasada: con un video de
  cientos de MB eran segundos de CPU bloqueada por archivo y por ciclo.
- **Uploads/downloads de blobs en streaming.** `uploadBlob` usa `createReadStream` y
  `downloadBlob` usa `responseType: 'stream'` a un `.part` que luego se mueve. Con
  `arraybuffer` el archivo pasaba dos veces por memoria.
- **El logger no escribe en caliente.** `oplog-logger.ts` acumula en memoria y vuelca con
  `fs.promises.appendFile` cada segundo (o cada 200 lineas), con `JSON.stringify` compacto
  y truncado, y solo manda a `stderr` warn/error. Antes cada llamada hacia un
  `appendFileSync` (open+write+close) y hay ~237 puntos de log, algunos en bucles por
  evento/por blob y uno por cada escritura de Prisma.
- **El manifest de blobs se escribe una vez por ciclo.** `addToManifest`/`removeFromManifest`
  marcan `manifestDirty` y `saveManifest()` (al final de `processBlobOps`) hace la unica
  escritura; los lookups van por `manifestIndex` (Map por checksum). Antes cada alta/baja
  reescribia el JSON completo con `spaces: 2` → O(n²) en disco.
- **Mantenimiento espaciado.** `garbageCollectBlobs()` (lista todo el folder de Drive) y la
  limpieza de thumbnails huerfanos (readdir + stat por archivo) corren como maximo cada
  `BLOB_GC_INTERVAL_MS` (30 min). La migracion del manifest legacy corre una vez por
  arranque.
- **Regeneracion de thumbnails con tope.** `MAX_REGEN_PER_CYCLE` (5) reparte el backlog
  entre ciclos: sharp/ffmpeg son lo mas caro del ciclo.
- **Invalidacion de queries acotada.** Al final de `syncBlobs()` solo se invalida si hubo
  descargas/GC/regeneracion, y solo las keys de blobs (`BLOB_INVALIDATE_KEYS`). Antes se
  invalidaban las keys de **todas** las entidades en cada ciclo, provocando un refetch
  general en el renderer aunque no hubiera cambiado nada.
- **Progreso throttled.** `notifyProgress` en el scheduler limita a ~3 emisiones/segundo
  (dejando pasar inicio, fin y errores): `processBlobOps` reporta por cada blob y cada
  emit es un broadcast que re-renderiza a todos los clientes.
- **Solo se descargan blobs vigentes.** `syncBlobs()` calcula el último evento por entidad y solo pide descargar un blob si la entidad no está borrada (`delete` o `deletedAt`) y ese checksum sigue siendo el actual (main/thumbnail/fallback). Sin compactación el oplog guarda el historial completo, y antes cada ciclo pedía decenas de blobs de medios borrados o miniaturas reemplazadas que ya no existen en Drive. Los que se piden y no están en Drive se avisan una vez por sesión (`reportedMissingRemote`), no en cada ciclo.
- **`uploaded` cuenta solo subidas reales.** Los blobs que ya están en Drive van a `ya en Drive` en el resumen de `processBlobOps`; antes inflaban `blobsUploaded` (cientos por ciclo sin subir nada).
- **No sincronizar mientras se proyecta.** `services/live-activity.service.ts` deduce el
  estado de vivo de los eventos que ya se reenvian por Socket.IO (`liveStateUpdate`,
  comandos `live*`, `obsTextUpdate`; el hook esta en el relay de `apps/api/src/index.ts`).
  `isLiveBusy()` es true mientras haya item en vivo / pantalla encendida o hubo actividad
  hace menos de `LIVE_GRACE_MS` (60 s). El scheduler posterga los ciclos automaticos
  mientras eso sea true, con tope de `MAX_LIVE_DEFER_MS` (30 min) para no dejar de
  sincronizar en un culto largo.

## Bug: `i is not defined` en backfillChecksums()

La función `tryFillChecksum()` usaba `updates.get(i)` donde `i` era capturada por closure desde el
`for (let i = 0; ...)` loop. Terser (minificador) rompía la closure causando `ReferenceError: i is not defined`.

**Fix:** Se agregó `opIndex` como primer parámetro de `tryFillChecksum()` en lugar de confiar en la closure,
y se eliminó la función helper `resolvePath()` (inline `dataPath || blobPath`).

## Fallback backfill checksums (syncBlobs)

El fallback loop en `syncBlobs()` computa checksums para thumbnails/fallbacks/main files que no tienen
`thumbnailChecksum` en el evento. Originalmente subía los blobs a Drive pero **NUNCA persistía el checksum
de vuelta en el evento de Automerge**, causando que PC2 recibiera eventos sin `thumbnailChecksum` y no
generara download blob ops para thumbnails.

**Fix (oplog.service.ts):**
1. `enqueueFallback()` ahora acepta `idx` del evento y acumula los checksums computados en un Map
   `fallbackUpdates` keyeado por índice del evento.
2. Después del loop, se aplica `change(this.localDoc, 'fallback-backfill', ...)` que escribe los
   checksums en los eventos del doc de Automerge, seguido de `persistLocal()`.
3. `backfillChecksums()` ahora corre al final de `init()` para cubrir los paths de Drive download
   y bootstrap (antes solo corría en el path de "loaded from local file").
4. Tanto `thumbnailChecksum` como `thumbnailBlobPath` se persisten juntos (y análogamente para
   `checksum`/`blobPath` y `fallbackChecksum`/`fallbackBlobPath`).

Esto asegura que el próximo `push()` incluya los checksums en los eventos, y PC2 pueda generar
download blob ops para thumbnails via `applyEvents()`.

### Diagnóstico fallback (session actual)

Se agregaron contadores detallados en `syncBlobs()` dentro del fallback:
- `fbChecksumCount`: ops main file sin checksum
- `fbThumbnailChecksumCount`: media ops sin thumbnailChecksum pero con `data.thumbnail`
- `fbFallbackChecksumCount`: media ops sin fallbackChecksum pero con `data.fallback`
- `fbCacheHitCount`: hits en `checksumCache` que generaron upload
- `fbFileFoundCount`: archivos encontrados en disco que generaron checksum
- `fbFileMissingCount`: archivos NO encontrados en disco
- `fbAlreadySeenCount`: checksum ya visto (no se añade a `fallbackUpdates` / `toUpload`)

La línea de diagnóstico: `[Blob-DIAG] Fallback: ...` aparece en el log justo antes de la decisión
de persistir `fallbackUpdates`.

## Thumbnail regeneration (syncBlobs)

Cuando un evento media upsert no tiene `thumbnailChecksum`, ni `data.thumbnail`, ni `thumbnailBlobPath`
pero el source file (via `data.filePath` / `blobPath`) existe en disco, `syncBlobs()` regenera el
thumbnail usando `generateImageThumbnail()` / `generateVideoThumbnail()` desde `mediaThumbnails.ts`.

**Flujo:**
1. Corre **cada ciclo** (no solo el fallback inicial) porque source files pueden llegar en ciclos posteriores
2. Usa `buildThumbnailFileName()` con `randomBytes(8).toString('hex')` para evitar colisiones de nombre
3. Calcula checksum del thumbnail generado, lo agrega a `toUpload` y persiste `thumbnailChecksum` +
   `thumbnailBlobPath` + `data.thumbnail` en el evento via `change()`
4. Determina imagen vs video por extensión del `filePath` (misma lógica que `SUPPORTED_IMAGE_FORMATS`)

**Logging:** `[Blob] Regenerated N thumbnails from source files`

## Pruning de eventos soft-deleted (syncBlobs)

Después de GC, se podan eventos del OpLog para media soft-deleted sin blob data asociado.

**Criterio de poda:**
- `op.op === 'upsert'` AND `op.entityType === 'media'`
- `data.deletedAt` es truthy (registro soft-deleted)
- Ningún campo blob tiene valor: `checksum`, `blobPath`, `thumbnailChecksum`, `thumbnailBlobPath`,
  `fallbackChecksum`, `fallbackBlobPath`

Se recopilan todos los `entityId` que cumplen el criterio y se eliminan **todos** los eventos de esas
entidades (porque si el registro fue soft-deleted sin blob data, ningún evento de ese entity es útil).
Los blobs de eventos pruned que sí tenían checksum quedan en `activeChecksums` de este ciclo (recopilados
antes del pruning) y serán GC'd en el próximo ciclo.

**Logging:** `[Blob] Pruned N events for M soft-deleted media records`

## Diagnóstico inicial de thumbnails faltantes (histórico)

En el primer arranque del OpLog en PC1 (Julio 2026):
- 125 thumbnails existen en disco (cache checksums encontrados por fallback)
- 139 soft-deleted + 40 registros activos no tienen thumbnail en disco
- `fbFileMissing=601` total (incluye thumbnails, fallbacks, y main files)
- `backfillChecksums()` encontró 42 thumbnails en init() que sí existían en disco → checksums subidos
  a Drive → PC2 los descargó en el próximo ciclo de 5min

Causa raíz: el sync legacy copiaba solo registros DB, no archivos de medios. PC1 nunca tuvo los
archivos de thumbnail para ~179 registros porque vinieron del snapshot sincronizado sin files.

## Caso "Ratón" — referencia futura

> **Alias:** `raton` — porque un ratón se come los archivos silenciosamente, deja las referencias rotas y
> la sync se pierde sin que se sepa bien qué pasó ni dónde quedaron las cosas.

### Síntomas
- En `[Blob-DIAG] Fallback: ...` se ve `File missing` alto (cientos) vs `File found` bajo
- Thumbnails que no aparecen en PC2 aunque PC1 los tenga en DB
- `toDownload` crece pero los downloads nunca completan (el checksum no existe en Drive)
- Con el tiempo, la sync empieza a "perderse": entradas fantasma, referencias a archivos que no están
- Al abrir la biblioteca de medios, faltan thumbnails o aparecen placeholders

### Causa raíz documentada (Julio 2026)

El **sync legacy** (sistema anterior basado en snapshots JSON + last-write-wins) copiaba solo registros
de base de datos entre PCs — **no copiaba los archivos de medios** (thumbnails, fallbacks, ni siquiera
los main files si no estaban cacheados). Cuando un PC se formateaba o se unía uno nuevo al sync:

1. El snapshot traía los registros DB completos (`Media`, `Song`, etc.) con paths de archivos
2. Pero los archivos físicos (`media/thumbnails/*.jpg`, `media/files/*.mp4`, etc.) nunca se transferían
3. El nuevo PC quedaba con DB llena de referencias a archivos que **nunca existieron en disco**
4. El OpLog (nuevo sistema) heredó esos eventos con `data.thumbnail` / `data.filePath` poblados desde DB,
   pero sin archivos reales — y sin `thumbnailChecksum` porque nunca se computó
5. El ciclo se auto-alimenta: PC1 reporta eventos sin checksum → PC2 los descarga → replica el mismo
   estado huérfano → los checksums nunca aparecen en Drive → nadie puede descargar nada

### Lo que el Ratón se come

| ¿Qué falta? | ¿Por qué? | ¿Cuántos? |
|---|---|---|
| Thumbnails de registros activos | Vinieron del snapshot legacy sin archivos | ~40 |
| Thumbnails de registros soft-deleted | Idem + el registro ya no existe | ~139 |
| Fallbacks de registros activos | Idem | variable |
| Main files (raro) | Si el PC original los borró | variable |

### Mitigaciones implementadas

1. **Fallback backfill checksums** (`syncBlobs`, primer ciclo): computa checksums de archivos que SÍ
   existen en disco y los persiste en el evento via `change()`. Esto permite que PC2 los descargue.
2. **Thumbnail regeneration** (`syncBlobs`, cada ciclo): cuando el source file (`data.filePath`) existe
   en disco pero el thumbnail no, regenera el thumbnail desde el archivo fuente y sube el checksum a Drive.
3. **Pruning de eventos soft-deleted** (`syncBlobs`, cada ciclo): remueve eventos de media soft-deleted
   sin blob data para que no sigan contaminando el OpLog ni generando referencias rotas.

### Cómo diagnosticar "Ratón" en producción

Buscar en los logs de sync:

```
[Blob-DIAG] Fallback: ... File missing: <alto>
[Blob-DIAG] Media upsert ops: <total>, with thumbnailChecksum: <bajo>, with path but no checksum: <alto>
[Blob] To upload: <bajo>, To download: <alto>
[Blob] Regenerated N thumbnails from source files
[Blob] Pruned N events for M soft-deleted media records
```

Si `File missing` es consistentemente alto (cientos) y `toDownload` no se reduce entre ciclos,
es que los checksums de esos archivos **nunca existieron en Drive** — el Ratón ya pasó.

En ese escenario:
- Si el source file existe en disco → la regeneración debería resolverlo en 1-2 ciclos
- Si ni el source file existe → esos registros son huérfanos irrecuperables (solo queda limpiarlos)

### Prevención

- No formatear un PC sin antes verificar que todos los blobs están subidos a Drive
- En el futuro: el OpLog con CRDT + blob checksums evita que esto se reproduzca porque los checksums
  se computan y persisten en el evento desde el momento de creación (no a posteriori)
- Si se agrega un PC nuevo, hacer un pull completo + esperar a que los blobs se descarguen antes de
  usar la biblioteca de medios

## Bug: Orphan cleanup no consideraba fallbacks

El orphan cleanup de thumbnails (`syncBlobs()`, sección "Limpiar thumbnails huérfanos")
solo verificaba `op.data.thumbnail` y `op.thumbnailBlobPath` — pero NO verificaba
`op.data.fallback` ni `op.fallbackBlobPath`. Como resultado, los fallbacks descargados
de Drive se eliminaban inmediatamente como huérfanos.

**Síntoma en logs:**
```
[Blob] Process result: 27 downloaded, 184 uploaded
[Blob] Eliminado thumbnail huérfano local: thumbnails/fallback-xxx.jpg
... (26 archivos)
[Blob] Eliminados 26 thumbnails huérfanos locales
```

Los 27 archivos descargados eran fallbacks. El thumbnail (`thumb-CARTA_A_LOS_ROMANOS...`)
no fue eliminado porque `op.data.thumbnail` SÍ se verificaba.

**Fix (oplog.service.ts):**
- Agregar `op.data?.fallback` y `op.fallbackBlobPath` al Set de thumbnails válidos
- La DB query ahora usa `OR: [{ thumbnail: { not: null } }, { fallback: { not: null } }]`
  y selecciona ambos campos
- En el próximo ciclo, estos fallbacks se descargarán de nuevo y ya no serán eliminados

## SyncCycle reentrancy guard

`oplogService.syncCycle()` tiene un flag `private syncing = false` que previene
ciclos concurrentes desde cualquier origen (scheduler, controller HTTP, o llamada directa).

Si un ciclo ya está en curso (`syncing === true`), la segunda llamada retorna
inmediatamente con resultado vacío. Esto protege contra:

- Scheduler + controller ejecutando a la vez
- Dos HTTP requests simultáneos a `POST /api/sync-oplog/syncCycle`
- Race en startup cuando el scheduler arranca mientras el controller inicia

El flag se libera en el `finally` del try/catch del ciclo.

## Sync de fuentes personalizadas (`Font`)

Las fuentes personalizadas se sincronizan como entidades blob-type, igual que los media:

- **Upload (PC1):** `appendEvent()` computa el checksum del archivo `.ttf/.otf` inmediatamente (bloque `entityType === 'font'`), lo sube a Drive en el próximo ciclo de blob sync.
- **Replay (PC2):** `applyEvents()` genera `blobOps` de download para `entityType === 'font'` (igual que para media), descargando el archivo desde Drive.
- **Delete:** al eliminar una fuente, se genera blob delete op si ningún otro registro comparte el mismo checksum.

**Fix aplicado (2026-08-16):** antes el replay engine solo generaba blobOps para `media`, ignorando `font`. Las fuentes se creaban en BD pero el archivo nunca se descargaba.

## Dependencias

- `@automerge/automerge` v3 — CRDT para merge de documentos
- `google-auth-library` + `googleapis` — Drive v3 API
- Prisma ORM — acceso a DB local
