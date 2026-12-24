#!/bin/sh
# Gera o painel e os executáveis em bin/.
set -e
cd "$(dirname "$0")"
(cd painel && npm install && npm run build)
for target in linux/amd64 linux/arm64 linux/arm windows/amd64; do
  os=${target%/*} arch=${target#*/}
  ext=; [ "$os" = windows ] && ext=.exe
  CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath -o "bin/ecu-monitor-$os-$arch$ext" .
done
ls -l bin
