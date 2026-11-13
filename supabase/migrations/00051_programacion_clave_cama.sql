-- RF-25 / CU-06 (Informe 1, Anexo A; Informe 2, Tabla 13): toda solicitud programada lleva fecha y hora de programación.
-- Una solicitud con clave que requiere cama llega a `programada` por `cama_confirmada` (Fig. 17) sin fecha, porque el
-- gestor no la fija (D-48). La operadora la fija después, sin mover el estado, y el despacho la exige.
BEGIN;

CREATE OR REPLACE FUNCTION public.fijar_programacion(p_solicitud_id uuid, p_programada_para timestamptz)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_solicitud public.solicitud_traslado;
  v_ahora timestamptz := clock_timestamp();
BEGIN
  IF auth.uid() IS NULL OR public.rol_actual() IS DISTINCT FROM 'operadora' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  IF p_programada_para IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_requerido';
  END IF;
  -- Igual que `programar` (00026): se acepta cualquier instante finito, incluida una fecha pasada, porque la operadora
  -- puede registrar un traslado ya acordado.
  IF NOT isfinite(p_programada_para) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programada_para_invalida';
  END IF;

  SELECT s.* INTO v_solicitud
  FROM public.solicitud_traslado AS s
  WHERE s.id = p_solicitud_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'solicitud_no_encontrada';
  END IF;
  -- Solo una programada sin fecha: reprogramar es crear una solicitud nueva (D-92), no editar esta.
  IF v_solicitud.estado IS DISTINCT FROM 'programada' OR v_solicitud.programada_para IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  UPDATE public.solicitud_traslado SET programada_para = p_programada_para WHERE id = p_solicitud_id;

  INSERT INTO public.evento (
    id, agregado, agregado_id, tipo, datos, actor_id, origen, ocurrido_en, recibido_en
  ) VALUES (
    gen_random_uuid(), 'solicitud_traslado', p_solicitud_id, 'fijar_programacion',
    jsonb_build_object('programada_para', p_programada_para), auth.uid(), 'web', v_ahora, v_ahora
  );

  RETURN p_programada_para;
END;
$$;

REVOKE ALL ON FUNCTION public.fijar_programacion(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fijar_programacion(uuid, timestamptz) TO authenticated;

-- El despacho exige la fecha: sin ella la solicitud programada no está lista para asignarse.
CREATE OR REPLACE FUNCTION public.exigir_programacion_para_despachar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF OLD.estado = 'programada' AND NEW.estado = 'despachada' AND NEW.programada_para IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'programacion_requerida';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.exigir_programacion_para_despachar() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER solicitud_exigir_programacion_para_despachar
  BEFORE UPDATE OF estado ON public.solicitud_traslado
  FOR EACH ROW EXECUTE FUNCTION public.exigir_programacion_para_despachar();

COMMIT;
