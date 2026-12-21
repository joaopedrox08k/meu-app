// Produção de um vídeo do começo ao fim: roteiro → narração → cenas → edição → thumbnail → metadados.
// Cada etapa salva seus arquivos; se algo falhar, "Tentar de novo" continua de onde parou.
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.js';
import * as G from './gemini.js';
import * as R from './render.js';
import { getStyle } from './styles.js';

export const STEPS = ['roteiro', 'narracao', 'cenas', 'edicao', 'thumbnail'];

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.max(1, n) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

export function formatOf(video, molde) {
  const fmt = video.formato || molde.formato || 'long';
  return fmt === 'short'
    ? { fmt, W: 1080, H: 1920, aspect: '9:16' }
    : { fmt, W: 1920, H: 1080, aspect: '16:9' };
}

function setStep(v, step, state, progress = '') {
  store.update('videos', v.id, { steps: { ...v.steps, [step]: state }, progress });
}

export async function produce(videoId) {
  let v = store.get('videos', videoId);
  const molde = store.get('moldes', v.moldeId);
  if (!molde) throw new Error('O molde deste vídeo foi apagado.');
  const style = getStyle(v.estiloId || molde.estiloId);
  const { fmt, W, H, aspect } = formatOf(v, molde);
  const dir = path.join(store.VIDEOS_DIR, v.id);
  fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'cenas'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'clipes'), { recursive: true });
  const refresh = () => (v = store.get('videos', videoId));

  // 1. Roteiro
  const scriptFile = path.join(dir, 'roteiro.json');
  if (!fs.existsSync(scriptFile)) {
    setStep(v, 'roteiro', 'rodando', 'escrevendo o roteiro');
    const script = await writeScript(v, molde, style, fmt);
    fs.writeFileSync(scriptFile, JSON.stringify(script, null, 2));
    store.update('videos', v.id, { titulo: script.titulo.slice(0, 100) });
  }
  const script = JSON.parse(fs.readFileSync(scriptFile, 'utf8'));
  setStep(refresh(), 'roteiro', 'ok');

  // 2. Narração (em blocos de ~1200 caracteres; tempo de cada cena proporcional ao texto)
  const timingFile = path.join(dir, 'tempos.json');
  const narration = path.join(dir, 'narracao.wav');
  if (!fs.existsSync(timingFile) || !fs.existsSync(narration)) {
    setStep(refresh(), 'narracao', 'rodando', 'gravando a voz');
    const chunks = [];
    let cur = [];
    let len = 0;
    script.cenas.forEach((c, i) => {
      if (len + c.narracao.length > 1200 && cur.length) { chunks.push(cur); cur = []; len = 0; }
      cur.push(i); len += c.narracao.length;
    });
    if (cur.length) chunks.push(cur);
    const durs = new Array(chunks.length);
    let done = 0;
    await pool(chunks, 2, async (idxs, ci) => {
      const wav = path.join(dir, 'audio', `bloco_${String(ci).padStart(3, '0')}.wav`);
      const text = idxs.map((i) => script.cenas[i].narracao).join(' ');
      durs[ci] = fs.existsSync(wav) ? await R.duration(wav) : await G.tts(text, molde.voz, molde.tomVoz, wav);
      store.update('videos', v.id, { progress: `voz ${++done}/${chunks.length}` });
    });
    const timings = [];
    let t = 0;
    chunks.forEach((idxs, ci) => {
      const total = idxs.reduce((a, i) => a + script.cenas[i].narracao.length, 0) || 1;
      for (const i of idxs) {
        const d = durs[ci] * (script.cenas[i].narracao.length / total);
        timings[i] = { start: t, end: t + d };
        t += d;
      }
    });
    await R.concatAudio(chunks.map((_, ci) => path.join(dir, 'audio', `bloco_${String(ci).padStart(3, '0')}.wav`)), narration);
    fs.writeFileSync(timingFile, JSON.stringify(timings));
  }
  const timings = JSON.parse(fs.readFileSync(timingFile, 'utf8'));
  setStep(refresh(), 'narracao', 'ok');

  // 3. Cenas (imagens + animação opcional com Veo)
  setStep(refresh(), 'cenas', 'rodando', 'desenhando as cenas');
  const s = store.settings();
  const sceneFile = (i) => path.join(dir, 'cenas', `cena_${String(i).padStart(3, '0')}.png`);
  const veoFile = (i) => path.join(dir, 'cenas', `cena_${String(i).padStart(3, '0')}.mp4`);
  let made = script.cenas.filter((_, i) => fs.existsSync(sceneFile(i))).length;
  await pool(script.cenas.map((c, i) => i), s.imagensEmParalelo, async (i) => {
    if (fs.existsSync(sceneFile(i))) return;
    const c = script.cenas[i];
    const prompt = [
      style.prompt,
      `Scene: ${c.visual}`,
      script.personagens ? `Recurring characters (keep identical look): ${script.personagens}` : '',
      molde.extraVisual || '',
      aspect === '9:16' ? 'Vertical 9:16 composition, subject centered.' : 'Wide 16:9 cinematic composition.',
      'Do not write any text, letters or captions in the image.',
    ].filter(Boolean).join('\n');
    await G.image(prompt, aspect, sceneFile(i));
    store.update('videos', v.id, { progress: `cenas ${++made}/${script.cenas.length}` });
  });
  const veoCount = molde.animarVeo ? Math.min(Number(molde.veoCenas) || 0, script.cenas.length) : 0;
  for (let i = 0; i < veoCount; i++) {
    if (fs.existsSync(veoFile(i))) continue;
    store.update('videos', v.id, { progress: `animando com Veo ${i + 1}/${veoCount}` });
    await G.animateImage(sceneFile(i), `${style.prompt}. ${script.cenas[i].visual}. Subtle natural motion, camera steady.`, aspect, veoFile(i));
  }
  setStep(refresh(), 'cenas', 'ok');

  // 4. Edição
  const finalFile = path.join(dir, 'video.mp4');
  if (!fs.existsSync(finalFile)) {
    setStep(refresh(), 'edicao', 'rodando', 'montando as cenas');
    const clips = [];
    let k = 0;
    const motion = molde.movimento && molde.movimento !== 'auto' ? molde.movimento : style.motion;
    await pool(script.cenas.map((_, i) => i), 2, async (i) => {
      const out = path.join(dir, 'clipes', `clipe_${String(i).padStart(3, '0')}.mp4`);
      clips[i] = out;
      if (fs.existsSync(out)) return;
      const secs = Math.max(0.5, timings[i].end - timings[i].start) + (i === script.cenas.length - 1 ? 0.8 : 0);
      await R.sceneClip({
        image: sceneFile(i), video: fs.existsSync(veoFile(i)) ? veoFile(i) : null,
        seconds: secs, motion, W, H, index: i, out: out + '.tmp.mp4',
      });
      fs.renameSync(out + '.tmp.mp4', out);
      store.update('videos', v.id, { progress: `edição ${++k}/${script.cenas.length}` });
    });
    const joined = path.join(dir, 'cenas_juntas.mp4');
    await R.concatVideos(clips, joined);

    let captions = molde.legendas && molde.legendas !== 'auto' ? molde.legendas : style.captions;
    if (fmt === 'short' && (!molde.legendas || molde.legendas === 'auto') && captions !== 'none') captions = 'center-big';
    let subs = null;
    if (captions !== 'none') {
      subs = R.buildAss(script.cenas.map((c, i) => ({ text: c.narracao, ...timings[i] })), captions, W, H, path.join(dir, 'legenda.ass'));
    }
    store.update('videos', v.id, { progress: 'finalizando (legenda e música)' });
    await R.finalMux({
      video: joined, narration, music: pickMusic(molde.musica), musicVolume: Number(molde.volumeMusica || 0.12),
      subs, out: finalFile + '.tmp.mp4',
    });
    fs.renameSync(finalFile + '.tmp.mp4', finalFile);
  }
  setStep(refresh(), 'edicao', 'ok');

  // 5. Thumbnail (Shorts não aceitam thumbnail personalizada pela API)
  const thumb = path.join(dir, 'thumbnail.jpg');
  if (fmt === 'long' && molde.fazerThumb !== false && !fs.existsSync(thumb)) {
    setStep(refresh(), 'thumbnail', 'rodando', 'criando a thumbnail');
    const raw = path.join(dir, 'thumbnail_raw.png');
    const prompt = [
      'Eye-catching YouTube thumbnail, high contrast, bold saturated colors, one clear focal point, readable on a phone.',
      molde.estiloThumb ? `Thumbnail style: ${molde.estiloThumb}` : '',
      `Visual style: ${style.prompt.replace(/,?\s*no text/gi, '')}`,
      `Image: ${script.thumbnailCena}`,
      `Large bold text on the image, in ${molde.idioma || 'Portuguese (Brazil)'}, exactly: "${script.thumbnailTexto}". Thick outline, max 4 words.`,
    ].filter(Boolean).join('\n');
    await G.image(prompt, '16:9', raw);
    await R.thumbnailJpg(raw, thumb);
  }
  setStep(refresh(), 'thumbnail', fmt === 'long' && molde.fazerThumb !== false ? 'ok' : 'pulado');

  // 6. Metadados
  const desc = [
    molde.linkProduto ? `${molde.chamadaProduto || '👉 Conheça:'} ${molde.linkProduto}\n` : '',
    script.descricao,
    fmt === 'short' ? '\n#shorts' : '',
  ].join('\n').trim();
  const tags = [];
  let tagLen = 0;
  for (const t of script.tags || []) {
    const clean = t.replace(/[<>]/g, '').trim();
    if (!clean || tagLen + clean.length + 1 > 450) continue;
    tags.push(clean); tagLen += clean.length + 1;
  }
  store.update('videos', v.id, {
    titulo: script.titulo.slice(0, 100), descricao: desc.slice(0, 4900), tags,
    duracao: Math.round(await R.duration(finalFile)),
    arquivo: `/arquivos/${v.id}/video.mp4`,
    thumb: fs.existsSync(thumb) ? `/arquivos/${v.id}/thumbnail.jpg` : (fs.existsSync(sceneFile(0)) ? `/arquivos/${v.id}/cenas/cena_000.png` : null),
    status: 'pronto', progress: '', erro: null,
  });
  return store.get('videos', v.id);
}

function pickMusic(m) {
  if (!m) return null;
  const files = fs.readdirSync(store.MUSIC_DIR).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f));
  if (!files.length) return null;
  if (m === 'aleatoria') return path.join(store.MUSIC_DIR, files[Math.floor(Math.random() * files.length)]);
  return files.includes(m) ? path.join(store.MUSIC_DIR, m) : null;
}

async function writeScript(v, molde, style, fmt) {
  const segs = fmt === 'short'
    ? Math.min(Math.max(Number(molde.duracaoSeg) || 45, 15), 170)
    : Math.min(Math.max(Number(molde.duracaoMin) || 8, 1), 40) * 60;
  const spc = Number(molde.segundosPorCena) || (fmt === 'short' ? 3 : 6);
  const nCenas = Math.min(Math.max(Math.round(segs / spc), 3), 150);
  const palavras = Math.round(segs * 2.5);
  const tema = v.tema || v.referencia?.titulo || 'tema livre do nicho';

  if (G.isDemo()) return G.demoScript(tema, Math.min(nCenas, 8), molde);

  const ref = v.referencia
    ? `VÍDEO DE REFERÊNCIA QUE VIRALIZOU (use só o tema e o ângulo, NÃO copie):
- Título: ${v.referencia.titulo}
- Canal: ${v.referencia.canal} · ${v.referencia.views?.toLocaleString('pt-BR')} views · ${v.referencia.outlier}x acima do canal
- Descrição: ${(v.referencia.descricao || '').slice(0, 800)}`
    : `TEMA: ${tema}`;

  const prompt = `${ref}

CANAL: ${molde.nome}
NICHO: ${molde.nicho || '-'}
OBJETIVO: ${molde.objetivo || '-'}
IDIOMA DO VÍDEO: ${molde.idioma || 'Português do Brasil'}
TOM DO ROTEIRO: ${molde.tomRoteiro || 'envolvente, curioso, direto, sem enrolação'}
FORMATO: ${fmt === 'short' ? `YouTube Short vertical de ~${segs} segundos` : `vídeo longo de ~${Math.round(segs / 60)} minutos`}
ESTILO VISUAL: ${style.nome}
${molde.produto ? `PRODUTO À VENDA: ${molde.produto}. ${molde.momentoProduto || 'Faça uma chamada natural para o produto (link na descrição) perto do meio do vídeo e no final.'}` : ''}
${molde.observacoes ? `REGRAS EXTRAS DO CANAL: ${molde.observacoes}` : ''}

Escreva o roteiro completo com cerca de ${palavras} palavras de narração, dividido em EXATAMENTE ${nCenas} cenas (≈${Math.round(palavras / nCenas)} palavras por cena).
- Gancho forte nos primeiros ${fmt === 'short' ? '2 segundos' : '15 segundos'}: comece pela promessa ou pelo mistério, nunca por "olá" ou apresentação.
- Mantenha curiosidade aberta ao longo do vídeo; cada cena puxa a próxima.
${fmt === 'short' ? '- Final que conecta com o início (loop) e sem pedir inscrição.' : '- Final com conclusão satisfatória e convite para o próximo vídeo.'}
- A narração é falada: frases curtas, números por extenso quando ajudar a leitura, sem emojis, sem marcações.
- "visual" de cada cena: em inglês, concreto, o que a câmera mostra naquele momento, coerente com a narração.
- Título: no máximo 70 caracteres, curiosidade alta, sem clickbait mentiroso. Descrição: 2-3 parágrafos + 3 hashtags. 10-15 tags.
- Conteúdo 100% original e com fatos corretos; se não tiver certeza de um fato, não invente.`;

  const script = await G.generateJson(prompt, G.SCRIPT_SCHEMA, {
    system: 'Você é um roteirista sênior de canais faceless do YouTube que viralizam. Escreve roteiros originais, factuais e muito envolventes.',
  });
  if (!Array.isArray(script.cenas) || !script.cenas.length) throw new Error('O roteiro veio sem cenas. Tente de novo.');
  return script;
}

// Gera uma lista de temas para um molde (para encher a fila do mês).
export async function suggestTopics(molde, n) {
  if (G.isDemo()) return Array.from({ length: n }, (_, i) => `Tema de demonstração ${i + 1} — ${molde.nicho || molde.nome}`);
  const out = await G.generateJson(
    `Canal do YouTube "${molde.nome}". Nicho: ${molde.nicho}. Objetivo: ${molde.objetivo || '-'}. Idioma: ${molde.idioma || 'Português do Brasil'}.
Liste ${n} ideias de vídeo diferentes entre si com alto potencial de viralizar nesse nicho (curiosidade, mistério, listas, erros comuns, segredos).
Cada ideia é uma frase curta que já serve de tema para o roteiro.`,
    { type: 'OBJECT', properties: { temas: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['temas'] },
  );
  return (out.temas || []).slice(0, n);
}
