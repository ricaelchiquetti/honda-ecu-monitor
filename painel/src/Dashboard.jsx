import { ChevronLeft, ChevronRight, EyeOff, Plus, RotateCcw, Settings, TriangleAlert } from "lucide-react";
import { useState } from "react";
import Dial from "./Dial.jsx";
import { FIELDS } from "./fields.js";
import { format } from "./lib.js";
import { move, NAMES } from "./settings.js";
import { convert } from "./units.js";

export default function Dashboard({ values, settings, update, alerting }) {
  const [editing, setEditing] = useState(false);
  const [dragged, setDragged] = useState(null);
  const { order, hidden, limits, units } = settings;
  const visible = order.filter((name) => !hidden.includes(name));
  const [speedMax] = convert(limits.speedMax, "km/h", units);
  const dials = {
    RPM: { max: limits.rpmMax, redline: limits.rpmCut },
    Velocidade: { max: Math.ceil(speedMax / FIELDS.Velocidade.dial.step) * FIELDS.Velocidade.dial.step },
  };
  const reorder = (name, target) => update({ order: move(order, name, target) });

  return (
    <>
      <div className="actions-row">
        <button type="button" className="gear" aria-label="Editar painel" aria-pressed={editing}
          title="Editar painel" onClick={() => setEditing(!editing)}>
          <Settings size={18} aria-hidden />
        </button>
      </div>
      {editing && (
        <div className="editor">
          <p>Arraste os blocos ou use as setas. O olho oculta o bloco.</p>
          {hidden.map((name) => (
            <button type="button" key={name} aria-label={`Adicionar ${name}`}
              onClick={() => update({ hidden: hidden.filter((other) => other !== name) })}>
              <Plus size={16} aria-hidden /> {FIELDS[name].label ?? name}
            </button>
          ))}
          <button type="button" onClick={() => update({ hidden: [], order: NAMES })}>
            <RotateCcw size={16} aria-hidden /> Restaurar padrão
          </button>
        </div>
      )}
      <div className={editing ? "blocks editing" : "blocks"}>
        {visible.map((name, index) => {
          const { icon: Icon, label = name, dial } = FIELDS[name];
          const [value, unit] = convert(...(values?.[name] ?? [undefined, undefined]), units);
          const warning = name === "RPM" && value >= limits.rpmCut ? "Acima do limite"
            : alerting.includes(name) ? "Em alerta" : null;
          return (
            <section key={name} data-testid={`block-${name}`}
              className={["card", "block", dial && "dial", warning && "warning"].filter(Boolean).join(" ")}
              draggable={editing}
              onDragStart={(event) => { event.dataTransfer?.setData("text/plain", name); setDragged(name); }}
              onDragOver={(event) => editing && event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged && dragged !== name) reorder(dragged, name);
                setDragged(null);
              }}>
              <h2><Icon size={dial ? 18 : 24} aria-hidden /> {label}</h2>
              {dial
                ? <Dial name={name} {...dial} {...dials[name]} value={value} unit={unit} />
                : <strong>{value === undefined ? "—" : format(value)} <small>{unit}</small></strong>}
              {warning && <p className="warn"><TriangleAlert size={16} aria-hidden /> {warning}</p>}
              {editing && (
                <div className="tools">
                  <button type="button" aria-label={`Mover ${name} para trás`} disabled={index === 0}
                    onClick={() => reorder(name, visible[index - 1])}><ChevronLeft size={16} aria-hidden /></button>
                  <button type="button" aria-label={`Mover ${name} para frente`} disabled={index === visible.length - 1}
                    onClick={() => reorder(name, visible[index + 1])}><ChevronRight size={16} aria-hidden /></button>
                  <button type="button" aria-label={`Ocultar ${name}`}
                    onClick={() => update({ hidden: [...hidden, name] })}><EyeOff size={16} aria-hidden /></button>
                </div>
              )}
            </section>
          );
        })}
      </div>
      {!visible.length && <p>Todos os blocos estão ocultos. Use a engrenagem para adicionar.</p>}
    </>
  );
}
