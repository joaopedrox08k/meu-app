// Integração oficial com o YouTube: login (OAuth), caçada de ideias, upload agendado e estatísticas.
import fs from 'node:fs';
import { google } from 'googleapis';
import * as store from './store.js';
import * as G from './gemini.js';

const SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/yt-analytics-monetary.readonly',
];

function oauth() {
  const s = store.settings();
  if (!s.oauthClientId || !s.oauthClientSecret) {
    throw new Error('Configure o Client ID e o Client Secret do Google em Configurações (veja o passo a passo no README).');
  }
  return new google.auth.OAuth2(s.oauthClientId, s.oauthClientSecret, `http://localhost:${s.port}/oauth/callback`);
}

export function authUrl() {
  return oauth().generateAuthUrl({ access_type: 'offline', prompt: 'consent select_account', scope: SCOPES });
}

export async function handleCallback(code) {
  const client = oauth();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  const yt = google.youtube({ version: 'v3', auth: client });
  const res = await yt.channels.list({ part: ['snippet', 'statistics'], mine: true });
  const ch = res.data.items?.[0];
  if (!ch) throw new Error('Essa conta Google não tem canal no YouTube.');
  const existing = store.list('channels').find((c) => c.ytId === ch.id);
  const data = {
    ytId: ch.id,
    titulo: ch.snippet.title,
    foto: ch.snippet.thumbnails?.default?.url,
    inscritos: Number(ch.statistics?.subscriberCount || 0),
    tokens: { ...(existing?.tokens || {}), ...tokens },
  };
  return existing ? store.update('channels', existing.id, data) : store.insert('channels', data);
}

function clientFor(channel) {
  const client = oauth();
  client.setCredentials(channel.tokens);
  client.on('tokens', (t) => store.update('channels', channel.id, { tokens: { ...channel.tokens, ...t } }));
  return client;
}

// Para buscas públicas: usa a chave de API se houver; senão, o login de qualquer canal conectado.
function searchAuth() {
  const s = store.settings();
  if (s.youtubeApiKey) return s.youtubeApiKey;
  const ch = store.list('channels')[0];
  if (ch) return clientFor(ch);
  throw new Error('Para caçar ideias, conecte um canal ou coloque uma chave da YouTube Data API em Configurações.');
}

const isoDur = (d = '') => {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d) || [];
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
};

// Caça vídeos que performaram muito acima do tamanho do canal (outliers).
export async function hunt({ nicho, formato = 'long', dias = 90, idioma = 'en', minOutlier = 5 }) {
  if (!nicho) throw new Error('Digite um nicho.');
  const yt = google.youtube({ version: 'v3', auth: searchAuth() });
  let q = nicho;
  if (idioma === 'en' && !G.isDemo()) {
    q = (await G.generateText(`Traduza para uma busca curta do YouTube em inglês (só a busca, nada mais): ${nicho}`)).replace(/["\n]/g, ' ').trim();
  }
  const publishedAfter = new Date(Date.now() - dias * 864e5).toISOString();
  const search = await yt.search.list({
    part: ['id'], q, type: ['video'], order: 'viewCount', maxResults: 50, publishedAfter,
    relevanceLanguage: idioma, videoDuration: formato === 'short' ? 'short' : 'any', safeSearch: 'none',
  });
  const ids = (search.data.items || []).map((i) => i.id.videoId).filter(Boolean);
  if (!ids.length) return { busca: q, videos: [] };
  const vids = (await yt.videos.list({ part: ['snippet', 'statistics', 'contentDetails'], id: ids })).data.items || [];
  const chIds = [...new Set(vids.map((v) => v.snippet.channelId))];
  const chans = (await yt.channels.list({ part: ['statistics'], id: chIds, maxResults: 50 })).data.items || [];
  const subs = Object.fromEntries(chans.map((c) => [c.id, Number(c.statistics?.subscriberCount || 0)]));
  const videos = vids.map((v) => {
    const views = Number(v.statistics?.viewCount || 0);
    const inscritos = subs[v.snippet.channelId] || 0;
    const dur = isoDur(v.contentDetails?.duration);
    return {
      ytId: v.id,
      titulo: v.snippet.title,
      descricao: (v.snippet.description || '').slice(0, 1500),
      canal: v.snippet.channelTitle,
      canalId: v.snippet.channelId,
      publicado: v.snippet.publishedAt,
      thumb: v.snippet.thumbnails?.high?.url || v.snippet.thumbnails?.medium?.url,
      views, inscritos, duracao: dur,
      outlier: Math.round((views / Math.max(inscritos, 1000)) * 10) / 10,
    };
  }).filter((v) => (formato === 'short' ? v.duracao <= 180 : v.duracao > 180))
    .filter((v) => v.outlier >= minOutlier)
    .sort((a, b) => b.outlier - a.outlier);
  return { busca: q, videos };
}

export async function upload(video) {
  const molde = store.get('moldes', video.moldeId);
  const channel = store.get('channels', molde?.channelId);
  if (!channel) throw new Error('O molde não tem canal conectado.');
  const auth = clientFor(channel);
  const yt = google.youtube({ version: 'v3', auth });
  const file = `${store.VIDEOS_DIR}/${video.id}/video.mp4`;
  const publishAt = video.publishAt && new Date(video.publishAt) > new Date(Date.now() + 15 * 60000) ? video.publishAt : null;
  const res = await yt.videos.insert({
    part: ['snippet', 'status'],
    notifySubscribers: true,
    requestBody: {
      snippet: {
        title: video.titulo, description: video.descricao, tags: video.tags,
        categoryId: molde.categoria || '27',
        defaultLanguage: molde.codigoIdioma || 'pt-BR', defaultAudioLanguage: molde.codigoIdioma || 'pt-BR',
      },
      status: {
        privacyStatus: publishAt ? 'private' : (molde.privacidade || 'public'),
        publishAt: publishAt || undefined,
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: true, // aviso obrigatório de conteúdo feito com IA
      },
    },
    media: { body: fs.createReadStream(file) },
  });
  const ytId = res.data.id;
  const thumb = `${store.VIDEOS_DIR}/${video.id}/thumbnail.jpg`;
  let avisoThumb = null;
  if (fs.existsSync(thumb)) {
    try {
      await yt.thumbnails.set({ videoId: ytId, media: { mimeType: 'image/jpeg', body: fs.createReadStream(thumb) } });
    } catch (e) {
      avisoThumb = `Thumbnail não enviada (o canal precisa estar verificado por telefone): ${e.message}`;
    }
  }
  return { ytId, url: `https://youtu.be/${ytId}`, avisoThumb, publishAt };
}

const statsCache = new Map();
export async function channelStats(channel, dias = 28) {
  const key = `${channel.id}:${dias}`;
  const hit = statsCache.get(key);
  if (hit && Date.now() - hit.t < 30 * 60000) return hit.data;
  const auth = clientFor(channel);
  const yt = google.youtube({ version: 'v3', auth });
  const ch = (await yt.channels.list({ part: ['statistics', 'snippet'], mine: true })).data.items?.[0];
  const ya = google.youtubeAnalytics({ version: 'v2', auth });
  const end = new Date();
  const start = new Date(Date.now() - dias * 864e5);
  const fmt = (d) => d.toISOString().slice(0, 10);
  let rows = [];
  let cols = [];
  for (const metrics of ['views,estimatedMinutesWatched,subscribersGained,estimatedRevenue', 'views,estimatedMinutesWatched,subscribersGained']) {
    try {
      const r = await ya.reports.query({ ids: 'channel==MINE', startDate: fmt(start), endDate: fmt(end), metrics, dimensions: 'day', sort: 'day', currency: 'BRL' });
      rows = r.data.rows || [];
      cols = (r.data.columnHeaders || []).map((c) => c.name);
      break;
    } catch { /* canal não monetizado: tenta sem receita */ }
  }
  const sum = (name) => rows.reduce((a, r) => a + Number(r[cols.indexOf(name)] || 0), 0);
  const data = {
    titulo: ch?.snippet?.title || channel.titulo,
    inscritos: Number(ch?.statistics?.subscriberCount || 0),
    viewsTotal: Number(ch?.statistics?.viewCount || 0),
    videos: Number(ch?.statistics?.videoCount || 0),
    periodo: {
      views: sum('views'),
      horas: Math.round(sum('estimatedMinutesWatched') / 60),
      inscritos: sum('subscribersGained'),
      receita: cols.includes('estimatedRevenue') ? Math.round(sum('estimatedRevenue') * 100) / 100 : null,
    },
    serie: rows.map((r) => ({ dia: r[0], views: Number(r[cols.indexOf('views')] || 0) })),
  };
  store.update('channels', channel.id, { inscritos: data.inscritos });
  statsCache.set(key, { t: Date.now(), data });
  return data;
}
