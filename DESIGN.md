---
version: "alpha"
name: "Kintumed"
description: "Sistema visual para la consola web y la PWA de coordinación de traslados de pacientes."
colors:
  ink: "#1B2140"
  body: "#363D5C"
  muted: "#555C78"
  canvas: "#FFFEFB"
  washi: "#FAF7F1"
  surface_soft: "#F3F0F8"
  hairline: "#E2DDED"
  brand: "#2C3A8A"
  brand_strong: "#1F2A68"
  brand_soft: "#E8EBF9"
  navy: "#1F2A68"
  navy_soft: "#2E3B86"
  navy_text: "#E7EAFA"
  navy_muted: "#C5CBE9"
  primary: "#2C3A8A"
  primary_strong: "#1F2A68"
  focus: "#1B2140"
  input_border: "#6A7194"
  glass: "color-mix(in srgb, {colors.canvas} 78%, transparent)"
  fuji:
    background: "#EBE5FB"
    accent: "#6F58B4"
  status:
    pending:
      background: "#FFFBEB"
      accent: "#B45309"
    active:
      background: "#EFF6FF"
      accent: "#3B82F6"
    finished:
      background: "#ECFDF5"
      accent: "#047857"
    alert:
      background: "#FEF2F2"
      accent: "#B93A62"
typography:
  family: '"Source Sans 3 Variable", "Source Sans 3", sans-serif'
  body: "16px"
  input: "16px"
  display: "40px"
  heading_large: "28px"
  heading_medium: "22px"
  heading_small: "18px"
  label: "14px"
  caption: "13px"
  regular: 400
  medium: 500
  semibold: 600
  figures: "font-variant-numeric: tabular-nums"
rounded:
  control: "10px"
  surface: "16px"
  pill: "999px"
shadow:
  soft: "0 1px 2px color-mix(in srgb, {colors.navy} 6%, transparent), 0 12px 28px -16px color-mix(in srgb, {colors.navy} 20%, transparent)"
spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "48px"
components:
  button:
    min_height: "44px"
    radius: "999px"
  input:
    min_height: "44px"
    radius: "10px"
    border: "{colors.input_border}"
    hover:
      border: "{colors.brand}"
      background: "{colors.brand_soft}"
    pressed:
      border: "{colors.brand_strong}"
      background: "{colors.brand_soft}"
  focus_ring:
    width: "2px"
    color: "{colors.focus}"
    offset: "2px"
  sidebar:
    width: "256px"
    min_width: "76px"
    expanded_min_width: "228px"
    max_width: "360px"
    compact_threshold: "196px"
    expand_threshold: "148px"
    recollapse_threshold: "116px"
    keyboard_step: "16px"
  auth_split:
    brand_width: "1.05fr"
    height: "580px"
  topbar:
    min_height: "56px"
motion:
  fast: "140ms"
  press: "180ms"
  base: "280ms"
  slow: "360ms"
  stagger: "40ms"
  ma: "80ms"
  distance: "8px"
  lift: "2px"
  logo_scale: "1.04"
  press_scale: "0.97"
  ease_standard: "cubic-bezier(0.22, 1, 0.36, 1)"
---

## Overview

Kintumed es un prototipo académico para coordinar traslados de pacientes con datos sintéticos. Incluye una consola web de escritorio y una PWA móvil para equipos de traslado. Este documento define tokens y patrones visuales compartidos; no sustituye requisitos funcionales ni autoriza el uso clínico.

Dial: paleta washi (base cálida), índigo ai de marca y pasteles solo en fondos y rellenos; el chrome de la consola usa
{colors.glass} translúcido y los datos van siempre en superficies opacas. Con D-113 el producto porta la dirección
Hanami, adoptando de `rejilla-viva` los filetes verticales y las cifras tabulares y de `silencio` la respiración de los
bloques de detalle. Con D-112 las duraciones, la forma de los controles y los efectos decorativos son decisión del
diseñador; siguen obligatorios contraste 4,5:1 en texto y 3:1 en bordes y foco, objetivos de 44 px, foco visible y
`prefers-reduced-motion`.

## Colors

El color de marca es el índigo ai `{colors.brand}` (dirección visual Hanami, D-112). Las acciones principales usan `{colors.primary}` con texto `{colors.canvas}` y su estado hover y pulsado usa `{colors.primary_strong}`. `{colors.brand_soft}` identifica la navegación activa y los fondos de iconos. La barra lateral de la consola usa `{colors.glass}` con texto `{colors.body}`; el elemento activo usa `{colors.brand_soft}` con texto `{colors.brand_strong}`. El texto normal usa `{colors.body}` y el texto secundario `{colors.muted}` sobre `{colors.canvas}`, `{colors.washi}`, `{colors.surface_soft}` y `{colors.brand_soft}`. `{colors.washi}` es el fondo general de la consola y de la PWA; las tarjetas usan `{colors.canvas}` con la sombra `{shadow.soft}` y `{colors.hairline}` como separador decorativo, nunca como borde de campo. `{colors.fuji.background}` con acento `{colors.fuji.accent}` identifica el grupo neutro: chips informativos no interactivos, avatar y etiquetas de estado sin grupo. Los bordes de campos y componentes deben contrastar al menos 3:1 con cada fondo adyacente; usar `{colors.input_border}` o un color más oscuro. Los campos usan en reposo borde `{colors.input_border}` (decisión: 4,73:1 sobre `{colors.canvas}` y 4,23:1 sobre `{colors.surface_soft}`, ≥ 3:1); en hover borde `{components.input.hover.border}` con fondo `{components.input.hover.background}` y en pulsado borde `{components.input.pressed.border}` con fondo `{components.input.pressed.background}`, el mismo vocabulario de marca de las acciones secundarias. De los pares nuevos, el más exigente (borde de hover contra `{colors.surface_soft}`) mide 8,96:1 y el borde nunca baja de 8,50:1 contra su propio fondo; todo texto sobre `{colors.brand_soft}` supera 4,5:1, incluido el placeholder (`{colors.muted}`, 5,55:1). Todo texto debe alcanzar 4.5:1 como mínimo; `{colors.muted}` no se usa sobre los fondos tenues de estado, donde se prefiere `{colors.body}` o `{colors.ink}`.

Los estados se identifican siempre con texto, además de su fondo y acento decorativo:

| Grupo | Estados | Fondo | Borde/acento |
|---|---|---|---|
| Pendiente | `registrada`, `en_gestion_cama` | `{colors.status.pending.background}` | `{colors.status.pending.accent}` |
| Activo | `programada`, `despachada`, `en_curso` | `{colors.status.active.background}` | `{colors.status.active.accent}` |
| Finalizado | `entregada`, `cerrada` | `{colors.status.finished.background}` | `{colors.status.finished.accent}` |
| Alerta | `suspendida`, `rechazada` | `{colors.status.alert.background}` | `{colors.status.alert.accent}` |
| Neutro | estados sin grupo informativo | `{colors.fuji.background}` | `{colors.fuji.accent}` |

Los acentos semánticos delimitan la etiqueta con su borde (≥ 3:1 contra su fondo y contra `{colors.canvas}`) y colorear iconos decorativos de avisos; no usarlos como color de texto sobre blanco ni depender del color para comunicar significado. El texto del estado es `{colors.ink}` sobre el fondo pálido de su grupo.

## Typography

La familia es `{typography.family}` para títulos y cuerpo. Se carga con @fontsource-variable/source-sans-3, así que
funciona sin conexión. **Propuesta:** escala operativa con cuerpo y campos de `{typography.body}` o más, títulos de
`{typography.heading_large}`, `{typography.heading_medium}` y `{typography.heading_small}`, etiquetas de
`{typography.label}` y leyendas de `{typography.caption}`. Usar pesos `{typography.regular}`, `{typography.medium}` y
`{typography.semibold}` según jerarquía, sin sacrificar legibilidad. La base del documento ya aplica cifras tabulares
en toda la interfaz; donde la base no aplique (islas, fragmentos sueltos) se usa `{typography.figures}` (vocabulario
`CIFRAS_TABULARES`).

**Decisión (21-oct-2026):** `{typography.caption}` usa 13 px en escritorio y un mínimo de 14 px en móvil (<768 px), incluida la PWA. La leyenda nunca baja de 14 px en pantallas móviles. En móvil (`<768 px`), `display` ajusta a 32 px, `heading_large` a 24 px y `heading_medium` a 20 px para evitar desbordes de títulos largos en pantallas estrechas.

## Layout

**Propuesta:** en móvil (<768 px), priorizar la PWA de equipos de traslado con una sola columna y acciones alcanzables; en tableta (768–1023 px), permitir una composición compacta; en escritorio (>=1024 px), priorizar la consola web. Usar la escala de espaciado basada en 4 px: `{spacing.xxs}`, `{spacing.xs}`, `{spacing.sm}`, `{spacing.md}`, `{spacing.lg}`, `{spacing.xl}` y `{spacing.xxl}`. La densidad nunca debe reducir el área táctil mínima.

### Navegación por rol

En pantallas de menos de 1024 px la navegación es una cápsula flotante sobre el borde inferior, con `{colors.glass}`, borde `{colors.hairline}` y `{shadow.soft}`. Cada acceso lleva ícono y texto y mide al menos 44 px. Con hasta cuatro vistas, los accesos y «Salir» se reparten el ancho; con más, la franja se desplaza y su borde derecho se desvanece. Un nombre que no cabe usa una palabra corta y conserva el nombre completo como nombre accesible. La vista tocada se marca de inmediato.

El middleware permite estas rutas protegidas por rol: `operadora`: `/consola`; `gestor_cama`: `/consola`; `tripulacion`: `/pwa`; `jefatura`: `/consola`; `admin`: `/admin`, `/consola` y `/pwa`; `auditor`: `/consola`. La ruta `/logout` está disponible para toda sesión autenticada y no es una opción de navegación. No ofrecer un selector de rol en la interfaz: mostrar únicamente las rutas permitidas y nunca presentar rutas bloqueadas como enlaces activos.

La comparación con la Tabla 20 del Informe 2 queda pendiente de confirmar porque no se localizó el documento fuente en el repositorio accesible. D-15 establece que `auditor` hereda de Jefatura solo lectura en todas las tablas, incluida auditoría; esto no amplía sus rutas más allá de las permitidas por el middleware.

## Elevation & Depth

La superficie general usa `{colors.washi}` y superficies secundarias `{colors.surface_soft}`; los datos viven en superficies opacas `{colors.canvas}`. El chrome de navegación y la barra de contexto usan `{colors.glass}` translúcido con desenfoque, siempre con borde `{colors.hairline}` inferior o lateral. Reservar `{colors.hairline}` para separadores decorativos de bajo énfasis; los controles interactivos requieren bordes con contraste suficiente.

**Propuesta:** las sombras decorativas (incluida `{shadow.soft}` para tarjetas), los gradientes decorativos (incluido el lavado radial pastel de Hanami sobre `{colors.washi}` fijado, sin bucles ni capas animadas) y las superficies de cristal son decisión de diseño (D-112). Las capas siguen una escala fija: menú, barra fija, diálogo, aviso y tooltip, sin valores de z-index arbitrarios.

### Movimiento

Sistema aprobado por el dueño (21-oct-2026). El movimiento confirma un cambio de estado, conserva la orientación o guía la atención; nunca reemplaza la información textual.

- **Navegación:** el contenido entra con opacidad de 0 a 1 y un desplazamiento de `{motion.distance}` (8 px), en `{motion.slow}` con `{motion.ease_standard}`; en shells y páginas la entrada se escalona en `{motion.stagger}` (40 ms) tras la pausa `{motion.ma}` (80 ms). Esa entrada ocurre solo en la carga completa: en un cambio de página dentro de la app hay una sola transición, con salida de 100 ms y entrada de 220 ms. Al tocar un enlace, una silueta de la pantalla (`EsqueletoCarga`) cubre el contenido de inmediato con el título de destino; si el título no se conoce, aparece a los 100 ms. Incluye aviso para lectores de pantalla. La barra lateral y la barra superior permanecen fijas entre páginas. Durante la carga de la página siguiente se muestra una barra de 2 px en el borde superior.
- **Filas de tabla (bandeja):** las filas entran con opacidad y desplazamiento en `{motion.base}` (`.fila-escalonada`);
  el retardo escala en `{motion.stagger}` por fila y se satura en la fila 6 (5 × 40 ms = 200 ms) para que una página
  completa aparezca en menos de medio segundo. El índice lo marca el componente en `--fila-indice`; con movimiento
  reducido no se aplica retardo ni animación.
- **Títulos:** el título de la vista se revela subiendo desde su máscara (`translateY`) una vez, en `{motion.slow}`, tras `{motion.ma}` + `{motion.stagger}`; con movimiento reducido se muestra estático.
- **Controles:** hover y pulsado cambian color o borde en `{motion.press}`; el pulsado reduce la escala al 97 % (`{motion.press_scale}`). Las tarjetas interactivas cambian el borde al pasar el puntero.
- **Tarjetas interactivas:** al pasar el puntero o recibir foco visible se elevan `{motion.lift}` con `translateY`; el movimiento dura `{motion.base}`. Con movimiento reducido conservan solo el cambio de borde.
- **Ilustración de marca:** el nodo de destino puede ampliar hasta `{motion.logo_scale}` una vez, al entrar; con movimiento reducido se conserva solo su transición de opacidad.
- **Estado pendiente:** en las vistas de detalle, el punto de `pendiente` cambia la opacidad una sola vez al aparecer, hasta `{motion.slow}`. No hay escala, pulsos continuos ni bucles decorativos; las listas no pulsan.
- **Cifras:** los conteos reales se presentan con su valor final desde el primer render. No se animan ni se reemplaza su contenido textual con valores intermedios.
- **Progreso:** la solicitud muestra pasos reales, su etiqueta textual y el número de paso; la longitud representa el paso actual sin mostrar porcentajes. No se anima mediante transformaciones.
- **Detalles:** el contenido de un `details` abierto entra solo con opacidad en `{motion.base}`; el indicador rota con `{motion.base}`.
- **Celebración:** la escena de confirmación de hitos tiene duraciones propias fijadas por decisión (D-113: entrada
  1,1 s, recorrido del traslado 1,4 s y autocierre a los 5 s); ver «Components, Celebración de hitos».
- **Barra lateral de escritorio:** mientras se arrastra dentro del rango legible (`228px` a `360px`), sigue el puntero
  sin retardo; al cruzar `{components.sidebar.compact_threshold}` (`196px`) o alternar con doble clic/teclado, anima
  `grid-template-columns` y `width` en `{motion.slow}`, ocultando el texto antes de estrecharse para evitar recortes.
  Arrancar el arrastre desde la barra expandida colapsa bajo `{components.sidebar.recollapse_threshold}` y el paso del
  teclado es de `{components.sidebar.keyboard_step}`. Con `prefers-reduced-motion` pasa al estado final sin transición.

Por decisión del dueño (21-oct-2026), las duraciones son del diseñador (D-112); la escala actual es Hanami: `{motion.fast}`, `{motion.press}`, `{motion.base}`, `{motion.slow}`, escalonado `{motion.stagger}` y pausa `{motion.ma}`. Con `prefers-reduced-motion` se quitan desplazamientos y transforms; se conservan las transiciones de color y opacidad que comunican estado, y el estado final se muestra de inmediato.

## Shapes

La forma de los controles es decisión de diseño (D-112): los botones y las píldoras (chips, etiquetas, filtros) usan radio `{rounded.pill}` y los campos siguen `{rounded.control}`. Las superficies de tarjeta y panel usan `{rounded.surface}`. El foco de teclado se representa con un anillo de `{components.focus_ring.width}` de `{components.focus_ring.color}`, separado `{components.focus_ring.offset}` del elemento; sobre superficies oscuras (`{colors.navy}`) el anillo usa `{colors.canvas}`. Los botones e iconos interactivos deben tener un objetivo táctil mínimo de `{components.button.min_height}` en la consola y la PWA; chips y etiquetas informativas no interactivas pueden quedar bajo los 44 px.

## Components

### Iconografía

Decisión del dueño (21-oct-2026): los iconos son SVG en línea, de trazo, 20 px, grosor 1,75 px y color `currentColor`; no se agrega una dependencia de iconos. Un icono nunca es el único portador de significado: siempre acompaña a texto visible o a un nombre accesible. Los iconos decorativos usan `aria-hidden="true"`.

### Primitivas compartidas

Las primitivas se componen en `src/components/ui/clases.ts` a partir de los tokens de este documento; sus valores
viven en `global.css`. El vocabulario compartido entre páginas e islas es:

- `FOCO` y `ANILLO_FOCO`: el anillo de foco con la forma de Shapes (2 px, `{colors.focus}`, offset 2 px).
- `BOTON_PRIMARIO`, `BOTON_SECUNDARIO` y `BOTON_TERCIARIO`: píldoras de `{components.button.min_height}` de alto;
  la primaria usa `{colors.primary}` con texto `{colors.canvas}`, la secundaria borde `{colors.input_border}` sobre
  `{colors.canvas}` y la terciaria solo texto `{colors.brand}`.
- `ENLACE`: enlace con alto mínimo táctil y subrayado al pasar el puntero.
- `CAMPO` y `ETIQUETA_CAMPO`: el campo con borde `{components.input.border}` en reposo, borde
  `{components.input.hover.border}` con fondo `{components.input.hover.background}` en hover y borde
  `{components.input.pressed.border}` con fondo `{components.input.pressed.background}` en pulsado (Colors); la
  etiqueta en `{colors.body}` a `{typography.label}`.
- En pantallas táctiles (`pointer-coarse`) no hay hover que revele lo pulsable: `ENLACE` va siempre subrayado y
  `BOTON_TERCIARIO` muestra borde `{colors.input_border}` sobre `{colors.canvas}`.
- `boton-bloqueado` (`global.css`): se suma a `BOTON_PRIMARIO` cuando la acción todavía no corresponde. Deshabilitado
  usa fondo `{colors.surface_soft}`, texto `{colors.muted}` y borde discontinuo `{colors.input_border}`; así no se
  confunde con una acción disponible ni con un envío en curso.
- `TARJETA` y `TARJETA_INTERACTIVA`: superficie de radio `{rounded.surface}`, fondo `{colors.canvas}`, sombra
  `{shadow.soft}` y borde `{colors.hairline}`; la interactiva eleva `{motion.lift}` y cambia el borde a `{colors.brand}`
  al pasar el puntero o recibir foco (Movimiento).
- `AVISO_BASE`: base de los avisos (`Aviso`).
- `PILDORA`: píldora informativa no interactiva en fuji, con borde `{colors.fuji.accent}`, fondo
  `{colors.fuji.background}` y texto `{colors.ink}`; nunca es un control pulsable (para controles, las `BOTON_*`).
- `CIFRAS_TABULARES`: cifras tabulares explícitas donde la base del documento no aplique.
- `FILA_TABLA`: fila de tabla de 48 px (Tablas e inbox).
- `BotonEnviando` (`src/components/ui/BotonEnviando.tsx`): el botón de envío de los formularios asíncronos. Con
  `enviando` en verdadero deshabilita el botón conservando su objetivo táctil y su contraste (`disabled:bg-muted` de
  las `BOTON_*`), muestra el `Spinner` junto al texto, marca `aria-busy` en el botón, anuncia «Enviando…» por una
  región `aria-live="polite"` accesible y activa la barra fina del shell (`.barra-carga`, vía `activarBarraCarga`).
  Aplicada en el alta de solicitud, la evaluación, el intento de cama y el cierre de atención de la PWA; una vista
  asíncrona nueva la adopta en vez de improvisar su propio estado de carga.

Clases auxiliares de `global.css` que usan las vistas: `boton-presion`, `boton-eleva`, `tarjeta-interactiva`,
`sombra-suave`, `bloque` con `bloque-1` a `bloque-5` (entrada escalonada), `fila-escalonada` (filas de la bandeja con
retardo saturado en la 6, ver Movimiento), `punto-pendiente`, `detalle-animado` con
`indicador-detalle`, `conector-paso` (progreso de pasos), `barra-carga`, `tirador-barra`, `fondo-puntos` (trama
decorativa de puntos del login), `data-entrar`/`entrada-js`, `data-morfo` (fundido de la etiqueta de estado) y
`data-fundido` (fundido al filtrar listas).

### Acciones y campos

Las acciones primarias usan `{colors.primary}` con texto `{colors.canvas}`, forma píldora y silueta de una altura; las
acciones secundarias usan borde `{colors.input_border}` con fondo `{colors.canvas}` (hover: fondo `{colors.brand_soft}`
y borde `{colors.brand}`) y las de peligro fondo `{colors.status.alert.background}` con borde
`{colors.status.alert.accent}`. Botones y campos tienen al menos `{components.button.min_height}` de alto, radio
`{components.button.radius}` (píldora) o `{rounded.control}` (campos) y separación conforme a la escala. El borde de
campo es `{components.input.border}`. En hover el campo usa borde `{components.input.hover.border}` con fondo
`{components.input.hover.background}`; en pulsado, borde `{components.input.pressed.border}` con fondo
`{components.input.pressed.background}`; el reposo y el foco no cambian. Los mensajes de validación describen el problema y el rango válido cuando
corresponda, por ejemplo: «El puntaje Glasgow debe estar entre 3 y 15».

Safari ignora `min-height` en los selects nativos de una línea. Para cumplir el objetivo táctil del RNF-16 sin
cambiar su apariencia, `select:not([multiple])` declara `height: 2.75rem`, equivalente a
`{components.input.min_height}` con la raíz de 16 px. Los selects múltiples conservan su alto intrínseco.

**Propuesta:** una acción primaria por pantalla y hasta cuatro acciones visibles por decisión; el resto va a un menú. Los objetivos táctiles se separan al menos `{spacing.xs}`. Una acción asíncrona deshabilita su botón mientras espera y muestra su progreso con texto. Cada campo tiene etiqueta visible; el placeholder nunca la reemplaza. La validación ocurre al salir del campo; al enviar, un resumen enlaza cada error y el foco va al primero. Un error se muestra con texto, nunca solo con borde o color.

**Propuesta:** el reposo usa `{colors.primary}` con texto `{colors.canvas}`; hover y pulsado usan `{colors.primary_strong}`; deshabilitado usa `{colors.muted}` con texto que indique que la acción está en curso y el atributo `disabled`; el foco sigue Shapes. Las vistas actuales solo usan transición de color en hover.

### Estados operativos

Mostrar la etiqueta textual del estado sobre el fondo semántico de su grupo y delimitada por el borde de su acento (`EtiquetaEstado`, sin punto ni franja decorativa): pendiente, activo, finalizado, alerta, más el grupo neutro en fuji para etiquetas informativas. No sustituir texto por color, icono o abreviatura ambigua. El texto de estado usa `{colors.ink}` sobre el fondo del grupo correspondiente.

**Propuesta:** las vistas tienen estados propios: carga indica qué se carga; vacío dice qué aparecerá y por qué, con un siguiente paso solo si el rol puede actuar; sin permiso explica el motivo y cómo pedir acceso; error de carga dice qué pasó y ofrece reintentar. Reposo, foco, pulsado y deshabilitado se distinguen con texto o atributo, no solo con opacidad.

### Tablas e inbox

La bandeja de solicitudes presenta identificadores, estado y datos operativos en columnas escaneables. Las columnas se
separan con filete vertical de `{colors.hairline}` (adoptado de `rejilla-viva`, D-113). Alinear cifras de forma
consistente; toda la interfaz usa cifras tabulares (`font-variant-numeric: tabular-nums`, aplicado en la base del
documento). En pantallas estrechas, transformar la tabla en una lista de tarjetas legible en lugar de comprimir
columnas hasta perder contexto. Las filas miden 48 px con separador `{colors.hairline}` y la fila bajo el puntero se
remarca con `{colors.brand_soft}`. La bandeja porta además el refinamiento Hanami: `BarraFiltrosBandeja`
(`src/components/consola/bandeja/BarraFiltrosBandeja.astro`) concentra los filtros en una barra compacta con el
buscador, Estado y Clave visibles; el tipo de móvil, el propietario y las fechas de recepción viven en el disclosure
«Más filtros», que se abre solo si un filtro avanzado trae valor o error, para que nunca haya filtros activos
invisibles. Antes de la tabla, `FranjaCifrasBandeja` presenta tiles de métrica con el total del servidor y los
conteos de la página visible, declarando el alcance en el detalle de cada tile. Al enviar los filtros, la isla marca
la región de resultados como ocupada (`aria-busy`, `carga-filtros.ts`) y activa la barra fina de 2 px
(`barra-carga`); sin spinners que tapen contenido ni bloqueos.

**Propuesta:** las columnas numéricas se alinean a la derecha y el orden se indica con `aria-sort`. Las listas de 50 registros o más se paginan. Un error de carga ofrece reintentar.

### Avisos, vacíos y tiles de métrica

Los avisos (`Aviso`) usan fondo tenue y borde del acento de su tono (info: grupo activo; éxito: finalizado; alerta:
pendiente; error: alerta), con icono decorativo en `{colors.ink}` y texto en `{colors.ink}`. Los estados vacíos
(`Vacio`) se alinean a la izquierda, con icono de `{colors.fuji.accent}` sobre contenedor de fondo
`{colors.fuji.background}` con borde del mismo acento, título en `{colors.ink}` y chips informativos no interactivos
en fuji (`PILDORA`). Los tiles de métrica (`TileMetrica`) son tarjetas individuales (`TARJETA`) compuestas en
franjas de 2 a 4 columnas, con etiqueta en `{colors.muted}` a `{typography.label}`, cifra en `{colors.ink}` a
`{typography.heading_large}` con cifras tabulares y detalle opcional en `{colors.body}` a `{typography.caption}`.
Las franjas (`FranjaCifrasBandeja`, `FranjaResumenIndicadores`) derivan sus valores solo de los datos que la página
ya trae, sin consultas ni endpoints nuevos. En los indicadores de gestión, un KPI con medición fuera de la tabla
evento usa una marca discreta de «Fuente externa»: texto en `{colors.muted}` con un punto de `{colors.fuji.accent}`,
sin caja de píldora, porque repetirla en cada fila convertía el aviso en ruido; la explicación del significado vive
una sola vez en la franja de resumen. Las demás insignias de veredicto («Cumple meta», «Bajo meta», «Sin línea
base», «Informativo») son etiquetas con borde `{colors.hairline}`, fondo tenue de su tono y texto en `{colors.ink}`.

### Celebración de hitos

La celebración de hitos confirmados (`src/components/ui/Celebracion.tsx`, con envoltorio `Celebracion.astro`) es una
decisión de diseño del port Hanami (D-113; maqueta `design/hanami/20-celebracion.html`). Es un disparo único por
confirmación: la escena `celebracion-escena`, de 585 × 370 px (con `zoom: 0.6` bajo 640 px), muestra la ruta del
traslado en línea punteada `{colors.input_border}` con nodo de origen y destino en `{colors.brand}`, y una ambulancia
SVG propia que recorre la ruta con `offset-path`.

Las fases viven en CSS, no en JavaScript: la isla solo pasa la fase (`alta`, `despacho` o `llegada`) y repetirla con la
escena abierta no retrigerea la animación. Duraciones reales: la entrada dura 1,1 s; el recorrido del traslado dura
1,4 s; y la vista cierra la escena sola a los 5 s (`DURACION_CELEBRACION_MS` en `src/components/pwa/FatHitos.tsx`).
El halo de destino se enciende por opacidad al final del recorrido y el check del título muestra su palo completo de
inmediato, sin animación de trazo. El texto confirmatorio se declara `role="status"` y nunca depende solo del color
del check.

Con `prefers-reduced-motion: reduce` se quita el desplazamiento: la ambulancia aparece sin recorrer la ruta (solo
opacidad, en la posición final de la fase), el halo se enciende por opacidad y se conservan las transiciones de color.

### Sin conexión y confirmación

Cuando la PWA esté sin conexión, mostrar un aviso textual persistente sobre el estado de conectividad y las solicitudes pendientes de sincronización; no indicar sincronización completada hasta confirmarla. Para cerrar sesión, usar una pantalla de confirmación con dos botones, «Cancelar» y «Cerrar sesión», de acuerdo con D-27. El orden visual y el de tabulación coinciden.

En KIN-016, el estado de conectividad muestra exactamente «Sin conexión: mostrando la última copia guardada.» si la
copia tiene menos de una hora, o «Sin conexión y sin copia vigente. Conectate a la red para ver esta ficha.» si no
existe una copia vigente. El aviso no bloquea la página ni informa sincronización o eventos pendientes; esto último
corresponde a KIN-017.

### Cola offline y sesión

Cada estado de sincronización tiene texto: `pendiente de sincronizar` para un evento en la cola local del
dispositivo; `sincronizado` solo cuando el servidor lo acepta; y `en revisión` cuando llega el mismo UUID
con contenido distinto (KIN-018). Nunca descartar ese evento en silencio. En Entrega y receptor, Control de
signos e Incidente en ruta el aviso conserva el texto pendiente ya definido mientras el evento sigue en la cola.
Cuando el servidor lo acepta, el aviso cierra con «Enviado al servidor.»; cuando queda en revisión, con
«En revisión por el servidor.». Esos cierres se anteponen al hecho registrado: «Recepción confirmada. Enviado al
servidor.», «Entrega declarada. Enviado al servidor.», «Control registrado. Enviado al servidor.» e
«Incidente registrado. Enviado al servidor.» (y lo mismo con «En revisión por el servidor.»). No se indica envío
hasta que el evento sale de la cola. El pendiente de esos formularios sigue siendo «Recepción confirmada en este
dispositivo: pendiente de sincronizar.», «Entrega declarada en este dispositivo: pendiente de sincronizar.»,
«Control registrado en este dispositivo: pendiente de sincronizar.» e «Incidente registrado en este dispositivo:
pendiente de sincronizar.». El aviso de falta de conexión debe
ser visible y no bloquear el registro local. Antes del cierre por expiración de sesión, avisar y ofrecer una
recuperación explícita; contemplar además la pérdida del dispositivo y la revocación de sesión desde consola
en un plazo máximo de una hora, según el requisito del Informe 2. El cierre de sesión conserva la confirmación de dos botones de D-27; si la cuenta tiene eventos pendientes de sincronizar en este dispositivo, la pantalla de confirmación informa la cantidad mediante un aviso informativo: con 0 pendientes, «Todo está guardado y enviado. Puede cerrar sesión.»; con 1 pendiente, «Este dispositivo tiene 1 evento sin sincronizar. Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.»; y con N pendientes, «Este dispositivo tiene N eventos sin sincronizar. Se guardarán aquí y se enviarán cuando vuelva a ingresar con esta cuenta.». Si el almacenamiento no responde, «No se pudo acceder a la cola local. Los eventos pendientes permanecen en este dispositivo y se enviarán cuando vuelva a responder; los eventos en revisión se conservan, pero no se envían automáticamente.».

En KIN-017 el indicador de la cola usa exactamente estos textos: «Revisando eventos pendientes.» al abrir; «Sin
eventos pendientes de sincronizar.» sin pendientes; «1 evento pendiente de sincronizar.» o «N eventos pendientes de
sincronizar.» según la cantidad; «1 evento en revisión.» o «N eventos en revisión.» para los divergentes; y
«2 eventos pendientes de sincronizar y 1 en revisión.» cuando hay ambos. Mientras envía muestra «Sincronizando eventos
pendientes.»; sin red, «Sin conexión: se reintentará al recuperar la red.»; con la sesión vencida, «La sesión venció.
Vuelva a ingresar para sincronizar.» y la acción «Volver a ingresar»; ante otro fallo, «No se pudieron sincronizar los
eventos. Se reintentará automáticamente.»; si una operación de la cola falla, «No se pudo acceder a la cola local. Los eventos pendientes permanecen en este dispositivo y se enviarán cuando vuelva a responder; los eventos en revisión se conservan, pero no se envían automáticamente.»; y si la cola local no abre, «No se pudo abrir la cola local; los eventos no
se pueden guardar en este dispositivo.»; si la actualización de la cola local queda bloqueada,
muestra «Cierre las otras pestañas de Kintumed y recargue esta página para guardar eventos.»;
si cambia la cuenta en otra pestaña, el indicador muestra:
«La cuenta cambió en otra pestaña. Los eventos de la cuenta anterior
siguen guardados en este dispositivo y no se envían.»
La acción de reintento manual se llama «Reintentar ahora».

Cuando el Service Worker detecta una versión nueva de la PWA, el aviso dice exactamente «Hay una versión nueva de
Kintumed. Actualice para usarla.» con la acción «Actualizar». Si la actualización falla, el aviso muestra «No se pudo actualizar la aplicación. Vuelva a intentarlo.» y rehabilita el botón «Actualizar». El aviso no se cierra solo ni activa la versión nueva
sin esa acción.

## Do's and Don'ts

- **Sí:** usar los tokens de este documento; todo texto cumple contraste mínimo 4.5:1.
- **Sí:** mensajes en usted («Verifique su correo electrónico») y acciones en infinitivo («Guardar cambios»); sin tuteo.
- **Sí:** asegurar al menos 3:1 en bordes de inputs y componentes respecto de los fondos adyacentes.
- **Sí:** mantener objetivos de botones e iconos de al menos 44 px y mostrar texto para los cuatro grupos de estado.
- **Sí:** mostrar el foco con anillo de 2 px `{colors.focus}` y offset de 2 px; sobre superficies oscuras usar `{colors.canvas}`.
- **No:** introducir hexadecimales en componentes o estilos; si falta un token, proponerlo primero en este documento.
- **No:** usar `{colors.hairline}` como borde de input, usar acentos semánticos como texto sobre blanco, ni comunicar estado solo mediante color.
- **No:** reducir objetivos táctiles por densidad.

**Propuesta:** reglas nuevas, pendientes de aprobación del dueño:

- **Sí:** textos de error que dicen qué pasó y cómo corregirlo, sin culpar a la persona usuaria.
- **Sí:** iconos interactivos con nombre accesible y títulos en orden sin saltos.
- **No:** usar emojis como iconos. Los gradientes, el texto con degradado, los efectos de cristal y las sombras decorativas son decisión de diseño (D-112).
- **No:** humor en mensajes de error.
- **No:** cerrar solos los avisos de error o de sincronización.
- **No:** ofrecer «deshacer» que borre un `evento`; la corrección se registra como evento nuevo, porque evento es append-only.
- **No:** mostrar identificadores técnicos, como `en_gestion_cama` o un UUID, como texto de interfaz.

### Entrega declarada y recepción confirmada

La entrega registrada por la tripulación es «entrega declarada»; no presentarla como «recibida» ni «confirmada». Mostrar «recepción confirmada» solo cuando estén registrados el nombre y cargo del personal receptor con datos sintéticos (D-14), y la conformidad, según KIN-020 y RF-38. Completar un grupo de hitos sin registrar conformidad nunca produce una señal visual de éxito.

## Responsive Behavior

**Propuesta:** los breakpoints de referencia son móvil <768 px para PWA de una columna, tableta 768–1023 px y escritorio >=1024 px para consola. Priorizar lectura, acciones principales y navegación según contexto; no ocultar etiquetas críticas de estado ni avisos de sincronización. En móvil, convertir tablas densas en tarjetas con orden de lectura estable.

**Propuesta:** los breakpoints md (768 px) y lg (1024 px) de Tailwind coinciden con los límites de tableta y escritorio; sm no es un límite de diseño. El contenido se lee y opera sin scroll horizontal a 320 px y con el texto al 200 %; no se bloquea el zoom del navegador (WCAG 1.4.10 y 1.4.4). Las barras fijas reservan espacio para no tapar contenido y respetan las áreas seguras del dispositivo. En la PWA, las acciones principales quedan en la mitad inferior de la pantalla.

## Iteration Guide

Ante una necesidad visual nueva, comprobar primero los tokens y componentes existentes. Si falta un valor, documentar aquí una propuesta con su justificación y validar contraste y área táctil antes de usarlo. Mantener la escala y semántica coherentes entre consola y PWA; registrar límites conocidos en vez de inventar comportamiento.

**Propuesta:** un cambio visual grande puede implementarse de forma directa (D-112); proponer al dueño dos o tres direcciones con su costo en contraste, área táctil y complejidad sigue siendo útil para repartir la carga de revisión.

## Known Gaps

- Iconografía decidida: SVG en línea, trazo de 1,75 px, 20 px, sin dependencia externa.
- No hay modo oscuro definido.
- Movimiento portado desde Hanami (duración de entrada 280–360 ms, pausa ma, escalonado de 40 ms); la celebración de
  la ambulancia está implementada (D-113) y no tiene sonido.
- Port Hanami completo: tokens, primitivas y shells, y las vistas de autenticación, inicio, consola, solicitudes,
  camas, indicadores, exportación, administración y PWA usan el vocabulario de `src/components/ui/clases.ts`.
- Duraciones de la celebración (1,1 s y 1,4 s) viven literales en `global.css` sin token de movimiento; quedan
  fijadas como decisión en D-113.
- Precarga de Source Sans 3 Variable (subconjunto Latin `.woff2`) mediante `<link rel="preload" as="font" ... crossorigin />`
  en `BaseLayout.astro` y `sin-conexion.astro`; su disponibilidad sin conexión en la PWA sigue garantizada por el
  precache del build (D-95).
- El diseño offline de la PWA no ha sido revisado por usuarios (F6).

## Atribución

Estructura basada en la especificación alfa de diseño de Google Labs. Las secciones adicionales Responsive Behavior, Iteration Guide y Known Gaps se adaptan de Cal; las escalas nombradas y los botones amplios toman inspiración de Uber. El diseño, los tokens y la paleta de Kintumed son propios. El siguiente texto MIT se reproduce íntegro desde VoltAgent/awesome-design-md:

La tipografía Source Sans 3 se distribuye con @fontsource-variable/source-sans-3 bajo la SIL Open Font License 1.1. Aviso de copyright del paquete:

Google Inc.

El texto de la SIL Open Font License 1.1 se reproduce íntegro desde el paquete @fontsource-variable/source-sans-3:

SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.

MIT License

Copyright (c) 2026 VoltAgent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
