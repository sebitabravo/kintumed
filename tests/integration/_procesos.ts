// En Windows `pnpm` es un shim (pnpm.cmd / pnpm.ps1), no un ejecutable, y `spawnSync` sin shell
// devuelve ENOENT: como el status llega en `null`, la suite lo leía como "el stack no está arriba".
// Con shell, cmd.exe resuelve el shim por PATHEXT. En macOS y Linux `shell: false` mantiene el
// comportamiento actual, así que nada cambia para quien trabaja en esos sistemas.
export function opcionesSpawn(plataforma: NodeJS.Platform = process.platform): { shell: boolean } {
  return { shell: plataforma === "win32" };
}