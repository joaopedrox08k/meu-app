# Fábrica Dark

Ferramenta local para automatizar canais dark do YouTube:

**Ideias → Molde → Produzir → Upload agendado → Painel**

- **Ideias:** caça vídeos que explodiram (outliers) em qualquer nicho, em inglês ou português.
- **Moldes:** cada canal tem o seu. Guarda nicho, objetivo, tom, voz, estilo visual, thumbnail, produto e ritmo de postagem.
- **Produção:** um tema por linha (ou "Sugerir temas com IA"). Gera roteiro, narração, cenas, edição com legenda e música, thumbnail, título, descrição e tags.
- **Estilos:** 18 estilos prontos (palito, stickman, stop-motion massinha/crochê/papel, low-poly, anime 80, pixel RPG…). Também cria estilos novos a partir de um **vídeo de referência**.
- **Upload:** agenda nos horários do molde e sobe sozinho pela API oficial do YouTube, respeitando o limite diário. Marca o vídeo como "conteúdo feito com IA".
- **Painel:** views, horas, inscritos e receita estimada de todos os canais.

Tudo roda no **seu computador**. Você só paga o uso da API do Google Gemini, que tem cota grátis.

---

## 1. Instalar (só uma vez)

**Windows**
1. Baixe o arquivo **fabrica-dark.zip** e extraia (botão direito → "Extrair tudo"). Deixe a pasta num lugar fixo, como `Documentos`.
2. Abra a pasta e dê dois cliques em **`instalar.bat`**.
   - Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações → Executar assim mesmo**.
   - Se o Node.js não estiver instalado, o instalador instala sozinho. Depois é só fechar e dar dois cliques no `instalar.bat` de novo.
3. No final aparece o atalho **"Fabrica Dark"** na área de trabalho, e o app abre no navegador.

**Mac**
1. Instale o Node.js LTS em https://nodejs.org.
2. Extraia o ZIP e dê dois cliques em **`instalar.command`** (se o Mac bloquear: botão direito → Abrir).

**Para abrir depois:** use o atalho "Fabrica Dark" (Windows) ou `iniciar.command` (Mac). O painel abre em **http://localhost:3333**. Deixe a janela preta aberta enquanto o app produz e envia os vídeos; fechar a janela fecha o app.

O FFmpeg (o editor de vídeo) é baixado junto, não precisa instalar.

> Sem chave nenhuma, o app abre em **modo demonstração**: gera vídeos de teste com imagens coloridas e sem voz, só para você ver o fluxo funcionando.

## 2. Chave do Gemini (roteiro, voz, imagens)

1. Entre em https://aistudio.google.com/apikey e clique em **Create API key**.
2. No app: **Configurações → Chave da API do Gemini**, cole e clique em **Salvar**.
3. Clique em **"Ver modelos disponíveis na minha chave"**. Se algum nome de modelo padrão não aparecer na lista, troque pelo mais parecido (ex.: um modelo de imagem mais novo).

**Custos aproximados:** o roteiro custa quase nada. Cada imagem custa alguns centavos de dólar, e um vídeo de 8 min com cenas de 6 s tem ~80 imagens. A voz é barata. O **Veo** (animar cenas) é caro, por isso fica desligado por padrão: ligue no molde só para poucas cenas (ex.: o gancho). Para gastar menos, aumente os "segundos por cena".

## 3. Conectar canais do YouTube

Isso é feito uma vez só. Leva uns 10 minutos.

1. Acesse https://console.cloud.google.com e crie um projeto (ex.: "Fabrica Dark").
2. Em **APIs e serviços → Biblioteca**, ative:
   - **YouTube Data API v3**
   - **YouTube Analytics API**
3. Em **Tela de consentimento OAuth** (ou "Google Auth Platform"):
   - Tipo **Externo**, preencha o nome do app e o seu e-mail.
   - Em **Público-alvo / Usuários de teste**, adicione o(s) e-mail(s) Google dos seus canais.
4. Em **Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo de aplicativo: **App para computador** (Desktop).
   - Copie o **Client ID** e o **Client Secret**.
5. No app: **Configurações**, cole os dois e salve.
6. Vá em **Painel → + Conectar canal**, escolha a conta e o canal (contas de marca aparecem na lista) e autorize. Repita para cada canal.
7. Em **Moldes**, escolha o canal de cada molde.

**Avisos importantes**
- Enquanto o app do Google Cloud está em modo **"Teste"**, os vídeos enviados pela API podem ficar travados como **privados**. Para publicar de verdade, o Google exige uma **auditoria da API** (formulário gratuito "YouTube API Services – Audit and Quota Extension"). Enquanto isso, você pode baixar o MP4 e a thumbnail pela aba Upload e postar manualmente.
- **Cota:** o projeto do Google tem 10.000 unidades/dia, o que dá **~6 uploads por dia** no total. A cota zera à meia-noite do horário do Pacífico (~5h em Brasília). Para mais uploads, peça aumento de cota no mesmo formulário, ou use um projeto do Google para cada grupo de canais.
- Para a **thumbnail personalizada** subir, o canal precisa estar verificado por telefone (youtube.com/verify).

## 4. Como usar no dia a dia

1. **Moldes → Novo molde:** preencha o nicho, o objetivo, o estilo, a voz, o produto e o link. Escolha os horários e dias de postagem e marque "agendar sozinho" se quiser tudo automático.
2. **Ideias:** cace o nicho em inglês, salve os outliers bons e clique em **Produzir** (o vídeo vira um roteiro original inspirado no tema, nunca uma cópia).
3. **Produção:** cole vários temas (ou peça 20 sugestões para o mês) e clique em **Produzir**. Dá para ver cada etapa, assistir, ler o roteiro e refazer qualquer etapa.
4. **Upload:** revise o título, clique em **Agendar** (vai para o próximo horário livre) ou escolha a data. O app sobe sozinho.

Deixe o app aberto (a janela preta do terminal) para a fila produzir e subir os vídeos.

## 5. Boas práticas para não perder a monetização

O YouTube desmonetiza "conteúdo repetitivo ou produzido em massa". Por isso:
- Use temas virais como inspiração, mas deixe o roteiro **original** (é o que o app pede para a IA).
- Assista pelo menos o começo de cada vídeo antes de agendar.
- Use só músicas livres de direitos (Biblioteca de áudio do YouTube) na pasta `data/musicas`.
- Não use nomes, marcas ou personagens de terceiros nos títulos e thumbnails.

## Estrutura

```
src/server.js     servidor local e rotas da API
src/pipeline.js   produção: roteiro → narração → cenas → edição → thumbnail
src/gemini.js     Gemini (texto, voz, imagem, Veo, aprender estilo)
src/render.js     FFmpeg (movimento, legendas, música, montagem)
src/youtube.js    login, caçada de ideias, upload, estatísticas
src/queue.js      filas de produção e upload, horários de postagem
src/styles.js     estilos prontos
public/           painel (HTML/CSS/JS)
data/             seus dados, vídeos, chaves (fica só no seu PC)
assets/fonts/     fontes das legendas (Anton e Montserrat, licença SIL OFL)
```

## Próximos passos (fase 2)

- Vendas da Kiwify (e order bumps) no Painel
- Mais estilos prontos e prévia visual de cada estilo
- Thumbnail recriada a partir de uma referência
- Narração com ElevenLabs como opção
