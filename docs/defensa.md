# Defensa del proyecto (TIHI84): brief para el equipo

Documento de preparación para la defensa (ES4, 3.1.3 y 3.1.4) y para la demostración (ES3, 3.1.1 y 3.1.2). Es una guía
de
argumentos y de límites, no un guion para leer. Todo lo que aquí figura como evidencia tiene una ruta del repositorio o
una
sección de los informes. Lo que no se pudo verificar aparece como pendiente.

**Reglas de la defensa.** No afirmar más de lo que hay en el repositorio. Si no se sabe, decirlo y proponer el paso
siguiente.
Las cifras de costo, energía y papel son estimaciones.

## 0. Numeración y estado de las fuentes

- **Numeración de indicadores.** El repositorio usa 3.1.2.4 para innovación y 3.1.2.5 para las cinco evaluaciones. La
  guía
  (Guía de la Unidad 3 de TIHI84, con las escalas EA5 y EA6) lista tres indicadores bajo 3.1.2: innovación,
  razonabilidad y buen uso de herramientas.
  **Confirmar con el docente la numeración del EA5 antes de la defensa.** No se renumeró ningún documento.
- **ES3.** Dato a confirmar con la retroalimentación del docente: ES3 se registró como «Bueno» en 3.1.1.1 y 3.1.2.5. La
  retroalimentación del docente sobre qué faltó para
  «Excelente» no está en el repositorio: pedirla antes de la defensa.
- **Versión de ASVS.** Este brief usa ASVS 4.0.3 nivel 1 (`docs/asvs-l1.md`), reproducido desde el CSV de esa versión.
  El Informe 2 cita ASVS 5.0 como referencia; sus resultados no se trasladan a la lista 4.0.3 porque cambian los IDs.
  OWASP publica un mapeo entre versiones, aún no aplicado a esta auditoría. Ver pregunta 4 de la sección 6.
- **Piloto en Android o iOS.** El Informe 2 define el piloto sobre Android con Chrome. RNF-16 se probó en el
  simulador de Safari iOS y, el 16-dic-2026, en un Samsung Galaxy A73 5G con Android 16 y Chrome (`docs/requisitos.md`,
  «Prueba en Android físico»). Es un solo teléfono: decirlo tal cual.

## 1. ES3 · Criterio 3.1.1 · Plataformas (3.1.1.1 y argumento de negocio)

**Argumento.** Cada plataforma responde a una necesidad que la unidad expresó. El Informe 2 (Tabla 1) las resume.

| Necesidad de la unidad | Consecuencia técnica | Plataforma elegida |
|---|---|---|
| Tripulación sin computador; uso con celular | Cliente móvil táctil | PWA (Astro + Preact, Service Worker) |
| Red deficiente en la unidad (RNF-13, RNF-14) | Cola local e inserción idempotente | IndexedDB + `POST /api/sync` con UUID del dispositivo |
| Sin integración con el HHHA (ADR-06) | Sin dependencia de TIC del hospital | Vercel y Supabase gestionados |
| Solo lectura y escritura según rol | Control de acceso doble | Middleware (RBAC) + RLS en PostgreSQL |

**Por qué PWA y no app nativa.** Tabla 2 (Informe 2), puntaje ponderado: PWA 4,65; web sin conexión 3,85; React
Native/Expo 3,55;
nativa Android 3,05. La nativa gana en operación sin conexión (5 frente a 4) y en hardware (5 frente a 3), pero exige
dos bases de
código y distribuir un APK. Con dos integrantes y nueve semanas, eso no se justificó. Límite: la PWA tiene soporte más
restringido en
iOS (Informe 2, §2.1.2).

**Por qué Astro + Preact y no Next.js.** Tabla 3, puntaje ponderado: Astro + Preact 4,35; Next.js 4,15; SvelteKit 4,00;
Laravel 3,30. El criterio de mayor peso (25 %) es el JavaScript enviado al cliente, donde Astro gana 5 a 3.

**Cálculo de sensibilidad (verificado).** Diferencia Astro − Next = 2·w + Σ(resto), con los demás pesos reescalados en
proporción.
Los demás criterios suman −0,30 (experiencia −1 × 20 %, PWA +1 × 15 %, render en servidor −1 × 15 %, ecosistema −1 × 10
%).
Entonces, diferencia(w) = 2w + (1 − w)/0,75 · (−0,30) = **2,4·w − 0,4**. Con w = 25 % la diferencia es 0,20 (4,35 −
4,15). El
empate ocurre en **w = 1/6 ≈ 16,7 %**: por encima de eso, Astro gana.
Si el peso que se mueve sale solo del criterio de experiencia, la diferencia es 3·w − 0,55 y el empate queda en **w ≈
18,3 %**.
Resumen para la defensa: **Astro supera a Next.js mientras el peso del JavaScript enviado sea mayor de ≈ 17–18 %**, y el
margen
actual es 0,20 puntos.

**Lo que hay que admitir.**
- Las matrices las puntuó el propio equipo. El Informe 2 lo dice: «valoración documental del equipo, no una medición».
- El equipo conoce Next.js mejor que Astro (experiencia 5 frente a 4). Eso favorece a Next.js y está reflejado en la
  tabla.
- El 5-dic-2026, el build Vercel de `2451c60` produjo 46 chunks de cliente en `.vercel/output/static/_astro`,
  con 575.297 bytes en bruto y 181.044 bytes gzip (nivel 9, suma por archivo). El mayor chunk corresponde a
  la bandeja, con 231.267 bytes en bruto y 59.908 bytes gzip. Se reproduce con `pnpm build` seguido de
  `node scripts/perf/bundle.mjs`. El total cuenta todos los chunks del directorio. La transferencia por pantalla
  y la comparación con un build equivalente de Next.js quedan por medir.
- El 6-dic-2026, la rama candidata en `53ea069` produjo 46 chunks: 578.068 bytes en bruto y
  181.773 bytes gzip. El mayor chunk fue la bandeja, con 231.269 bytes en bruto y 59.896 bytes gzip. Es una medida
  de build local; no representa una descarga por pantalla ni una medición de producción.
- El 7-dic-2026, el build local de `35eb549` más el worktree produjo 46 archivos JavaScript: 580.836 bytes en
  bruto y 182.369 bytes gzip. El mayor archivo fue la bandeja, con 231.269 bytes en bruto y 59.897 bytes gzip.
  Se reproduce con `pnpm build` y `node scripts/perf/bundle.mjs`; en esa medición había cambios sin commitear y
  la cifra no representa una descarga por pantalla ni una medición de producción.
- En la revalidación final del 7-dic, el build del código hasta `7a9577b` produjo 46 archivos JavaScript:
  580.836 bytes en bruto y 182.373 bytes gzip. El mayor archivo fue la bandeja (231.269 bytes; 59.897 gzip).
  La medición corresponde al build local, no a una descarga por pantalla ni a producción.
- El plan Hobby de Vercel que usa el prototipo es «solo para uso personal no comercial» (Informe 1, Tabla 19). Un
  despliegue
  institucional necesita otro plan. Ver `docs/sustentabilidad.md`, sección 3.

**Plataforma de datos (Tabla 4).** Supabase + Vercel 4,50; Firebase 3,80; servidor del HHHA 3,60; VPS con Docker 3,55.
El punto
fuerte es RLS: la base restringe filas por rol aunque falle la aplicación. El punto débil que hay que admitir es que el
plan Free
no incluye respaldos y pausa el proyecto tras una semana sin uso (Informe 2, §2.1.4): ver la sección 6.

**Metodología (Tabla 5).** Híbrido adaptativo 4,85; Kanban 3,85; Scrum 3,45; cascada 3,05. Los puntajes también son
autoevaluados.

## 2. ES3 · Criterio 3.1.2 · Funcionalidad y sustentabilidad

### 2.1 Las cinco evaluaciones (indicador de razonabilidad)

La guía pide evaluar técnica, operativa, económica, legal y ambiental. Dónde está cada una:

| Evaluación | Dónde está la evidencia | Estado honesto |
|---|---|---|
| Técnica | `docs/modelo.md`, ADR y rendimiento | D-124 descartó staging; candidato sin verificar en producción. |
| Operativa | `docs/sustentabilidad.md` §2; `docs/despliegue.md`; `docs/operacion/` | Procedimientos escritos. El mapa del proceso aún no está validado por la unidad (G2). |
| Económica | Informe 2, §2.1.6 (Tablas 6 y 7); `docs/sustentabilidad.md` §3 | Piloto: $0 en infraestructura. Implementación: ≈ $50.006/mes, precio de lista, no cotización. |
| Legal | `docs/sustentabilidad.md` §4; `docs/decisiones.md` (D-16 y la fila de G0) | Revisión documental, no dictamen. Sin autorización del HHHA (G0). |
| Ambiental | `docs/sustentabilidad.md` §5 | Cualitativa. Sin mediciones. Las cifras son estimaciones marcadas como tales. |

### 2.2 Buen uso de herramientas (estabilidad, rendimiento, diseño)

- Rendimiento medido en producción con k6: dos corridas de 50 usuarios virtuales durante 10 minutos; p95 de 995,5 ms y
  920,0 ms
  frente a un umbral de 2.000 ms (`docs/requisitos.md`, RNF-08). La tasa de fallos fue de 0,0216 % y 0,0390 %, por
  encima del
  0 % nominal; el dueño adoptó un SLA de fallos ≤ 0,05 % por ráfagas EOF de la plataforma (decisión registrada en
  KIN-031).
- Estrés local separado de `POST /api/sync`: rampa hasta 150 VUs, 5.577 peticiones, cero fallos y replay idempotente
  completo. No observó saturación en el límite probado y no acredita capacidad de producción
  (`docs/rendimiento.md`).
- Lighthouse en producción: rendimiento 1,00; accesibilidad 1,00; buenas prácticas 0,92.
- Seguridad: pruebas adversariales en `docs/seguridad.md` (sección «Pruebas adversariales»). Son 21 entradas en la tabla
  de pruebas adversariales, cada una con estado «corregido» o «defendido» y su prueba.

### 2.3 Innovación (indicador 3.1.2.4 según el repositorio)

Usar lo que `docs/innovacion.md` ya fija: la combinación de tres decisiones en un mismo flujo (registro sin red, reenvío
idempotente, historial inmutable con acceso por rol). El propio documento dice que es «un diseño implementado en el
prototipo, no
novedad de mercado». No afirmar superioridad frente a la operación actual ni frente a un HIS.

### 2.4 Estándares y buenas prácticas

| Estándar | Uso en Kintumed | Estado honesto |
|---|---|---|
| ISO/IEC 25010:2023 | Atributos de calidad y tácticas (Informe 2, Tabla 24). | Marco de referencia. No hay una medición por cada atributo. |
| ASVS 4.0.3 L1 | `docs/asvs-l1.md` | Revisión interna; sin certificación. |
| WCAG 2.2 AA | RNF-07 (Parcial, axe en Chromium) y RNF-16 (simulador de iOS y un Android físico). | No certifica WCAG integral. |
| ISO/IEC 27001:2022, Anexo A | Referencia del Informe 2: control de acceso, registro, respaldo y gestión de cambios. | Sin certificación ni mapeo completo en el repositorio. |
| ISO/IEC/IEEE 29148 | Formato de RF, RNF y casos de uso (Informe 2, Anexo C; `docs/requisitos.md`). | Formato adoptado. Sin auditoría. |
| ISO/IEC/IEEE 29119-3 | Estructura del plan (Informe 2, §5.1). | Incompleto: CP-15 y F6; D-124 descartó staging. |
| ISO 22301 | BIA, RTO 4 h y RPO 24 h declarados (Informe 2, §6.2). | Metas declaradas. Restore remoto sin validar. |
| ISO 8601 | Marcas de tiempo en UTC (Informe 2). | Declarado. No auditado en esta revisión. |

La matriz ASVS revisa 127 IDs: 62 Cumple, 2 integrados con verificación pendiente, 35 Parcial, 4 No cumple y
24 No aplica.

## 3. Evidencia de seguridad para el examinador

- **Qué está probado:** las pruebas adversariales de `docs/seguridad.md` corren contra Postgres real o el navegador. Las
  marcadas
  «corregido» fallaron antes del arreglo y pasan después (por ejemplo, DB-04: un gestor de cama leía signos vitales por
  la API de eventos; DB-05: la operadora pasaba la solicitud a «en curso» sin hito).
- **Qué no está probado:** el baseline de ZAP local terminó con 0 FAIL, pero **tres advertencias de riesgo medio o
  alto** siguen aceptadas
  (`docs/seguridad.md`, «Resultados del baseline local»). Según ese documento, con esas tres el control no queda
  aprobado.
  No hay baseline remoto; D-124 descartó staging.
- **Migraciones:** el dueño reportó aplicar `00064`–`00070` en producción el 5-dic-2026; no hay verificación
  independiente. `00071`–`00075` requieren confirmación (ver `docs/TODO-de-la-IA.md`).

## 4. ES4 · Criterio 3.1.3 · Decisiones técnicas y de gestión con ética

Argumentar cada decisión con su implicancia para otras personas y qué se admite. No hay que defender todas como óptimas:
el criterio
es reflexionar sobre ellas.

| Decisión | Implicancia para otros | Qué admitir en la defensa |
|---|---|---|
| Solo datos sintéticos (`AGENTS.md`; D-11; RNF-01) | Nadie queda expuesto en el piloto. | El piloto no prueba resultados clínicos ni el flujo institucional completo. G0 sigue pendiente. |
| Sin integración con el HIS ni con la red del HHHA (ADR-06) | Evita exponer sistemas clínicos a un prototipo. | El papel y los canales informales siguen existiendo. El beneficio depende de la adopción de la unidad. |
| Cola IndexedDB en claro en el teléfono (S-10; KIN-044) | Si el teléfono se pierde o se comparte, los eventos pendientes son legibles. | Es un riesgo residual. Hoy los datos son sintéticos. Si los teléfonos son personales, el riesgo cambia (ver `docs/sustentabilidad.md` §5). |
| Clave temporal (V2.3.1) | Admin conoce clave ajena. | #184 la genera; entrega externa parcial. |
| Cuentas admin (V4.3.1) | Riesgo si se roba la cuenta. | TOTP en #184; producción sin configurar ni probar. |
| Bloqueo estricto de texto con RUN o nombres (D-42; `src/lib/solicitud/pii.ts`) | Protege a pacientes, pero bloquea observaciones legítimas con mayúsculas. | Hay falsos positivos. Los nombres en mayúsculas o minúsculas no se detectan (riesgo residual). |
| Exportación agregada sin campos identificables (HU-10; RNF-12) | Un grupo pequeño puede reidentificar a alguien. | Las celdas de 1 a 4 casos se suprimen, pero la exportación no prueba anonimato (`docs/innovacion.md`). |
| Excepción escrita del dueño: nombre y cargo del personal receptor (D-14) | Son datos de personas trabajadoras, no de pacientes. | Es una excepción a la regla general «sin nombres». Dato sintético. |
| Cierre de sesión solo por POST con confirmación (`src/pages/api/auth/logout.ts`) | Evita cierres accidentales de la PWA con cola pendiente. | Añade un paso a la tripulación. Es una decisión de usabilidad. |
| Equipo de dos integrantes (Informe 2: excepción autorizada) | Carga concentrada y revisión cruzada limitada. | La guía prevé tres integrantes con rotación de jefatura. Describir cómo se repartió el trabajo. |
| Uso de IA generativa como apoyo (Informe 1, Tabla 18: revisión de código, escenarios sintéticos, redacción) | Autoría y responsabilidad del contenido. | Decir qué revisó el equipo y qué verificó cada integrante. |
| Plan Free de Supabase para el piloto | Sin respaldos gestionados; el proyecto se pausa tras una semana sin uso. | Es un riesgo de disponibilidad. Mitigación: chequeo diario y respaldo manual (`docs/despliegue.md`). |
| Matrices de decisión puntuadas por el equipo (Tablas 2 a 5) | Sesgo de autoría. | Admitirlo en voz alta. El Informe 2 ya lo declara. |

## 5. ES4 · Criterio 3.1.4 · Retroalimentación del equipo

### 5.1 Contribuciones verificables

| Integrante | Trabajo registrado | Evidencia |
|---|---|---|
| Sebastián Bravo | Despacho atómico, sync offline, auth e impresión. | PR #109, #119 y #184. |
| Luis J. | Historial, indicadores y pruebas de trazabilidad/accesibilidad. | PR #110, #118, #139 y #144. |

### 5.2 Coordinación y acuerdos

- En los PR #110 y #118, Luis fue autor y Sebastián pidió cambios y luego aprobó formalmente. El #139 tiene un comentario
  de Sebastián, pero no una aprobación; el #144 fue creado por Luis y mergeado por Sebastián sin revisión formal.
- Los PR #109, #119 y #184 fueron creados y mergeados por Sebastián sin revisiones formales registradas. D-45 exige
  aprobación de otra persona, aunque permite al dueño hacer el merge administrativo; estos registros no acreditan
  revisión cruzada. La evidencia del Informe 2, §5.1.6, no se cumple de manera uniforme.
- El historial de cambios acredita el reparto de entregables. Las minutas semanales, la rotación formal de jefatura
  y la retroalimentación recibida por cada integrante quedan pendientes de constancias del equipo.
- La socialización de resultados con la unidad queda condicionada a G0 y a la coordinación con la contraparte.
  El Escenario B del protocolo puede aportar evidencia de estudiantes una vez autorizado por el docente.

### 5.3 Comunicación a INACAP

La Política de Propiedad Intelectual de INACAP, §5.4, incluye a estudiantes y fija 60 días corridos desde la
creación. D-16 usa el primer commit (`f436110`, 8-oct-2026) como referencia conservadora para el 7-dic-2026.
El plazo conservador vence hoy, 7-dic-2026; no consta envío ni comprobante. Los estudiantes deben consultar a la
Dirección de Transferencia Tecnológica y conservar la respuesta fuera del repositorio. [Política de Propiedad
Intelectual de INACAP](https://digital.inacap.cl/documentos/politica-de-propiedad-intelectual-INACAP.pdf)

## 6. Preguntas probables del examinador (y respuesta con evidencia)

Versión breve, para decir en voz alta: [preguntas de la comisión](preguntas-comision.md).

1. **¿Por qué PWA y no app nativa?** Tabla 2: 4,65 frente a 3,05. Límite: soporte de iOS más restringido. El piloto está
   pensado
   para Android con Chrome.
2. **¿Por qué Astro y no Next.js, que propusiste en el Informe 1?** Tabla 3: 4,35 frente a 4,15. El resultado depende
   del peso
   del JavaScript: el empate está en ≈ 17–18 %. El equipo conoce mejor Next.js. Admitirlo.
3. **¿Qué pasa si alguien accede a la base?** Las filas se restringen por RLS y los datos son sintéticos. Si fueran
   reales, habría
   que cumplir antes la Ley 21.719 y la autorización del HHHA (G0).
4. **¿Qué versión de OWASP se evaluó?** La revisión usa los 127 IDs L1 marcados en el CSV de ASVS 4.0.3 (ver
   `docs/asvs-l1.md`). La guía de migración de OWASP reporta 128 para esa versión; la diferencia queda declarada.
   El Informe 2 cita ASVS 5.0.0, publicada el 30 de mayo de 2025, que tiene 345 requisitos y 70 L1 y reorganiza
   capítulos e identificadores. OWASP ofrece mapeos entre versiones; Kintumed aún no los aplicó y no afirma
   cumplimiento de 5.0.0. V6 es Authentication y V7 es Session Management; MFA se exige desde L2.
   [Guía oficial de migración](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x05-For-Users-Of-4.0.md)
5. **¿La seguridad está probada?** Hay pruebas adversariales automatizadas (`docs/seguridad.md`). El baseline de ZAP
   local tiene tres alertas de riesgo medio aceptadas; D-124 descartó staging y no hay análisis remoto acreditado.
   No decir que la aplicación está aprobada.
6. **¿Hicieron la evaluación con usuarios (F6)?** No. Los RNF-05 y RNF-06 están en «Parcial». Sin autorización
   escrita del HHHA
   (G0), no hay sesiones con personal de la unidad. La alternativa con estudiantes (KIN-041) requiere que el docente la
   habilite.
   Las metas de tiempo (KPI-P2 ≤ 2 min) son metas, no resultados.
7. **¿Hay un ambiente de staging?** No. D-124 descartó staging para el piloto; `docs/configuracion-staging.md` se
   conserva como guía histórica y no debe ejecutarse.
8. **¿Tienen respaldos?** Hay un respaldo manual cifrado y una restauración local probada de 35 tablas. El workflow
   `backup.yml` está deshabilitado por la cuota de Actions (D-114). **La recuperación remota y CP-15 no están
   acreditados**; el RPO de 24 horas tampoco. Nunca restaurar en producción.
9. **¿Los KPI los midió alguien ajeno al equipo?** No. Los KPI de uso (tiempo de reconstrucción, redigitación) son metas
   que requieren
   sesiones con participantes. El rendimiento (p95, Lighthouse) lo midió el equipo con k6 y Lighthouse en producción.
   Pedir que el
   docente valide el método.
10. **¿Cuánto cuesta?** Piloto: $0 en infraestructura (planes gratuitos). Implementación: ≈ $50.006/mes (Vercel Pro y
    Supabase Pro,
    precio de lista con IVA; Informe 2, Tabla 6). No es una cotización. El presupuesto a precios de mercado es
    $11.942.500, dominado por el
    tiempo profesional (95,3 %); el desembolso en caja fue $79.100 (Informe 1, Tabla 18).
11. **¿Qué pasa con la ley de datos?** La Ley 21.855, publicada el 23-nov-2026, posterga la vigencia de la Ley 21.719 al
    15-oct-2027
   (`docs/sustentabilidad.md` §4). Con datos sintéticos no hay tratamiento de datos personales de pacientes. Texto
   verificado con [BCN](https://www.bcn.cl/leychile/navegar?idNorma=1230520) y el
   [Diario Oficial](https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/23/44606/01/2907953.pdf).
12. **¿El papel desaparece?** No. El piloto no reemplaza los formularios del hospital ni se integra con sus sistemas. El
    efecto
    esperado es menos transcripción, y ese efecto todavía no está medido.

## 7. Trabajo futuro (propuestas, no implementadas)

Tres mejoras que se pueden presentar como evolución del piloto. Cada una corrige un supuesto técnico frecuente y
nombra su costo. Ninguna está en el alcance actual ni en los informes; agregarlas exige issue, decisión y, cuando
haya datos reales, el acuerdo del HHHA (G0).

| Propuesta | Supuesto a corregir | Diseño viable | Costo y riesgo |
|---|---|---|---|
| Visibilidad de la flota en mapa | Una PWA no puede enviar la ubicación en segundo plano: los navegadores pausan la página fuera de pantalla y no existe una API web estándar de geolocalización en segundo plano. La tripulación ya usa la PWA (no es una app de escritorio). | Enviar la posición solo con la FAT abierta y en ruta (`navigator.geolocation.watchPosition` en primer plano), o una app nativa si el seguimiento continuo es requisito. Mapa con OpenStreetMap para no depender de un proveedor de pago. | La ubicación de la tripulación es dato personal de trabajadores: exige base de licitud, información previa y retención acotada. Consumo de batería y datos. Proveedor de mapas como tercero que recibe datos. |
| Notificaciones push de cambios críticos (suspensión, desvío) | Hoy la suspensión ya avisa a la tripulación dentro de la app (CP-10, `tests/e2e/suspension.spec.ts`); falta el aviso con la app cerrada. No hace falta Firebase: Web Push es un estándar (VAPID) que el Service Worker ya puede recibir. | Tabla de suscripciones por dispositivo y usuario, envío desde una función del servidor al ocurrir el evento, y consentimiento explícito al activar. | En iPhone solo funciona con la PWA instalada en la pantalla de inicio (iOS 16.4 o superior). Claves VAPID como secreto nuevo. Requiere dependencia o implementación del cifrado de Web Push (aprobación del dueño). |
| Firma del receptor en la entrega (CU-20) | Una imagen de firma dibujada en `<canvas>` es una firma electrónica simple (Ley 19.799): no da no repudio fuerte y es un dato personal del receptor. | Autenticar al receptor con su propia credencial o un código de un solo uso, y guardar en el evento append-only un hash del acta de entrega. Si se exige firma manuscrita, guardarla en almacenamiento privado, no como Base64 dentro de la base. | Más datos personales del personal receptor (hoy limitado por D-14). Validez legal sujeta a la normativa institucional del HHHA. |

## 8. Pendientes antes del 9-dic-2026

- Confirmar con el docente la numeración EA5 (3.1.2.4 y 3.1.2.5) y la versión de ASVS.
- Consultar hoy, 7-dic, a la Dirección de Transferencia Tecnológica y conservar fuera del repositorio el comprobante o
  la respuesta. No está acreditado en el repositorio.
- Revisar y firmar el acta G6; la revisión de repositorio está fechada y las verificaciones externas quedan
  pendientes.
- Si el docente aprueba el Escenario B, ejecutar las sesiones y registrar resultados solo fuera del repositorio.
- Completar la prueba en Edge escritorio. La de Android físico se hizo el 16-dic-2026.
- Confirmar la aplicación en producción de `00071`–`00075`, configuración de TOTP y humo posdespliegue.
