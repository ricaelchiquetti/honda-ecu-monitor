// Package ecus: protocolo Honda (K-line, somente leitura), tradutores e simulador.
//
// Para incluir uma ECU, crie o tradutor (ver honda.go) e acrescente em All.
package ecus

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
)

const (
	Read    = 0x20
	RowSize = 0x10
)

var (
	ErrTimeout  = errors.New("resposta incompleta")
	ErrChecksum = errors.New("checksum inválido")
	ErrFormat   = errors.New("resposta inesperada")
)

// Port envia um pedido e devolve o que foi recebido (cabo ou simulador).
type Port interface {
	Transact(request []byte, size int) ([]byte, error)
	Reset()
}

type Value struct {
	Name  string
	V     float64
	Unit  string
	Whole bool // inteiro: sem casas decimais no terminal
}

// Values mantém a ordem das colunas do log.
type Values []Value

func (v Values) Get(name string) float64 {
	for _, item := range v {
		if item.Name == name {
			return item.V
		}
	}
	return 0
}

// MarshalJSON gera {nome: [valor, unidade]}, o formato que o painel lê.
func (v Values) MarshalJSON() ([]byte, error) {
	if v == nil {
		return []byte("null"), nil
	}
	object := make(map[string][2]any, len(v))
	for _, item := range v {
		object[item.Name] = [2]any{item.V, item.Unit}
	}
	return json.Marshal(object)
}

func checksum(data []byte) byte {
	var sum byte
	for _, b := range data {
		sum += b
	}
	return -sum
}

func BuildRequest(address, size byte) []byte {
	frame := []byte{Read, 0x05, address, size}
	return append(frame, checksum(frame))
}

// ParseResponse devolve os dados de uma resposta `00 <size+3> <dados> <checksum>`.
func ParseResponse(response []byte, size int) ([]byte, error) {
	if len(response) < size+3 {
		return nil, fmt.Errorf("%w: %d de %d bytes", ErrTimeout, len(response), size+3)
	}
	if response[0] != 0 || int(response[1]) != size+3 || len(response) != size+3 {
		return nil, fmt.Errorf("%w: % x", ErrFormat, response)
	}
	if checksum(response[:len(response)-1]) != response[len(response)-1] {
		return nil, fmt.Errorf("%w: % x", ErrChecksum, response)
	}
	return bytes.Clone(response[2 : len(response)-1]), nil
}

// ReadAll lê todas as linhas do tradutor; qualquer erro descarta a leitura inteira.
func ReadAll(port Port, translator *ECU) (Values, error) {
	var values Values
	for _, address := range translator.Rows {
		response, err := port.Transact(BuildRequest(address, RowSize), RowSize+3)
		if err != nil {
			return nil, err
		}
		data, err := ParseResponse(response, RowSize)
		if err != nil {
			return nil, err
		}
		values = append(values, translator.Decode(address, data)...)
	}
	return values, nil
}
