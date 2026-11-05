import { useEffect, useState } from "preact/hooks";
import { contarColaUsuario } from "@/lib/sync/adaptadores/almacen-idb";
import { textoAvisoCierreSesion } from "./textos";

interface Props {
  usuarioId?: string;
  avisoGenerico: string;
}

export default function AvisoCierreSesion({ usuarioId = "", avisoGenerico }: Props) {
  const [texto, setTexto] = useState(avisoGenerico);
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    let activo = true;
    if (!usuarioId) return;

    void contarColaUsuario(usuarioId)
      .then((conteo) => {
        if (!activo) return;
        const suma = conteo.pendientes + conteo.enRevision;
        setTotal(suma);
        setTexto(textoAvisoCierreSesion(suma));
      })
      .catch(() => {
        if (!activo) return;
        setTotal(null);
        setTexto(
          "No se pudo acceder a la cola local. Los eventos guardados siguen en este dispositivo y se enviarán cuando vuelva a responder.",
        );
      });

    return () => {
      activo = false;
    };
  }, [usuarioId]);

  const esAlerta = total === null || total > 0;

  return (
    <p
      role={esAlerta ? "alert" : "status"}
      aria-atomic="true"
      data-entrar
      class={`rounded-control border border-hairline p-4 text-base text-ink ${
        esAlerta ? "bg-alert-background" : "bg-surface-soft"
      }`}
      data-testid="logout-aviso"
    >
      {texto}
    </p>
  );
}
