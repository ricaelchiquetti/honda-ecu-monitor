import {
  Beaker, BatteryCharging, Car, CircleGauge, CloudSun, Droplets, Fan, Fuel, Gauge,
  Route, SlidersHorizontal, Thermometer, ThermometerSun, TrendingUp, Wind, Zap,
} from "lucide-react";

// Os nomes são as chaves de /data; Consumo e Rendimento são calculados em fuel.js.
export const FIELDS = {
  RPM: { unit: "rpm", icon: Gauge, dial: { step: 1000, divide: 1000 } },
  Velocidade: { unit: "km/h", icon: Car, dial: { step: 20, divide: 1 } },
  ECT: { unit: "°C", icon: ThermometerSun, label: "Temp. do motor" },
  IAT: { unit: "°C", icon: Thermometer, label: "Temp. do ar" },
  MAP: { unit: "kPa", icon: CircleGauge, label: "Pressão do coletor" },
  "Barométrica": { unit: "kPa", icon: CloudSun, label: "Pressão atmosférica" },
  TPS: { unit: "%", icon: SlidersHorizontal, label: "Borboleta" },
  "Sonda O2": { unit: "V", icon: Wind, label: "Sonda lambda" },
  Bateria: { unit: "V", icon: BatteryCharging },
  "Ajuste curto": { unit: "%", icon: Fuel, label: "Combustível (curto)" },
  "Ajuste longo": { unit: "%", icon: TrendingUp, label: "Combustível (longo)" },
  "Injeção": { unit: "ms", icon: Droplets, label: "Tempo de injeção" },
  "Ignição": { unit: "graus", icon: Zap, label: "Avanço de ignição" },
  IACV: { unit: "%", icon: Fan, label: "Marcha lenta (IACV)" },
  Consumo: { unit: "L/h", icon: Beaker, label: "Consumo (estimado)" },
  Rendimento: { unit: "km/l", icon: Route, label: "Km por litro (estimado)" },
};
