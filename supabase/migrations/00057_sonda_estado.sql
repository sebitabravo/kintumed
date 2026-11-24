BEGIN;

ALTER TABLE public.sonda_estado FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sonda_estado FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.sonda_estado TO service_role;

-- El registro del cron y de las visitas comparte el mismo límite, incluso en instancias distintas de Vercel.
CREATE FUNCTION public.registrar_sonda_estado(p_componente text, p_ok boolean, p_latencia_ms integer)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_ahora timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('public.sonda_estado'), hashtext(p_componente));
  v_ahora := clock_timestamp();
  IF EXISTS (
    SELECT FROM public.sonda_estado
    WHERE componente = p_componente AND medido_en > v_ahora - interval '1 minute'
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.sonda_estado (componente, ok, latencia_ms, medido_en)
  VALUES (p_componente, p_ok, p_latencia_ms, v_ahora);
  RETURN true;
END;
$$;

-- Un único valor JSON evita truncar el historial al límite de filas de PostgREST.
CREATE FUNCTION public.historial_sondas_estado(p_desde timestamptz, p_hasta timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_array(
    componente, ok, latencia_ms, floor(extract(epoch FROM medido_en) * 1000)
  )), '[]'::jsonb)
  FROM public.sonda_estado
  WHERE componente IN ('base', 'auth') AND medido_en BETWEEN p_desde AND p_hasta;
$$;

REVOKE ALL ON FUNCTION public.registrar_sonda_estado(text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_sonda_estado(text, boolean, integer) TO service_role;
REVOKE ALL ON FUNCTION public.historial_sondas_estado(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.historial_sondas_estado(timestamptz, timestamptz) TO service_role;

COMMIT;
