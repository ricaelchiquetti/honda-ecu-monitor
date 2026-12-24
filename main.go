// Lê a ECU (simulada ou pelo cabo) e mostra os valores no terminal ou no navegador.
package main

import (
	"embed"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"ecu-monitor/ecus"
)

// gerado por `npm run build` em painel/, antes de compilar
//
//go:embed all:painel/dist
var dist embed.FS

const address = "127.0.0.1:8000"

func show(out io.Writer, port ecus.Port, translator *ecus.ECU, csvLog *CSVLog) error {
	values, err := ecus.ReadAll(port, translator)
	if err != nil {
		return err
	}
	if csvLog != nil {
		if err := csvLog.Write(values); err != nil {
			return err
		}
	}
	for _, v := range values {
		decimals := 2
		if v.Whole {
			decimals = 0
		}
		fmt.Fprintf(out, "%-14s%8s %s\n", v.Name, strconv.FormatFloat(v.V, 'f', decimals, 64), v.Unit)
	}
	return nil
}

func run() error {
	obd := flag.Int("obd", 0, "ECU Honda OBD1 ou OBD2 (sem isto, a escolhida no painel; senão OBD2)")
	web := flag.Bool("web", false, "painel no navegador")
	logging := flag.Bool("log", false, "grava as leituras em logs/")
	portPath := flag.String("port", "", "porta do cabo, ex.: /dev/ttyUSB0 ou COM3 (sem ela, simulador)")
	demo := flag.Bool("demo", false, "simulador com valores variando")
	flag.Parse()
	if flag.NArg() > 0 || (*obd != 0 && *obd != 1 && *obd != 2) {
		return fmt.Errorf("argumentos inválidos, veja -h")
	}
	if *demo && *portPath != "" {
		return fmt.Errorf("--demo é só para o simulador, não use com --port")
	}

	// logs e configuração ficam ao lado do executável
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	folder := filepath.Dir(executable)
	config := filepath.Join(folder, "config.json")
	logs := filepath.Join(folder, "logs")
	var csvLog *CSVLog
	if *logging {
		csvLog = &CSVLog{Folder: logs}
	}

	chosen := savedECU(config)
	if *obd != 0 {
		chosen = "honda-obd" + strconv.Itoa(*obd)
	}
	translator := ecus.Get(chosen)
	if translator == nil {
		translator = ecus.Default
	}
	start := time.Now()
	open := func(e *ecus.ECU) (ecus.Port, error) {
		switch {
		case *portPath != "":
			return NewSerialPort(*portPath, e.Init), nil
		case *demo:
			return ecus.NewDemoSimulator(e, func() float64 { return time.Since(start).Seconds() }), nil
		}
		return ecus.NewSimulator(e), nil
	}

	if !*web {
		port, err := open(translator)
		if err != nil {
			return err
		}
		return show(os.Stdout, port, translator, csvLog)
	}
	panel, err := fs.Sub(dist, "painel/dist")
	if err != nil {
		return err
	}
	source := "simulador"
	if *portPath != "" {
		source = "cabo"
	}
	reader, err := NewReader(open, translator, csvLog, source, config)
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp", address)
	if err != nil {
		return err
	}
	go reader.Run()
	fmt.Printf("Painel em http://%s (Ctrl+C para sair)\n", address)
	server := &http.Server{Handler: handler(reader, panel, logs), ReadHeaderTimeout: 5 * time.Second}
	return server.Serve(listener)
}

func main() {
	log.SetFlags(log.LstdFlags)
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "Erro:", err)
		os.Exit(1)
	}
}
