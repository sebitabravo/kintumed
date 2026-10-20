-- KIN-004 · D-32 y D-50: ningún rol inserta eventos desde el cliente. Cada evento lo escribe, dentro de su
-- transacción, la función SECURITY DEFINER o el trigger de la acción (registrar_solicitud, reprogramar,
-- registrar_intento_cama, suspender_solicitud_por_cupo, validar_transicion_solicitud). Tabla 20 «Crear» se cumple así.

BEGIN;

DROP POLICY IF EXISTS evento_insert ON public.evento;
REVOKE INSERT ON public.evento FROM anon, authenticated;

COMMIT;
