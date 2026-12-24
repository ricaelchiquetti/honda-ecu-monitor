import { describe, expect, it } from "vitest";
import { trip, withFuel } from "./fuel.js";
import { parseLog } from "./lib.js";
import { fromSaved } from "./settings.js";

const values = (speed, inj = 3, rpm = 750) =>
  ({ RPM: [rpm, "rpm"], "Injeção": [inj, "ms"], Velocidade: [speed, "km/h"] });

describe("consumo", () => {
  it("calcula L/h pelos 4 bicos e km/l só em movimento", () => {
    expect(withFuel(values(0), 180).Consumo).toEqual([0.81, "L/h"]);
    expect(withFuel(values(0), 180).Rendimento).toEqual([undefined, "km/l"]);
    expect(withFuel(values(81, 6, 3000), 180).Rendimento).toEqual([12.5, "km/l"]);
    expect(withFuel(values(80, 0), 180).Rendimento).toEqual([undefined, "km/l"]);
    expect(withFuel(null, 180)).toBeNull();
    expect(withFuel({ RPM: [750, "rpm"] }, 180).Consumo).toBeUndefined();
  });

  it("soma litros e km do log, sem contar buracos na leitura", () => {
    const head = "data_hora,RPM (rpm),Velocidade (km/h),Injeção (ms)";
    const rows = ["10:00:00.000", "10:00:01.000", "10:05:00.000", "10:05:01.000"]
      .map((time) => `2026-01-01T${time},3000,72,6`);
    const total = trip(parseLog([head, ...rows].join("\r\n")), 180);
    expect(total.km).toBeCloseTo(0.04, 5);
    expect(total.liters).toBeCloseTo((6.48 * 2) / 3600, 6);
    expect(trip(parseLog("data_hora,RPM (rpm)\r\n2026-01-01T10:00:00,800"), 180)).toBeNull();
  });

  it("vazão vem com o padrão de fábrica e é ajustável", () => {
    expect(fromSaved(null).limits.injector).toBe(180);
    expect(fromSaved({ limits: { injector: 240 } }).limits.injector).toBe(240);
    expect(fromSaved({ limits: { injector: 5 } }).limits.injector).toBe(180);
  });
});
