package main

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"ecu-monitor/ecus"
)

// serial falsa: devolve o eco do que foi enviado e depois a resposta da ECU
type fakeCable struct {
	calls  *[]string
	silent bool
	buffer []byte
}

func (f *fakeCable) Write(data []byte) (int, error) {
	*f.calls = append(*f.calls, "write "+string(data))
	f.buffer = append(f.buffer, data...)
	if data[0] == ecus.Read && !f.silent {
		answer, _ := ecus.NewSimulator(ecus.Default).Transact(data, 19)
		f.buffer = append(f.buffer, answer...)
	}
	return len(data), nil
}
func (f *fakeCable) Read(p []byte) (int, error) {
	n := copy(p, f.buffer[:min(len(f.buffer), 3)]) // chega aos pedaços, como na serial real
	f.buffer = f.buffer[n:]
	return n, nil
}
func (f *fakeCable) ResetInputBuffer() error {
	*f.calls, f.buffer = append(*f.calls, "discard"), nil
	return nil
}
func (f *fakeCable) Close() error { *f.calls = append(*f.calls, "close"); return nil }

func fakePort(calls *[]string, silent bool) *SerialPort {
	port := NewSerialPort("/dev/fake", ecus.Default.Init)
	port.open = func(string) (link, error) {
		*calls = append(*calls, "open")
		return &fakeCable{calls: calls, silent: silent}, nil
	}
	port.sleep = func(d time.Duration) { *calls = append(*calls, "sleep "+d.String()) }
	return port
}

func TestSerialInitAndEcho(t *testing.T) {
	var calls []string
	values, err := ecus.ReadAll(fakePort(&calls, false), ecus.Default)
	if err != nil || values.Get("RPM") != 750 {
		t.Fatal(values, err)
	}
	want := []string{"open", "write " + string(ecus.Default.Init), "sleep 300ms", "discard"}
	for i := range want {
		if calls[i] != want[i] {
			t.Fatalf("%q", calls[:4])
		}
	}
}

func TestSerialNoAnswerReinitializes(t *testing.T) {
	var calls []string
	reader := testReader(t, fakePort(&calls, true), nil)
	reader.Poll()
	reader.Poll()
	inits := strings.Count(strings.Join(calls, "\n"), "write "+string(ecus.Default.Init))
	if inits != 2 || !strings.Contains(reader.Snapshot().Error, "incompleta") {
		t.Fatal(inits, reader.Snapshot().Error)
	}
}

func TestMissingPortHasClearError(t *testing.T) {
	_, err := ecus.ReadAll(NewSerialPort("/dev/nao-existe", nil), ecus.Default)
	if err == nil || !strings.Contains(err.Error(), "/dev/nao-existe") {
		t.Fatal(err)
	}
}

type flaky struct {
	ecus.Port
	broken, resets int
}

func (f *flaky) Transact(request []byte, size int) ([]byte, error) {
	switch f.broken {
	case 1:
		return nil, nil
	case 2:
		panic("cabo removido")
	}
	return f.Port.Transact(request, size)
}
func (f *flaky) Reset() { f.resets++ }

func newFlaky() *flaky { return &flaky{Port: ecus.NewSimulator(ecus.Default)} }

func testReader(t *testing.T, port ecus.Port, log *CSVLog) *Reader {
	reader, err := NewReader(func(*ecus.ECU) (ecus.Port, error) { return port, nil },
		ecus.Default, log, "simulador", filepath.Join(t.TempDir(), "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	return reader
}

func TestPanicBecomesErrorAndResets(t *testing.T) {
	port := newFlaky()
	port.broken = 2
	reader := testReader(t, port, nil)
	reader.Poll()
	if port.resets != 1 || reader.Snapshot().Values != nil || !strings.Contains(reader.Snapshot().Error, "interno") {
		t.Fatal(port.resets, reader.Snapshot())
	}
}

func readLog(t *testing.T, folder string) [][]string {
	names, _ := filepath.Glob(filepath.Join(folder, "*.csv"))
	if len(names) != 1 || !logName.MatchString(filepath.Base(names[0])) {
		t.Fatal(names)
	}
	data, _ := os.ReadFile(names[0])
	if !bytes.Contains(data, []byte("\r\n")) {
		t.Fatal("sem CRLF")
	}
	rows, err := csv.NewReader(bytes.NewReader(data)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	return rows
}

func TestCSVLog(t *testing.T) {
	folder := filepath.Join(t.TempDir(), "logs")
	port := newFlaky()
	reader := testReader(t, port, &CSVLog{Folder: folder})
	reader.Poll()
	reader.Poll()
	port.broken = 1
	reader.Poll()
	rows := readLog(t, folder)
	stamp := regexp.MustCompile(`^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}$`)
	if len(rows) != 3 || rows[0][0] != "data_hora" || rows[0][1] != "RPM (rpm)" || rows[1][1] != "750" ||
		rows[1][3] != "85.94" || !stamp.MatchString(rows[1][0]) {
		t.Fatal(rows)
	}
}

func server(t *testing.T, reader *Reader, logs string) *httptest.Server {
	panel := fstest.MapFS{
		"index.html":    {Data: []byte("<div id=root></div>")},
		"assets/app.js": {Data: []byte("1")},
	}
	s := httptest.NewServer(handler(reader, panel, logs))
	t.Cleanup(s.Close)
	return s
}

func get(t *testing.T, url string) (int, string, string) {
	response, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	body, _ := io.ReadAll(response.Body)
	return response.StatusCode, string(body), response.Header.Get("Content-Type")
}

func TestWebPanelDataAndLogs(t *testing.T) {
	root := t.TempDir()
	logs := filepath.Join(root, "logs")
	os.Mkdir(logs, 0o755)
	for _, name := range []string{"2026-01-01_100000.csv", "2026-02-01_100000.csv"} {
		os.WriteFile(filepath.Join(logs, name), []byte("data_hora,RPM (rpm)\n"), 0o644)
	}
	os.WriteFile(filepath.Join(root, "segredo.txt"), []byte("segredo"), 0o644)
	port := newFlaky()
	reader := testReader(t, port, nil)
	s := server(t, reader, logs)

	if _, body, _ := get(t, s.URL+"/"); !strings.Contains(body, "id=root") {
		t.Fatal(body)
	}
	if _, _, kind := get(t, s.URL+"/assets/app.js"); !strings.HasPrefix(kind, "text/javascript") {
		t.Fatal(kind)
	}
	reader.Poll()
	var data struct {
		Values map[string][]any
		Error  *string
		Source string
	}
	_, body, _ := get(t, s.URL+"/data")
	json.Unmarshal([]byte(body), &data)
	if len(data.Values) != 14 || data.Values["RPM"][0] != 750.0 || data.Values["RPM"][1] != "rpm" ||
		data.Error != nil || data.Source != "simulador" {
		t.Fatal(body)
	}
	port.broken = 1
	reader.Poll()
	if _, body, _ = get(t, s.URL+"/data"); !strings.Contains(body, `"values":null`) || !strings.Contains(body, "incompleta") {
		t.Fatal(body)
	}
	if _, body, _ = get(t, s.URL+"/logs"); body != `["2026-02-01_100000.csv","2026-01-01_100000.csv"]` {
		t.Fatal(body)
	}
	if _, body, _ = get(t, s.URL+"/logs/2026-01-01_100000.csv"); !strings.Contains(body, "RPM") {
		t.Fatal(body)
	}
	for _, path := range []string{"/outro", "/assets/", "/assets", "/logs/../segredo.txt", "/logs/%2e%2e%2fsegredo.txt",
		"/%2e%2e/segredo.txt", "/logs/2030-01-01_000000.csv"} {
		if status, body, _ := get(t, s.URL+path); status != 404 || strings.Contains(body, "segredo") {
			t.Error(path, status, body)
		}
	}
}

func TestEcuChoice(t *testing.T) {
	root := t.TempDir()
	config := filepath.Join(root, "config.json")
	reader, err := NewReader(func(e *ecus.ECU) (ecus.Port, error) { return ecus.NewSimulator(e), nil },
		ecus.Default, &CSVLog{Folder: filepath.Join(root, "logs")}, "simulador", config)
	if err != nil {
		t.Fatal(err)
	}
	s := server(t, reader, filepath.Join(root, "logs"))
	post := func(body string, headers map[string]string) (int, string) {
		request, _ := http.NewRequest("POST", s.URL+"/ecu", strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		for key, value := range headers {
			if key == "Host" {
				request.Host = value
			} else {
				request.Header.Set(key, value)
			}
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		out, _ := io.ReadAll(response.Body)
		return response.StatusCode, string(out)
	}
	for _, c := range []struct {
		body    string
		headers map[string]string
	}{
		{`{"ecu":"x"}`, nil}, {`{"ecu":[]}`, nil}, {"lixo", nil}, {"[]", nil},
		{`{"ecu":"honda-obd1","x":"` + strings.Repeat("a", 300) + `"}`, nil},
		{`{"ecu":"honda-obd1"}`, map[string]string{"Content-Type": "text/plain"}},
		{`{"ecu":"honda-obd1"}`, map[string]string{"Origin": "http://exemplo.com"}},
		{`{"ecu":"honda-obd1"}`, map[string]string{"Origin": "null"}},
		{`{"ecu":"honda-obd1"}`, map[string]string{"Host": "exemplo.com"}},
	} {
		if status, _ := post(c.body, c.headers); status < 400 {
			t.Error(c.body, c.headers, status)
		}
	}
	if _, err := os.Stat(config); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("gravou configuração inválida")
	}
	reader.Poll()
	status, body := post(`{"ecu":"honda-obd1"}`, map[string]string{"Origin": "http://localhost:5173"})
	if status != 200 || body != `{"options":[{"id":"honda-obd1","name":"Honda OBD1"},{"id":"honda-obd2","name":"Honda OBD2"}],"selected":"honda-obd1"}` {
		t.Fatal(status, body)
	}
	reader.Poll()
	if names, _ := filepath.Glob(filepath.Join(root, "logs", "*.csv")); len(names) != 2 {
		t.Fatal(names)
	}
	if savedECU(config) != "honda-obd1" {
		t.Fatal(savedECU(config))
	}
	for _, text := range []string{"lixo", "[]", `{"ecu":"x"}`, `{"ecu":[]}`} {
		os.WriteFile(config, []byte(text), 0o644)
		if savedECU(config) != "" {
			t.Error(text)
		}
	}
}

func TestShow(t *testing.T) {
	var out bytes.Buffer
	if err := show(&out, ecus.NewSimulator(ecus.Default), ecus.Default, nil); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimRight(out.String(), "\n"), "\n")
	if len(lines) != 14 || !regexp.MustCompile(`^RPM\s+750 rpm$`).MatchString(lines[0]) {
		t.Fatal(out.String())
	}
	broken := newFlaky()
	broken.broken = 1
	out.Reset()
	if show(&out, broken, ecus.Default, nil) == nil || out.Len() != 0 {
		t.Fatal(out.String())
	}
}
