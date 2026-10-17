CREATE POLICY paciente_insert ON public.paciente FOR INSERT TO authenticated WITH CHECK (public.rol_actual() = 'operadora' AND es_sintetico IS TRUE);
