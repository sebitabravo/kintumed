---
name: Issue Kintumed
about: Plantilla estándar de issues del proyecto
title: "KIN-XXX: "
labels: synthetic-only
---

## Resultado observable
<En lenguaje de usuario del proyecto; alcance sintético y rutas incluidas.>

## Origen y trazabilidad
- Issue de referencia (KIN-XXX) y requisito / ADR de origen:
- Requisitos del Informe 2 citados (RF/RNF/CU/CP):

## Alcance / fuera de alcance
- Dentro:
- Fuera: identificadores reales, HIS, GPS, firma electrónica, decisiones clínicas, salvo aprobación separada.

## Dependencias / responsable de decisión
- Depende de:
- Decisión humana requerida (persona/equipo/registro, no inferida):

## Criterios de aceptación
- [ ] Camino permitido + dato/evento persistido
- [ ] Camino rechazado: rol ajeno / estado inválido / dato inválido
- [ ] Rollback transaccional y auditoría/evento inmutable (cuando aplique)
- [ ] Extensión sync (cuando aplique): desconexión, replay idéntico, UUID reenviado con carga distinta, respuesta perdida, fuera de orden

## Verificación
Comando exacto / ruta HTTP, fixture sintética, versión de DB/navegador/dispositivo, resultado esperado vs obtenido, ubicación de logs o capturas y fecha. Separar siempre pruebas con mock de pruebas en vivo.

## Riesgos / reversión
Compatibilidad de cola/esquema, PII, límite de operación, evento compensatorio o rollback.
