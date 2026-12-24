// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { needleAngle, parseLog, stats } from "./lib.js";
import { convert } from "./units.js";

const VALUES = { RPM: [750, "rpm"], Velocidade: [42, "km/h"], ECT: [85.94, "°C"] };
const CSV = "data_hora,RPM (rpm),ECT (°C)\r\n2026-01-01T10:00:00.000,800,80\r\n2026-01-01T10:00:00.500,1200,90\r\n";

let data;
beforeEach(() => {
  data = { values: VALUES, error: null, source: "simulador" };
  localStorage.clear();
  location.hash = "";
  vi.stubGlobal("fetch", vi.fn(async (url) => ({
    ok: true,
    json: async () => (url === "/logs" ? ["2026-01-01_100000.csv"] : data),
    text: async () => CSV,
  })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const gauge = (name) => screen.getByRole("meter", { name });
const press = (name) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const select = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const order = () => screen.getAllByTestId(/^block-/).map((el) => el.dataset.testid.slice(6));
// o jsdom dispara o hashchange depois; espera para ele não chegar no meio do próximo passo
const open = (name) => act(async () => {
  fireEvent.click(screen.getByRole("link", { name }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  await vi.waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(name));
});

describe("lib", () => {
  it("ponteiro vai de -135 a 135 graus e não passa do limite", () => {
    expect([0, 4000, 8000, 9999, -5].map((v) => needleAngle(v, 8000))).toEqual([-135, 0, 135, 135, -135]);
  });

  it("lê o CSV e resume cada campo", () => {
    const log = parseLog(CSV);
    expect(log.fields).toEqual(["RPM (rpm)", "ECT (°C)"]);
    expect(stats(log, 0)).toEqual({ min: 800, avg: 1000, max: 1200 });
  });

  it("converte temperatura, velocidade e pressão; o resto não muda", () => {
    const to = (value, unit, choice) => convert(value, unit, { temperature: choice, speed: choice, pressure: choice });
    expect(to(100, "°C", "°F")).toEqual([212, "°F"]);
    expect(to(0, "°C", "K")).toEqual([273.15, "K"]);
    expect(to(100, "km/h", "mph")).toEqual([62, "mph"]);
    expect(to(100, "kPa", "psi")[0]).toBeCloseTo(14.504, 3);
    expect(to(100, "kPa", "bar")).toEqual([1, "bar"]);
    expect(to(101.325, "kPa", "inHg")[0]).toBeCloseTo(29.92, 2);
    expect(to(13.9, "V", "°F")).toEqual([13.9, "V"]);
    expect(to(undefined, "km/h", "mph")).toEqual([undefined, "mph"]);
  });
});

describe("painel", () => {
  it("mostra mostradores, blocos com ícone e identifica o simulador", async () => {
    render(<App />);
    await screen.findByText("85.94");
    expect(gauge("RPM").getAttribute("aria-valuenow")).toBe("750");
    expect(gauge("Velocidade").getAttribute("aria-valuenow")).toBe("42");
    expect(screen.getByTestId("block-ECT").querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Simulador")).toBeTruthy();
  });

  it("sem comunicação não mostra valor antigo", async () => {
    data = { values: null, error: "resposta incompleta", source: "cabo" };
    render(<App />);
    await screen.findByText(/sem comunicação: resposta incompleta/i);
    expect(gauge("RPM").getAttribute("aria-valuenow")).toBeNull();
    expect(screen.queryByText("85.94")).toBeNull();
  });

  it("engrenagem edita o painel sem sair dele: ocultar, readicionar e salvar", async () => {
    render(<App />);
    await screen.findByText("85.94");
    expect(screen.queryByRole("button", { name: "Ocultar ECT" })).toBeNull();
    press("Editar painel");
    press("Ocultar ECT");
    expect(screen.queryByTestId("block-ECT")).toBeNull();
    cleanup();
    render(<App />);
    await screen.findByRole("meter", { name: "RPM" });
    expect(screen.queryByTestId("block-ECT")).toBeNull();
    press("Editar painel");
    press("Adicionar ECT");
    expect(screen.getByTestId("block-ECT")).toBeTruthy();
  });

  it("move blocos por botão e arrastando, salva a ordem e restaura", async () => {
    render(<App />);
    await screen.findByText("85.94");
    expect(order().slice(0, 3)).toEqual(["RPM", "Velocidade", "ECT"]);
    press("Editar painel");
    press("Mover ECT para trás");
    expect(order().slice(0, 3)).toEqual(["RPM", "ECT", "Velocidade"]);
    fireEvent.dragStart(screen.getByTestId("block-RPM"));
    fireEvent.drop(screen.getByTestId("block-Velocidade"));
    expect(order().slice(0, 3)).toEqual(["ECT", "Velocidade", "RPM"]);
    cleanup();
    render(<App />);
    await screen.findByRole("meter", { name: "RPM" });
    expect(order().slice(0, 3)).toEqual(["ECT", "Velocidade", "RPM"]);
    press("Editar painel");
    press("Restaurar padrão");
    expect(order().slice(0, 3)).toEqual(["RPM", "Velocidade", "ECT"]);
  });

  it("configurações guarda limites, sem campos de texto soltos nem lista de blocos", async () => {
    render(<App />);
    await open("Configurações");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    type("Corte de RPM", "700");
    type("Corte de RPM", "6500");
    const saved = JSON.parse(localStorage.getItem("painel-ecu"));
    expect(saved.limits.rpmCut).toBe(6500);
    expect(screen.queryByLabelText(/temperatura máxima|tensão mínima/i)).toBeNull();
  });

  it("destaca só o RPM que passou do corte", async () => {
    data.values = { ...VALUES, RPM: [7000, "rpm"], ECT: [125, "°C"] };
    render(<App />);
    await screen.findByText("125");
    expect(screen.getByTestId("block-RPM").textContent).toContain("Acima do limite");
    expect(screen.getByTestId("block-ECT").textContent).not.toContain("limite");
  });

  it("unidades escolhidas valem no painel, no velocímetro e nos logs, e ficam salvas", async () => {
    render(<App />);
    await open("Configurações");
    select("Temperatura", "°F");
    select("Velocidade", "mph");
    await open("Painel");
    expect(await screen.findByText("186.69")).toBeTruthy();
    expect(gauge("Velocidade").getAttribute("aria-valuenow")).toBe("26");
    expect(gauge("Velocidade").getAttribute("aria-valuemax")).toBe("140");
    expect(JSON.parse(localStorage.getItem("painel-ecu")).units).toMatchObject({ temperature: "°F", speed: "mph" });
    await open("Logs");
    const entry = await screen.findByRole("button", { name: /2026-01-01/ });
    await act(async () => fireEvent.click(entry));
    select("Campo", "1");
    expect(screen.getByRole("option", { name: "ECT (°F)" })).toBeTruthy();
    expect(screen.getByText("185")).toBeTruthy();
  });

  it("tema escolhido é aplicado e salvo; configuração corrompida não quebra", async () => {
    localStorage.setItem("painel-ecu", "{lixo");
    render(<App />);
    await open("Configurações");
    fireEvent.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(JSON.parse(localStorage.getItem("painel-ecu")).theme).toBe("dark");
  });

  it("logs: lista, resume e permite baixar", async () => {
    render(<App />);
    await open("Logs");
    const entry = await screen.findByRole("button", { name: /2026-01-01/ });
    await act(async () => fireEvent.click(entry));
    expect(await screen.findByText("1000")).toBeTruthy();
    expect(screen.getByRole("link", { name: /baixar/i }).getAttribute("href")).toBe("/logs/2026-01-01_100000.csv");
  });
});
