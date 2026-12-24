import { Download, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import Chart from "./Chart.jsx";
import { trip } from "./fuel.js";
import { get } from "./hooks.js";
import { parseLog, stats } from "./lib.js";
import { convert } from "./units.js";

// cabeçalho do CSV: "ECT (°C)"
const splitField = (field) => field.match(/^(.*) \((.*)\)$/)?.slice(1) ?? [field, ""];

export default function Logs({ units, flow }) {
  const [names, setNames] = useState(null);
  const [open, setOpen] = useState(null);
  const [column, setColumn] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    get("/logs").then((r) => r.json()).then(setNames).catch((e) => setError(e.message));
  }, []);

  async function select(name) {
    try {
      const log = parseLog(await (await get(`/logs/${name}`)).text());
      setOpen({ name, ...log });
      setColumn(0);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  const fields = open?.fields.map((field) => {
    const [name, unit] = splitField(field);
    return { name, unit, label: `${name} (${convert(undefined, unit, units)[1]})` };
  });
  const values = open?.rows.map((row) => convert(row[column], fields[column].unit, units)[0]);
  const summary = values?.length ? stats({ rows: values.map((v) => [v]) }, 0) : null;
  const total = open && trip(open, flow);
  return (
    <>
      {error && <p className="alert" role="alert">Não foi possível ler os logs: {error}</p>}
      {names?.length === 0 && <p>Nenhum log ainda. Rode o programa com <code>--log</code>.</p>}
      <ul className="logs">
        {names?.map((name) => (
          <li key={name}>
            <button type="button" aria-pressed={open?.name === name} onClick={() => select(name)}>
              <FileText size={16} aria-hidden /> {name.replace(".csv", "")}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <section className="card">
          <header className="log-header">
            <label>Campo{" "}
              <select value={column} onChange={(e) => setColumn(Number(e.target.value))}>
                {fields.map(({ label }, i) => <option key={label} value={i}>{label}</option>)}
              </select>
            </label>
            <a href={`/logs/${open.name}`} download={open.name}><Download size={16} aria-hidden /> Baixar CSV</a>
          </header>
          {total && total.liters > 0 && (
            <dl className="stats">
              <div><dt>Distância</dt><dd>{total.km.toFixed(2)} km</dd></div>
              <div><dt>Combustível (estimado)</dt><dd>{total.liters.toFixed(3)} L</dd></div>
              <div><dt>Km por litro</dt><dd>{(total.km / total.liters).toFixed(1)}</dd></div>
            </dl>
          )}
          {summary ? (
            <>
              <dl className="stats">
                <div><dt>Mínimo</dt><dd>{summary.min}</dd></div>
                <div><dt>Média</dt><dd>{summary.avg}</dd></div>
                <div><dt>Máximo</dt><dd>{summary.max}</dd></div>
                <div><dt>Leituras</dt><dd>{open.rows.length}</dd></div>
              </dl>
              <Chart label={fields[column].label} values={values}
                min={summary.min} max={summary.max} />
            </>
          ) : <p>Este log não tem leituras.</p>}
        </section>
      )}
    </>
  );
}
