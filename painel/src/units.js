// A ECU entrega °C, km/h e kPa; a conversão é só de exibição.
export const UNITS = {
  temperature: { label: "Temperatura", from: "°C", to: { "°C": (v) => v, "°F": (v) => (v * 9) / 5 + 32, K: (v) => v + 273.15 } },
  speed: { label: "Velocidade", from: "km/h", to: { "km/h": (v) => v, mph: (v) => Math.round(v / 1.609344) } },
  pressure: {
    label: "Pressão", from: "kPa",
    to: { kPa: (v) => v, psi: (v) => v / 6.894757, bar: (v) => v / 100, inHg: (v) => v / 3.386389 },
  },
};

export function convert(value, unit, chosen) {
  const entry = Object.entries(UNITS).find(([, { from }]) => from === unit);
  if (!entry) return [value, unit];
  const [kind, { to }] = entry;
  return [value === undefined ? value : to[chosen[kind]](value), chosen[kind]];
}

const BACK = {
  "°F": (v) => ((v - 32) * 5) / 9, K: (v) => v - 273.15, mph: (v) => v * 1.609344,
  psi: (v) => v * 6.894757, bar: (v) => v * 100, inHg: (v) => v * 3.386389,
};

/** Volta um valor para a unidade da ECU. */
export const toBase = (value, unit) => (BACK[unit] ? Math.round(BACK[unit](value) * 1e6) / 1e6 : value);

export function validUnits(saved) {
  return Object.fromEntries(Object.entries(UNITS).map(([kind, { from, to }]) =>
    [kind, Object.hasOwn(to, saved?.[kind]) ? saved[kind] : from]));
}
