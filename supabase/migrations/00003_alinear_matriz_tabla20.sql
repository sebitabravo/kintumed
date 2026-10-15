-- KIN-004 · Issue #10 · Ajustes para calzar con el Informe 2.
-- Tabla 20: `rol` comparte fila con `usuario` («Leer propio» para perfiles operativos), no con catálogos.
-- Tabla 59: la baja de `usuario` es lógica (`activo`), así que nadie lo borra.
-- Tabla 51 y SP 2.1: folio FAT, móvil y despachador se fijan al despachar; la tripulación solo
-- actualiza el avance de la atención.

BEGIN;

DROP POLICY rol_select ON public.rol;
CREATE POLICY rol_select ON public.rol FOR SELECT TO authenticated
  USING (
    (public.rol_actual() IN ('operadora', 'gestor_cama', 'tripulacion') AND codigo = public.rol_actual())
    OR public.rol_actual() IN ('jefatura', 'admin', 'auditor')
  );

DROP POLICY usuario_delete ON public.usuario;

REVOKE UPDATE ON public.atencion_traslado FROM authenticated;
GRANT UPDATE (estado, observaciones_traslado, cerrada_en) ON public.atencion_traslado TO authenticated;

COMMIT;
