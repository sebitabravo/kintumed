---
version: "alpha"
name: "Kintumed"
description: "Sistema visual para la consola web y la PWA de coordinación de traslados de pacientes."
colors:
  ink: "#111111"
  body: "#374151"
  muted: "#6b7280"
  canvas: "#ffffff"
  surface_soft: "#f8f9fa"
  hairline: "#e5e7eb"
  primary: "#111111"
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
  family: "Inter, sans-serif"
  body: "16px"
  input: "16px"
  heading_large: "28px"
  heading_medium: "22px"
  heading_small: "18px"
  caption: "13px"
  regular: 400
  medium: 500
  semibold: 600
  figures: "font-feature-settings: \"tnum\""
rounded:
  control: "8px"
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
---

## Overview

Kintumed es un prototipo académico para coordinar traslados de pacientes con datos sintéticos. Incluye una consola web de escritorio y una PWA móvil para equipos de traslado. Este documento define tokens y patrones visuales compartidos; no sustituye requisitos funcionales ni autoriza el uso clínico.

## Colors

El color primario es negro `{colors.primary}` para acciones principales y foco. El texto normal usa `{colors.body}` y el texto secundario `{colors.muted}` sobre `{colors.canvas}`. `{colors.surface_soft}` separa superficies; `{colors.hairline}` es únicamente decorativo y nunca se usa como borde de campo. Los bordes de campos y componentes deben contrastar al menos 3:1 con cada fondo adyacente; usar `{colors.input_border}` o un color más oscuro. Todo texto debe alcanzar 4.5:1 como mínimo.

Los estados se identifican siempre con texto, además de su fondo y acento decorativo:

| Grupo | Estados | Fondo | Acento decorativo |
|---|---|---|---|
| Pendiente | `registrada`, `en_gestion_cama` | `{colors.status.pending.background}` | `{colors.status.pending.accent}` |
| Activo | `programada`, `despachada`, `en_curso` | `{colors.status.active.background}` | `{colors.status.active.accent}` |
| Finalizado | `entregada`, `cerrada` | `{colors.status.finished.background}` | `{colors.status.finished.accent}` |
| Alerta | `suspendida`, `rechazada` | `{colors.status.alert.background}` | `{colors.status.alert.accent}` |

Los acentos semánticos son decorativos: no usarlos como color de texto sobre blanco ni depender del color para comunicar significado. El texto del estado es `{colors.ink}` sobre el fondo pálido de su grupo.

## Typography

La familia es `{typography.family}` para títulos y cuerpo. Se carga con @fontsource-variable/inter, así que funciona sin conexión. **Propuesta:** escala operativa con cuerpo y campos de `{typography.body}` o más, títulos de `{typography.heading_large}`, `{typography.heading_medium}` y `{typography.heading_small}`, y leyendas de `{typography.caption}`. Usar pesos `{typography.regular}`, `{typography.medium}` y `{typography.semibold}` según jerarquía, sin sacrificar legibilidad. En tablas, activar figuras tabulares con `{typography.figures}` para facilitar la comparación de datos.

## Layout

**Propuesta:** en móvil (<768 px), priorizar la PWA de equipos de traslado con una sola columna y acciones alcanzables; en tableta (768–1023 px), permitir una composición compacta; en escritorio (>=1024 px), priorizar la consola web. Usar la escala de espaciado basada en 4 px: `{spacing.xxs}`, `{spacing.xs}`, `{spacing.sm}`, `{spacing.md}`, `{spacing.lg}`, `{spacing.xl}` y `{spacing.xxl}`. La densidad nunca debe reducir el área táctil mínima.

### Navegación por rol

El middleware permite estas rutas protegidas por rol: `operadora`: `/consola`; `gestor_cama`: `/consola`; `tripulacion`: `/pwa`; `jefatura`: `/consola`; `admin`: `/admin`, `/consola` y `/pwa`; `auditor`: `/consola`. La ruta `/logout` está disponible para toda sesión autenticada y no es una opción de navegación. No ofrecer un selector de rol en la interfaz: mostrar únicamente las rutas permitidas y nunca presentar rutas bloqueadas como enlaces activos.

La comparación con la Tabla 20 del Informe 2 queda pendiente de confirmar porque no se localizó el documento fuente en el repositorio accesible. D-15 establece que `auditor` hereda de Jefatura solo lectura en todas las tablas, incluida auditoría; esto no amplía sus rutas más allá de las permitidas por el middleware.

## Elevation & Depth

Separar niveles principalmente mediante superficies, bordes y espaciado, no mediante sombras pesadas. La superficie general usa `{colors.canvas}` y superficies secundarias `{colors.surface_soft}`. Reservar `{colors.hairline}` para separadores decorativos de bajo énfasis; los controles interactivos requieren bordes con contraste suficiente.

**Propuesta:** no usar sombras decorativas ni gradientes. Las capas siguen una escala fija: menú, barra fija, diálogo, aviso y tooltip, sin valores de z-index arbitrarios.

### Movimiento

**Propuesta:** el movimiento solo confirma un cambio de estado o guía la atención. Usa `transform` y `opacity`, sin rebote ni elasticidad. Respeta `prefers-reduced-motion`: ningún estado depende solo del movimiento y una transición no bloquea la interacción. Las duraciones y curvas no tienen token: PENDIENTE de decisión del dueño (Known Gaps).

## Shapes

Botones e inputs son rectangulares con radio `{rounded.control}`; no usar acciones en forma de píldora. El foco de teclado se representa con un anillo de `{components.focus_ring.width}` de `{components.focus_ring.color}`, separado `{components.focus_ring.offset}` del elemento. Los botones e iconos interactivos deben tener un objetivo táctil mínimo de `{components.button.min_height}` en la consola y la PWA.

## Components

### Acciones y campos

Las acciones primarias usan `{colors.primary}` con texto `{colors.canvas}`; las acciones secundarias conservan una silueta rectangular y jerarquía clara. Botones y campos tienen al menos `{components.button.min_height}` de alto, radio `{components.button.radius}` y separación conforme a la escala. El borde de campo es `{components.input.border}`. Los mensajes de validación describen el problema y el rango válido cuando corresponda, por ejemplo: «El puntaje Glasgow debe estar entre 3 y 15».

**Propuesta:** una acción primaria por pantalla y hasta cuatro acciones visibles por decisión; el resto va a un menú. Los objetivos táctiles se separan al menos `{spacing.xs}`. Una acción asíncrona deshabilita su botón mientras espera y muestra su progreso con texto. Cada campo tiene etiqueta visible; el placeholder nunca la reemplaza. La validación ocurre al salir del campo; al enviar, un resumen enlaza cada error y el foco va al primero. Un error se muestra con texto, nunca solo con borde o color.

**Propuesta:** el reposo usa `{colors.primary}` con texto `{colors.canvas}`; hover y pulsado usan `{colors.body}`; deshabilitado usa `{colors.muted}` con texto que indique que la acción está en curso y el atributo `disabled`; el foco sigue Shapes. Las vistas actuales no usan transiciones de color.

### Estados operativos

Mostrar la etiqueta textual del estado junto al tratamiento visual de su grupo: pendiente, activo, finalizado o alerta. No sustituir texto por color, icono o abreviatura ambigua. El texto de estado usa `{colors.ink}` sobre el fondo del grupo correspondiente.

**Propuesta:** las vistas tienen estados propios: carga indica qué se carga; vacío dice qué aparecerá y por qué, con un siguiente paso solo si el rol puede actuar; sin permiso explica el motivo y cómo pedir acceso; error de carga dice qué pasó y ofrece reintentar. Reposo, foco, pulsado y deshabilitado se distinguen con texto o atributo, no solo con opacidad.

### Tablas e inbox

La bandeja de solicitudes presenta identificadores, estado y datos operativos en columnas escaneables. Alinear cifras de forma consistente y usar `{typography.figures}` para valores tabulares. En pantallas estrechas, transformar la tabla en una lista de tarjetas legible en lugar de comprimir columnas hasta perder contexto.

**Propuesta:** las columnas numéricas se alinean a la derecha y el orden se indica con `aria-sort`. Las listas de 50 registros o más se paginan. Un error de carga ofrece reintentar.

### Sin conexión y confirmación

Cuando la PWA esté sin conexión, mostrar un aviso textual persistente sobre el estado de conectividad y las solicitudes pendientes de sincronización; no indicar sincronización completada hasta confirmarla. Para cerrar sesión, usar una pantalla de confirmación con dos botones, «Cancelar» y «Cerrar sesión», de acuerdo con D-27. El orden visual y el de tabulación coinciden.

### Cola offline y sesión

Cada estado de sincronización tiene texto: `pendiente de sincronizar` para un evento en la cola local del dispositivo; `sincronizado` solo cuando el servidor lo acepta; y `en revisión` cuando llega el mismo UUID con contenido distinto (KIN-018). Nunca descartar ese evento en silencio. El aviso de falta de conexión debe ser visible y no bloquear el registro local. Antes del cierre por expiración de sesión, avisar y ofrecer una recuperación explícita; contemplar además la pérdida del dispositivo y la revocación de sesión desde consola en un plazo máximo de una hora, según el requisito del Informe 2. El cierre de sesión conserva la confirmación de dos botones de D-27; no agregar un contador de eventos pendientes, que sigue pendiente de KIN-017.

## Do's and Don'ts

- **Sí:** usar los tokens de este documento; todo texto cumple contraste mínimo 4.5:1.
- **Sí:** mensajes en usted («Verifique su correo electrónico») y acciones en infinitivo («Guardar cambios»); sin tuteo.
- **Sí:** asegurar al menos 3:1 en bordes de inputs y componentes respecto de los fondos adyacentes.
- **Sí:** mantener objetivos de botones e iconos de al menos 44 px y mostrar texto para los cuatro grupos de estado.
- **Sí:** mostrar el foco con anillo de 2 px negro y offset de 2 px.
- **No:** introducir hexadecimales en componentes o estilos; si falta un token, proponerlo primero en este documento.
- **No:** usar `{colors.hairline}` como borde de input, usar acentos semánticos como texto sobre blanco, ni comunicar estado solo mediante color.
- **No:** usar controles tipo píldora ni reducir objetivos táctiles por densidad.

**Propuesta:** reglas nuevas, pendientes de aprobación del dueño:

- **Sí:** textos de error que dicen qué pasó y cómo corregirlo, sin culpar a la persona usuaria.
- **Sí:** iconos interactivos con nombre accesible y títulos en orden sin saltos.
- **No:** gradientes, texto con degradado, efectos de cristal, sombras decorativas ni emojis como iconos.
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

**Propuesta:** ante un cambio visual grande, propón al dueño dos o tres direcciones con su costo en contraste, área táctil y complejidad, antes de implementar.

## Known Gaps

- Iconografía aún no decidida.
- No hay modo oscuro definido.
- Duraciones y curvas de transición sin token: PENDIENTE de decisión del dueño, para vistas futuras; las vistas actuales no usan transiciones.
- Indicador de carga: el login muestra el estado en el botón al enviar; el umbral para vistas futuras está PENDIENTE.
- Estados de hover y pulsado de inputs sin token: PENDIENTE.
- Leyenda con `{typography.caption}` de 13 px en la PWA: PENDIENTE de confirmar, porque se estudia un mínimo de 14 px en móvil.
- Precarga de Inter en el service worker de la PWA: queda en KIN-016.
- Tokens sin mapear a `@theme` en `src/styles/global.css`, que hoy solo importa Tailwind: PENDIENTE de implementación.
- El diseño offline de la PWA no ha sido revisado por usuarios (F6).
- No hay mockups.

## Atribución

Estructura basada en la especificación alfa de diseño de Google Labs. Las secciones adicionales Responsive Behavior, Iteration Guide y Known Gaps se adaptan de Cal; las escalas nombradas y los botones amplios toman inspiración de Uber. El diseño, los tokens y la paleta de Kintumed son propios. El siguiente texto MIT se reproduce íntegro desde VoltAgent/awesome-design-md:

La tipografía Inter se distribuye con @fontsource-variable/inter bajo la SIL Open Font License 1.1. Aviso de copyright del paquete:

Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) Inter-Italic[opsz,wght].ttf: Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)

El texto de la SIL Open Font License 1.1 se reproduce íntegro desde el paquete @fontsource-variable/inter:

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
