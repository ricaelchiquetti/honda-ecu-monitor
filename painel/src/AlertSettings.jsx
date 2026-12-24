import { Plus, RotateCcw, Trash2, Volume2 } from "lucide-react";
import { DEFAULT_ALERTS, OPS, shown } from "./alerts.js";
import { FIELDS } from "./fields.js";
import { play, SOUNDS } from "./sound.js";
import { toBase } from "./units.js";

function ValueInput({ alert, units, onChange }) {
  const [value, unit] = shown(alert.value, alert.field, units);
  return (
    <label className="field">Valor ({unit})
      {/* salva ao sair do campo: digitar "100" não dispara o alerta no "1" */}
      <input type="number" step="any" key={`${alert.field}-${unit}`} defaultValue={value}
        onBlur={({ target }) => {
          const typed = target.valueAsNumber;
          if (Number.isFinite(typed) && typed !== value) onChange(toBase(typed, unit));
        }} />
    </label>
  );
}

export default function AlertSettings({ settings, update }) {
  const { alerts, units, volume } = settings;
  const change = (id, patch) => update({ alerts: alerts.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const add = () => update({
    alerts: [...alerts, { id: `${Date.now()}-${alerts.length}`, field: "ECT", op: ">=", value: 100, sound: "bipe" }],
  });
  const select = (alert, label, key, options, patch = (value) => ({ [key]: value })) => (
    <label className="field">{label}
      <select value={alert[key]} onChange={(e) => change(alert.id, patch(e.target.value))}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );

  return (
    <fieldset className="card alerts">
      <legend>Alertas do carro</legend>
      {alerts.map((alert) => (
        <div key={alert.id} className="alert-row">
          {select(alert, "Sensor", "field", Object.entries(FIELDS).map(([name, { label = name }]) => [name, label]))}
          {select(alert, "Condição", "op", Object.entries(OPS))}
          <ValueInput alert={alert} units={units} onChange={(value) => change(alert.id, { value })} />
          {select(alert, "Som", "sound", Object.entries(SOUNDS).map(([name, { label }]) => [name, label]))}
          <button type="button" aria-label="Testar som" title="Testar som" onClick={() => play(alert.sound, volume)}>
            <Volume2 size={18} aria-hidden />
          </button>
          <button type="button" aria-label="Remover alerta" title="Remover alerta"
            onClick={() => update({ alerts: alerts.filter((a) => a.id !== alert.id) })}>
            <Trash2 size={18} aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" onClick={add}><Plus size={16} aria-hidden /> Novo alerta</button>
      <button type="button" onClick={() => update({
        alerts: [...alerts, ...DEFAULT_ALERTS.filter(({ id }) => !alerts.some((a) => a.id === id))],
      })}><RotateCcw size={16} aria-hidden /> Adicionar alertas padrão</button>
      <p className="hint">Bateria baixa só avisa com o motor ligado. Sonda lambda baixa só avisa acelerando forte
        (borboleta a partir de 60%). Não há alerta de pressão do óleo: o painel não lê esse dado.</p>
      <p className="hint">O som sai neste aparelho, depois de um clique na página. Não substitui os marcadores do carro.</p>
    </fieldset>
  );
}
