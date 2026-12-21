#!/usr/bin/env bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Instale o Node.js em https://nodejs.org"; exit 1; }
[ -d node_modules ] || { echo "Instalando, aguarde..."; npm install; }
( sleep 2; (command -v open >/dev/null && open http://localhost:3333) || (command -v xdg-open >/dev/null && xdg-open http://localhost:3333) ) >/dev/null 2>&1 &
npm start
