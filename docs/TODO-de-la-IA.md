# TODO de la IA

Estado al 13-nov-2026. Aquí quedan solo lo que **no se cierra con código** (pendientes humanos y bloqueos externos), las
limitaciones aceptadas con su motivo y las notas técnicas vigentes. El historial de decisiones está en
`docs/decisiones.md`; el de cada issue, en sus comentarios y PR.

## Cerrado en la auditoría de deuda (13-nov-2026)

Se auditaron KIN-000 a KIN-025, KIN-028, KIN-039, #124 y #125 contra los Informes 1 y 2, `docs/` y el código, y se
corrigió todo lo que tenía base en los Informes o en un estándar. Lo que los Informes no definían se resolvió con
estándares (D-107): rangos de medición de monitores multiparamétricos y glucómetros para los signos vitales, y
`ON DELETE RESTRICT` literal de la sección 3.4.

- Cierre de la atención (CU-21, CU-23, RF-38), con completitud calculada en la base (D-106), fecha de programación
  (RF-25, CU-06) y pantalla de despacho en la consola (CU-07, Tabla 15).
- Cola de sync: espera de 5 s, 15 s, 45 s… hasta 5 min (CU-22 2a), orden por atención mientras un evento espera su
  reintento, descarte de eventos en revisión y UUID de dispositivo en cada envío (Anexo A).
- Entrega: observación obligatoria si el receptor no firma conformidad (CU-20 3a). Incidente: descripción con filtro
  anti-RUN y anti-nombre (RF-37, Tabla 56). Signos: rangos de plausibilidad para presión, FR, HGT y temperatura.
- Alta: requerimientos y condiciones del paciente (CU-02 paso 3, SP 1.1).
- Base de datos: el cliente no escribe `atencion_traslado.estado` ni `cerrada_en`; control, incidente y entrega directos
  respetan la ventana de estados del sync; RLS forzado en las 33 tablas; las 45 claves foráneas usan `ON DELETE
  RESTRICT`; `evento.origen` solo admite `web`, `pwa` o `sistema` (Tabla 20).
- Bandeja: el filtro de propietario sale del mismo mapa que la etiqueta. Historial: etiquetas y orden causal de los
  eventos de KIN-024/025, y estado reconstruido solo desde eventos de la solicitud.
- PWA: reintento tras volver la red con sonda al servidor (#124) y página sin conexión que vuelve sola (#125).
- Pruebas: CP-17 contra la base y no contra la función probada, paginación de cuentas determinista, regresiones para
  cada defecto corregido.

## Auditoría de issues (24-nov-2026)

Ninguna issue cerrada quedó sin trabajo en el repo: las 35 cerradas con código tienen implementación y prueba. Huecos
parciales detectados y su estado:

- #22: falta la instalación física en Android (humano).
- #25: CP-05 sin ejecutar y P-1/P-2 de D-104 por confirmar.
- #26: CP-05 y CU-23 con conflicto de mapeo.
- #29: la corrida en CI quedó bloqueada por la cuota de Actions (D-114).
- #124: causa del flake sin confirmar sin artifacts de CI; en local 445 verdes.
- #125: E2E del retorno desde el fallback agregado hoy.

#20 (criterios del issue sin tildar al cerrarlo) y #12 (huella md5 desactualizada frente a
`tests/integration/seed.test.ts`) son brechas de registro, no de código: quedan anotadas para corregir en el issue, no
en el repo. #7: el banner de RF-21 ya no existe por D-26; es un criterio obsoleto, no un faltante.

## Pendientes humanos (no se cierran con código)

Cada uno tiene dueño y no se inventa una resolución.

1. **CI de GitHub Actions sin cuota** (titular de la cuenta GitHub). Cada job muere al segundo sin ejecutar pasos y el
   check-run declara: «The job was not started because recent account payments have failed or your spending limit needs
   to be increased». El CI quedó en modo manual (D-114, commit `de729dc`): `ci.yml` hoy solo corre por
   `workflow_dispatch`; los disparos de `push` y `pull_request` se retiraron con los siete jobs intactos y los pasos
   para volver atrás están en el comentario inicial del propio archivo.
   - Pendiente concreto: revisar «Billing & plans» (pagos fallidos o subir el spending limit) y reactivar el CI con los
     disparos automáticos según ese comentario.
   - Mientras tanto el gate es local: `pnpm check`, `pnpm lint`, `pnpm test`, `pnpm build` y las suites e2e; los PR se
     mergean con `--admin` declarando la evidencia.
   - Con cuota: correr los jobs `integration` y `e2e` y retirar el reintento del flake de `playwright.config.ts` solo
     después de varias corridas verdes.
2. **Licencia (D-16).** Comunicación a la Dirección de Transferencia Tecnológica de INACAP **antes del 7-dic-2026**
   (Política de PI, §5.4) y conformidad escrita de Luis Huiriqueo como coautor (Ley 17.336, art. 23; hoy consta por
   WhatsApp). El repositorio no debe publicarse ni transferirse (KIN-040) antes.
3. **Claves y catálogos (KIN-042, D-31).** Claves 3, 5, 7/1 y 8, la expansión de «S. T» y CAT, la equivalencia del tipo
   de móvil AEROMÉDICO y la activación de la clave 11. No se cargan hasta que la unidad las confirme.
4. **Gate G0 (KIN-043) y RFC-001 (KIN-041).** Autorización para evaluar con funcionarios del HHHA y resolución con el
   docente y la contraparte. Sin G0 no se convoca a funcionarios del HHHA; no hay uso clínico ni conexión al hospital.
   - **Protocolo y consentimiento (KIN-035, #41):** [Versión para firma](protocolo-evaluacion.md). G0 sigue sin
     aprobación; en su ausencia corresponde el respaldo con estudiantes de la carrera, revisión heurística y
     escenarios sintéticos completos. Antes de convocar, registrar la decisión de #47, completar los campos
     aplicables y obtener la firma docente (también la de la unidad del HHHA si se habilita A). No se ha ejecutado.
5. **Datos reales.** Ninguna planilla ni fila real entra al repositorio. Cargar agregados reales exige excepción escrita
   del dueño y acuerdo del HHHA; la especificación de columnas del Excel de la unidad (KIN-027) la entrega quien tenga la
   planilla, sin filas.
6. **Sustentabilidad y base legal (KIN-045).** [Evaluación y fuentes](sustentabilidad.md). Resuelto el 24-nov-2026:
   se incorporó la cita del artículo 16 bis y se actualizó la vigencia de la Ley N.º 21.719 tras la Ley N.º 21.855.
   El docente o asesor jurídico aún debe cotejar el inciso 2, letra c), del artículo 16 bis y el artículo 16
   quinquies, y revisar anonimización y seguridad. La eventual excepción no sustituye G0. El docente debe registrar
   la revisión de las cinco evaluaciones y su fecha.
7. **Cuenta E2E de tripulación para CP-05** (`E2E_TRIPULACION_CLAVE`, dueño; `docs/configuracion-supabase.md`, «Cuenta
   E2E de tripulación»). Sin ella `tests/e2e/fat.spec.ts` falla a propósito.
8. **Acceso demo a la consola.** La semilla crea las 9 filas de `usuario` pero no las cuentas de Supabase Auth; el dueño
   elige el mecanismo de acceso sin contraseña en el repo.
9. **Instrucción operativa a la unidad (D-57).** En el texto libre de alta, rechazo y cama usar solo códigos sintéticos
   (`PAC-0001`), nunca nombres ni RUT reales. Responsable: dueño con la operadora.
10. **Protección de ramas.** Aplicada el 18-oct-2026 (D-45); el dueño confirma en Settings que coincide: una aprobación de
    otra persona y los checks `typecheck`, `lint`, `test`, `build` e `integration`. `windows` no es check requerido.
11. **Windows 11.** Validación real de `db:start` y del flujo completo por una persona con Windows 11 (Luis). El job
    `windows` de CI corre la suite unitaria; el stack de Supabase en Windows no está verificado.
12. **Tablero.** Activar en Project → Workflows «Item added to project» → Backlog y «Pull request merged» → Hecho; la API
    de GitHub no lo permite.
13. **Planificación.** Replanificar el cronograma con el dueño (Figura 26 del Informe 2) y confirmar con el docente la
    rotación del rol de jefe de proyecto en un equipo de dos.
14. **Reset local de la semilla.** Resuelto el 24-nov-2026 con la reconstrucción de la base local. El procedimiento
    para el próximo caso (los E2E dejan filas que el chequeo de semilla rechaza): `supabase db reset` deja la base
    vacía y después siguen los pasos 3 a 5 de `docs/configuracion-supabase.md` (`pnpm db:migrate`,
    `pnpm exec supabase migration up --db-url "$DATABASE_URL"` y `pnpm db:seed`). Toda reconstrucción destruye datos
    locales: exige confirmación contra la base local correcta; nunca contra una base remota.
15. **Videos de KIN-024.** Los tres videos (≈50 MB, `docs/media/`) ya están en el historial de git; quitarlos del árbol no
    reduce el repositorio y reescribir historia no se justifica en un repositorio privado. Publicarlos fuera del repo
    es una decisión de difusión del dueño.

## Limitaciones aceptadas, con su motivo

- **Sin jitter en la espera de reintento ni corrección del reloj del dispositivo.** El Informe 2 fija la curva
  (5 s, 15 s, 45 s… 5 min) y la hora del hecho es la del dispositivo (CU-20 4a). El piloto tiene una decena de
  dispositivos: no hay estampida de reconexión que justifique desviarse de la especificación.
- **Caché de páginas PWA no se aísla por usuario.** La caché se purga al cerrar sesión y al vencer la sesión sin red
  (D-97); en un dispositivo compartido la cuenta siguiente parte con la caché vacía.
- **Registros IndexedDB v1 sin `usuarioId`.** Quedan en el almacén sin enviarse ni contarse (el índice es por usuario);
  la v1 nunca salió del entorno de desarrollo, así que no hay datos de campo que adoptar.
- **Pruebas que exigen dos builds o dos pestañas reales:** IndexedDB con una conexión retenida durante una actualización
  de esquema y actualización del Service Worker (`waiting` → `activated`) con eventos pendientes. El código de
  `blocked`, `blocking` y `terminated` existe y el build verifica el precache (`pnpm test:sw-build`); la prueba E2E
  completa necesita desplegar dos versiones y se hará en el piloto.
- **Fallback `/pwa/sin-conexion` sin red en E2E.** El Service Worker de desarrollo no precachea la página; el build sí
  (`scripts/pwa/verificar-sw.mjs`) y el reintento tiene prueba de contrato.
- **Tripulación sin cola local.** Si IndexedDB no abre, los hitos usan el endpoint en línea y el cierre se envía directo
  a `/api/sync`; ambos necesitan señal.
- **Nombre del receptor.** Solo pasa el filtro de RUN, por diseño de D-14; un nombre de persona sin marcador no se
  detecta (residual D-57, igual que en el cargo y las observaciones).
- **Control de signos con la atención entregada** (D-106, amplía D-104 P-1): confirmado por el dueño el 13-nov-2026.

## Notas técnicas vigentes

- **Semilla.** `pnpm db:seed` carga catálogos y 200 casos sintéticos con semilla fija. Las filas de `evento` y
  `hito_atencion` son permanentes (append-only): para limpiar hay que reconstruir la base local; `supabase db reset`
  directo no sirve porque aplica las migraciones antes que Drizzle. Los ids de catálogo del dataset usan 9001+.
- **Orden de verificación local.** `pnpm check`, `pnpm lint`, `pnpm test:coverage`, `pnpm test:pwa-icons`,
  `pnpm test:sw-build`, `pnpm build`, después `pnpm test:integration` y por último `pnpm test:e2e` (los E2E escriben
  sobre filas sembradas, pero desde `62059ab` cada spec aísla sus datos de lo acumulado en la base local y ya no
  falla por corridas previas; el selector muerto de la hamburguesa en `matriz-roles.spec.ts` se corrigió en esta
  misma ronda (24-nov-2026) hacia la franja móvil del rediseño, con la verificación y el umbral de 44 px intactos).
- **Regla de imports del dominio.** El guard local no emite diagnóstico propio para `import x = require(...)` hacia un
  adaptador; el ESLint predeterminado ya rechaza `require`, así que no es un escape real. Agregar una prueba explícita
  si se amplía la regla.
- **Monitoreo.** `src/repo-guardas.test.ts` tuvo una medición aislada de 20 s sin reproducir (13 corridas locales,
  la más lenta 461 ms). Reabrir si aparece en CI con logs.
- **KPI-P6 / SLA-03 (KIN-027).** El cálculo de días hábiles para la entrega del registro estadístico usa solo
  lunes–viernes en zona `America/Santiago`; no incluye feriados chilenos hasta que el dueño entregue un calendario
  acordado con la unidad.

## Fuera de alcance: trabajo futuro (no es deuda)

Los issues abiertos KIN-026 a KIN-047 (KPI, exportación, auditoría paginada, health check, k6, axe en todas las páginas,
backup, despliegue, evaluación, documentación final, tag v1.0.0, política de logout offline) son trabajo futuro del
plan; el repo pide un issue a la vez y sin inventar alcance. Excepción: KIN-029 (auditoría paginada) quedó
implementado en esta rama (24-nov-2026); el issue sigue abierto y se cierra con su revisión y PR.
