-- D-120: claves de la digitación de la unidad, sin cambiar el nombre de la 11 ni el esquema.
BEGIN;

UPDATE public.clave_traslado
SET vigente = true
WHERE id = 11 AND vigente = false;

-- Los atributos obligatorios son marcadores técnicos mientras las claves no estén habilitadas (KIN-042).
INSERT INTO public.clave_traslado AS clave (id, descripcion, tipo, requiere_cama, vigente) VALUES
  (3, 'Clave observada en la digitación de la unidad; significado pendiente (KIN-042)', 'destino', false, false),
  (5, 'Clave observada en la digitación de la unidad; significado pendiente (KIN-042)', 'destino', false, false),
  (8, 'Clave observada en la digitación de la unidad; significado pendiente (KIN-042)', 'destino', false, false)
ON CONFLICT (id) DO UPDATE SET
  descripcion = EXCLUDED.descripcion,
  tipo = EXCLUDED.tipo,
  requiere_cama = EXCLUDED.requiere_cama,
  vigente = EXCLUDED.vigente
WHERE (clave.descripcion, clave.tipo, clave.requiere_cama, clave.vigente)
  IS DISTINCT FROM (EXCLUDED.descripcion, EXCLUDED.tipo, EXCLUDED.requiere_cama, EXCLUDED.vigente);

COMMIT;
