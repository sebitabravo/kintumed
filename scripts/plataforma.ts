// En Windows `pnpm` es un shim (pnpm.cmd), no un ejecutable: spawn sin shell devuelve ENOENT.
// Con shell, Node (DEP0190) no escapa los args: se unen en una sola línea de comando y se citan aquí.
// Solo recibir argumentos constantes: cmd.exe interpreta & | < > ^ % y este helper no los escapa.
export type ComandoSpawn = {
  command: string;
  args: string[];
  shell: boolean;
};

export function comandoSpawn(
  command: string,
  args: string[],
  platform: NodeJS.Platform = process.platform,
): ComandoSpawn {
  if (platform !== "win32") return { command, args, shell: false };

  const quotedArgs = args.map((arg) =>
    /[\s"]/.test(arg) ? `"${arg.replaceAll('"', '\\"')}"` : arg,
  );
  return { command: [command, ...quotedArgs].join(" "), args: [], shell: true };
}
