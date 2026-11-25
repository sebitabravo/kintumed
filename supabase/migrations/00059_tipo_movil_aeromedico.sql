-- Avión ambulancia del HHHA (1380-216-LR26) y Decreto 83 del MINSAL; el nivel 4 lo habilita Drizzle.
BEGIN;

INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima, nivel) VALUES
  (9004, 'AEM', 'Aeromédico', '2', 4)
ON CONFLICT (id) DO NOTHING;

COMMIT;
