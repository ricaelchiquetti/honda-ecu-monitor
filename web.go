// Lê a ECU em ciclo e serve o painel, somente em 127.0.0.1.
package main

import (
	"encoding/json"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"ecu-monitor/ecus"
)

const interval = 500 * time.Millisecond

var logName = regexp.MustCompile(`^\d{4}-\d\d-\d\d_\d{6}\.csv$`)

// fixos: no Windows a tabela do sistema pode entregar .js como texto, e o painel não abre
var contentTypes = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
}

type Snapshot struct {
	Values ecus.Values
	Error  string
	Source string
}

func (s Snapshot) MarshalJSON() ([]byte, error) {
	var message *string
	if s.Error != "" {
		message = &s.Error
	}
	return json.Marshal(map[string]any{"values": s.Values, "error": message, "source": s.Source})
}

// savedECU devolve o id escolhido no painel, ou "" se não houver um válido.
func savedECU(file string) string {
	var config struct{ ECU string }
	data, err := os.ReadFile(file)
	if err != nil || json.Unmarshal(data, &config) != nil || ecus.Get(config.ECU) == nil {
		return ""
	}
	return config.ECU
}

type openPort func(*ecus.ECU) (ecus.Port, error)

type Reader struct {
	open           openPort
	ecu            *ecus.ECU
	port           ecus.Port
	log            *CSVLog
	source, config string

	mu       sync.Mutex // leitura e troca de ECU
	stateMu  sync.RWMutex
	snapshot Snapshot
	selected string
}

func NewReader(open openPort, translator *ecus.ECU, log *CSVLog, source, config string) (*Reader, error) {
	port, err := open(translator)
	if err != nil {
		return nil, err
	}
	r := &Reader{open: open, ecu: translator, port: port, log: log, source: source, config: config}
	r.selected = translator.ID
	r.publish(nil, "aguardando a primeira leitura")
	return r, nil
}

func (r *Reader) publish(values ecus.Values, message string) {
	r.stateMu.Lock()
	defer r.stateMu.Unlock()
	r.snapshot = Snapshot{values, message, r.source}
}

// Snapshot e Selected não esperam a leitura em andamento.
func (r *Reader) Snapshot() Snapshot {
	r.stateMu.RLock()
	defer r.stateMu.RUnlock()
	return r.snapshot
}

func (r *Reader) Selected() string {
	r.stateMu.RLock()
	defer r.stateMu.RUnlock()
	return r.selected
}

func (r *Reader) Select(translator *ecus.ECU) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if translator != r.ecu {
		r.port.Reset() // libera o cabo; se a abertura falhar, a porta antiga reabre sozinha
		port, err := r.open(translator)
		if err != nil {
			return err
		}
		r.port, r.ecu = port, translator
		if r.log != nil {
			r.log.Restart()
		}
		r.publish(nil, "trocando de ECU")
		r.stateMu.Lock()
		r.selected = translator.ID
		r.stateMu.Unlock()
	}
	data, _ := json.Marshal(map[string]string{"ecu": translator.ID})
	return os.WriteFile(r.config, data, 0o644)
}

func (r *Reader) internalError(cause any) {
	// sem isto o programa cai e a página mostra valores antigos
	log.Println("erro ao ler ou gravar:", cause)
	r.port.Reset()
	r.publish(nil, "erro interno, veja o terminal")
}

func (r *Reader) Poll() {
	r.mu.Lock()
	defer r.mu.Unlock()
	defer func() {
		if cause := recover(); cause != nil {
			r.internalError(cause)
		}
	}()
	values, err := ecus.ReadAll(r.port, r.ecu)
	if err != nil {
		r.port.Reset()
		r.publish(nil, err.Error())
		return
	}
	if r.log != nil {
		if err := r.log.Write(values); err != nil {
			r.internalError(err)
			return
		}
	}
	r.publish(values, "")
}

func (r *Reader) Run() {
	for {
		r.Poll()
		time.Sleep(interval)
	}
}

func send(w http.ResponseWriter, kind string, body []byte) {
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Cache-Control", "no-store")
	w.Write(body)
}

func sendJSON(w http.ResponseWriter, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		log.Println(err)
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	send(w, "application/json; charset=utf-8", body)
}

func isLocal(host string) bool { return host == "127.0.0.1" || host == "localhost" }

// sameMachine barra outros sites: exige JSON (o navegador teria que pedir permissão) e endereço local.
func sameMachine(r *http.Request) bool {
	host := r.Host
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		parsed, err := url.Parse(origin)
		if err != nil || !isLocal(parsed.Hostname()) {
			return false
		}
	}
	kind, _, _ := strings.Cut(r.Header.Get("Content-Type"), ";")
	return isLocal(host) && strings.TrimSpace(kind) == "application/json"
}

func handler(reader *Reader, panel fs.FS, logs string) http.Handler {
	sendECUs := func(w http.ResponseWriter) {
		type option struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		}
		var options []option
		for _, e := range ecus.All() {
			options = append(options, option{e.ID, e.Name})
		}
		sendJSON(w, map[string]any{"options": options, "selected": reader.Selected()})
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		switch {
		case r.Method == http.MethodPost:
			// única alteração aceita: escolher a ECU
			if p != "/ecu" || !sameMachine(r) {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			var body struct{ ECU string }
			err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 200)).Decode(&body)
			translator := ecus.Get(body.ECU)
			if err != nil || translator == nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			if err := reader.Select(translator); err != nil {
				log.Println("erro ao trocar de ECU:", err)
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			sendECUs(w)
		case r.Method != http.MethodGet && r.Method != http.MethodHead:
			w.WriteHeader(http.StatusMethodNotAllowed)
		case p == "/data":
			sendJSON(w, reader.Snapshot())
		case p == "/ecu":
			sendECUs(w)
		case p == "/logs":
			names := []string{}
			entries, _ := os.ReadDir(logs)
			for _, entry := range entries {
				if logName.MatchString(entry.Name()) {
					names = append(names, entry.Name())
				}
			}
			slices.Sort(names)
			slices.Reverse(names)
			sendJSON(w, names)
		case strings.HasPrefix(p, "/logs/"):
			name := strings.TrimPrefix(p, "/logs/")
			if logName.MatchString(name) {
				if body, err := os.ReadFile(filepath.Join(logs, name)); err == nil {
					send(w, "text/csv; charset=utf-8", body)
					return
				}
			}
			http.NotFound(w, r)
		default:
			name := strings.TrimPrefix(p, "/")
			if name == "" {
				name = "index.html"
			}
			// fs.ReadFile recusa caminhos com ".." e falha em pastas
			body, err := fs.ReadFile(panel, name)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			kind, ok := contentTypes[path.Ext(name)]
			if !ok {
				kind = http.DetectContentType(body)
			}
			send(w, kind, body)
		}
	})
}
