// Servidor local: abre o painel em http://localhost:3333
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import * as store from './store.js';
import * as G from './gemini.js';
import * as YT from './youtube.js';
import * as Q from './queue.js';
import { allStyles, PRESET_STYLES } from './styles.js';
import { suggestTopics, STEPS } from './pipeline.js';

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(store.ROOT, 'public')));
app.use('/arquivos', express.static(store.VIDEOS_DIR));
const upload = multer({ dest: store.UPLOADS_DIR, limits: { fileSize: 2 * 1024 * 1024 * 1024 } });

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (e) {
    console.error(e);
    res.status(400).json({ erro: e.message || String(e) });
  }
};

const mask = (k) => (k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '');
const publicChannel = ({ tokens, ...c }) => ({ ...c, conectado: Boolean(tokens?.refresh_token || tokens?.access_token) });

// ---------- Estado geral ----------
app.get('/api/state', wrap(() => {
  const s = store.settings();
  return {
    settings: {
      ...s,
      geminiApiKey: mask(s.geminiApiKey), youtubeApiKey: mask(s.youtubeApiKey), oauthClientSecret: mask(s.oauthClientSecret),
      temGemini: Boolean(s.geminiApiKey), temOauth: Boolean(s.oauthClientId && s.oauthClientSecret),
    },
    demo: G.isDemo(),
    channels: store.list('channels').map(publicChannel),
    moldes: store.list('moldes'),
    styles: allStyles(),
    ideas: store.list('ideas'),
    videos: [...store.list('videos')].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    quota: store.quotaStatus(),
    vozes: G.VOZES,
    musicas: fs.readdirSync(store.MUSIC_DIR).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f)),
    steps: STEPS,
  };
}));

app.put('/api/settings', wrap((req) => {
  const patch = { ...req.body };
  // Campos mascarados não sobrescrevem a chave real.
  for (const k of ['geminiApiKey', 'youtubeApiKey', 'oauthClientSecret']) {
    if (typeof patch[k] === 'string' && patch[k].includes('…')) delete patch[k];
    if (typeof patch[k] === 'string') patch[k] = patch[k].trim();
  }
  if (typeof patch.oauthClientId === 'string') patch.oauthClientId = patch.oauthClientId.trim();
  for (const k of ['uploadsPorDia', 'produzirEmParalelo', 'imagensEmParalelo']) if (k in patch) patch[k] = Number(patch[k]) || 1;
  store.updateSettings(patch);
  return { ok: true };
}));

app.get('/api/models', wrap(() => G.listModels()));

// ---------- Canais (OAuth) ----------
app.get('/oauth/start', (req, res) => {
  try {
    res.redirect(YT.authUrl());
  } catch (e) {
    res.status(400).send(`<p style="font-family:sans-serif">${e.message}</p>`);
  }
});
app.get('/oauth/callback', async (req, res) => {
  try {
    if (req.query.error) throw new Error(String(req.query.error));
    const ch = await YT.handleCallback(String(req.query.code));
    res.send(`<body style="font-family:sans-serif;background:#0b0b0d;color:#fff;padding:40px">
      <h2>Canal conectado: ${ch.titulo}</h2><p>Pode fechar esta aba.</p>
      <script>setTimeout(()=>{window.opener&&window.opener.postMessage('canal-conectado','*');window.close()},1200)</script></body>`);
  } catch (e) {
    res.status(400).send(`<body style="font-family:sans-serif;padding:40px"><h2>Erro ao conectar</h2><pre>${String(e.message).replace(/</g, '&lt;')}</pre></body>`);
  }
});
app.delete('/api/channels/:id', wrap((req) => { store.remove('channels', req.params.id); return { ok: true }; }));
app.get('/api/channels/:id/stats', wrap((req) => {
  const ch = store.get('channels', req.params.id);
  if (!ch) throw new Error('Canal não encontrado.');
  return YT.channelStats(ch, Number(req.query.dias) || 28);
}));

// ---------- Moldes ----------
app.post('/api/moldes', wrap((req) => store.insert('moldes', req.body)));
app.put('/api/moldes/:id', wrap((req) => store.update('moldes', req.params.id, req.body)));
app.delete('/api/moldes/:id', wrap((req) => { store.remove('moldes', req.params.id); return { ok: true }; }));
app.post('/api/moldes/:id/temas', wrap(async (req) => {
  const molde = store.get('moldes', req.params.id);
  if (!molde) throw new Error('Molde não encontrado.');
  return { temas: await suggestTopics(molde, Math.min(Number(req.body.n) || 10, 40)) };
}));

// ---------- Estilos ----------
app.post('/api/styles', wrap((req) => {
  const { nome, prompt, motion = 'kenburns', captions = 'bottom', veo = false } = req.body;
  if (!nome || !prompt) throw new Error('Dê um nome e um prompt ao estilo.');
  return store.insert('customStyles', { nome, prompt, motion, captions, veo, categoria: 'Meus estilos' });
}));
app.delete('/api/styles/:id', wrap((req) => {
  if (PRESET_STYLES.some((s) => s.id === req.params.id)) throw new Error('Estilos prontos não podem ser apagados.');
  store.remove('customStyles', req.params.id);
  return { ok: true };
}));
app.post('/api/styles/aprender', upload.single('video'), wrap(async (req) => {
  if (!req.file) throw new Error('Envie um vídeo de referência.');
  try {
    const st = await G.learnStyleFromVideo(req.file.path, req.file.mimetype || 'video/mp4');
    return store.insert('customStyles', {
      nome: st.nome, prompt: st.prompt, motion: st.motion || 'kenburns', captions: st.captions || 'bottom',
      segundosPorCena: st.segundosPorCena, resumo: st.resumo, veo: false, categoria: 'Meus estilos',
    });
  } finally {
    fs.rm(req.file.path, { force: true }, () => {});
  }
}));

// ---------- Ideias ----------
app.post('/api/ideas/hunt', wrap((req) => YT.hunt(req.body)));
app.post('/api/ideas', wrap((req) => {
  const exists = store.list('ideas').find((i) => i.ytId && i.ytId === req.body.ytId);
  return exists || store.insert('ideas', req.body);
}));
app.delete('/api/ideas/:id', wrap((req) => { store.remove('ideas', req.params.id); return { ok: true }; }));

// ---------- Vídeos ----------
// body: { moldeId, temas?: string[], referencias?: idea[], formato? }
app.post('/api/videos', wrap((req) => {
  const { moldeId, temas = [], referencias = [], formato } = req.body;
  if (!store.get('moldes', moldeId)) throw new Error('Escolha um molde.');
  const base = { moldeId, formato, status: 'na_fila', steps: {}, progress: '' };
  const created = [
    ...temas.filter((t) => t && t.trim()).map((t) => store.insert('videos', { ...base, tema: t.trim(), titulo: t.trim() })),
    ...referencias.map((r) => store.insert('videos', { ...base, referencia: r, titulo: r.titulo })),
  ];
  if (!created.length) throw new Error('Informe pelo menos um tema ou vídeo de referência.');
  return created;
}));
app.put('/api/videos/:id', wrap((req) => {
  const { titulo, descricao, tags, publishAt } = req.body;
  const patch = {};
  if (titulo !== undefined) patch.titulo = String(titulo).slice(0, 100);
  if (descricao !== undefined) patch.descricao = String(descricao).slice(0, 4900);
  if (tags !== undefined) patch.tags = Array.isArray(tags) ? tags : String(tags).split(',').map((t) => t.trim()).filter(Boolean);
  if (publishAt !== undefined) patch.publishAt = publishAt;
  return store.update('videos', req.params.id, patch);
}));
app.post('/api/videos/:id/retry', wrap((req) => {
  const v = store.get('videos', req.params.id);
  if (!v) throw new Error('Vídeo não encontrado.');
  const produced = fs.existsSync(path.join(store.VIDEOS_DIR, v.id, 'video.mp4')) && v.arquivo;
  return store.update('videos', v.id, { status: produced ? 'agendado' : 'na_fila', erro: null });
}));
app.post('/api/videos/:id/refazer', wrap((req) => {
  // Refaz a partir de uma etapa: apaga os arquivos dela e das seguintes.
  const v = store.get('videos', req.params.id);
  const dir = path.join(store.VIDEOS_DIR, v.id);
  const from = STEPS.indexOf(req.body.etapa);
  if (from < 0) throw new Error('Etapa inválida.');
  const kill = {
    roteiro: ['roteiro.json'], narracao: ['tempos.json', 'narracao.wav', 'audio'], cenas: ['cenas'],
    edicao: ['video.mp4', 'clipes', 'cenas_juntas.mp4', 'legenda.ass'], thumbnail: ['thumbnail.jpg', 'thumbnail_raw.png'],
  };
  for (const st of STEPS.slice(from)) for (const f of kill[st]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  if (from <= STEPS.indexOf('cenas')) fs.rmSync(path.join(dir, 'video.mp4'), { force: true });
  return store.update('videos', v.id, { status: 'na_fila', erro: null, arquivo: null, steps: {} });
}));
app.post('/api/videos/:id/agendar', wrap((req) => Q.schedule(req.params.id, req.body.publishAt || null)));
app.post('/api/videos/:id/desagendar', wrap((req) => {
  const v = store.get('videos', req.params.id);
  if (v?.status !== 'agendado') throw new Error('Esse vídeo não está aguardando upload.');
  return store.update('videos', v.id, { status: 'pronto', publishAt: null });
}));
app.post('/api/uploads/agora', wrap(async () => { await Q.tickUploads(); return store.quotaStatus(); }));
app.delete('/api/videos/:id', wrap((req) => {
  const v = store.get('videos', req.params.id);
  if (v?.status === 'produzindo') throw new Error('Espere terminar a produção para apagar.');
  fs.rmSync(path.join(store.VIDEOS_DIR, req.params.id), { recursive: true, force: true });
  store.remove('videos', req.params.id);
  return { ok: true };
}));
app.get('/api/videos/:id/roteiro', wrap((req) => {
  const f = path.join(store.VIDEOS_DIR, req.params.id, 'roteiro.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}));

// ---------- Músicas de fundo ----------
app.post('/api/musicas', upload.single('musica'), wrap((req) => {
  if (!req.file) throw new Error('Envie um arquivo de áudio.');
  const name = path.basename(req.file.originalname).replace(/[^\w.\- ]/g, '_');
  fs.renameSync(req.file.path, path.join(store.MUSIC_DIR, name));
  return { ok: true, nome: name };
}));

const port = Number(process.env.PORT) || store.settings().port || 3333;
store.updateSettings({ port });
const server = app.listen(port, '127.0.0.1', () => {
  Q.startWorkers();
  console.log(`\n  Fábrica Dark rodando em  http://localhost:${port}\n${G.isDemo() ? '  (modo demonstração: coloque sua chave do Gemini em Configurações)\n' : ''}`);
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`\n  A Fábrica Dark já está aberta em outra janela. Abra no navegador: http://localhost:${port}\n`);
  } else {
    console.error(e);
  }
  process.exit(1);
});
