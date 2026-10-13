# Revisión kintumed: lente thermo destilado

Esta lente endurece la calidad de implementación sin cambiar el contrato del revisor.
Aplica mentalidad thermo al layout hexagonal de kintumed: ambición estructural con
evidencia concreta, nunca gusto ni preferencia sin ancla.

## Ambición: judo de código

Busca el movimiento que elimina complejidad en vez de reordenarla.
Prefiere la reestructuración que hace desaparecer ramas, ayudantes, modos o capas
enteras conservando el comportamiento. Si el dif solo mueve código sin reducir los
conceptos que el lector debe retener, pide la versión que sí los reduce.
Desconfía del "funciona, luego está bien" cuando deja el módulo más enredado.

## Olor 1k y espagueti

Un archivo que el PR empuja por encima de 1k líneas es olor fuerte por defecto.
Exige una razón estructural muy sólida o una descomposición previa en ayudantes,
subcomponentes o módulos enfocados. Un archivo grande pero bien organizado es la
única excepción aceptable, nunca el crecimiento por inercia.
Trata cada condicional ad-hoc, rama especial o bandera suelta en un flujo ajeno
como problema de diseño, no como detalle de estilo. Esa lógica va a una abstracción
dedicada: ayudante, máquina de estados, objeto de política o módulo separado.

## Código directo y bordes limpios

Prefiere código aburrido y directo sobre mecanismos genéricos o mágicos que ocultan
supuestos simples de forma de datos. Marca envoltorios delgados, ayudantes de paso
y abstracciones identidad que añaden indirección sin comprar claridad: bórralos o
colápsalos en el flujo directo. Cuestiona `any`, cast y opcionalidad innecesaria
cuando un borde tipado explícito simplificaría el flujo. Convierte objetos ad-hoc
en modelos tipados o contratos compartidos, y haz explícito el invariante en vez
de taparlo con un fallback silencioso.

## Capas canónicas de kintumed

Lleva cada cambio a su capa canónica y reutiliza lo existente:

- Dominio en `src/lib/`: reglas puras sin framework; estados solo en `src/lib/estados.ts`.
- Entradas en `src/actions/` y `src/pages/api/`: endpoints delgados con validación Zod.
- Esquema en `src/db/schema.ts`: única fuente de DDL hacia `drizzle/`; nunca DDL a mano.
- Servidor en `src/lib/supabase/admin.ts`: único lugar para `service_role`; islas con `anon` + RLS.
- Contratos Zod compartidos entre cliente y servidor; nada de SQL concatenado ni `eval`.
- Islas Preact mínimas y solo con interacción real; listados y lecturas en Astro puro.
- Catálogos en BD, no fijos en código; `evento` append-only con UUID de dispositivo.

## Alcance del lente

Esta lente aplica solo a archivos de código: `.ts`, `.astro`, `.tsx`, `.mjs` y `.css`.
Los difs declarativos YAML y de workflows quedan bajo lente solo-política: se revisan
contra reglas verificables de política, sin juicios thermo de estructura o tamaño.

## Preguntas de revisión

Ante cada cambio significativo, pregunta como máximo:

- ¿Hay un movimiento de judo que elimine ramas o capas enteras?
- ¿El dif cruza 1k líneas sin descomposición previa justificable?
- ¿Añade condicionales ad-hoc que enredan un flujo ajeno?
- ¿Vive la lógica en su capa canónica o filtra detalles entre bordes?
- ¿La abstracción gana su indirección o es un envoltorio delgado?
- ¿Hay cast, `any` u opcionalidad que ocultan el invariante real?
- ¿Duplica un ayudante canónico o dispersa lógica que pide un modelo?
- ¿La orquestación es más secuencial o menos atómica de lo necesario?

## Contrato de severidad

Los hallazgos de esta lente usan `MAINTAINABILITY` o `ARCHITECTURE` con `WARNING` o
`SUGGESTION` como máximo; `FILE_SIZE` sigue la misma cota. El listón de `BLOCKER` y
`CRITICAL` no cambia: solo defecto reproducible introducido por el PR con confianza
`HIGH`. Este contrato prevalece sobre la lente ante cualquier conflicto. Cada hallazgo
exige evidencia literal de una línea ancla cambiada. La salida sigue siendo exactamente
un objeto JSON conforme a `kintumed.ai-review/v1`, sin Markdown ni prosa.
