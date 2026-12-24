package main

import (
	"encoding/csv"
	"errors"
	"math"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"ecu-monitor/ecus"
)

// CSVLog grava cada leitura em um CSV novo, criado na primeira leitura.
type CSVLog struct {
	Folder string
	path   string
}

// Restart faz a próxima leitura abrir um arquivo novo.
func (l *CSVLog) Restart() { l.path = "" }

func (l *CSVLog) Write(values ecus.Values) error {
	now := time.Now()
	row := []string{now.Format("2006-01-02T15:04:05.000")}
	header := []string{"data_hora"}
	for _, v := range values {
		header = append(header, v.Name+" ("+v.Unit+")")
		row = append(row, strconv.FormatFloat(math.Round(v.V*100)/100, 'f', -1, 64))
	}
	rows := [][]string{row}
	var file *os.File
	var err error
	if l.path == "" {
		if err := os.MkdirAll(l.Folder, 0o755); err != nil {
			return err
		}
		rows = [][]string{header, row}
		// troca de ECU no mesmo segundo: avança o nome em vez de sobrescrever
		for stamp := now; ; stamp = stamp.Add(time.Second) {
			path := filepath.Join(l.Folder, stamp.Format("2006-01-02_150405")+".csv")
			file, err = os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
			if errors.Is(err, os.ErrExist) {
				continue
			}
			if err != nil {
				return err
			}
			l.path = path
			break
		}
	} else if file, err = os.OpenFile(l.path, os.O_WRONLY|os.O_APPEND, 0o644); err != nil {
		return err
	}
	// abre e fecha a cada leitura: a linha vai para o disco mesmo com Ctrl+C
	writer := csv.NewWriter(file)
	writer.UseCRLF = true
	return errors.Join(writer.WriteAll(rows), file.Close())
}
