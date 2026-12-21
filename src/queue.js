// Filas: produção de vídeos (um por vez, ou mais se configurado) e upload agendado respeitando a cota diária.
import * as store from './store.js';
import { produce } from './pipeline.js';
import * as YT from './youtube.js';

const running = new Set();

// Status de um vídeo:
// na_fila → produzindo → pronto → agendado → enviando → enviado   (ou erro)

export function startWorkers() {
  // Vídeos que estavam produzindo quando o app fechou voltam pra fila.
  for (const v of store.list('videos')) {
    if (v.status === 'produzindo') store.update('videos', v.id, { status: 'na_fila' });
    if (v.status === 'enviando') store.update('videos', v.id, { status: 'agendado' });
  }
  setInterval(tickProduction, 3000);
  setInterval(tickUploads, 60000);
  setTimeout(tickUploads, 5000);
}

function tickProduction() {
  const max = Math.max(1, Number(store.settings().produzirEmParalelo) || 1);
  if (running.size >= max) return;
  const next = store.list('videos')
    .filter((v) => v.status === 'na_fila' && !running.has(v.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  if (!next) return;
  running.add(next.id);
  store.update('videos', next.id, { status: 'produzindo', erro: null, iniciadoEm: new Date().toISOString() });
  produce(next.id)
    .then((v) => {
      const molde = store.get('moldes', v.moldeId);
      if (molde?.autoAgendar) schedule(v.id);
    })
    .catch((e) => {
      console.error(`[produção] ${next.id}:`, e.message);
      store.update('videos', next.id, { status: 'erro', erro: e.message, progress: '' });
    })
    .finally(() => running.delete(next.id));
}

// Próximo horário livre segundo o ritmo de postagem do molde (ex.: 1 por dia às 15:00).
export function nextSlot(molde, ignoreId) {
  const horarios = (molde.horarios || '15:00').split(',').map((h) => h.trim()).filter((h) => /^\d{1,2}:\d{2}$/.test(h));
  const dias = Array.isArray(molde.diasSemana) && molde.diasSemana.length ? molde.diasSemana.map(Number) : [0, 1, 2, 3, 4, 5, 6];
  const taken = new Set(store.list('videos')
    .filter((v) => v.id !== ignoreId && v.publishAt && ['agendado', 'enviando', 'enviado'].includes(v.status))
    .filter((v) => store.get('moldes', v.moldeId)?.channelId === molde.channelId)
    .map((v) => new Date(v.publishAt).getTime()));
  const minTime = Date.now() + 60 * 60000;
  for (let d = 0; d < 400; d++) {
    const day = new Date();
    day.setDate(day.getDate() + d);
    if (!dias.includes(day.getDay())) continue;
    for (const h of horarios.length ? horarios : ['15:00']) {
      const [hh, mm] = h.split(':').map(Number);
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm, 0, 0);
      if (t.getTime() >= minTime && !taken.has(t.getTime())) return t.toISOString();
    }
  }
  return null;
}

export function schedule(videoId, publishAt) {
  const v = store.get('videos', videoId);
  if (!v || !['pronto', 'agendado', 'erro'].includes(v.status)) throw new Error('Só dá pra agendar um vídeo pronto.');
  if (!v.arquivo) throw new Error('O vídeo ainda não foi produzido.');
  const molde = store.get('moldes', v.moldeId);
  if (!molde?.channelId) throw new Error('Escolha um canal no molde antes de agendar.');
  const when = publishAt || nextSlot(molde, v.id);
  return store.update('videos', v.id, { status: 'agendado', publishAt: when, erro: null });
}

let uploading = false;
export async function tickUploads() {
  if (uploading) return;
  uploading = true;
  try {
    // Sobe com antecedência (publicação fica agendada no próprio YouTube), os mais próximos primeiro.
    const pending = store.list('videos')
      .filter((v) => v.status === 'agendado')
      .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));
    for (const v of pending) {
      const q = store.quotaStatus();
      if (q.usados >= q.limite) break;
      store.update('videos', v.id, { status: 'enviando' });
      try {
        const r = await YT.upload(v);
        store.addUpload();
        store.update('videos', v.id, { status: 'enviado', ytId: r.ytId, url: r.url, aviso: r.avisoThumb, enviadoEm: new Date().toISOString() });
      } catch (e) {
        const msg = String(e.message || e);
        if (/quota/i.test(msg)) {
          const st = store.quotaStatus();
          store.getDb().quota.uploads = st.limite; store.save();
          store.update('videos', v.id, { status: 'agendado' });
          break;
        }
        store.update('videos', v.id, { status: 'erro', erro: `Upload: ${msg}` });
      }
    }
  } finally {
    uploading = false;
  }
}
