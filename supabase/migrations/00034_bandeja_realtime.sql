-- KIN-011: publica las tablas que alimentan la bandeja. Sin esta publicación, el canal Realtime
-- se suscribe pero nunca recibe cambios. La migración es idempotente: Supabase puede reaplicarla.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'solicitud_traslado'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.solicitud_traslado;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'evento'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.evento;
  END IF;
END
$$;
