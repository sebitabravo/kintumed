-- D-57 · B3 · D-42: el floor SQL también marca nombres sin marcador («Juan Perez») en las observaciones,
-- igual que `src/lib/solicitud/pii.ts` con `nombresSinMarcadorEn`. Un par de palabras no es nombre si ambas son
-- cargo o si alguna es estado clínico o logística. La sala y el servicio de cama solo usan las reglas con marcador.
-- Forward-only: reemplaza la firma de 00026 y el trigger de 00029.
BEGIN;

DROP FUNCTION public.detectar_pii_motivo(text);

CREATE FUNCTION public.detectar_pii_motivo(p_texto text, p_nombres_sin_marcador boolean DEFAULT true)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_coincidencia text[];
  v_cargo text[] := ARRAY[
    'jefe', 'jefa', 'jefatura', 'medico', 'medica', 'enfermero', 'enfermera', 'coordinador', 'coordinadora',
    'tecnico', 'tecnica', 'auxiliar', 'tens', 'matrona', 'matron', 'residente', 'supervisor', 'supervisora',
    'encargado', 'encargada', 'director', 'directora', 'gestor', 'gestora', 'turno', 'camas', 'cama',
    'urgencias', 'unidad', 'traslado', 'administrativo', 'administrativa'
  ];
  v_clinico text[] := ARRAY[
    'estable', 'inestable', 'grave', 'critico', 'critica', 'reservado', 'reservada', 'urgente', 'traslado',
    'trasladado', 'trasladada'
  ];
BEGIN
  IF p_texto ~ '\m[0-9]{1,2}\.[0-9]{3}\.[0-9]{3}-[0-9kK]\M|\m[0-9]{7,8}-[0-9kK]\M' THEN
    RETURN TRUE;
  END IF;

  FOR v_coincidencia IN
    SELECT regexp_matches(
      p_texto,
      '\m(?:nombre|paciente|se[ñn]or(?:a)?|srta?\.?|sra?\.?|don|do[ñn]a|madre|padre|hij[oa])(?:\s|:)+([A-Za-zÁÉÍÓÚÑáéíóúñ]{3,})',
      'gi'
    )
  LOOP
    IF v_coincidencia[1] ~ '^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}$'
      AND translate(lower(v_coincidencia[1]), 'áéíóúñ', 'aeioun') <> ALL (v_clinico)
    THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  IF p_nombres_sin_marcador THEN
    FOR v_coincidencia IN
      SELECT regexp_matches(
        p_texto,
        '\m([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})\M',
        'g'
      )
    LOOP
      IF NOT (
        translate(lower(v_coincidencia[1]), 'áéíóúñ', 'aeioun') = ANY (v_clinico)
        OR translate(lower(v_coincidencia[2]), 'áéíóúñ', 'aeioun') = ANY (v_clinico)
        OR (
          translate(lower(v_coincidencia[1]), 'áéíóúñ', 'aeioun') = ANY (v_cargo)
          AND translate(lower(v_coincidencia[2]), 'áéíóúñ', 'aeioun') = ANY (v_cargo)
        )
      ) THEN
        RETURN TRUE;
      END IF;
    END LOOP;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.detectar_pii_motivo(text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rechazar_pii_texto_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.detectar_pii_motivo(NEW.observaciones, TRUE)
    OR public.detectar_pii_motivo(NEW.sala_cama_origen, FALSE)
    OR public.detectar_pii_motivo(NEW.servicio_sala_cama_destino, FALSE)
  THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'texto_con_pii';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
