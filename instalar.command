#!/usr/bin/env bash
# Mac: dê dois cliques neste arquivo (se o Mac bloquear: botão direito → Abrir).
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then
  echo "Instale o Node.js LTS no site que vai abrir e rode este instalador de novo."
  open https://nodejs.org 2>/dev/null || xdg-open https://nodejs.org 2>/dev/null
  read -p "Enter para sair"; exit 1
fi
echo "Baixando os componentes (pode levar alguns minutos)..."
npm install --no-audit --no-fund || { echo "Erro na instalação. Verifique a internet."; read -p "Enter para sair"; exit 1; }
chmod +x iniciar.command iniciar.sh
echo "Pronto! Para abrir depois, dê dois cliques em iniciar.command"
./iniciar.command
