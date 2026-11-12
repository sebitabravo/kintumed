-- KIN-020 (#26): el piso de entrega_paciente no debe adelantarse a RLS.
-- BEFORE INSERT corre antes del WITH CHECK de la policy: con 00046, un rol ajeno recibía P0001 en vez de 42501.
-- Ahora solo valida a la tripulación asignada; el resto lo decide RLS. El gate de estado 'entregada' aplica
-- solo en la ruta de sync (única ruta de la app); el insert directo de la policy conserva su semántica.
BEGIN;

CREATE OR REPLACE FUNCTION public.entrega_paciente_validar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vigente boolean;
  v_estado text;
BEGIN
  IF auth.uid() IS NULL
     OR public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(NEW.atencion_id) THEN
    RETURN NEW;
  END IF;

  IF NOT public.entrega_datos_validos(jsonb_build_object(
    'recintoId', NEW.recinto_id,
    'receptorNombre', NEW.receptor_nombre,
    'receptorCargo', NEW.receptor_cargo,
    'conforme', NEW.conforme
  )) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dato_invalido';
  END IF;

  SELECT r.vigente INTO v_vigente
  FROM public.recinto AS r
  WHERE r.id = NEW.recinto_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'recinto_no_encontrado';
  END IF;
  IF v_vigente IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'catalogo_inactivo';
  END IF;

  IF coalesce(current_setting('kin.sync_activo', true), '') = '1' THEN
    SELECT a.estado INTO v_estado
    FROM public.atencion_traslado AS a
    WHERE a.id = NEW.atencion_id;

    -- La entrega sigue al hito 'entrega' (en_curso → entregada): estados.ts sigue siendo la máquina.
    IF v_estado IS DISTINCT FROM 'entregada' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.entrega_paciente AS e
    WHERE e.atencion_id = NEW.atencion_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'entrega_duplicada';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.entrega_paciente_validar() FROM PUBLIC, anon, authenticated;

COMMIT;
