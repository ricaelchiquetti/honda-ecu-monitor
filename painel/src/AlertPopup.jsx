import { TriangleAlert } from "lucide-react";
import { OPS, shown } from "./alerts.js";
import { FIELDS } from "./fields.js";

export default function AlertPopup({ alerts, values, units, onClose }) {
  return (
    <div className="overlay">
      <div className="popup" role="alertdialog" aria-modal="true" aria-labelledby="alert-title">
        <TriangleAlert size={72} aria-hidden />
        <h2 id="alert-title">Atenção</h2>
        {alerts.map((alert) => {
          const [now, unit] = shown(values[alert.field][0], alert.field, units);
          return (
            <p key={alert.id}>
              <span>{FIELDS[alert.field].label ?? alert.field}</span>
              <strong>{now} {unit}</strong>
              <small>{OPS[alert.op]} {shown(alert.value, alert.field, units)[0]} {unit}</small>
            </p>
          );
        })}
        <button type="button" autoFocus onClick={onClose}>Ciente</button>
      </div>
    </div>
  );
}
