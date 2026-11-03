import { useEffect, useState } from "preact/hooks";
import { contarColaUsuario } from "@/lib/sync/adaptadores/almacen-idb";
import { textoAvisoCierreSesion } from "./textos";

interface Props {
  usuarioId?: string;
  avisoGenerico: string;
}

export default function AvisoCierreSesion({ usuarioId = "", avisoGenerico }: Props) {
  const [texto, setTexto] = useState(avisoGenerico);

  useEffect(() => {
    let activo = true;
    if (!usuarioId) return;

    void contarColaUsuario(usuarioId)
      .then((conteo) => {
        if (!activo) return;
        const total = conteo.pendientes + conteo.enRevision;
        setTexto(textoAvisoCierreSesion(total));
      })
      .catch(() => {
        // En caso de fallo de almacén, se conserva el aviso genérico
      });

    return () => {
      activo = false;
    };
  }, [usuarioId]);

  return (
    <p
      role="alert"
      aria-atomic="true"
      data-entrar
      class="rounded-control border border-hairline bg-alert-background p-4 text-base text-ink"
      data-testid="logout-aviso"
    >
      {texto}
    </p>
  );
}
