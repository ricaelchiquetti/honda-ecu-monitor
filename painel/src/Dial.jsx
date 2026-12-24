import { format, needleAngle } from "./lib.js";

function point(angle, radius) {
  const radians = (angle * Math.PI) / 180;
  return [100 + radius * Math.sin(radians), 100 - radius * Math.cos(radians)];
}

function arc(from, to, radius) {
  const [x1, y1] = point(from, radius);
  const [x2, y2] = point(to, radius);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

export default function Dial({ name, value, unit, max, redline, step, divide }) {
  const known = value !== undefined;
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  return (
    <svg viewBox="0 0 200 180" role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={max}
        aria-valuenow={known ? value : undefined}>
        <path className="track" d={arc(-135, 135, 88)} />
        {redline && <path className="redline" d={arc(needleAngle(redline, max), 135, 88)} />}
        {ticks.map((tick) => {
          const angle = needleAngle(tick, max);
          const [x1, y1] = point(angle, 84);
          const [x2, y2] = point(angle, 76);
          const [tx, ty] = point(angle, 63);
          return (
            <g key={tick}>
              <line className="tick" x1={x1} y1={y1} x2={x2} y2={y2} />
              <text className="scale" x={tx} y={ty}>{tick / divide}</text>
            </g>
          );
        })}
        {known && (
          <line className="needle" x1="100" y1="100" x2="100" y2="28"
            style={{ transform: `rotate(${needleAngle(value, max)}deg)` }} />
        )}
        <circle className="hub" cx="100" cy="100" r="7" />
        <text className="reading" x="100" y="148">{known ? format(value) : "—"}</text>
        <text className="scale" x="100" y="170">{divide > 1 ? `${unit} (escala x${divide})` : unit}</text>
      </svg>
  );
}
