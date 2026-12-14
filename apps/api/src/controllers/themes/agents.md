# Themes Controller Agent

## Descripción
Controlador para la gestión de temas de presentación en Ecclesia.

## Responsabilidad
- CRUD de temas.
- Gestión de estilos y recursos asociados a temas.

## Ubicación
`database/controllers/themes/`

## Notas

- El modelo `Themes` incluye `backgroundBlur` (Int px, `0` = sin blur) para desenfocar fondos media (imagen/video).
- `backgroundBlurClearOnHide` (Boolean, default `false`): si es `true`, el visor en vivo anima el blur del fondo a `0` mientras el texto está oculto (F9) y lo restaura al mostrarlo. Se exporta/importa en el `theme.json` con fallback `?? false`.
- `exportThemeToZip` y `importThemeFromZip` persisten `backgroundBlur` (con fallback `?? 0`) dentro del `theme.json` del ZIP para que el desenfoque sobreviva exportación/importación de temas.
