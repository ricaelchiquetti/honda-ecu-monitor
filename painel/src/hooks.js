import { useEffect, useState } from "react";
import { fromSaved } from "./settings.js";

const KEY = "painel-ecu";

function loadSettings() {
  try {
    return fromSaved(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return fromSaved(null);
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings));
    const root = document.documentElement;
    if (settings.theme === "system") delete root.dataset.theme;
    else root.dataset.theme = settings.theme;
  }, [settings]);
  return [settings, (change) => setSettings((old) => ({ ...old, ...change }))];
}

export async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error(`erro ${response.status}`);
  return response;
}

export function useEcu() {
  const [data, setData] = useState({ values: null, error: "conectando", source: null });
  useEffect(() => {
    let timer;
    let active = true;
    async function refresh() {
      let next;
      try {
        next = await (await get("/data")).json();
      } catch {
        next = { values: null, error: "o programa não responde", source: null };
      }
      if (!active) return;
      setData(next);
      timer = setTimeout(refresh, 500);
    }
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  return data;
}
