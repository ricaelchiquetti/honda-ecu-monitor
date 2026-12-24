// Cabo K-line na porta serial. Só envia a inicialização e os pedidos de leitura.
package main

import (
	"bytes"
	"fmt"
	"io"
	"time"

	"go.bug.st/serial"
)

const (
	initWait    = 300 * time.Millisecond
	readTimeout = 200 * time.Millisecond
)

type link interface {
	io.ReadWriteCloser
	ResetInputBuffer() error
}

type SerialPort struct {
	path        string
	init        []byte
	open        func(path string) (link, error)
	sleep       func(time.Duration)
	link        link
	initialized bool
}

func openSerial(path string) (link, error) {
	port, err := serial.Open(path, &serial.Mode{BaudRate: 9600})
	if err != nil {
		return nil, err
	}
	if err := port.SetReadTimeout(readTimeout); err != nil {
		port.Close()
		return nil, err
	}
	return port, nil
}

// NewSerialPort não abre a porta: isso acontece na primeira leitura.
func NewSerialPort(path string, init []byte) *SerialPort {
	return &SerialPort{path: path, init: init, open: openSerial, sleep: time.Sleep}
}

// Reset fecha a porta; a próxima leitura reabre e refaz a inicialização.
func (p *SerialPort) Reset() {
	if p.link != nil {
		p.link.Close()
	}
	p.link, p.initialized = nil, false
}

func (p *SerialPort) Transact(request []byte, size int) ([]byte, error) {
	if p.link == nil {
		opened, err := p.open(p.path)
		if err != nil {
			return nil, fmt.Errorf("não foi possível abrir %s: %w", p.path, err)
		}
		p.link = opened
	}
	received, err := p.exchange(request, len(request)+size)
	if err != nil {
		return nil, fmt.Errorf("falha na porta %s: %w", p.path, err)
	}
	return bytes.TrimPrefix(received, request), nil
}

func (p *SerialPort) exchange(request []byte, want int) ([]byte, error) {
	if !p.initialized {
		if _, err := p.link.Write(p.init); err != nil {
			return nil, err
		}
		p.sleep(initWait)
		p.initialized = true
	}
	if err := p.link.ResetInputBuffer(); err != nil {
		return nil, err
	}
	if _, err := p.link.Write(request); err != nil {
		return nil, err
	}
	// shortcut: supõe cabo com eco; sem eco cada leitura gasta os 200 ms, ajustar após testar o cabo
	received, chunk := []byte{}, make([]byte, want)
	for deadline := time.Now().Add(readTimeout); len(received) < want && time.Now().Before(deadline); {
		n, err := p.link.Read(chunk[:want-len(received)])
		if err != nil {
			return nil, err
		}
		if n == 0 {
			break // tempo esgotado
		}
		received = append(received, chunk[:n]...)
	}
	return received, nil
}
