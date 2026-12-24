// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { activeAlerts } from "./alerts.js";
import { fromSaved } from "./settings.js";
import { play } from "./sound.js";

vi.mock("./sound.js", async (original) => ({ ...(await original()), play: vi.fn() }));

const hot = { id: "a", field: "ECT", op: ">=", value: 100, sound: "sirene" };
const low = { id: "b", field: "Bateria", op: "<=", value: 12.5, sound: "grave" };
const ids = (alerts, values, previous = []) => activeAlerts(alerts, values, previous);

describe("regra dos alertas", () => {
  it("dispara no limite e só volta depois da margem", () => {
    const at = (v, previous) => ids([hot], { ECT: [v, "°C"] }, previous);
    expect(at(99.9)).toEqual([]);
    expect(at(100)).toEqual(["a"]);
    expect(at(99, ["a"])).toEqual(["a"]);
    expect(at(97, ["a"])).toEqual([]);
  });

  it("bateria baixa só vale com o motor ligado", () => {
    expect(ids([low], { RPM: [0, "rpm"], Bateria: [12, "V"] })).toEqual([]);
    expect(ids([low], { RPM: [800, "rpm"], Bateria: [12, "V"] })).toEqual(["b"]);
  });

  it("mistura pobre só vale com o motor ligado e acelerando forte", () => {
    const lean = { id: "o", field: "Sonda O2", op: "<=", value: 0.2, sound: "sirene" };
    const at = (tps) => ids([lean], { RPM: [4000, "rpm"], TPS: [tps, "%"], "Sonda O2": [0.1, "V"] });
    expect(at(10)).toEqual([]);
    expect(at(80)).toEqual(["o"]);
  });

  it("configuração salva: descarta alerta inválido e respeita lista vazia", () => {
    expect(fromSaved({ alerts: [hot, { ...hot, field: "x" }, { ...hot, value: "1" }] }).alerts).toEqual([hot]);
    expect(fromSaved({ alerts: [] }).alerts).toEqual([]);
    expect(fromSaved(null).alerts.map(({ field }) => field)).toEqual(
      ["ECT", "IAT", "Bateria", "Bateria", "Sonda O2", "Ajuste longo", "RPM"]);
    // formato anterior guardava o valor na unidade escolhida
    expect(fromSaved({ alerts: [{ ...hot, value: 212, unit: "°F" }] }).alerts).toEqual([hot]);
  });
});

describe("alerta na tela", () => {
  let ect;
  let sensors;
  beforeEach(() => {
    vi.useFakeTimers();
    ect = 105;
    sensors = {};
    localStorage.clear();
    location.hash = "";
    play.mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ values: { ECT: [ect, "°C"], ...sensors }, error: null, source: "simulador" }),
    })));
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  const tick = (ms = 500) => act(() => vi.advanceTimersByTimeAsync(ms));
  const popup = () => screen.queryByRole("alertdialog");

  it("abre, toca o som do alerta, repete, fecha no Ciente e volta num novo disparo", async () => {
    render(<App />);
    await tick();
    expect(popup().textContent).toContain("Temp. do motor");
    expect(play).toHaveBeenCalledWith("sirene", 0.7, 0);
    play.mockClear();
    await tick(3000);
    expect(play).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ciente" }));
    play.mockClear();
    await tick(6000);
    expect(popup()).toBeNull();
    expect(play).not.toHaveBeenCalled();
    ect = 90;
    await tick();
    ect = 105;
    await tick();
    expect(popup()).not.toBeNull();
  });

  it("cria alerta com som escolhido, testa o som e remove", async () => {
    ect = 80;
    location.hash = "#alertas";
    render(<App />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Novo alerta" }));
    const last = (label) => screen.getAllByLabelText(label).at(-1);
    fireEvent.change(last("Sensor"), { target: { value: "ECT" } });
    fireEvent.change(last("Som"), { target: { value: "sino" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Testar som" }).at(-1));
    expect(play).toHaveBeenCalledWith("sino", 0.7);
    fireEvent.blur(last(/^Valor/), { target: { value: "75" } });
    await tick();
    expect(popup().textContent).toContain("75 °C");
    fireEvent.click(screen.getAllByRole("button", { name: "Remover alerta" }).at(-1));
    await tick();
    expect(popup()).toBeNull();
  });

  it("mudar a unidade muda o valor do alerta, sem perder o limite original", async () => {
    location.hash = "#alertas";
    render(<App />);
    await tick();
    const value = () => screen.getAllByLabelText(/^Valor/)[0];
    const open = async (name) => { fireEvent.click(screen.getByRole("link", { name })); await tick(); };
    const unit = async (chosen) => {
      await open("Configurações");
      expect(screen.queryByRole("button", { name: "Novo alerta" })).toBeNull();
      fireEvent.change(screen.getByLabelText("Temperatura"), { target: { value: chosen } });
      await open("Alertas");
    };
    await unit("°F");
    expect(value().value).toBe("212");
    expect(screen.getAllByLabelText("Valor (°F)").length).toBe(2);
    expect(popup().textContent).toContain("221 °F");
    expect(popup().textContent).toContain("212 °F");
    fireEvent.blur(value(), { target: { value: "230" } });
    await unit("°C");
    expect(value().value).toBe("110");
  });

  it("mistura pobre precisa durar 3 leituras; um pico não dispara", async () => {
    sensors = { RPM: [4000, "rpm"], TPS: [80, "%"], "Sonda O2": [0.1, "V"] };
    ect = 80;
    render(<App />);
    await tick(0);
    await tick();
    expect(popup()).toBeNull();
    await tick();
    expect(popup().textContent).toContain("Sonda lambda");
  });

  it("adiciona os alertas padrão que faltam sem mexer nos meus", async () => {
    localStorage.setItem("painel-ecu", JSON.stringify({ alerts: [{ ...hot, value: 95 }] }));
    ect = 80;
    location.hash = "#alertas";
    render(<App />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar alertas padrão" }));
    const saved = JSON.parse(localStorage.getItem("painel-ecu")).alerts;
    expect(saved.length).toBe(8);
    expect(saved[0].value).toBe(95);
  });

  it("lista as ECUs do programa, troca e avisa quando não consegue", async () => {
    let fail = false;
    const posts = [];
    const options = [{ id: "honda-obd1", name: "Honda OBD1" }, { id: "honda-obd2", name: "Honda OBD2" }];
    fetch.mockImplementation(async (url, init) => {
      if (url !== "/ecu") return { ok: true, json: async () => ({ values: null, error: null }) };
      if (init?.method === "POST") posts.push(JSON.parse(init.body));
      return { ok: !(fail && init?.method === "POST"), status: 500,
        json: async () => ({ options, selected: posts.at(-1)?.ecu ?? "honda-obd2" }) };
    });
    location.hash = "#config";
    render(<App />);
    await tick();
    const ecu = () => screen.getByLabelText("ECU");
    expect(ecu().value).toBe("honda-obd2");
    await act(async () => fireEvent.change(ecu(), { target: { value: "honda-obd1" } }));
    expect(posts).toEqual([{ ecu: "honda-obd1" }]);
    expect(ecu().value).toBe("honda-obd1");
    fail = true;
    await act(async () => fireEvent.change(ecu(), { target: { value: "honda-obd2" } }));
    expect(screen.getByRole("alert").textContent).toContain("erro 500");
  });

  it("volume é ajustável, salvo, e zero silencia", async () => {
    render(<App />);
    await tick();
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0" } });
    expect(JSON.parse(localStorage.getItem("painel-ecu")).volume).toBe(0);
    play.mockClear();
    await tick(6000);
    expect(play.mock.calls.every(([, volume]) => volume === 0)).toBe(true);
  });
});
