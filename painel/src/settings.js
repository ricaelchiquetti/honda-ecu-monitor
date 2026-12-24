import { DEFAULT_ALERTS, validAlert } from "./alerts.js";
import { FIELDS } from "./fields.js";
import { toBase, validUnits } from "./units.js";

export const NAMES = Object.keys(FIELDS);

export const LIMITS = {
  rpmCut: { label: "Corte de RPM", min: 3000, max: 10000, step: 100, value: 6800 },
  rpmMax: { label: "Escala do conta-giros", min: 6000, max: 10000, step: 1000, value: 8000 },
  speedMax: { label: "Escala do velocímetro (km/h)", min: 120, max: 300, step: 20, value: 220 },
  // D16Y7 original, segundo fóruns; não há confirmação da Honda
  injector: { label: "Vazão dos bicos (cc/min)", min: 100, max: 1000, step: 1, value: 180 },
};

export function validLimit(key, value) {
  const { min, max, step } = LIMITS[key];
  // as escalas precisam ser múltiplas do passo para as marcas do mostrador
  return Number.isFinite(value) && value >= min && value <= max && (!key.endsWith("Max") || value % step === 0);
}

export function fromSaved(saved) {
  const list = (value) => (Array.isArray(value) ? value.filter((name) => NAMES.includes(name)) : []);
  const order = [...new Set(list(saved?.order))];
  return {
    theme: ["system", "light", "dark"].includes(saved?.theme) ? saved.theme : "system",
    hidden: list(saved?.hidden),
    units: validUnits(saved?.units),
    volume: saved?.volume >= 0 && saved.volume <= 1 ? saved.volume : 0.7,
    alerts: Array.isArray(saved?.alerts) ? saved.alerts.map((alert) => {
      const { unit, ...rest } = alert ?? {};
      return { ...rest, value: unit ? toBase(rest.value, unit) : rest.value };
    }).filter(validAlert) : DEFAULT_ALERTS,
    order: [...order, ...NAMES.filter((name) => !order.includes(name))],
    limits: Object.fromEntries(Object.entries(LIMITS).map(([key, { value }]) =>
      [key, validLimit(key, saved?.limits?.[key]) ? saved.limits[key] : value])),
  };
}

/** Coloca `name` na posição que `target` ocupa. */
export function move(order, name, target) {
  const next = order.filter((other) => other !== name);
  next.splice(order.indexOf(target), 0, name);
  return next;
}
