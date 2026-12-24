# ecu-monitor

## Gerar e rodar (um executável, sem instalar nada na máquina)

Gerar, numa máquina com Node e Go 1.22+:

```
./build.sh      # executáveis em bin/: Linux, Raspberry (arm e arm64) e Windows
```

Copiar o executável para a máquina e rodar, num terminal:

```
./ecu-monitor-linux-amd64 --web --log --demo                  # simulador
./ecu-monitor-linux-amd64 --web --log --port /dev/ttyUSB0     # cabo (não testado no carro)
ecu-monitor-windows-amd64.exe --web --log --port COM3         # Windows
```

- Sem `--web` ele faz uma leitura no terminal e sai,
  então no Windows não adianta dar dois cliques.
- `logs/` e `config.json` ficam **na pasta do executável**. Para ver logs antigos, copie a pasta `logs/`.
- Testes: `go test . ./ecus` (depois de gerar o painel).
- Testes do painel: `npm test` em `painel/`.
- A ECU é escolhida em Configurações → ECU. `--obd 1` ou `--obd 2` força uma delas.
- No Linux, o acesso à porta do cabo costuma exigir o grupo `dialout`.
- Outra ECU: tradutor em `ecus/honda.go` (ou um arquivo novo) e inclusão em `All()`.

## Ligar no carro (Civic com conector de 3 pinos, sem o de 16)

Nada disto foi testado num carro.

```
conector 3 pinos ── adaptador 3→16 ── cabo USB KKL 409.1 ── computador
```

Comprar:

- Cabo USB **KKL 409.1** com chip **FTDI** (muitos anúncios usam CH340).
- Adaptador **Honda 3 pinos → OBD2 16 pinos**, de carro (o de moto tem outro conector).

Antes de ligar, conferir com multímetro onde cada fio do adaptador chega:

| Sinal no carro | Pino no plugue de 16 |
|---|---|
| 12 V | 16 |
| Terra | 4 e 5 |
| Dados (K-line) | 7 (há relato de adaptador ligado no 14, que está errado) |

A ordem dos 3 pinos varia conforme a fonte: conferir no multímetro e no esquema elétrico do carro.

Usar:

1. Com a chave ligada (motor pode ficar desligado), fazer uma leitura:
   `./ecu-monitor-linux-amd64 --port /dev/ttyUSB0` (no Windows, `--port COM3`).
2. Se temperatura e bateria vierem coerentes, abrir o painel:
   `./ecu-monitor-linux-amd64 --web --log --port /dev/ttyUSB0`
3. Erro de permissão no Linux: `sudo usermod -aG dialout $USER` e entrar de novo na sessão.
4. "Resposta incompleta": conferir a ligação do adaptador e se a chave está ligada.

## Alternativa: Arduino no lugar do cabo KKL (não implementado)

Dispensa o cabo KKL e o adaptador, mas precisa do conector de 3 pinos e de um circuito:

```
conector 3 pinos ── L9637D ── Arduino ── USB ── computador
```

Pinos do L9637D (SO-8): 1 RX, 2 LO, 3 VCC (5 V), 4 TX, 5 GND, 6 K, 7 VS (12 V), 8 LI.

- Ligar RX e TX do chip a dois pinos do Arduino, K à linha de dados do carro, VS aos 12 V (com
  fusível) e GND ao terra do carro e ao do Arduino. Os 12 V **nunca** vão num pino do Arduino.
- O circuito de teste usa um resistor de 510 Ω (½ W) entre K e 12 V: conferir a Figura 4 do
  [datasheet da ST](https://www.st.com/resource/en/datasheet/l9637.pdf) antes de montar.
- Falta escrever o sketch (repassar os bytes entre USB e K-line) e fazer o Go esperar uns 2 s depois
  de abrir a porta, porque o Arduino reinicia.

## Ideia para depois: alerta da luz do óleo (não implementado)

A ECU não informa a pressão do óleo: pelo que se sabe, o interruptor do motor liga direto na luz do
painel de instrumentos (conferir no esquema elétrico do carro antes de mexer).

Como fazer:

1. Puxar uma derivação do fio do interruptor de pressão do óleo, sem interromper o original.
2. Isolar com um optoacoplador, dimensionado para não acender a luz por fuga de corrente.
   Nunca ligar os 12 V do carro direto no computador, Arduino ou Raspberry.
3. Ler com Arduino por USB, ou pelo GPIO se o painel rodar num Raspberry Pi.
4. No programa: campo "Óleo" em `/data` (`ecus/honda.go`), entrada em `painel/src/fields.js` e um alerta
   padrão com sirene em `painel/src/alerts.js`.
5. Ignorar com o motor parado (RPM < 500): com a chave ligada a luz acende normalmente.
6. Depois de instalar, conferir que a luz original ainda acende ao ligar a chave.

Esquema com Arduino e optoacoplador PC817 (genérico, supõe interruptor que liga ao terra):

```
+12 V pós-chave ── fusível 1 A ── 2,2 kΩ ── pino 1 │PC817│ pino 4 ── D2 (INPUT_PULLUP)
fio do interruptor de óleo ─────────────── pino 2 │     │ pino 3 ── GND do Arduino
```

Diodo 1N4148 invertido entre os pinos 1 e 2. Não unir o GND do Arduino ao terra do carro por este
circuito. D2 em nível baixo = luz acesa. Para testar na bancada, encostar o D2 no GND.

Se não tiver prática com elétrica automotiva, peça a um eletricista.

## O que dá para fazer (ideias, nada implementado)

**Antes de tudo:** testar o cabo K-line no carro. Até hoje o programa só rodou com o simulador, e
quase tudo abaixo depende de leituras reais.

Só com os dados que já lemos:

- **Viagem:** distância, tempo ligado, velocidade média, máximas de RPM e temperatura.
- **Desempenho:** cronômetro de 0 a 100 km/h (precisão limitada: uma leitura a cada 0,5 s ou mais).
- **Marcha engatada:** estimada pela relação entre RPM e velocidade.
- **Consumo estimado:** pelo tempo de injeção e RPM. Exige a vazão dos bicos e calibrar abastecendo.
- **Saúde do motor:** tempo para esquentar (termostática), tensão de carga, tendência do ajuste longo.
- **Histórico de alertas:** quando disparou e com qual valor.
- **Logs:** vários campos no mesmo gráfico, eixo de tempo, comparar duas viagens, apagar antigos.
- **Uso no carro:** tela cheia, alerta falado, rodar num Raspberry Pi. Abrir no celular exige expor o
  servidor na rede (hoje só aceita o próprio computador), então pede senha ou rede isolada.

Precisa de mais do que temos hoje:

- **Códigos de falha (luz de injeção):** exige descobrir e testar no carro os endereços. Apagar códigos
  escreveria na ECU, e o programa é somente leitura.
- **Luz do óleo:** ver a seção acima.
- **Outras ECUs:** cada protocolo diferente precisa de um tradutor próprio, com mapa de bytes conhecido.
