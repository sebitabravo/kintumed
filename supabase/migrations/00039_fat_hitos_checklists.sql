-- KIN-015 · D-73 y D-80: la tripulación asignada lee los hitos y marca los checklists de su FAT.
BEGIN;

ALTER POLICY hito_atencion_select ON public.hito_atencion
  USING (
    (SELECT public.rol_actual()) IN ('operadora', 'jefatura', 'admin', 'auditor')
    OR ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id))
  );

ALTER TABLE public.preparacion_tipo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preparacion_atencion ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.preparacion_tipo, public.preparacion_atencion FROM anon, authenticated;
GRANT SELECT ON public.preparacion_tipo TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.preparacion_atencion TO authenticated;
REVOKE UPDATE ON public.documento_atencion FROM authenticated;

CREATE POLICY preparacion_tipo_select ON public.preparacion_tipo FOR SELECT TO authenticated
  USING ((SELECT public.rol_actual()) IN ('operadora', 'gestor_cama', 'tripulacion', 'jefatura', 'admin', 'auditor'));

CREATE POLICY preparacion_atencion_select ON public.preparacion_atencion FOR SELECT TO authenticated
  USING (
    (SELECT public.rol_actual()) IN ('operadora', 'gestor_cama', 'jefatura', 'admin', 'auditor')
    OR ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id))
  );
CREATE POLICY preparacion_atencion_insert ON public.preparacion_atencion FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));
CREATE POLICY preparacion_atencion_delete ON public.preparacion_atencion FOR DELETE TO authenticated
  USING ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));
CREATE POLICY documento_atencion_insert ON public.documento_atencion FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));
CREATE POLICY documento_atencion_delete ON public.documento_atencion FOR DELETE TO authenticated
  USING ((SELECT public.rol_actual()) = 'tripulacion' AND public.usuario_asignado_a_atencion(atencion_id));

INSERT INTO public.preparacion_tipo (id, codigo, nombre, vigente) VALUES
  (1, 'LIMPIO', 'Paciente limpio', true),
  (2, 'VESTIDO', 'Vestido', true),
  (3, 'PANALES', 'Pañales', true),
  (4, 'UTILES_ASEO', 'Útiles de aseo', true),
  (5, 'PROTESIS_DENTAL', 'Prótesis dental', true),
  (6, 'ANTEOJOS', 'Anteojos', true),
  (7, 'DOCUMENTOS', 'Documentos', true),
  (8, 'DINERO', 'Dinero', true),
  (9, 'CELULAR', 'Celular', true),
  (10, 'CORREAS_ARNES', 'Uso de correas/arnés', true),
  (11, 'CINTURON', 'Uso cinturón de seguridad', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.documento_tipo (id, nombre) VALUES
  (1, 'Interconsulta'),
  (2, 'Carta de respaldo'),
  (3, 'Compra de servicios'),
  (4, 'Epicrisis'),
  (5, 'Ficha clínica'),
  (6, 'DAU'),
  (7, 'Carnet de alta'),
  (8, 'Carnet control embarazo'),
  (9, 'Consentimiento informado'),
  (10, 'RX'),
  (11, 'Receta'),
  (12, 'TAC'),
  (13, 'RNM'),
  (14, 'Exámenes'),
  (15, 'Hora a control'),
  (16, 'Ingreso a CONAC')
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- KIN-015 T3: orden estricto y escritura atómica de hitos, estados y eventos (D-74, D-75, D-76, D-83).
BEGIN;

CREATE OR REPLACE FUNCTION public.hito_atencion_registrar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_atencion public.atencion_traslado;
  v_tipo public.tipo_hito;
  v_solicitud public.solicitud_traslado;
  v_ultimo integer;
  v_nuevo_estado text;
  v_esperado text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT t.* INTO v_tipo FROM public.tipo_hito AS t WHERE t.id = NEW.tipo_hito_id;
  IF v_tipo.codigo = 'despacho' AND public.rol_actual() = 'operadora' THEN
    RETURN NEW;
  END IF;

  IF public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(NEW.atencion_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT a.* INTO v_atencion
  FROM public.atencion_traslado AS a
  WHERE a.id = NEW.atencion_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'atencion_no_encontrada';
  END IF;
  IF v_atencion.estado = 'cerrada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  IF v_tipo.id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'tipo_hito_no_encontrado';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.hito_atencion AS h
    WHERE h.atencion_id = NEW.atencion_id AND h.tipo_hito_id = NEW.tipo_hito_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_duplicado';
  END IF;
  -- El par atención/tipo tiene prioridad; otro tipo con el mismo UUID conserva el conflicto de PK.
  IF EXISTS (SELECT 1 FROM public.hito_atencion AS h WHERE h.id = NEW.id) THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'hito_duplicado';
  END IF;

  SELECT coalesce(max(t.orden), 0) INTO v_ultimo
  FROM public.hito_atencion AS h JOIN public.tipo_hito AS t ON t.id = h.tipo_hito_id
  WHERE h.atencion_id = NEW.atencion_id;
  IF v_tipo.orden <> v_ultimo + 1 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'hito_fuera_de_orden';
  END IF;

  v_nuevo_estado := CASE
    WHEN v_tipo.codigo = 'salida' AND v_atencion.estado = 'despachada' THEN 'en_curso'
    WHEN v_tipo.codigo = 'entrega' AND v_atencion.estado = 'en_curso' THEN 'entregada'
    ELSE v_atencion.estado
  END;

  NEW.evento_id := gen_random_uuid();
  INSERT INTO public.evento (
    id, agregado, agregado_id, tipo, estado_anterior, estado_nuevo,
    datos, actor_id, origen, ocurrido_en, recibido_en
  ) VALUES (
    NEW.evento_id, 'atencion', NEW.atencion_id, 'hito_' || v_tipo.codigo,
    v_atencion.estado, v_nuevo_estado, jsonb_build_object('tipo_hito', v_tipo.codigo),
    auth.uid(), 'pwa', NEW.ocurrido_en, now()
  );

  IF v_nuevo_estado <> v_atencion.estado THEN
    SELECT s.* INTO v_solicitud
    FROM public.solicitud_traslado AS s
    WHERE s.id = v_atencion.solicitud_id
    FOR UPDATE;

    v_esperado := CASE WHEN v_tipo.codigo = 'salida' THEN 'despachada' ELSE 'en_curso' END;
    IF NOT FOUND OR v_solicitud.estado IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
    END IF;

    UPDATE public.solicitud_traslado SET estado = v_nuevo_estado WHERE id = v_solicitud.id;
    UPDATE public.atencion_traslado SET estado = v_nuevo_estado WHERE id = NEW.atencion_id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.hito_atencion_registrar() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER hito_atencion_registrar
BEFORE INSERT ON public.hito_atencion
FOR EACH ROW EXECUTE FUNCTION public.hito_atencion_registrar();

COMMIT;

-- KIN-015 T4: la marca y su auditoría comparten la sentencia; un rechazo revierte ambas (D-80, D-87).
BEGIN;

CREATE FUNCTION public.registrar_checklist_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_atencion_id uuid;
  v_item_id smallint;
  v_estado text;
  v_tipo text;
  v_vigente boolean;
  v_evento_en timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_atencion_id := OLD.atencion_id;
  ELSE
    v_atencion_id := NEW.atencion_id;
  END IF;

  IF public.rol_actual() IS DISTINCT FROM 'tripulacion'
     OR NOT public.usuario_asignado_a_atencion(v_atencion_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'rol_no_autorizado';
  END IF;

  SELECT a.estado INTO v_estado
  FROM public.atencion_traslado AS a
  WHERE a.id = v_atencion_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'atencion_no_encontrada';
  END IF;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_invalido';
  END IF;

  IF TG_TABLE_NAME = 'preparacion_atencion' THEN
    v_tipo := 'preparacion';
    IF TG_OP = 'DELETE' THEN
      v_item_id := OLD.preparacion_tipo_id;
    ELSE
      v_item_id := NEW.preparacion_tipo_id;
      SELECT t.vigente INTO v_vigente FROM public.preparacion_tipo AS t WHERE t.id = v_item_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'item_no_encontrado';
      END IF;
      IF NOT v_vigente THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'item_no_vigente';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.preparacion_atencion AS p
        WHERE p.atencion_id = v_atencion_id AND p.preparacion_tipo_id = v_item_id
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'checklist_sin_cambio';
      END IF;
    END IF;
  ELSE
    v_tipo := 'documento';
    IF TG_OP = 'DELETE' THEN
      v_item_id := OLD.documento_tipo_id;
    ELSE
      v_item_id := NEW.documento_tipo_id;
      IF EXISTS (
        SELECT 1 FROM public.documento_atencion AS d
        WHERE d.atencion_id = v_atencion_id AND d.documento_tipo_id = v_item_id
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'checklist_sin_cambio';
      END IF;
    END IF;
  END IF;

  v_evento_en := clock_timestamp();
  INSERT INTO public.evento (id, agregado, agregado_id, tipo, datos, actor_id, origen, ocurrido_en, recibido_en)
  VALUES (
    gen_random_uuid(), 'atencion', v_atencion_id,
    CASE WHEN TG_OP = 'DELETE' THEN 'checklist_desmarcado' ELSE 'checklist_marcado' END,
    jsonb_build_object('tipo', v_tipo, 'item_id', v_item_id), auth.uid(), 'pwa', v_evento_en, v_evento_en
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_checklist_evento() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER documento_atencion_checklist_evento
BEFORE INSERT OR DELETE ON public.documento_atencion
FOR EACH ROW EXECUTE FUNCTION public.registrar_checklist_evento();

CREATE TRIGGER preparacion_atencion_checklist_evento
BEFORE INSERT OR DELETE ON public.preparacion_atencion
FOR EACH ROW EXECUTE FUNCTION public.registrar_checklist_evento();

COMMIT;
