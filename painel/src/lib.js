export function needleAngle(value, max) {
  return Math.min(Math.max(value / max, 0), 1) * 270 - 135;
}

export function parseLog(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/).map((line) => line.split(","));
  return {
    fields: header.slice(1),
    times: lines.map(([time]) => Date.parse(time)),
    rows: lines.map((cells) => cells.slice(1).map(Number)),
  };
}

export function stats({ rows }, column) {
  const values = rows.map((row) => row[column]);
  const sum = values.reduce((total, v) => total + v, 0);
  const round = (v) => Math.round(v * 100) / 100;
  return {
    min: round(values.reduce((a, b) => Math.min(a, b), Infinity)),
    avg: round(sum / values.length),
    max: round(values.reduce((a, b) => Math.max(a, b), -Infinity)),
  };
}

export const format = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(2));
