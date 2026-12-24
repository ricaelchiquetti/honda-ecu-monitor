import { useEffect, useState } from "react";
import { FIELDS } from "./fields.js";
import { play, SOUNDS } from "./sound.js";
import { convert } from "./units.js";

export const OPS = { ">=": "Maior ou igual a", "<=": "Menor ou igual a" };

// Sugestões para proteger o motor; o usuário ajusta ou remove.
export const DEFAULT_ALERTS = [
  { id: "temperatura", field: "ECT", op: ">=", value: 100, sound: "sirene" },
  { id: "ar", field: "IAT", op: ">=", value: 70, sound: "sino" },
  { id: "bateria", field: "Bateria", op: "<=", value: 12.5, sound: "grave" },
  { id: "sobrecarga", field: "Bateria", op: ">=", value: 15.2, sound: "grave" },
  { id: "mistura", field: "Sonda O2", op: "<=", value: 0.2, sound: "sirene" },
  { id: "ajuste", field: "Ajuste longo", op: ">=", value: 15, sound: "sino" },
  { id: "rpm", field: "RPM", op: ">=", value: 6800, sound: "bipe" },
];

// `value` fica sempre na unidade da ECU; a conversão é só na tela
export const validAlert = (alert) => typeof alert?.id === "string" && Object.hasOwn(FIELDS, alert.field)
  && Object.hasOwn(OPS, alert.op) && Number.isFinite(alert.value) && Object.hasOwn(SOUNDS, alert.sound);

/** Limite ou leitura na unidade escolhida, com 2 casas. */
export function shown(value, field, units) {
  const [converted, unit] = convert(value, FIELDS[field].unit, units);
  return [Math.round(converted * 100) / 100, unit];
}

/** Ids disparados. Quem já estava ativo só sai depois de passar 2% do limite, para não piscar. */
export function activeAlerts(alerts, values, previous) {
  return alerts.filter((alert) => {
    const value = values[alert.field]?.[0];
    if (value === undefined) return false;
    // bateria baixa com o motor parado é normal
    if (alert.field === "Bateria" && alert.op === "<=" && values.RPM?.[0] < 500) return false;
    // sonda baixa só é perigosa acelerando forte; em desaceleração o corte de combustível é normal
    if (alert.field === "Sonda O2" && alert.op === "<=" && !(values.RPM?.[0] >= 500 && values.TPS?.[0] >= 60)) return false;
    const margin = previous.includes(alert.id) ? Math.abs(alert.value) * 0.02 : 0;
    return alert.op === ">=" ? value >= alert.value - margin : value <= alert.value + margin;
  }).map(({ id }) => id);
}

export function useAlerts(values, alerts, volume) {
  const [state, setState] = useState({ active: [], seen: [], hits: {} });
  useEffect(() => {
    // sem leitura, mantém o estado: a volta do cabo não reabre o que já foi confirmado
    if (!values) return;
    setState((old) => {
      const over = activeAlerts(alerts, values, old.active);
      const hits = Object.fromEntries(over.map((id) => [id, (old.hits[id] ?? 0) + 1]));
      // a sonda oscila: exige 3 leituras seguidas (~1 s) antes de avisar
      const active = over.filter((id) => old.active.includes(id)
        || hits[id] >= (alerts.find((a) => a.id === id).field === "Sonda O2" ? 3 : 1));
      return { active, hits, seen: old.seen.filter((id) => active.includes(id)) };
    });
  }, [values, alerts]);

  const active = values ? alerts.filter(({ id }) => state.active.includes(id)) : [];
  const pending = active.filter(({ id }) => !state.seen.includes(id));
  const sounds = [...new Set(pending.map(({ sound }) => sound))].join();

  useEffect(() => {
    if (!sounds) return undefined;
    const ring = () => sounds.split(",").forEach((sound, index) => play(sound, volume, index * 0.9));
    ring();
    const timer = setInterval(ring, Math.max(3000, sounds.split(",").length * 900 + 500));
    return () => clearInterval(timer);
  }, [sounds, volume]);

  const acknowledge = () => setState((old) => ({ ...old, seen: old.active }));
  return { active, pending, acknowledge };
}
