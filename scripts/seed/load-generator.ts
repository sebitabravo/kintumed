import { registerHooks } from "node:module";

export async function loadSeedGenerator(): Promise<typeof import("./generar-casos.ts")> {
  const stateMachineUrl = new URL("../../src/lib/estados.ts", import.meta.url).href;
  const enumsUrl = new URL("../../src/db/enums.ts", import.meta.url).href;
  // Node no lee los alias de tsconfig: resolver solo esta dependencia conserva intacto el dominio.
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      return nextResolve(
        specifier === "@/db/enums" && context.parentURL === stateMachineUrl ? enumsUrl : specifier,
        context,
      );
    },
  });
  try {
    return await import("./generar-casos.ts");
  } finally {
    hook.deregister();
  }
}
