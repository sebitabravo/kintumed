-- Pruebas adversariales (docs/seguridad.md): HITO-FUTURO, S-01, S-02, S-03.
-- La hora que informa la tripulación (hitos, signos, incidente, entrega y cierre) llega del dispositivo y
-- termina en evento.ocurrido_en. Sin cota, un hito con hora 2099 congela la cadena (00063 rechaza todo hito
-- posterior con hito_hora_incoherente) y un cierre con hora 1970 o 2099 sesga cerrada_en y los KPI.
-- La ventana va de la recepción de la solicitud a la hora del servidor, con 5 minutos de desfase de reloj
-- tolerado en ambos extremos. La cota vive en evento porque todas esas escrituras pasan por ahí, incluida la
-- RPC sincronizar_eventos invocada directo por PostgREST sin pasar por Zod. Espejo: src/lib/sync/hora-dispositivo.ts.
BEGIN;

CREATE FUNCTION public.evento_validar_hora_dispositivo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recibida_en timestamptz;
BEGIN
  IF NEW.agregado IS DISTINCT FROM 'atencion' OR public.rol_actual() IS DISTINCT FROM 'tripulacion' THEN
    RETURN NEW;
  END IF;

  SELECT s.recibida_en INTO v_recibida_en
  FROM public.atencion_traslado AS a
  JOIN public.solicitud_traslado AS s ON s.id = a.solicitud_id
  WHERE a.id = NEW.agregado_id;

  -- isfinite explícito: '-infinity' pasaría la cota superior y 'infinity' la inferior.
  IF NEW.ocurrido_en IS NULL
     OR NOT isfinite(NEW.ocurrido_en)
     OR NEW.ocurrido_en > now() + interval '5 minutes'
     OR NEW.ocurrido_en < v_recibida_en - interval '5 minutes' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hora_fuera_de_rango';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.evento_validar_hora_dispositivo() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER evento_00_validar_hora_dispositivo
  BEFORE INSERT ON public.evento
  FOR EACH ROW EXECUTE FUNCTION public.evento_validar_hora_dispositivo();

COMMIT;
