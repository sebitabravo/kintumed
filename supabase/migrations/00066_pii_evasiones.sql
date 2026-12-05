-- CP-02 · evasiones del filtro de PII (S-04, S-05, S-06): espejo SQL de src/lib/solicitud/pii.ts.
-- Respecto de 00030: NFKC y guiones Unicode se unifican antes de buscar; un RUN pegado a un prefijo ya no escapa;
-- una secuencia con estado clínico en medio («Juan Grave Pérez») se evalúa entera; las palabras de marcador no
-- son candidatas. RUN y secuencias usan lookaround explícito, no \m: una inicial acentuada («Ángela») no
-- depende de la configuración regional de la base. Misma firma, volatilidad y permisos que 00030.
-- Los nombres en mayúsculas o minúsculas siguen sin detectarse: sin diccionario, «PCR COVID NEGATIVO» no se
-- distingue de un nombre. Queda documentado en tests/support/pii-casos.ts y en docs/seguridad.md.
BEGIN;

CREATE OR REPLACE FUNCTION public.detectar_pii_motivo(p_texto text, p_nombres_sin_marcador boolean DEFAULT true)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_texto text;
  v_coincidencia text[];
  v_restantes text[];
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
  -- NFKC, y los guiones Unicode que NFKC no cambia (U+2010 a U+2015, U+2212) pasan a «-».
  v_texto := translate(
    normalize(p_texto, NFKC),
    chr(8208) || chr(8209) || chr(8210) || chr(8211) || chr(8212) || chr(8213) || chr(8722),
    '-------'
  );

  IF v_texto ~ '(?<![0-9])[0-9]{1,2}\.[0-9]{3}\.[0-9]{3}-[0-9kK](?![0-9])'
    OR v_texto ~ '(?<![0-9])[0-9]{7,8}-[0-9kK](?![0-9])' THEN
    RETURN TRUE;
  END IF;

  FOR v_coincidencia IN
    SELECT regexp_matches(
      v_texto,
      '\m(?:nombre|paciente|se[ñn]or(?:a)?|srta?\.?|sra?\.?|don|do[ñn]a|madre|padre|hij[oa])(?:\s|:)+'
        || '([A-Za-zÁÉÍÓÚÑáéíóúñ]{3,})',
      'gi'
    )
  LOOP
    IF translate(lower(v_coincidencia[1]), 'áéíóúñ', 'aeioun') <> ALL (v_clinico)
      AND v_coincidencia[1] ~ '^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}$'
    THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  IF p_nombres_sin_marcador THEN
    FOR v_coincidencia IN
      SELECT regexp_matches(
        v_texto,
        '(?<![A-Za-z0-9ÁÉÍÓÚÑáéíóúñ])'
          || '([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})+)'
          || '(?![A-Za-z0-9ÁÉÍÓÚÑáéíóúñ])',
        'g'
      )
    LOOP
      v_restantes := ARRAY(
        SELECT p
        FROM unnest(regexp_split_to_array(v_coincidencia[1], '\s+')) AS p
        WHERE translate(lower(p), 'áéíóúñ', 'aeioun') <> ALL (v_clinico)
          AND p !~* '^(?:nombre|paciente|se[ñn]or(?:a)?|srta?\.?|sra?\.?|don|do[ñn]a|madre|padre|hij[oa])$'
      );
      IF cardinality(v_restantes) >= 2 AND EXISTS (
        SELECT 1
        FROM unnest(v_restantes) AS p
        WHERE translate(lower(p), 'áéíóúñ', 'aeioun') <> ALL (v_cargo)
      ) THEN
        RETURN TRUE;
      END IF;
    END LOOP;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.detectar_pii_motivo(text, boolean) FROM PUBLIC, anon, authenticated;

COMMIT;
