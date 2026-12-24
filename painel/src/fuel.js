// Consumo estimado pelo tempo de injeção. 4 bicos, um pulso por bico a cada 2 voltas.
const MAX_GAP = 2000; // ms: acima disso houve falha na leitura

/** Litros por hora; `flow` é a vazão de um bico em cc/min. */
const litersPerHour = (ms, rpm, flow) => (ms * rpm * flow) / 500000;

export function withFuel(values, flow) {
  const [ms] = values?.["Injeção"] ?? [];
  const [rpm] = values?.RPM ?? [];
  if (ms === undefined || rpm === undefined) return values;
  const rate = litersPerHour(ms, rpm, flow);
  const [speed] = values.Velocidade ?? [];
  const round = (v) => Math.round(v * 100) / 100;
  return {
    ...values,
    Consumo: [round(rate), "L/h"],
    // parado ou em corte de injeção, km/l não faz sentido
    Rendimento: [speed >= 5 && rate > 0 ? round(speed / rate) : undefined, "km/l"],
  };
}

/** Total de um log, ou null se faltar alguma coluna. */
export function trip({ fields, rows, times }, flow) {
  const [rpm, speed, ms] = ["RPM (rpm)", "Velocidade (km/h)", "Injeção (ms)"].map((name) => fields.indexOf(name));
  if (rpm < 0 || speed < 0 || ms < 0) return null;
  let km = 0;
  let liters = 0;
  for (let i = 1; i < rows.length; i++) {
    const gap = times[i] - times[i - 1];
    if (!(gap > 0 && gap <= MAX_GAP)) continue;
    const hours = gap / 3600000;
    km += rows[i - 1][speed] * hours;
    liters += litersPerHour(rows[i - 1][ms], rows[i - 1][rpm], flow) * hours;
  }
  return { km, liters };
}
