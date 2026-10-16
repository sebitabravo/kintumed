// En Windows `pnpm` es un shim (pnpm.cmd / pnpm.ps1), no un ejecutable, y `spawnSync` sin shell
// devuelve ENOENT. Con shell, cmd.exe lo resuelve por PATHEXT. En macOS y Linux `shell: false`
// mantiene el comportamiento de siempre, así que nada cambia para quien trabaja en esos sistemas.
export function opcionesSpawn(plataforma: NodeJS.Platform = process.platform): { shell: boolean } {
  return { shell: plataforma === "win32" };
}