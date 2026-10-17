-- Serializa intentos paralelos por cuenta y cuenta el fallo antes de consultar Supabase Auth.
BEGIN;

ALTER TABLE public.bloqueo_login ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bloqueo_login FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.reservar_intento_login(
  p_recurso text,
  p_ahora timestamptz,
  p_max_intentos smallint,
  p_minutos_bloqueo smallint
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_fallos smallint;
  v_bloqueado_hasta timestamptz;
BEGIN
  INSERT INTO public.bloqueo_login (recurso, fallos)
  VALUES (p_recurso, 0)
  ON CONFLICT (recurso) DO NOTHING;

  SELECT fallos, bloqueado_hasta
  INTO v_fallos, v_bloqueado_hasta
  FROM public.bloqueo_login
  WHERE recurso = p_recurso
  FOR UPDATE;

  IF v_bloqueado_hasta IS NOT NULL AND p_ahora < v_bloqueado_hasta THEN
    RETURN false;
  END IF;

  IF v_bloqueado_hasta IS NOT NULL THEN
    v_fallos := 0;
  END IF;

  v_fallos := v_fallos + 1;

  UPDATE public.bloqueo_login
  SET fallos = v_fallos,
      bloqueado_hasta = CASE
        WHEN v_fallos >= p_max_intentos
          THEN p_ahora + make_interval(mins => p_minutos_bloqueo)
      END
  WHERE recurso = p_recurso;

  RETURN true;
END;
$$;

CREATE FUNCTION public.confirmar_intento_login(p_recurso text, p_exito boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_exito THEN
    UPDATE public.bloqueo_login
    SET fallos = 0, bloqueado_hasta = NULL
    WHERE recurso = p_recurso;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.reservar_intento_login(text, timestamptz, smallint, smallint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reservar_intento_login(text, timestamptz, smallint, smallint)
  TO service_role;
REVOKE ALL ON FUNCTION public.confirmar_intento_login(text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_intento_login(text, boolean)
  TO service_role;

COMMIT;
