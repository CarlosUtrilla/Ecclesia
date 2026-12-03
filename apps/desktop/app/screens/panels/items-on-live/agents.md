# Items-on-live Agent

## Reglas para controladores IPC y preload

Todo nuevo canal/controlador IPC que se exponga a renderer DEBE agregarse en `electron/preload/index.ts`, siguiendo la estructura y patrón de seguridad/contextBridge de ese archivo. Documentar y mantener la API centralizada ahí.

Ejemplo:

```ts
const liveMediaAPI = {
  onMediaState: (callback) => { ... }
}
contextBridge.exposeInMainWorld('liveMediaAPI', liveMediaAPI)
```

No exponer funciones directas de ipcRenderer fuera de este archivo.

## Archivos de test

- `RenderGridMode.test.tsx` — Tests del componente de grilla de diapositivas: click handler con/ sin `indexMap`, `onSelectIndexOverride`, `activeIndexOverride`, badges de preview, `themeOverride`.

## Navegacion por teclado y apuntador de presentacion

- Las flechas del panel siguen pasando por `useKeyboardShortcuts` y solo funcionan con el
  panel enfocado.
- `AvPag/RePag` (las teclas que mandan los apuntadores) **no** pasan por ahi: llegan por
  `window.presenterRemoteAPI.onNavigate` desde el proceso principal, asi que cambian de
  diapositiva sin importar que panel, que ventana, o incluso que aplicacion tenga el foco.
  Ver la seccion Presenter Remote de [`electron/agents.md`](../../../../electron/agents.md).
- Las dos entradas llaman a la misma funcion, `navigateLive('prev' | 'next')`: ahi vive la
  logica de avance (verso interno de una diapositiva biblica primero, cambio de
  diapositiva despues). No duplicar esa logica en un manejador nuevo.
- El panel es quien enciende y apaga los aceleradores globales
  (`presenterRemoteAPI.setEnabled`), solo mientras hay un item en vivo con diapositivas:
  mientras estan puestos, `AvPag/RePag` dejan de funcionar en el resto del sistema.

## Soporte de items MEDIA (video/imágenes)

Este módulo ahora soporta la visualización de items del tipo MEDIA en vivo:

- Si el item es una imagen, se muestra centrada y adaptada.
- Si el item es un video, se muestra un reproductor con controles (play, pausa, reinicio, seek) y sincronización multi-display usando IPC (`live-media-state`).
- El componente principal es `RenderMedia.tsx`.
- Los controles visuales se componen con `VideoLiveControls.tsx` para mantener consistencia de UI (volumen, progreso, play/pause, reinicio y autorewind opcional).
- `RenderMedia` usa un fallback de `useQuery` (`Api.query.media.getMediaByIds`) cuando el media no se encuentra en el array `media` del contexto (`useSchedule`). Esto resuelve el caso de envío directo a live desde la biblioteca (doble-click), donde el media no pertenece al cronograma y no está en el cache del contexto.

## Soporte de PDF/PPTX en items-on-live (documentos como diapositivas)

Un Media `PDF`/`PPTX` no se proyecta como archivo: al importarse se crea una `Presentation`
vinculada (`Media.presentationId`) y al enviarlo a live `getScheduleItemContentScreen`
devuelve las diapositivas de esa presentación (`renderAs: 'presentation'` en el
`ContentScreen`). Por eso el panel lo controla con `RenderPresentationLiveController`, no
con `RenderMedia`.

- La decisión vive en `liveRenderTarget.ts` (`isPresentationLikeMedia`). **No** se puede
  decidir solo con `media.find(...)` del `ScheduleContext`: ese array solo trae los medios
  de los items del cronograma actual, así que un PPTX enviado a live directo desde la
  biblioteca (doble-click) no está ahí y terminaba cayendo en `RenderMedia` →
  "Tipo de medio no soportado" (panel sin vista). El orden es: marca `renderAs` del
  contenido primero, tipo del Media en cache como respaldo.
- El encabezado del panel muestra "Presentación" (no "Multimedia") para estos medios.
- Si un `PDF`/`PPTX` llega a `RenderMedia` es que no tiene presentación vinculada (import
  incompleto o presentación borrada): se muestra un mensaje explicando que no hay
  diapositivas, en vez del genérico "Tipo de medio no soportado".
- La navegación con flechas y la grilla funcionan igual que en `PRESENTATION`, porque el
  contenido ya son diapositivas.

## Soporte de PRESENTATION en items-on-live

- `index.tsx` usa un render especializado para `PRESENTATION`: `RenderPresentationLiveController`.
- `index.tsx` usa `liveContentVersion` (desde `useLive`) en la `queryKey` de contenido live para forzar refresh al reenviar el mismo item desde schedule.
- Este controlador reutiliza internamente `RenderGridMode` para seleccionar la diapositiva activa en vivo.
- Incluye barra inferior siempre visible con navegación `Anterior/Siguiente` e indicador de posición (`n/total`).
- Si la diapositiva activa contiene video (media directo o layer de presentación), muestra controles de video a la derecha (`Play`, `Pausa`, `Reiniciar`) y emite comandos por `live-media-state`.
- El controlador de PRESENTATION reutiliza `VideoLiveControls.tsx` para igualar la experiencia visual con `RenderMedia` (misma barra de volumen/progreso y acciones principales).
- El controlador respeta `slide.videoLiveBehavior`: `auto` inicia reproducción al entrar a la diapositiva, `manual` deja el video pausado hasta acción del usuario.
- El `<video>` oculto del footer **no se reproduce**: solo sirve para leer la duración (`preload="metadata"`, `onLoadedMetadata`/`onDurationChange`). Mide 1x1 px, pero Chromium lo decodifica a resolución completa igual, así que reproducirlo hacía que la ventana del operador y la de proyección decodificaran el mismo archivo a la vez y la proyección perdiera frames. El avance de la barra de progreso lo lleva un reloj propio en `usePresentationVideoController` (`PROGRESS_TICK_MS`), que respeta `slide.videoLoop` al dar la vuelta y se detiene al llegar a `duration`.
- Cuando una diapositiva de presentación contiene un layer bíblico con rango (`verseEnd`), el avance de verso se hace con controles internos `Verso anterior/siguiente`, sin cambiar `itemIndex` ni provocar cambio de diapositiva.
- Si la diapositiva activa contiene contenido bíblico (slide directo `BIBLE` o layer bíblico dentro de `PRESENTATION`), la barra inferior también muestra el selector de versión, compartiendo espacio con paginación, rango interno y controles de video.
- El cambio de versión en PRESENTATION no persiste en base de datos: reconstruye temporalmente el texto bíblico de la diapositiva activa, actualiza `verse.version` y lo propaga por `LiveContext` a live/stage mediante un mapa de overrides por `slideKey/layerId`.
- La grilla del panel mantiene una tarjeta por diapositiva real y muestra badge de rango (`vX-Y` o estado `actual/fin`) para slides con controlador bíblico.
- En `PRESENTATION`, los badges de rango bíblico ahora incluyen referencia corta completa usando `book_short`: formato `Mat 3:22-25` y, para verso único, `Mat 3:22`.
- El formato del badge bíblico de `PRESENTATION` usa la utilidad compartida `app/lib/presentationBibleBadge.ts`, evitando divergencia visual entre Items On Live, biblioteca y preview del editor.
- `activeBookShortName` (nombre del libro del slide activo) también delega en `resolvePresentationBookShortName`; no duplicar la búsqueda en `bibleSchema`. El orden de fallback es `book_short → book → id numérico`, para no imprimir nunca `book_id` como si fuera abreviatura.
- Las tarjetas de la grilla son responsivas (`w-full` en móvil y ancho fijo en escritorio) para mantener legibilidad sin romper la selección.
- El verso activo por slide se sincroniza por `LiveContext` usando `presentationVerseBySlideKey`, y se replica en `live-screen` mediante `updateLiveScreenContent`.
- El cambio de verso interno no remonta la diapositiva completa: evita re-animar otras capas compartidas (texto/imagen/video) y actualiza solo el contenido bíblico activo.
- La emisión inicial de `play/pause` del slide activo se condiciona a `liveScreensReady` para evitar perder comandos antes de que las ventanas live terminen de abrir.
- Para progreso/tiempo y duración en el panel de control, `RenderPresentationLiveController` usa un `<video>` oculto con `ref` como fuente local de verdad (`onLoadedMetadata`, `onTimeUpdate`).
- La duración del controlador usa estrategia dual: hint desde metadata persistida del `Media.duration` (cuando existe) + actualización por eventos nativos (`onLoadedMetadata`/`onDurationChange`) del video oculto.
- El controlador evita re-inicializaciones espurias por cambios de referencia de funciones (`sendLiveMediaState`) usando `ref` interna para emitir comandos.
- Si la metadata tarda en resolverse, aplica un polling corto sobre `videoRef.duration` como fallback para poblar la duración y habilitar cálculo correcto del slider.
- Al entrar o reingresar a una diapositiva con video en modo `auto`, el controlador envía una secuencia corta de reintentos `seek(0)+play` para evitar que se pierda el comando durante el remount del video en live.
- El auto-inicio en `RenderPresentationLiveController` ahora aplica `seek(0)` una sola vez y usa reintentos posteriores solo con `play`, evitando el efecto de reinicio visual cuando el video ya empezó.
- Al entrar o reingresar a cualquier diapositiva con video, el controlador reinicia explícitamente el video local y live a `0s` (inicio) antes de aplicar `play`/`pause` según la configuración (`auto`/`manual`).
- Todas las órdenes que emite el controlador llevan `path` (el `Media.filePath` de la diapositiva activa). El reproductor en live descarta las que no son suyas: el canal `live-media-state` es un broadcast y, sin el filtro, el `pause` de la diapositiva saliente apagaba el vídeo entrante, que se quedaba con su `poster` (la miniatura) puesto indefinidamente.
- **Control remoto de vídeo (`components/useRemoteVideoSync.ts`):** un remoto no tiene IPC con las pantallas del host, así que `sendLiveMediaState` en `isRemoteMode` emite `liveMediaCommand` por socket. El host lo aplica con los handlers de su controlador (`RenderMedia` y `usePresentationVideoController`), así su panel y sus pantallas siguen alineados, y publica `liveMediaStatus`; volumen y rebobinado viajan por `liveMediaSettings`. La UI debe usar los handlers que devuelve el hook (no los originales): en el remoto añaden la actualización optimista (ignora estados del host durante 400 ms para que el control no rebote) y el envío de ajustes. El remoto pinta todos los controles con el estado del host y su vista previa va siempre silenciada (el audio sale por el host). En remoto, `RenderMedia` no emite la pausa de montaje ni el rebobinado (`liveScreensReady` siempre es false allí y pausaba el host).
- Para mantener consistencia visual con proyección, `RenderGridMode` admite `themeOverride`; si no existe override usa `appliedTheme` desde `LiveContext` y no `selectedTheme`, de modo que la grilla siga reflejando el tema realmente enviado a live aunque el operador cambie el selector. En PRESENTATION usa `BlankTheme` por defecto cuando no hay tema por slide.
- El selector de vista del panel (`list/grid`) se persiste en `localStorage` (`items-on-live-view-mode`) para restaurar la preferencia del operador al reiniciar la app.
- Para evitar cortes de contenido en listas/grillas largas, los renders de `SONG` y la grilla `list/grid` usan el mismo patrón de scroll que `PRESENTATION`: contenedor `flex-1 min-h-0 overflow-auto` alrededor del contenido principal.
- El contenedor principal usa `useKeyboardShortcuts` para navegación por teclado con foco: `ArrowLeft/ArrowUp` retrocede slide y `ArrowRight/ArrowDown` avanza slide cuando hay item en vivo con múltiples diapositivas.
- En `PRESENTATION`, la navegación con flechas respeta rangos bíblicos por slide: primero avanza/retrocede versículos internos y solo cambia de diapositiva al llegar al final/inicio del rango.
- En la sección de `Verso` de `RenderPresentationLiveController`, los botones de retroceso y avance muestran `Tooltip` con preview del verso anterior/siguiente en la versión bíblica seleccionada; el texto incluye referencia corta del libro (`book_short`, ej. `Mat 3:16`), con carga por hover/focus y caché.
- `RenderPresentationLiveController` extrae el render de botones de verso con tooltip en `VerseTooltipButton.tsx` y comparte una sola función para resolver previews adyacentes (`previous/next`) evitando duplicación de lógica.
- El controlador de rango de versos se separa en `VerseRangeController.tsx` (estado local, caché y carga lazy de previews), dejando `RenderPresentationLiveController` enfocado en orquestación de navegación de diapositivas y media.
- `VerseRangeController` también soporta modo `chunk` para textos bíblicos largos dentro de una sola diapositiva de `PRESENTATION`: en ese modo los botones navegan `Parte anterior/siguiente` sin cambiar de slide ni consultar versos adyacentes al backend.
- La familia de archivos de PRESENTATION ahora está agrupada en `components/RenderPresentationLiveController/` (`index.tsx`, `VerseRangeController.tsx`, `VerseTooltipButton.tsx`, `nextSlidePreview.utils.ts`) para mantener cohesión del módulo.
- `LivePanel` importa explícitamente `components/RenderPresentationLiveController/index` para evitar resoluciones transitorias al archivo legacy `RenderPresentationLiveController.tsx` después de moverlo a carpeta.
- La lógica de reproducción/sincronización de video del controlador se extrae a `usePresentationVideoController.ts` (estado de reproducción, seek, volumen, sync con live y fallback de duración), para aislar efectos de media del render.
- La barra inferior del controlador se extrae a `PresentationControllerFooter.tsx`, centralizando navegación de diapositivas, control de rango bíblico, selector de versión y controles de video en una sola pieza composable.

## Soporte de BIBLE en items-on-live

- El case `BIBLE` usa `RenderBibleLiveControls` (no `RenderBibleVerses` directamente) para envolver la lista de versos con una barra de controles inferior.
- Cuando un versículo bíblico es demasiado largo para live, el contenido llega fragmentado en múltiples slides del mismo verso; `RenderBibleVerses` usa `id` único por fragmento para evitar colisiones de render y permitir navegación estable entre partes.
- La barra inferior incluye un botón con `ImportIcon` y tooltip "Enviar a buscador de biblia" que envía el versículo actual (`version, bookId, chapter, verse`) al panel de biblia vía `window.bibleSearchAPI.sendBibleSearch()`. El versículo enviado es el que está actualmente seleccionado en la lista (`data[itemIndex]?.verse?.verse`).
- La barra inferior muestra un selector bíblico reutilizable (`BibleVersionSelector`) para cambiar la versión en tiempo real y lo renderiza con `contentPlacement="top"` para que el listado no se recorte contra el borde inferior del panel.
- El selector bíblico ahora usa más ancho para que la versión elegida se lea completa también cuando incluye nombre descriptivo.
- En el desplegable de versiones, cada opción muestra un `Tooltip` con preview del texto bíblico en esa traducción (hasta 150 caracteres), útil para comparar rápidamente qué versión elegir.
- La preview por opción se resuelve por hover con carga diferida (lazy) y caché por versión para evitar consultas repetidas al backend.
- Al seleccionar una versión, el componente reconstruye el `accessData` (`bookId,chapter,verseRange,<nueva_version>`) y llama `setItemOnLive({ ...itemOnLive, accessData })`. Esto hace que:
  1. El `useEffect` de `liveContext` que observa `itemOnLive` re-compute el contenido y lo envíe a las pantallas live.
  2. La `useQuery` de `LivePanel` haga refetch automático (el key incluye `itemOnLive.accessData`).
- El cambio de versión preserva rangos no contiguos del `verseRange` (ej: `1-3,8,12`) sin colapsarlos a un rango continuo, y la preview del selector usa la lista exacta de versos seleccionados.
- Las versiones disponibles se obtienen de `useBibleVersions()` (`window.api.bible.getAvailableBibles()`); el campo relevante es `v.version` (nombre del archivo `.ebbl` sin extensión).

## Soporte de TIMER en items-on-live (cuenta atrás de servicio)

- El case `TIMER` usa `RenderTimerControls` (sin props; lee de `useSchedule()`), controlador de la cuenta atrás de servicio que se renderiza en vivo como un tipo de contenido más (círculo radial en `PresentationView` vía `TimerRender`).
- El estado del temporizador viaja en `ScheduleItem.accessData` como JSON (`app/lib/timerAccessData.ts`: `encodeTimerAccessData`/`parseTimerAccessData`, tipo `TimerConfig`). El schedule guarda solo la config (modo, duración/hora, textos, `themeId`, `autoHide`); `endsAt` es estado efímero de la ejecución en vivo.
- **Arranque del reloj:** al poner un `TIMER` en vivo sin `endsAt`, `RenderTimerControls` fija `endsAt` (y, en modo `clock`, deriva `durationSec` como total del anillo) con `startTimer(cfg, Date.now())` y lo escribe con `setItemOnLive({ ...itemOnLive, accessData })`. A partir de ahí `endsAt` es absoluto y estable.
- **Re-broadcast:** cualquier mutación (`+30s`/`−30s`/custom, editar título o mensaje final) reescribe `accessData` vía `setItemOnLive`; el `useEffect` de `liveContext` recomputa `contentScreen` y reenvía por `updateLiveScreenContent`. No hace falta canal IPC nuevo: `endsAt` es absoluto y el render live cuenta con un `setInterval` local.
- **Auto-ocultar:** si `autoHide`, al pasar `endsAt` + `AUTO_HIDE_GRACE_MS` (6 s para leer el mensaje) llama `setItemOnLive(null)` para limpiar el item en vivo.
- El label del panel para `TIMER` es "Cuenta atrás".
- El tema de fondo lo pinta el pipeline normal detrás del render (`TimerRender` es transparente). Si el timer define `themeId`, `resolveAppliedLiveTheme(item, selectedTheme, themes)` devuelve ese tema al ponerse en vivo.
- Se añade desde la barra de menú superior (`AppMenubar` → Servicio → "Cuenta atrás…") mediante `ChurchCountdownDialog` (dos acciones: "Añadir al cronograma" y "Presentar en vivo"). El diálogo incluye un **preview en vivo** (`PresentationView` con el item `TIMER` y el tema elegido) cuyo `endsAt` es estable y solo reinicia al cambiar la config de tiempo, no al editar textos/colores.
- **Editar en el cronograma:** el item `TIMER` del cronograma muestra su `title` como nombre (no el JSON) y su menú contextual incluye "Editar", que reabre `ChurchCountdownDialog` en modo edición (`editItem`) precargando la config; al guardar llama `updateItemAccessData(item.id, accessData)` del `ScheduleContext` (persiste al guardar el cronograma). Colores personalizables `textColor`/`ringColor` y anillo fino.

## Refetch automático al editar songs/media/presentations

- `index.tsx` incluye `useEffect` con dependencias `[songs, media, presentations, itemOnLive, refetch]` que llama `refetch()` sobre la `useQuery` de `liveItemContent` cuando los arrays de contexto cambian.
- Esto resuelve el problema de timing: el refetch por Socket.IO (`main.tsx`) ocurría antes de que `songs`/`media`/`presentations` se actualizaran en el contexto, por lo que `getScheduleItemContentScreen` resolvía con datos stale.
- Flujo correcto: (1) Socket.IO → `songsByIds` refetch → (2) contexto actualiza `songs` → (3) `items-on-live` re-renderiza → (4) `useEffect` detecta cambio de `songs` → (5) `refetch()` con `queryFn` fresca (nuevo closure de `getScheduleItemContentScreen`).

## Nota Stage

- Los controles operativos stage fueron movidos a ventanas dedicadas (`/stage-control` y `/stage-layout`) para no mezclar responsabilidades en este panel.

Para sincronización avanzada multi-display, la lógica de `sendLiveMediaState` está implementada en el manager dedicado `liveMediaController` (Electron main), expuesto vía preload como `liveMediaAPI`. El canal `live-media-state` es modular y documentado en agents.md de Electron.

**Patrón modular:**

- Cada canal IPC debe tener su propio manager en Electron (`electron/main/liveMediaController/`).
- Se expone en preload/index.ts como `liveMediaAPI`.
- Documentar canal y propósito en agents.md.
