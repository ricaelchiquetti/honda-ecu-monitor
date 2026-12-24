import { Activity, BellRing, Cable, FlaskConical, LayoutDashboard, Moon, ScrollText, Settings as Cog, Sun, TriangleAlert, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import AlertPopup from "./AlertPopup.jsx";
import AlertSettings from "./AlertSettings.jsx";
import { useAlerts } from "./alerts.js";
import Dashboard from "./Dashboard.jsx";
import { FIELDS } from "./fields.js";
import { withFuel } from "./fuel.js";
import { useEcu, useSettings } from "./hooks.js";
import Logs from "./Logs.jsx";
import Settings from "./Settings.jsx";

const PAGES = {
  painel: { title: "Painel", icon: LayoutDashboard },
  alertas: { title: "Alertas", icon: BellRing },
  logs: { title: "Logs", icon: ScrollText },
  config: { title: "Configurações", icon: Cog },
};
const SOURCES = { simulador: ["Simulador", FlaskConical], cabo: ["Cabo K-line", Cable] };

const currentPage = () => (location.hash.slice(1) in PAGES ? location.hash.slice(1) : "painel");

export default function App() {
  const [page, setPage] = useState(currentPage);
  const [settings, update] = useSettings();
  const { values: read, error, source } = useEcu();
  const values = useMemo(() => withFuel(read, settings.limits.injector), [read, settings.limits.injector]);

  const { active, pending, acknowledge } = useAlerts(values, settings.alerts, settings.volume);

  useEffect(() => {
    const follow = () => setPage(currentPage());
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, []);

  const [sourceName, SourceIcon] = SOURCES[source] ?? [];
  const dark = settings.theme === "dark"
    || (settings.theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const ThemeIcon = dark ? Sun : Moon;
  const VolumeIcon = settings.volume ? Volume2 : VolumeX;

  return (
    <div className="layout">
      <nav>
        <p className="brand"><Activity aria-hidden /> <span>Civic <b>ECU</b></span></p>
        {Object.entries(PAGES).map(([id, { title, icon: Icon }]) => (
          <a key={id} href={`#${id}`} aria-current={page === id ? "page" : undefined}
            onClick={() => setPage(id)}>
            <Icon size={20} aria-hidden /> {title}
          </a>
        ))}
        <button type="button" className="theme" onClick={() => update({ theme: dark ? "light" : "dark" })}>
          <ThemeIcon size={20} aria-hidden /> {dark ? "Modo claro" : "Modo escuro"}
        </button>
        <label className="volume">
          <VolumeIcon size={20} aria-hidden />
          <input type="range" aria-label="Volume" min="0" max="1" step="0.1" value={settings.volume}
            onChange={(e) => update({ volume: e.target.valueAsNumber })} />
        </label>
      </nav>
      <main>
        <header>
          <h1>{PAGES[page].title}</h1>
          {sourceName && <span className="badge"><SourceIcon size={16} aria-hidden /> {sourceName}</span>}
        </header>
        {error && <p className="alert" role="status"><TriangleAlert size={18} aria-hidden /> Sem comunicação: {error}</p>}
        {active.length > 0 && (
          <p className="alert" role="status"><TriangleAlert size={18} aria-hidden />
            Em alerta: {active.map(({ field }) => FIELDS[field].label ?? field).join(", ")}
          </p>
        )}
        {page === "painel" && <Dashboard alerting={active.map(({ field }) => field)} values={values} settings={settings} update={update} />}
        {page === "alertas" && <AlertSettings settings={settings} update={update} />}
        {page === "logs" && <Logs units={settings.units} flow={settings.limits.injector} />}
        {page === "config" && <Settings settings={settings} update={update} />}
      </main>
      {pending.length > 0 && <AlertPopup alerts={pending} values={values} units={settings.units} onClose={acknowledge} />}
    </div>
  );
}
