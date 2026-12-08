import type { APIRoute } from "astro";
import { validarOrigenPeticion } from "@/lib/origen";
import { SIN_MFA, segundoFactorPendiente } from "@/lib/mfa/aal";

const NOMBRE_FACTOR = "Kintumed";
const PREFIJO_QR_SVG = "data:image/svg+xml";

const json = (estado: number, cuerpo: unknown): Response =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });

// Primer paso del alta: devuelve el QR y el secreto. El factor queda sin verificar hasta confirmar-alta.
// Sin factor verificado, o con sesión aal2, cualquier rol puede dar de alta un factor nuevo.
export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!validarOrigenPeticion(request, url)) return json(403, { error: "origen_invalido" });
  if (!locals.user) return json(401, { error: "sesion_requerida" });
  if (segundoFactorPendiente(locals.mfa ?? SIN_MFA)) return json(403, { error: "mfa_requerido" });

  const { data: factores, error: errorFactores } = await locals.supabase.auth.mfa.listFactors();
  if (errorFactores || !factores) return json(503, { error: "servicio_no_disponible" });
  // `totp` solo lista factores verificados; los pendientes quedan en `all` y se retiran antes del alta nueva.
  const nombresUsados = new Set<string>();
  for (const factor of factores.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      await locals.supabase.auth.mfa.unenroll({ factorId: factor.id });
    } else if (factor.friendly_name) {
      nombresUsados.add(factor.friendly_name);
    }
  }

  let friendlyName = NOMBRE_FACTOR;
  for (let indice = 2; nombresUsados.has(friendlyName); indice += 1) {
    friendlyName = `${NOMBRE_FACTOR} ${indice}`;
  }

  const { data, error } = await locals.supabase.auth.mfa.enroll({ factorType: "totp", friendlyName });
  if (error || !data) return json(503, { error: "servicio_no_disponible" });

  // El QR llega como data URI SVG para <img>. Cualquier otro esquema se rechaza antes de llegar al navegador.
  const qr = data.totp.qr_code;
  if (!qr.startsWith(PREFIJO_QR_SVG)) return json(502, { error: "qr_invalido" });

  return json(200, { factorId: data.id, qr, secreto: data.totp.secret });
};
