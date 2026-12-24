package ecus

import (
	"encoding/binary"
	"encoding/hex"
	"math"
)

// ECU é um tradutor: o que ler, como converter e como inicializar o cabo.
type ECU struct {
	ID, Name string
	Rows     []byte
	Init     []byte
	rpm      func(raw int) int
	rpmRaw   func(rpm float64) int // inverso de rpm, usado pelo simulador
}

func honda(id, name string, rpm func(int) int, rpmRaw func(float64) int) *ECU {
	init, _ := hex.DecodeString("686AF5AFBFB3B2C1DBB3E9")
	return &ECU{ID: id, Name: name, Rows: []byte{0x00, 0x10, 0x20}, Init: init, rpm: rpm, rpmRaw: rpmRaw}
}

var obd1 = honda("honda-obd1", "Honda OBD1",
	func(raw int) int { return 1875000 / (raw + 1) },
	func(rpm float64) int { return int(math.Round(1875000/rpm - 1)) })

// Default é a ECU usada quando nenhuma foi escolhida.
var Default = honda("honda-obd2", "Honda OBD2",
	func(raw int) int { return raw / 4 },
	func(rpm float64) int { return int(math.Round(rpm * 4)) })

func All() []*ECU { return []*ECU{obd1, Default} }

// Get devolve o tradutor pelo id, ou nil.
func Get(id string) *ECU {
	for _, e := range All() {
		if e.ID == id {
			return e
		}
	}
	return nil
}

func temperature(b byte) float64 {
	x := float64(b)
	return 155.04149 - 3.0414878*x + 0.03952185*x*x - 0.00029383913*x*x*x +
		0.0000010792568*x*x*x*x - 0.0000000015618437*x*x*x*x*x
}

func pressure(b byte) float64 { return float64(b)*0.716 - 5 }

func trim(b byte) float64 { return (float64(b)/128 - 1) * 100 }

// Decode converte uma linha de 16 bytes.
func (e *ECU) Decode(address byte, data []byte) Values {
	switch address {
	case 0x00:
		return Values{
			{"RPM", float64(e.rpm(int(binary.BigEndian.Uint16(data)))), "rpm", true},
			{"Velocidade", float64(data[2]), "km/h", true},
		}
	case 0x10:
		return Values{
			{"ECT", temperature(data[0]), "°C", false},
			{"IAT", temperature(data[1]), "°C", false},
			{"MAP", pressure(data[2]), "kPa", false},
			{"Barométrica", pressure(data[3]), "kPa", false},
			{"TPS", (float64(data[4]) - 24) / 2, "%", false},
			{"Sonda O2", float64(data[5]) / 51.3, "V", false},
			{"Bateria", float64(data[7]) / 10.45, "V", false},
		}
	case 0x20:
		return Values{
			{"Ajuste curto", trim(data[0]), "%", false},
			{"Ajuste longo", trim(data[2]), "%", false},
			{"Injeção", float64(binary.BigEndian.Uint16(data[4:])) / 250, "ms", false},
			{"Ignição", (float64(data[6]) - 24) / 4, "graus", false},
			{"IACV", float64(data[8]) / 2.55, "%", false},
		}
	}
	return nil
}
