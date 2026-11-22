---
version: "alpha"
name: "Kintumed"
description: "Sistema visual para la consola web y la PWA de coordinación de traslados de pacientes."
colors:
  ink: "#111111"
  body: "#374151"
  muted: "#5b6572"
  canvas: "#ffffff"
  surface_soft: "#f4f6f8"
  hairline: "#dfe6ec"
  brand: "#0f69b4"
  brand_strong: "#045282"
  brand_soft: "#e8f1fa"
  navy: "#102d46"
  navy_soft: "#1b3c5a"
  navy_text: "#dbe7f1"
  navy_muted: "#c9d9e8"
  primary: "#0f69b4"
  primary_strong: "#045282"
  focus: "#111111"
  input_border: "#6b7280"
  status:
    pending:
      background: "#fffbeb"
      accent: "#f59e0b"
    active:
      background: "#eff6ff"
      accent: "#3b82f6"
    finished:
      background: "#ecfdf5"
      accent: "#10b981"
    alert:
      background: "#fef2f2"
      accent: "#ef4444"
typography:
  family: "Source Sans 3, sans-serif"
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
  figures: "font-feature-settings: \"tnum\""
rounded:
  control: "8px"
  surface: "12px"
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
    radius: "8px"
  input:
    min_height: "44px"
    radius: "8px"
    border: "{colors.input_border}"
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
  auth_split:
    brand_width: "1.05fr"
    height: "580px"
  topbar:
    min_height: "56px"
motion:
  fast: "120ms"
  press: "160ms"
  base: "180ms"
  slow: "240ms"
  progress: "240ms"
  pulse: "240ms"
  distance: "4px"
  lift: "2px"
  logo_scale: "1.04"
  ease_standard: "cubic-bezier(0.23, 1, 0.32, 1)"
---

## Overview

Kintumed es un prototipo académico para coordinar traslados de pacientes con datos sintéticos. Incluye una consola web de escritorio y una PWA móvil para equipos de traslado. Este documento define tokens y patrones visuales compartidos; no sustituye requisitos funcionales ni autoriza el uso clínico.

Dial: ENERGY 1 / RHYTHM 1 / MOTION 2 (sobriedad institucional gobCL y estructura predecible por tarea operativa); el tope duro de 240 ms para las transiciones quedó derogado por D-112 y las duraciones son decisión del diseñador.

## Colors

El color de marca es azul institucional `{colors.brand}`, tomado del tema gobCL que usa el sitio del Hospital Dr. Hernán Henríquez Aravena (`#0f69b4` en su hoja de estilos). Las acciones principales usan `{colors.primary}` con texto `{colors.canvas}` y su estado hover y pulsado usa `{colors.primary_strong}`. `{colors.brand_soft}` identifica la navegación activa y los fondos de iconos. La barra lateral de la consola usa `{colors.navy}` con texto `{colors.navy_text}`; el elemento activo usa `{colors.brand}` con texto `{colors.canvas}`. El texto normal usa `{colors.body}` y el texto secundario `{colors.muted}` sobre `{colors.canvas}`. `{colors.surface_soft}` es el fondo general de la consola; las tarjetas usan `{colors.canvas}` y `{colors.hairline}` como separador decorativo, nunca como borde de campo. Los bordes de campos y componentes deben contrastar al menos 3:1 con cada fondo adyacente; usar `{colors.input_border}` o un color más oscuro. Todo texto debe alcanzar 4.5:1 como mínimo; `{colors.muted}` no se usa sobre `{colors.surface_soft}` ni sobre fondos tenues de estado, donde se prefiere `{colors.body}`.

Los estados se identifican siempre con texto, además de su fondo y acento decorativo:

| Grupo | Estados | Fondo | Acento decorativo |
|---|---|---|---|
| Pendiente | `registrada`, `en_gestion_cama` | `{colors.status.pending.background}` | `{colors.status.pending.accent}` |
| Activo | `programada`, `despachada`, `en_curso` | `{colors.status.active.background}` | `{colors.status.active.accent}` |
| Finalizado | `entregada`, `cerrada` | `{colors.status.finished.background}` | `{colors.status.finished.accent}` |
| Alerta | `suspendida`, `rechazada` | `{colors.status.alert.background}` | `{colors.status.alert.accent}` |

Los acentos semánticos son decorativos: no usarlos como color de texto sobre blanco ni depender del color para comunicar significado. El texto del estado es `{colors.ink}` sobre el fondo pálido de su grupo.

## Typography

La familia es `{typography.family}` para títulos y cuerpo. Se carga con @fontsource-variable/source-sans-3, así que funciona sin conexión. **Propuesta:** escala operativa con cuerpo y campos de `{typography.body}` o más, títulos de `{typography.heading_large}`, `{typography.heading_medium}` y `{typography.heading_small}`, etiquetas de `{typography.label}` y leyendas de `{typography.caption}`. Usar pesos `{typography.regular}`, `{typography.medium}` y `{typography.semibold}` según jerarquía, sin sacrificar legibilidad. En tablas, activar figuras tabulares con `{typography.figures}` para facilitar la comparación de datos.

**Decisión (21-oct-2026):** `{typography.caption}` usa 13 px en escritorio y un mínimo de 14 px en móvil (<768 px), incluida la PWA. La leyenda nunca baja de 14 px en pantallas móviles. En móvil (`<768 px`), `display` ajusta a 32 px, `heading_large` a 24 px y `heading_medium` a 20 px para evitar desbordes de títulos largos en pantallas estrechas.

## Layout

**Propuesta:** en móvil (<768 px), priorizar la PWA de equipos de traslado con una sola columna y acciones alcanzables; en tableta (768–1023 px), permitir una composición compacta; en escritorio (>=1024 px), priorizar la consola web. Usar la escala de espaciado basada en 4 px: `{spacing.xxs}`, `{spacing.xs}`, `{spacing.sm}`, `{spacing.md}`, `{spacing.lg}`, `{spacing.xl}` y `{spacing.xxl}`. La densidad nunca debe reducir el área táctil mínima.

### Navegación por rol

El middleware permite estas rutas protegidas por rol: `operadora`: `/consola`; `gestor_cama`: `/consola`; `tripulacion`: `/pwa`; `jefatura`: `/consola`; `admin`: `/admin`, `/consola` y `/pwa`; `auditor`: `/consola`. La ruta `/logout` está disponible para toda sesión autenticada y no es una opción de navegación. No ofrecer un selector de rol en la interfaz: mostrar únicamente las rutas permitidas y nunca presentar rutas bloqueadas como enlaces activos.

La comparación con la Tabla 20 del Informe 2 queda pendiente de confirmar porque no se localizó el documento fuente en el repositorio accesible. D-15 establece que `auditor` hereda de Jefatura solo lectura en todas las tablas, incluida auditoría; esto no amplía sus rutas más allá de las permitidas por el middleware.

## Elevation & Depth

Separar niveles principalmente mediante superficies, bordes y espaciado, no mediante sombras pesadas. La superficie general usa `{colors.canvas}` y superficies secundarias `{colors.surface_soft}`. Reservar `{colors.hairline}` para separadores decorativos de bajo énfasis; los controles interactivos requieren bordes con contraste suficiente.

**Propuesta:** las sombras decorativas, los gradientes y las superficies de cristal son decisión de diseño (D-112). Las capas siguen una escala fija: menú, barra fija, diálogo, aviso y tooltip, sin valores de z-index arbitrarios.

### Movimiento

Sistema aprobado por el dueño (21-oct-2026). El movimiento confirma un cambio de estado, conserva la orientación o guía la atención; nunca reemplaza la información textual.

- **Navegación:** el contenido entra con opacidad de 0 a 1 y un desplazamiento de `{motion.distance}` (4 px), en `{motion.slow}` con `{motion.ease_standard}`. La barra lateral y la barra superior permanecen fijas entre páginas. La salida dura `{motion.fast}` con la misma curva. Durante la carga de la página siguiente se muestra una barra de 2 px en el borde superior.
- **Controles:** hover y pulsado cambian color o borde en `{motion.press}`; el pulsado reduce la escala al 95 %. Las tarjetas interactivas cambian el borde al pasar el puntero.
- **Tarjetas interactivas:** al pasar el puntero o recibir foco visible se elevan `{motion.lift}` con `translateY`; el movimiento dura `{motion.base}`. Con movimiento reducido conservan solo el cambio de borde.
- **Ilustración de marca:** el nodo de destino puede ampliar hasta `{motion.logo_scale}` una vez, al entrar; con movimiento reducido se conserva solo su transición de opacidad.
- **Estado pendiente:** en las vistas de detalle, el punto de `pendiente` cambia la opacidad una sola vez al aparecer, hasta `{motion.slow}`. No hay escala, pulsos continuos ni bucles decorativos; las listas no pulsan.
- **Cifras:** los conteos reales se presentan con su valor final desde el primer render. No se animan ni se reemplaza su contenido textual con valores intermedios.
- **Progreso:** la solicitud muestra pasos reales, su etiqueta textual y el número de paso; la longitud representa el paso actual sin mostrar porcentajes. No se anima mediante transformaciones.
- **Detalles:** el contenido de un `details` abierto entra solo con opacidad en `{motion.base}`; el indicador rota con `{motion.base}`.
- **Barra lateral de escritorio:** mientras se arrastra dentro del rango legible (`228px` a `360px`), sigue el puntero sin retardo; al cruzar `{components.sidebar.compact_threshold}` (`196px`) o alternar con doble clic/teclado, anima `grid-template-columns` y `width` en `{motion.slow}` (`240ms`, `{motion.ease_standard}`) hasta `{components.sidebar.min_width}` (`76px`), ocultando el texto antes de estrecharse para evitar recortes. Con `prefers-reduced-motion` pasa al estado final sin transición.

Por decisión del dueño (21-oct-2026), las animaciones existentes que usaban `{motion.progress}` o `{motion.pulse}` (600 ms) se limitaron a `{motion.slow}` (240 ms), decisión que D-112 derogó: las duraciones y propiedades animadas son del diseñador. Con `prefers-reduced-motion` se quitan desplazamientos y transforms; se conservan las transiciones de color y opacidad que comunican estado, y el estado final se muestra de inmediato.

## Shapes

La forma de los controles (rectangular, píldora u otra consistente) es decisión de diseño (D-112); los botones e inputs usan radio `{rounded.control}`. Las superficies de tarjeta y panel usan `{rounded.surface}`. El foco de teclado se representa con un anillo de `{components.focus_ring.width}` de `{components.focus_ring.color}`, separado `{components.focus_ring.offset}` del elemento; sobre `{colors.navy}` el anillo usa `{colors.canvas}`. Los botones e iconos interactivos deben tener un objetivo táctil mínimo de `{components.button.min_height}` en la consola y la PWA.

## Components

### Iconografía

Decisión del dueño (21-oct-2026): los iconos son SVG en línea, de trazo, 20 px, grosor 1,75 px y color `currentColor`; no se agrega una dependencia de iconos. Un icono nunca es el único portador de significado: siempre acompaña a texto visible o a un nombre accesible. Los iconos decorativos usan `aria-hidden="true"`.

### Acciones y campos

Las acciones primarias usan `{colors.primary}` con texto `{colors.canvas}`; las acciones secundarias conservan una silueta rectangular y jerarquía clara. Botones y campos tienen al menos `{components.button.min_height}` de alto, radio `{components.button.radius}` y separación conforme a la escala. El borde de campo es `{components.input.border}`. Los mensajes de validación describen el problema y el rango válido cuando corresponda, por ejemplo: «El puntaje Glasgow debe estar entre 3 y 15».

**Propuesta:** una acción primaria por pantalla y hasta cuatro acciones visibles por decisión; el resto va a un menú. Los objetivos táctiles se separan al menos `{spacing.xs}`. Una acción asíncrona deshabilita su botón mientras espera y muestra su progreso con texto. Cada campo tiene etiqueta visible; el placeholder nunca la reemplaza. La validación ocurre al salir del campo; al enviar, un resumen enlaza cada error y el foco va al primero. Un error se muestra con texto, nunca solo con borde o color.

**Propuesta:** el reposo usa `{colors.primary}` con texto `{colors.canvas}`; hover y pulsado usan `{colors.primary_strong}`; deshabilitado usa `{colors.muted}` con texto que indique que la acción está en curso y el atributo `disabled`; el foco sigue Shapes. Las vistas actuales solo usan transición de color en hover.

### Estados operativos

Mostrar la etiqueta textual del estado sobre el fondo semántico de su grupo (`EtiquetaEstado`, sin punto ni franja decorativa): pendiente, activo, finalizado o alerta. No sustituir texto por color, icono o abreviatura ambigua. El texto de estado usa `{colors.ink}` sobre el fondo del grupo correspondiente.

**Propuesta:** las vistas tienen estados propios: carga indica qué se carga; vacío dice qué aparecerá y por qué, con un siguiente paso solo si el rol puede actuar; sin permiso explica el motivo y cómo pedir acceso; error de carga dice qué pasó y ofrece reintentar. Reposo, foco, pulsado y deshabilitado se distinguen con texto o atributo, no solo con opacidad.

### Tablas e inbox

La bandeja de solicitudes presenta identificadores, estado y datos operativos en columnas escaneables. Alinear cifras de forma consistente y usar `{typography.figures}` para valores tabulares. En pantallas estrechas, transformar la tabla en una lista de tarjetas legible en lugar de comprimir columnas hasta perder contexto.

**Propuesta:** las columnas numéricas se alinean a la derecha y el orden se indica con `aria-sort`. Las listas de 50 registros o más se paginan. Un error de carga ofrece reintentar.

### Sin conexión y confirmación

Cuando la PWA esté sin conexión, mostrar un aviso textual persistente sobre el estado de conectividad y las solicitudes pendientes de sincronización; no indicar sincronización completada hasta confirmarla. Para cerrar sesión, usar una pantalla de confirmación con dos botones, «Cancelar» y «Cerrar sesión», de acuerdo con D-27. El orden visual y el de tabulación coinciden.

En KIN-016, el estado de conectividad muestra exactamente «Sin conexión: mostrando la última copia guardada.» si la
copia tiene menos de una hora, o «Sin conexión y sin copia vigente. Conectate a la red para ver esta ficha.» si no
existe una copia vigente. El aviso no bloquea la página ni informa sincronización o eventos pendientes; esto último
corresponde a KIN-017.

### Cola offline y sesión

Cada estado de sincronización tiene texto: `pendiente de sincronizar` para un evento en la cola local del
dispositivo; `sincronizado` solo cuando el servidor lo acepta; y `en revisión` cuando llega el mismo UUID
con contenido distinto (KIN-018). Nunca descartar ese evento en silencio. El aviso de falta de conexión debe
ser visible y no bloquear el registro local. Antes del cierre por expiración de sesión, avisar y ofrecer una
recuperación explícita; contemplar además la pérdida del dispositivo y la revocación de sesión desde consola
en un plazo máximo de una hora, según el requisito del Informe 2. El cierre de sesión conserva la confirmación de dos botones de D-27; si la cuenta tiene eventos pendientes de sincronizar en este dispositivo, la pantalla de confirmación informa la cantidad mediante un aviso informativo: con 0 pendientes, «No hay eventos pendientes de sincronizar en este dispositivo.»; con 1 pendiente, «Este dispositivo tiene 1 evento sin sincronizar. Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.»; y con N pendientes, «Este dispositivo tiene N eventos sin sincronizar. Se guardarán aquí y se enviarán cuando vuelva a ingresar con esta cuenta.». Si el almacenamiento no responde, «No se pudo acceder a la cola local. Los eventos pendientes permanecen en este dispositivo y se enviarán cuando vuelva a responder; los eventos en revisión se conservan, pero no se envían automáticamente.».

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
- **Sí:** mostrar el foco con anillo de 2 px negro y offset de 2 px.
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
- Movimiento implementado con tokens; sin bucles continuos. Revisar la percepción del pulso único en el piloto.
- Indicador de carga: el login muestra el estado en el botón al enviar; el umbral para vistas futuras está PENDIENTE.
- Estados de hover y pulsado de inputs sin token: PENDIENTE.
- Precarga de Source Sans 3 en el service worker de la PWA: queda en KIN-016.
- El diseño offline de la PWA no ha sido revisado por usuarios (F6).
- No hay mockups.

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
