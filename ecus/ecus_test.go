package ecus

import (
	"bytes"
	"encoding/hex"
	"errors"
	"math"
	"testing"
)

func unhex(s string) []byte { b, _ := hex.DecodeString(s); return b }

func row(values map[int]byte) []byte {
	data := make([]byte, RowSize)
	for i, v := range values {
		data[i] = v
	}
	return data
}

func TestRequest(t *testing.T) {
	if got := BuildRequest(0, 0x10); !bytes.Equal(got, unhex("20050010CB")) {
		t.Fatalf("% x", got)
	}
}

func TestDecode(t *testing.T) {
	cases := []struct {
		address  byte
		data     map[int]byte
		expected map[string]float64
	}{
		{0x00, map[int]byte{2: 80}, map[string]float64{"Velocidade": 80}},
		{0x10, map[int]byte{0: 30, 1: 128, 2: 140, 3: 140, 4: 24, 5: 23, 7: 146}, map[string]float64{
			"ECT": 92.27, "IAT": 33.08, "MAP": 95.24, "Barométrica": 95.24, "TPS": 0, "Sonda O2": 0.45, "Bateria": 13.97}},
		{0x10, map[int]byte{4: 224}, map[string]float64{"TPS": 100}},
		{0x20, map[int]byte{0: 128, 2: 141, 4: 0x02, 5: 0xEE, 6: 84, 8: 102}, map[string]float64{
			"Ajuste curto": 0, "Ajuste longo": 10.16, "Injeção": 3, "Ignição": 15, "IACV": 40}},
	}
	for _, c := range cases {
		values := Default.Decode(c.address, row(c.data))
		for name, want := range c.expected {
			if got := values.Get(name); math.Abs(got-want) > 0.01 {
				t.Errorf("%s = %v, queria %v", name, got, want)
			}
		}
	}
}

func TestRPM(t *testing.T) {
	for id, response := range map[string]string{"honda-obd1": "000509C32F", "honda-obd2": "00050BB838"} {
		data, err := ParseResponse(unhex(response), 2)
		if err != nil {
			t.Fatal(err)
		}
		full := make([]byte, RowSize)
		copy(full, data)
		if got := Get(id).Decode(0, full).Get("RPM"); got != 750 {
			t.Errorf("%s: %v", id, got)
		}
	}
}

func TestResponseErrors(t *testing.T) {
	for response, want := range map[string]error{
		"000509C300": ErrChecksum, "000509": ErrTimeout, "010509C32E": ErrFormat, "000609C32E": ErrFormat,
	} {
		if _, err := ParseResponse(unhex(response), 2); !errors.Is(err, want) {
			t.Errorf("%s: %v", response, err)
		}
	}
}

func TestDemoVariesEverythingWithoutFiringDefaultAlerts(t *testing.T) {
	for _, translator := range All() {
		now := 0.0
		port := NewDemoSimulator(translator, func() float64 { return now })
		low, high := map[string]float64{}, map[string]float64{}
		for i := 0; i < 1200; i++ {
			now = float64(i) / 2
			values, err := ReadAll(port, translator)
			if err != nil || len(values) != 14 {
				t.Fatal(len(values), err)
			}
			for _, v := range values {
				if i == 0 {
					low[v.Name], high[v.Name] = v.V, v.V
				}
				low[v.Name], high[v.Name] = math.Min(low[v.Name], v.V), math.Max(high[v.Name], v.V)
			}
			if values.Get("TPS") >= 60 && values.Get("Sonda O2") <= 0.2 {
				t.Fatal("mistura pobre acelerando", now)
			}
		}
		for name := range low {
			if low[name] == high[name] {
				t.Error(name, "não varia")
			}
		}
		for name, limit := range map[string][2]float64{
			"RPM": {700, 6700}, "Velocidade": {0, 180}, "ECT": {75, 99}, "IAT": {20, 60}, "MAP": {20, 102},
			"Barométrica": {98, 103}, "TPS": {0, 100}, "Sonda O2": {0, 1}, "Bateria": {13, 14.8},
			"Ajuste curto": {-8, 8}, "Ajuste longo": {-8, 8}, "IACV": {20, 60},
		} {
			if low[name] < limit[0] || high[name] > limit[1] {
				t.Error(translator.ID, name, low[name], high[name])
			}
		}
	}
}
