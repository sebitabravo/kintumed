# Preguntas probables de la comisión

Respuestas cortas para decir en voz alta. La evidencia completa está en [defensa](defensa.md),
[requisitos](requisitos.md) y [decisiones](decisiones.md). Si no sabe algo, dígalo y explique cómo lo comprobaría.

## Tres frases que conviene corregir

| No diga | Diga |
|---|---|
| «Astro lo hace todo estático» | «Astro arma cada página en el servidor, porque cada rol ve datos distintos. Solo el manual es estático. Lo que ahorra es JavaScript en el teléfono.» |
| «Preact es una compilación de React» | «Preact es otra biblioteca, con la misma forma de programar que React y unos 3 a 4 kB.» |
| «Es un CRUD» | «Tiene mantenedores tipo CRUD para usuarios y catálogos, pero el centro es un flujo con estados y un historial que no se puede editar ni borrar.» |

## Respaldos

**¿Dónde se respaldan los datos?**
«La base está en Supabase, en São Paulo. El plan gratuito no hace respaldos automáticos. Por eso preparamos un respaldo
propio: un script que copia la base, la cifra y genera un código para comprobar que no cambió. Hoy se ejecuta a mano.»

**¿Probaron restaurarlo?**
«Sí, en una base local desechable. No lo hemos probado en un ambiente remoto, así que no afirmo un tiempo de
recuperación. Está declarado como pendiente.»

**¿Qué cambiaría con el hospital?**
«Pasar al plan Pro de Supabase, que guarda los últimos 7 días de respaldos diarios. Si se necesita volver a un minuto
exacto, existe un complemento de pago. Y automatizar nuestro respaldo cifrado, para tener una copia fuera del proveedor.»

**¿Y si se cae internet?**
«La tripulación sigue registrando hitos, signos, entrega e incidentes. Quedan en el teléfono y se envían solos al volver
la señal. Si un envío se repite, el servidor lo reconoce y no lo duplica. Las listas de documentos sí necesitan red.»

**¿Y si alguien borra algo por error?**
«El historial de eventos no se puede editar ni borrar, ni siquiera desde la aplicación del administrador: la base lo
rechaza. Los catálogos se desactivan, no se eliminan. Quien tenga acceso total a la base podría cambiarlo, por eso ese
acceso es solo del dueño del proyecto.»

Fuente: [respaldos de Supabase](https://supabase.com/docs/guides/platform/backups).

## Tecnología

**¿Por qué Astro?**
«Porque envía poco JavaScript, y la tripulación usa teléfonos con mala señal. Lo comparamos con Next.js, SvelteKit y
Laravel: Astro sacó 4,35 y Next.js 4,15. Es una diferencia chica y la puntuamos nosotros.»

**¿Por qué Preact y no React?**
«Solo lo usamos en las partes con interacción, como la bandeja y los hitos. Hace lo mismo que necesitábamos de React con
mucho menos peso.»

**¿Por qué una PWA y no una aplicación nativa?**
«Con un solo código cubrimos el celular de la tripulación y el computador de la consola. Se instala desde el navegador y
trabaja sin conexión. La nativa es mejor en hardware, pero exigía otro desarrollo. Somos dos personas y teníamos nueve
semanas.»

**¿Funciona en iPhone?**
«El piloto está definido para Android con Chrome, donde lo probamos en un teléfono real. En iOS solo lo probamos en
simulador, y ahí una PWA tiene más restricciones.»

**¿Qué arquitectura usa?**
«Es una sola aplicación, no microservicios. Por dentro las reglas del traslado están separadas de la pantalla y de la
base, así se prueban solas. Corre en Vercel y los datos están en PostgreSQL, en Supabase.»

**¿Por qué no microservicios?**
«Para dos personas y una unidad habría sido más complejidad sin beneficio. La separación interna permite dividirla
después si hace falta.»

**¿Por qué una base relacional?**
«Porque un traslado relaciona solicitud, paciente, móvil, tripulación y eventos. La base asegura esas relaciones y,
además, limita qué filas ve cada rol.»

Fuentes: [Astro](https://docs.astro.build/en/concepts/why-astro/), [Preact](https://preactjs.com/about/project-goals/) y
[PWA en MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/What_is_a_progressive_web_app).

## Seguridad y datos

**¿Cómo protegen los datos?**
«Con dos controles independientes. La aplicación revisa el rol en cada página y la base vuelve a revisarlo en cada fila.
Si falla uno, queda el otro. El administrador usa además un segundo factor.»

**¿Hay datos de pacientes?**
«No. Son datos sintéticos. Si alguien escribe algo con forma de RUT, el sistema lo bloquea y no lo guarda.»

**¿Cumple la ley de datos personales?**
«Hoy no trata datos de pacientes reales. Para usarlos se necesita autorización escrita del hospital y cumplir la Ley
21.719, que rige desde el 15 de octubre de 2027.»

**¿Está certificado?**
«No. Usamos OWASP ASVS, WCAG 2.2 e ISO 25010 como referencia e hicimos una revisión interna que declara lo que falta.»

## Pruebas y calidad

**¿Cómo sabe que funciona?**
«Hay más de 2.700 pruebas unitarias, 1.043 contra una base real y más de 650 que recorren la aplicación en un navegador.
También la instalamos en un teléfono físico y probamos registrar sin conexión.»

**¿Qué pasa si el usuario se equivoca?**
«El mensaje aparece junto al campo y dice el rango correcto. Por ejemplo: "El puntaje Glasgow debe estar entre 3 y 15".
El formulario de solicitud guarda un borrador si la persona sale. No se puede cerrar una atención si faltan registros.»

**¿Soporta muchos usuarios?**
«La medimos con 50 usuarios simulados durante 10 minutos: el 95 % de las respuestas tardó menos de 1 segundo. Falló entre
el 0,02 % y el 0,04 %. Más allá de eso no lo hemos medido en producción.»

**¿Lo probaron funcionarios del hospital?**
«No. Falta la autorización y las sesiones de evaluación. Por eso no afirmo que ahorre tiempo: es una meta por medir.»

## Valor y continuidad

**¿Qué problema resuelve?**
«Saber en qué estado está un traslado, quién hizo cada acción y a qué hora, sin reconstruirlo desde papeles y una
planilla.»

**¿Existe algo parecido?**
«Sí. En Chile está la plataforma de camas del Ministerio y SIGICAM en tres hospitales. Kintumed cubre otra parte: el
viaje, con registro sin conexión. No digo que sea el único; la búsqueda fue acotada.» Ver [innovación](innovacion.md).

**¿Cuánto cuesta?**
«El piloto usa planes gratuitos. Para el hospital estimamos unos $50.000 al mes en servicios, según precios de lista. No
es una cotización.»

**¿Está listo para el hospital?**
«Es un prototipo funcional, no un sistema en uso clínico. Cumple 36 de 42 requisitos funcionales. Falta la autorización,
probar con usuarios y acreditar la recuperación de respaldos.»

**¿Qué harían distinto?**
«Conseguir antes la autorización para probar con usuarios. Es lo que más nos falta.»

**¿Usaron inteligencia artificial?**
Responda la verdad, según lo que hicieron y las reglas de INACAP. Puede explicar qué decidieron ustedes y cómo lo
comprobaron con pruebas.

## Antes de entrar

- Deje abierta la aplicación y la sesión de cada rol. No recargue la del teléfono.
- Tenga a mano la matriz de [trazabilidad](trazabilidad.md): ahí está cada requisito con su estado.
- Si algo falla en vivo, muestre el mensaje de error y siga con otro rol.
