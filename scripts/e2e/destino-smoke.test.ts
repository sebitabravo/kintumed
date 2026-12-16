import { expect, test } from "vitest";
import { origenSmoke } from "./destino-smoke";

test("admite el alias de producción y el servidor de pruebas local", () => {
  expect(origenSmoke()).toBe("http://127.0.0.1:4331");
  expect(origenSmoke("http://127.0.0.1:4444/")).toBe("http://127.0.0.1:4444");
  expect(origenSmoke("https://kintumed.vercel.app/")).toBe("https://kintumed.vercel.app");
  expect(origenSmoke("https://kintumed.sbravo.app/")).toBe("https://kintumed.sbravo.app");
});

test.each([
  "https://otro.vercel.app",
  "https://kintumed.sbravo.app.ejemplo.invalid",
  "https://kintumed-sbravo.app",
  "https://kintumed.vercel.app.ejemplo.invalid",
  "https://kintumed.vercel.app/login",
  "https://kintumed.vercel.app/?destino=otro",
  "http://usuario@127.0.0.1:4331",
])("impide usar la cuenta de humo fuera de los orígenes admitidos (%s)", (url) => {
  expect(() => origenSmoke(url)).toThrow("SMOKE_URL");
});
