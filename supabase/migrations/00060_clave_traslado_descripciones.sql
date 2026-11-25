-- La clave 11 es provisoria (KIN-042); la 16 toma el texto del Anexo E del Informe 2 (Tabla 79).
BEGIN;

UPDATE public.clave_traslado AS clave
SET descripcion = correccion.descripcion
FROM (VALUES
  (11, 'Clave observada en la digitación de la unidad; significado pendiente (KIN-042)'),
  (16, 'Traslado no realizado o suspendido')
) AS correccion(id, descripcion)
WHERE clave.id = correccion.id
  AND clave.descripcion IS DISTINCT FROM correccion.descripcion;

COMMIT;
