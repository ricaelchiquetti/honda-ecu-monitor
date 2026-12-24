import { useEffect, useState } from "react";
import { get } from "./hooks.js";

// a lista e a escolha ficam no backend, que é quem traduz as respostas
export default function EcuSelect() {
  const [ecu, setEcu] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    get("/ecu").then((r) => r.json()).then(setEcu).catch((e) => setError(e.message));
  }, []);

  async function select(id) {
    try {
      const response = await fetch("/ecu", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ecu: id }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`erro ${response.status}`);
      setEcu(await response.json());
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <label className="field">ECU
        <select value={ecu?.selected ?? ""} disabled={!ecu?.options} onChange={(e) => select(e.target.value)}>
          {ecu?.options?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {error && <p className="alert" role="alert">Não foi possível usar a lista de ECUs: {error}</p>}
    </>
  );
}
