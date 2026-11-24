import { z } from "zod";
import { COMPONENTES, inicioHistorial, type Componente, type Muestra, type ResultadoSonda } from "@/lib/estado/dominio";
import { muestrearSiCorresponde } from "@/lib/estado/muestreo";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { medirSonda } from "./_sondas";

const TIEMPO_MAXIMO_MS = 2500;
const RETENCION_MS = 90 * 86_400_000;
const componenteValido = z.enum(COMPONENTES);
const historialValido = z.array(z.tuple([componenteValido, z.boolean(), z.int().nonnegative(), z.int()]));
const recientesValidos = z.array(z.object({ componente: componenteValido }));
const iso = (ms: number) => new Date(ms).toISOString();
const acotar = () => AbortSignal.timeout(TIEMPO_MAXIMO_MS);

async function consultarRecientes(desde: number, hasta: number): Promise<Componente[]> {
  const { data, error } = await crearClienteAdmin().from("sonda_estado").select("componente")
    .in("componente", COMPONENTES).gt("medido_en", iso(desde)).lte("medido_en", iso(hasta))
    .retry(false).abortSignal(acotar());
  if (error) throw error;
  return recientesValidos.parse(data).map(({ componente }) => componente);
}

export async function guardarMuestra(componente: Componente, resultado: ResultadoSonda): Promise<void> {
  const { error } = await crearClienteAdmin().rpc("registrar_sonda_estado", {
    p_componente: componente, p_ok: resultado.ok, p_latencia_ms: resultado.latenciaMs,
  }).retry(false).abortSignal(acotar());
  if (error) throw error;
}

export async function aplicarRetencionMuestras(ahora: number): Promise<void> {
  const { error } = await crearClienteAdmin().from("sonda_estado").delete()
    .lt("medido_en", iso(ahora - RETENCION_MS)).retry(false).abortSignal(acotar());
  if (error) throw error;
}

async function leerHistorial(ahora: number): Promise<Muestra[]> {
  const { data, error } = await crearClienteAdmin().rpc("historial_sondas_estado", {
    p_desde: iso(inicioHistorial(ahora)), p_hasta: iso(ahora),
  }).retry(false).abortSignal(acotar());
  if (error) throw error;
  return historialValido.parse(data).map(([componente, ok, latenciaMs, medidoEn]) => ({
    componente, ok, latenciaMs, medidoEn,
  }));
}

let muestreoEnCurso: Promise<void> | undefined;

function muestrearVisita(): Promise<void> {
  muestreoEnCurso ??= muestrearSiCorresponde({
    ahora: Date.now(), recientes: consultarRecientes, medirSonda, guardar: guardarMuestra,
  }).finally(() => { muestreoEnCurso = undefined; });
  return muestreoEnCurso;
}

export async function cargarEstado(): Promise<{ ahora: number; historialDisponible: boolean; muestras: Muestra[] }> {
  try {
    await muestrearVisita();
  } catch {
    console.warn("[estado] No se pudo completar el muestreo de la visita.");
  }
  const ahora = Date.now();
  try {
    return { ahora, historialDisponible: true, muestras: await leerHistorial(ahora) };
  } catch {
    return { ahora, historialDisponible: false, muestras: [] };
  }
}
