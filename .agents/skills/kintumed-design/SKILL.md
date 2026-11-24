---
name: kintumed-design
description: Úsala al crear o cambiar UI, componentes, estilos, pantallas o textos de interfaz de la consola y la PWA; exige DESIGN.md, contraste AA, objetivos táctiles de 44 px y revisar todos los estados aplicables.
metadata:
  author: Kintumed
  version: "1.1.0"
---

# Skill de diseño Kintumed

Aplica al diseñar la consola de escritorio y la PWA móvil, usada por tripulaciones con guantes y en movimiento.
`DESIGN.md` contiene los valores; esta skill define el proceso y sus comprobaciones.

## Reglas

- Usa exclusivamente tokens definidos en `DESIGN.md`; no escribas valores hexadecimales inline. Si falta un token, propónlo allí antes de usarlo.
- Usa `{typography.family}` para títulos y cuerpo, `{typography.body}` y `{typography.input}` (mínimo 16 px) para cuerpo y campos, y `{typography.figures}` para cifras tabulares.
- Las CTA primarias usan `{colors.primary}`.
- Conserva los cuatro grupos de estado y sus etiquetas textuales: pendiente (`registrada`, `en_gestion_cama`), activo (`programada`, `despachada`, `en_curso`), finalizado (`entregada`, `cerrada`) y alerta (`suspendida`, `rechazada`); el color nunca es el único indicador.
- El texto tiene contraste mínimo 4.5:1; los bordes de inputs y el foco, mínimo 3:1 contra fondos adyacentes.
- Elige una forma de control coherente por componente; píldoras, rectángulos u otra forma consistente son decisión del diseñador, y no mezcles formas dentro del mismo componente (D-112).
- Mantén objetivos táctiles de al menos 44 px y un foco visible con `{components.focus_ring.width}`, `{components.focus_ring.color}` y `{components.focus_ring.offset}`.
- Presenta una acción primaria por pantalla y hasta cuatro opciones visibles por decisión.
- Deshabilita el botón durante una acción asíncrona y muestra el progreso con texto.
- Deja al menos `{spacing.xs}` entre objetivos táctiles.
- Ninguna acción depende solo de gesto, hover o deslizamiento.
- Da nombre accesible a cada control de solo icono y agrega un enlace para saltar al contenido en la consola.
- No saltes niveles de encabezado; al cambiar de vista, mueve el foco al contenido principal.
- Usa el tipo de campo y `autocomplete` adecuados.
- Asocia errores de campo mediante `aria-invalid`, `aria-describedby` y `role="alert"`.
- Cubre reposo, foco visible, pulsado, deshabilitado, carga, error, éxito, vacío, sin permiso y sin conexión cuando apliquen.
- El movimiento confirma cambios o guía atención; duraciones, propiedades animadas y bucles decorativos son decisión del diseñador (D-112), con CSS/Tailwind primero y movimiento JS solo con `motion`, en islas o scripts cliente, nunca en SSR. `prefers-reduced-motion` es obligatorio: quita el desplazamiento y conserva color y opacidad.
- No uses emojis como iconos. Los gradientes, texto con degradado, efectos de cristal y sombras decorativas son decisión de diseño (D-112).
- No pongas texto gris sobre fondos de color; usa `{colors.ink}` sobre el fondo tenue del grupo.
- Usa tokens para el espaciado y `gap` entre elementos hermanos.
- No anides tarjetas ni repitas cuadrículas idénticas de tarjetas.
- Muestra métricas solo con datos reales.
- Permite reflujo a 320 px sin scroll horizontal y texto al 200 %; nunca bloquees el zoom.
- Mapea tokens a Tailwind 4 `@theme`; no uses valores arbitrarios como `w-[...]` o `text-[...]`.
- Establece un punto de énfasis por pantalla; los efectos no sustituyen una estructura clara.
- Reserva espacio para avisos y contenido tardío para evitar saltos.

## Flujo

1. Lee todo `DESIGN.md`. Si la tarea toca un elemento de Known Gaps marcado PENDIENTE, detente y consulta al dueño; no elijas el valor.
2. Antes de diseñar, define el objetivo, el rol (`operadora`, `gestor_cama`, `tripulacion`, `jefatura`, `admin`, `auditor`), el contexto (escritorio, guantes, movimiento) y la acción primaria.
3. Reutiliza componentes. Extrae uno a partir de tres usos o cuando lo pida el dueño. Crea tokens solo con significado semántico.
4. Implementa con tokens mapeados a Tailwind 4 `@theme` en `src/styles/global.css`. Ese archivo hoy solo importa Tailwind; consulta Known Gaps.
5. Cubre los estados aplicables de cada componente: reposo, foco visible, pulsado, deshabilitado (con texto o atributo `disabled`, no solo opacidad), carga, error, éxito, vacío, sin permiso y sin conexión. Si un estado carece de token, márcalo PENDIENTE en `DESIGN.md`.
6. Verifica manualmente; no hay gate de CI.
   - Ejecuta `rg -n "#[0-9a-fA-F]{3,8}\b"` en los archivos tocados: no debe haber coincidencias fuera de `DESIGN.md` y el archivo `@theme`.
   - Calcula el ratio WCAG 2.2 de cada par de texto nuevo (luminancia relativa): mínimo 4.5:1 para texto y 3:1 para bordes y foco.
   - Comprueba que los objetivos midan al menos 44 px.
   - Comprueba que el orden de tabulación coincida con el visual y que el foco sea visible.
   - Comprueba zoom al 200 % y ancho de 320 px sin scroll horizontal.
   - Activa movimiento reducido y comprueba que nada dependa solo del movimiento.
   - Si cambió código, ejecuta `pnpm check`, `pnpm lint` y `pnpm test`.
   - La revisión visual es recomendada, nunca obligatoria.

## Textos de interfaz

- Etiqueta acciones con verbo y objeto: «Guardar cambios», no «Aceptar».
- Muestra siempre una acción visible para cancelar en los diálogos.
- Nombra la acción y su consecuencia en las confirmaciones; nunca uses «¿Estás seguro?».
- Explica en errores la causa, cómo corregirla y el rango válido cuando exista. Ejemplo: «El puntaje Glasgow debe estar entre 3 y 15».
- Explica en vistas vacías qué aparecerá y por qué; indica el siguiente paso solo si el rol puede actuar.
- En vistas sin permiso, explica el motivo y cómo solicitar acceso.
- Usa solo los términos de `DESIGN.md` para estados y sincronización.
- Nunca muestres identificadores como `en_gestion_cama` o un UUID como texto.
- Usa registro formal de usted en mensajes, advertencias y errores; emplea imperativos como «Verifique», «Ingrese», «Inicie» y «Recargue».
- Escribe las acciones y etiquetas de botones en infinitivo, por ejemplo «Iniciar sesión», «Cerrar sesión» y «Guardar cambios».
- Se permiten enunciados sin pronombre, como «Falta el código de paciente.»
- No uses tuteo ni conjugaciones informales. En mensajes de error, evita fórmulas de cortesía, humor y signos de exclamación.

## Revisión a demanda

Hazla solo cuando la pida el dueño. Puntúa las diez heurísticas de Nielsen de 0 a 4 y aplica la revisión de carga cognitiva de ocho puntos. Informa cada hallazgo con severidad P0 (bloquea la tarea) a P3 (pulido) y referencia `archivo:línea`. Evalúa a una persona de tripulación con guantes e interrupciones, a una persona usuaria de teclado y lector de pantalla, y a alguien que recarga a mitad del flujo. No es un gate.

## Fuera de alcance sin decisión

No uses la marca ni el logo del hospital ni catálogos externos de estilos sin decisión del dueño. La paleta, las tipografías, el modo oscuro, las animaciones celebratorias y los gráficos nuevos son decisión del diseñador (D-112).

## Fuentes externas

No ejecutes scripts ni instales paquetes para esta skill. Si una idea proviene de otra fuente, reescríbela en español; no copies texto.
