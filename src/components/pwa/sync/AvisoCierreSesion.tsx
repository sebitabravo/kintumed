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
    <div
      role={esAlerta ? "alert" : "status"}
      aria-atomic="true"
      data-entrar
      class={`flex items-start gap-3 rounded-control border border-hairline px-4 py-3.5 text-base text-ink ${
        esAlerta ? "bg-alert-background" : "bg-surface-soft"
      }`}
      data-testid="logout-aviso"
    >
      <svg
        class={`mt-0.5 size-5 shrink-0 ${esAlerta ? "text-alert-accent" : "text-finished-accent"}`}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {esAlerta ? (
          <>
            <path d="M10 3.2 17.4 16H2.6z" />
            <path d="M10 7.6v3.8M10 13.8v.2" />
          </>
        ) : (
          <>
            <circle cx="10" cy="10" r="7.5" />
            <path d="m7 10.2 2 2 4-4.4" />
          </>
        )}
      </svg>
      <span class="min-w-0">{texto}</span>
    </div>
  );
}
