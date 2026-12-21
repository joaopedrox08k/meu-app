#!/usr/bin/env bash
# Mac/Linux: dê dois cliques para abrir. Deixe a janela aberta enquanto usa.
cd "$(dirname "$0")"
[ -d node_modules/ffmpeg-static ] || { echo "Rode o instalar.command primeiro."; read -p "Enter para sair"; exit 1; }
( sleep 3; open http://localhost:3333 2>/dev/null || xdg-open http://localhost:3333 2>/dev/null ) >/dev/null 2>&1 &
echo "Fábrica Dark em http://localhost:3333 — deixe esta janela aberta."
node src/server.js
