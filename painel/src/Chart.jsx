import { useState } from "react";
import { format } from "./lib.js";

const WIDTH = 800;
const HEIGHT = 220;

export default function Chart({ label, values, min, max }) {
  const [hover, setHover] = useState(null);
  const x = (i) => (i / Math.max(values.length - 1, 1)) * WIDTH;
  const y = (v) => HEIGHT - 10 - ((v - min) / (max - min || 1)) * (HEIGHT - 20);
  const move = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setHover(Math.min(values.length - 1, Math.max(0, Math.round(ratio * (values.length - 1)))));
  };
  return (
    <>
      <p className="hover">{hover === null ? "Passe o mouse no gráfico" : `Leitura ${hover + 1}: ${format(values[hover])}`}</p>
      <svg className="chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img"
        aria-label={`Gráfico de ${label}`} onPointerMove={move} onPointerLeave={() => setHover(null)}>
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={HEIGHT} />}
      </svg>
    </>
  );
}
