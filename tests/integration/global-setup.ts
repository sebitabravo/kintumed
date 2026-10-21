import type { TestProject } from "vitest/node";
import { ejecutarMigraciones } from "./_bootstrap";

// Migra la base local una vez por corrida. Los archivos leen la marca con inject() y no repiten las migraciones.
export default function setup(proyecto: TestProject): void {
  ejecutarMigraciones();
  proyecto.provide("migracionesAplicadas", true);
}
