// Tudo que fala com o Google Gemini: roteiro, voz, imagens, vídeo (Veo) e análise de vídeo de referência.
// Em modo demonstração (sem chave), gera conteúdo falso localmente para testar o fluxo inteiro.
import fs from 'node:fs';
import { GoogleGenAI, Type } from '@google/genai';
import { settings } from './store.js';
import { ffmpeg, pcmToWav } from './render.js';

export const VOZES = [
  { id: 'Kore', desc: 'feminina firme' },
  { id: 'Aoede', desc: 'feminina leve' },
  { id: 'Leda', desc: 'feminina jovem' },
  { id: 'Sulafat', desc: 'feminina calorosa' },
  { id: 'Achernar', desc: 'feminina suave' },
  { id: 'Charon', desc: 'masculina informativa' },
  { id: 'Puck', desc: 'masculina animada' },
  { id: 'Fenrir', desc: 'masculina empolgada' },
  { id: 'Orus', desc: 'masculina firme' },
  { id: 'Algenib', desc: 'masculina grave' },
  { id: 'Enceladus', desc: 'masculina sussurrada' },
  { id: 'Zephyr', desc: 'neutra brilhante' },
];

export function isDemo() {
  const s = settings();
  return s.demo || !s.geminiApiKey;
}

let client = null;
let clientKey = '';
function ai() {
  const key = settings().geminiApiKey;
  if (!key) throw new Error('Configure a chave da API do Gemini em Configurações.');
  if (!client || clientKey !== key) {
    client = new GoogleGenAI({ apiKey: key });
    clientKey = key;
  }
  return client;
}
const models = () => settings().models;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Repete chamadas que falharam por limite de uso (429) ou instabilidade (500/503).
export async function retry(fn, label = 'Gemini', tries = 5) {
  let wait = 4000;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = String(e?.message || e);
      const transient = /429|RESOURCE_EXHAUSTED|500|503|UNAVAILABLE|overloaded|deadline|ECONNRESET|fetch failed/i.test(msg);
      if (!transient || i >= tries) throw new Error(`${label}: ${msg.slice(0, 400)}`);
      await sleep(wait);
      wait = Math.min(wait * 2, 60000);
    }
  }
}

export async function listModels() {
  const out = [];
  const pager = await ai().models.list({ config: { pageSize: 200 } });
  for await (const m of pager) out.push({ name: m.name?.replace(/^models\//, ''), actions: m.supportedActions || [] });
  return out;
}

// ---------- Texto / JSON ----------
export async function generateJson(prompt, schema, { system } = {}) {
  const res = await retry(() => ai().models.generateContent({
    model: models().text,
    contents: prompt,
    config: {
      systemInstruction: system,
      responseMimeType: 'application/json',
      responseSchema: schema,
      temperature: 0.9,
    },
  }), 'Roteiro');
  const text = res.text || '';
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('A IA não devolveu um JSON válido.');
  }
}

export async function generateText(prompt) {
  const res = await retry(() => ai().models.generateContent({ model: models().text, contents: prompt }), 'Texto');
  return (res.text || '').trim();
}

export const SCRIPT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    titulo: { type: Type.STRING },
    descricao: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    thumbnailTexto: { type: Type.STRING, description: 'Frase curta de impacto para a thumbnail, 2 a 4 palavras' },
    thumbnailCena: { type: Type.STRING, description: 'Descrição em inglês da imagem da thumbnail' },
    personagens: { type: Type.STRING, description: 'Descrição visual fixa em inglês dos personagens recorrentes, para manter consistência' },
    cenas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          narracao: { type: Type.STRING },
          visual: { type: Type.STRING, description: 'Descrição em inglês do que aparece na cena' },
        },
        required: ['narracao', 'visual'],
      },
    },
  },
  required: ['titulo', 'descricao', 'tags', 'thumbnailTexto', 'thumbnailCena', 'personagens', 'cenas'],
};

// ---------- Voz ----------
// Gera a narração de um trecho e salva como WAV. Devolve a duração em segundos.
export async function tts(text, voice, tom, outWav) {
  if (isDemo()) {
    const dur = Math.max(1.5, text.split(/\s+/).length / 2.6);
    await ffmpeg(['-y', '-f', 'lavfi', '-i', `anullsrc=r=24000:cl=mono`, '-t', dur.toFixed(2), outWav]);
    return dur;
  }
  const res = await retry(() => ai().models.generateContent({
    model: models().tts,
    contents: [{ parts: [{ text: `${tom ? `Leia com tom ${tom}: ` : ''}${text}` }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || 'Kore' } } },
    },
  }), 'Narração');
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) throw new Error('Narração: a IA não devolveu áudio.');
  const pcm = Buffer.from(part.inlineData.data, 'base64');
  const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || '')?.[1] || 24000);
  await pcmToWav(pcm, rate, outWav);
  return pcm.length / 2 / rate;
}

// ---------- Imagem ----------
const DEMO_COLORS = ['0x2b2d42', '0x8d99ae', '0xef233c', '0x3a86ff', '0x8338ec', '0xff006e', '0xfb5607', '0x06d6a0', '0x118ab2'];
export async function image(prompt, aspect, outFile) {
  if (isDemo()) {
    const [w, h] = aspect === '9:16' ? [768, 1344] : [1344, 768];
    const c = DEMO_COLORS[Math.floor(Math.random() * DEMO_COLORS.length)];
    await ffmpeg(['-y', '-f', 'lavfi', '-i', `color=c=${c}:s=${w}x${h}`, '-f', 'lavfi', '-i', `testsrc2=s=${Math.round(w / 3)}x${Math.round(h / 3)}`,
      '-filter_complex', '[0][1]overlay=(W-w)/2:(H-h)/2', '-frames:v', '1', outFile]);
    return outFile;
  }
  const model = models().image;
  if (/^imagen/i.test(model)) {
    const res = await retry(() => ai().models.generateImages({ model, prompt, config: { numberOfImages: 1, aspectRatio: aspect } }), 'Imagem');
    const bytes = res.generatedImages?.[0]?.image?.imageBytes;
    if (!bytes) throw new Error('Imagem bloqueada ou vazia. Ajuste o prompt da cena.');
    fs.writeFileSync(outFile, Buffer.from(bytes, 'base64'));
    return outFile;
  }
  const res = await retry(() => ai().models.generateContent({
    model,
    contents: prompt,
    config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } },
  }), 'Imagem');
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) throw new Error('Imagem bloqueada ou vazia. Ajuste o prompt da cena.');
  fs.writeFileSync(outFile, Buffer.from(part.inlineData.data, 'base64'));
  return outFile;
}

// ---------- Vídeo (Veo) ----------
// Anima uma imagem em um clipe curto. Caro: só usado quando o molde liga "animar com Veo".
export async function animateImage(imageFile, prompt, aspect, outFile) {
  if (isDemo()) {
    await ffmpeg(['-y', '-loop', '1', '-i', imageFile, '-t', '4', '-r', '24', '-pix_fmt', 'yuv420p', outFile]);
    return outFile;
  }
  const bytes = fs.readFileSync(imageFile).toString('base64');
  const mimeType = imageFile.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  let op = await retry(() => ai().models.generateVideos({
    model: models().video,
    source: { prompt, image: { imageBytes: bytes, mimeType } },
    config: { numberOfVideos: 1, aspectRatio: aspect, generateAudio: false },
  }), 'Veo');
  const started = Date.now();
  while (!op.done) {
    if (Date.now() - started > 10 * 60 * 1000) throw new Error('Veo demorou demais.');
    await sleep(10000);
    op = await retry(() => ai().operations.getVideosOperation({ operation: op }), 'Veo');
  }
  const video = op.response?.generatedVideos?.[0]?.video;
  if (!video) throw new Error('Veo não devolveu vídeo (pode ter sido bloqueado).');
  await ai().files.download({ file: video, downloadPath: outFile });
  return outFile;
}

// ---------- Aprender estilo com vídeo de referência ----------
export async function learnStyleFromVideo(filePath, mimeType) {
  if (isDemo()) {
    return { nome: 'Estilo aprendido (demo)', prompt: 'demo style, flat colors, no text', motion: 'kenburns', captions: 'bottom', resumo: 'Modo demonstração.' };
  }
  let file = await retry(() => ai().files.upload({ file: filePath, config: { mimeType } }), 'Upload referência');
  const t0 = Date.now();
  while (file.state === 'PROCESSING') {
    if (Date.now() - t0 > 5 * 60 * 1000) throw new Error('O Gemini demorou demais para processar o vídeo.');
    await sleep(5000);
    file = await ai().files.get({ name: file.name });
  }
  if (file.state === 'FAILED') throw new Error('O Gemini não conseguiu processar esse vídeo.');
  const res = await retry(() => ai().models.generateContent({
    model: models().text,
    contents: [{
      parts: [
        { fileData: { fileUri: file.uri, mimeType: file.mimeType } },
        { text: `Analise o ESTILO VISUAL e de EDIÇÃO deste vídeo (não o assunto).
Devolva JSON com:
- nome: nome curto do estilo em português
- prompt: prompt em inglês, 30-60 palavras, que descreva o estilo visual para um gerador de imagens reproduzir qualquer cena nesse estilo (técnica, traço, cores, iluminação, textura, enquadramento). Termine com "no text".
- motion: um de "kenburns", "pan", "shake", "static" (o que mais se parece com o movimento das cenas)
- captions: "bottom", "center-big" ou "none" conforme as legendas do vídeo
- segundosPorCena: número médio de segundos que cada cena fica na tela
- resumo: 1-2 frases em português explicando o estilo e o ritmo da edição` },
      ],
    }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          nome: { type: Type.STRING }, prompt: { type: Type.STRING }, motion: { type: Type.STRING },
          captions: { type: Type.STRING }, segundosPorCena: { type: Type.NUMBER }, resumo: { type: Type.STRING },
        },
        required: ['nome', 'prompt', 'motion', 'captions', 'resumo'],
      },
    },
  }), 'Aprender estilo');
  ai().files.delete({ name: file.name }).catch(() => {});
  return JSON.parse(res.text);
}

export function demoScript(tema, nCenas, molde) {
  const cenas = Array.from({ length: nCenas }, (_, i) => ({
    narracao: `Cena ${i + 1} sobre ${tema}. Este é um texto de demonstração para testar a narração, as imagens e a montagem do vídeo.`,
    visual: `scene ${i + 1} about ${tema}`,
  }));
  return {
    titulo: `[DEMO] ${tema}`.slice(0, 95),
    descricao: `Vídeo de demonstração sobre ${tema}.`,
    tags: [molde?.nicho || 'demo', 'demo'],
    thumbnailTexto: 'MODO DEMO',
    thumbnailCena: tema,
    personagens: '',
    cenas,
  };
}

