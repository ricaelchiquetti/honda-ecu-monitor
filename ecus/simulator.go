package ecus

import (
	"encoding/binary"
	"math"
)

// Simulator é uma ECU falsa: motor quente em marcha lenta.
type Simulator struct {
	ecu    *ECU
	memory [0x30]byte
	clock  func() float64 // nil: valores fixos
}

func NewSimulator(e *ECU) *Simulator {
	s := &Simulator{ecu: e}
	binary.BigEndian.PutUint16(s.memory[0x00:], uint16(e.rpmRaw(750)))
	copy(s.memory[0x10:], []byte{35, 120, 49, 147, 24, 23, 0, 146})
	copy(s.memory[0x20:], []byte{128, 0, 130, 0, 0x02, 0xEE, 84, 0, 102})
	return s
}

// NewDemoSimulator varia os valores para ver o painel em movimento; clock em segundos.
func NewDemoSimulator(e *ECU, clock func() float64) *Simulator {
	s := NewSimulator(e)
	s.clock = clock
	return s
}

// animate simula acelerações e reduções, com o motor quente.
func (s *Simulator) animate(t float64) {
	load := (1 - math.Cos(t/4)) / 2                                                    // 0 a 1, ida e volta
	wave := func(period float64) float64 { return math.Sin(2 * math.Pi * t / period) } // -1 a 1
	round := func(x float64) byte { return byte(math.Round(x)) }
	trimByte := func(percent float64) byte { return round(128 * (1 + percent/100)) }
	binary.BigEndian.PutUint16(s.memory[0x00:], uint16(s.ecu.rpmRaw(800+5800*load)))
	s.memory[0x02] = round(160 * load)

	s.memory[0x10] = temperatureByte(89 + 6*wave(90))
	s.memory[0x11] = temperatureByte(36 + 8*wave(130))
	s.memory[0x12] = round(49 + 90*load)
	s.memory[0x13] = round(147 + wave(60))
	s.memory[0x14] = round(24 + 200*load)
	// em cruzeiro a sonda oscila entre pobre e rica; acelerando forte fica rica
	lambda := 0.45 + 0.35*wave(2.3)
	if load > 0.5 {
		lambda = 0.85 + 0.04*wave(3)
	}
	s.memory[0x15] = round(lambda * 51.3)
	s.memory[0x17] = round((14 + 0.3*wave(11)) * 10.45)

	s.memory[0x20] = trimByte(4 * wave(7))
	s.memory[0x22] = trimByte(2 + 2*wave(75))
	binary.BigEndian.PutUint16(s.memory[0x24:], uint16(math.Round(750+2000*load)))
	s.memory[0x26] = round(84 + 60*load)
	s.memory[0x28] = round((40 - 10*load + 3*wave(5)) * 2.55)
}

// temperatureByte acha o byte cuja conversão chega mais perto de celsius.
func temperatureByte(celsius float64) byte {
	best := 0
	for b := 1; b < 256; b++ {
		if math.Abs(temperature(byte(b))-celsius) < math.Abs(temperature(byte(best))-celsius) {
			best = b
		}
	}
	return byte(best)
}

func (s *Simulator) Reset() {}

func (s *Simulator) Transact(request []byte, _ int) ([]byte, error) {
	// atualiza uma vez por leitura completa, para as três linhas serem do mesmo instante
	if s.clock != nil && request[2] == 0x00 {
		s.animate(s.clock())
	}
	address, length := int(request[2]), int(request[3])
	body := append([]byte{0, byte(length + 3)}, s.memory[address:address+length]...)
	return append(body, checksum(body)), nil
}
