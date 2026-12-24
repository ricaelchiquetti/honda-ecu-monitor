import EcuSelect from "./EcuSelect.jsx";
import { LIMITS, validLimit } from "./settings.js";
import { UNITS } from "./units.js";

const THEMES = { system: "Do sistema", light: "Claro", dark: "Escuro" };

export default function Settings({ settings, update }) {
  const { limits, theme, units } = settings;
  return (
    <>
      <fieldset className="card">
        <legend>ECU</legend>
        <EcuSelect />
      </fieldset>
      <fieldset className="card">
        <legend>Limites e mostradores</legend>
        {Object.entries(LIMITS).map(([key, { label, min, max, step }]) => (
          <label key={key} className="field">{label}
            {/* sem `value`: permite digitar; só valores dentro da faixa são salvos */}
            <input type="number" min={min} max={max} step={step} defaultValue={limits[key]}
              onChange={(e) => {
                const value = e.target.valueAsNumber;
                if (validLimit(key, value)) update({ limits: { ...limits, [key]: value } });
              }} />
          </label>
        ))}
        <p className="hint">Valem só para a tela. O corte de RPM aqui não altera a ECU. A vazão é a de um bico e serve para estimar o
          consumo: se o abastecimento der diferente, multiplique-a por litros abastecidos ÷ litros estimados.</p>
      </fieldset>
      <fieldset className="card">
        <legend>Unidades</legend>
        {Object.entries(UNITS).map(([kind, { label, to }]) => (
          <label key={kind} className="field">{label}
            <select value={units[kind]} onChange={(e) => update({ units: { ...units, [kind]: e.target.value } })}>
              {Object.keys(to).map((unit) => <option key={unit}>{unit}</option>)}
            </select>
          </label>
        ))}
      </fieldset>
      <fieldset className="card">
        <legend>Tema</legend>
        {Object.entries(THEMES).map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="theme" checked={theme === value} onChange={() => update({ theme: value })} /> {label}
          </label>
        ))}
      </fieldset>
    </>
  );
}
