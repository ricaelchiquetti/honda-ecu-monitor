// Sons gerados no navegador: [frequência Hz, início s, duração s].
export const SOUNDS = {
  bipe: { label: "Bipe", wave: "square", notes: [[880, 0, 0.12], [880, 0.2, 0.12]] },
  sirene: { label: "Sirene", wave: "sawtooth", notes: [[600, 0, 0.25], [1000, 0.25, 0.25], [600, 0.5, 0.25]] },
  sino: { label: "Sino", wave: "sine", notes: [[1320, 0, 0.3], [990, 0.3, 0.45]] },
  grave: { label: "Grave", wave: "triangle", notes: [[220, 0, 0.3], [180, 0.35, 0.4]] },
};

let context;
const audio = () => (window.AudioContext ? (context ??= new AudioContext()) : null);

// o navegador só libera áudio depois de um clique ou tecla na página
for (const event of ["pointerdown", "keydown"]) globalThis.addEventListener?.(event, () => audio()?.resume());

export function play(name, volume, delay = 0) {
  const ctx = audio();
  if (!ctx || !volume || ctx.state !== "running") return;
  const { wave, notes } = SOUNDS[name];
  for (const [frequency, start, duration] of notes) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + delay + start;
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at + duration);
  }
}
