export type PuertoRpc<Nombre extends string, Parametros> = {
  rpc(nombre: Nombre, parametros: Parametros): PromiseLike<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
};
