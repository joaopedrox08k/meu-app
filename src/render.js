// Montagem do vídeo com FFmpeg: movimento das cenas, narração, música e legendas.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { ROOT } from './store.js';

const FFMPEG = ffmpegStatic || 'ffmpeg';
const FFPROBE = ffprobeStatic?.path || 'ffprobe';
export const FPS = 30;

function run(bin, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd: opts.cwd || ROOT, windowsHide: true });
    let err = '';
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-10000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`ffmpeg falhou (${code}): ${err.slice(-1500)}`))));
  });
}

export const ffmpeg = (args, opts) => run(FFMPEG, ['-hide_banner', '-loglevel', 'error', ...args], opts);

export async function duration(file) {
  const out = await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]);
  return parseFloat(out.trim()) || 0;
}

// O Gemini devolve PCM 16-bit mono cru; aqui vira WAV sem precisar do FFmpeg.
export async function pcmToWav(pcm, rate, outFile) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(outFile, Buffer.concat([h, pcm]));
}

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function concatList(files, listFile) {
  fs.writeFileSync(listFile, files.map((f) => `file '${path.resolve(f).split(path.sep).join('/').replace(/'/g, "'\\''")}'`).join('\n'));
}

export async function concatAudio(files, outFile) {
  const list = outFile + '.txt';
  concatList(files, list);
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-ar', '44100', '-ac', '2', outFile]);
}

const ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS)];

function motionFilter(motion, frames, W, H, variant) {
  const n = frames;
  const center = `x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
  let z;
  let xy = center;
  switch (motion) {
    case 'static': z = '1.0'; break;
    case 'pan':
      z = '1.12';
      xy = variant % 2 === 0
        ? `x='(iw-iw/zoom)*on/${n}':y='ih/2-(ih/zoom/2)'`
        : `x='(iw-iw/zoom)*(1-on/${n})':y='ih/2-(ih/zoom/2)'`;
      break;
    case 'shake':
      // tremidinha em "degraus" para parecer stop-motion (muda a cada 3 frames)
      z = '1.06';
      xy = `x='(iw-iw/zoom)/2+5*sin(floor(on/3)*2.1)':y='(ih-ih/zoom)/2+4*cos(floor(on/3)*1.7)'`;
      break;
    default: // kenburns: alterna aproximar e afastar
      z = variant % 2 === 0 ? `1+0.12*on/${n}` : `1.12-0.12*on/${n}`;
  }
  return `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},`
    + `zoompan=z='${z}':${xy}:d=${n}:s=${W}x${H}:fps=${FPS},setsar=1,format=yuv420p`;
}

// Gera o clipe de uma cena a partir de uma imagem (com movimento) ou de um vídeo do Veo.
export async function sceneClip({ image, video, seconds, motion, W, H, index, out }) {
  const frames = Math.max(1, Math.round(seconds * FPS));
  if (video) {
    await ffmpeg(['-y', '-stream_loop', '-1', '-i', video, '-t', seconds.toFixed(3), '-an',
      '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},setsar=1,format=yuv420p`,
      ...ENC, out]);
    return out;
  }
  await ffmpeg(['-y', '-i', image, '-vf', motionFilter(motion, frames, W, H, index), '-frames:v', String(frames), ...ENC, out]);
  return out;
}

export async function concatVideos(files, outFile) {
  const list = outFile + '.txt';
  concatList(files, list);
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', outFile]);
}

// ---------- Legendas (ASS) ----------
function assTime(t) {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = (t % 60).toFixed(2).padStart(5, '0');
  return `${h}:${String(m).padStart(2, '0')}:${s}`;
}
const assEscape = (s) => s.replace(/[{}]/g, '').replace(/\n/g, ' ');

// segments: [{text, start, end}] — um por cena. Quebra em pedaços menores com tempo proporcional às palavras.
export function buildAss(segments, mode, W, H, outFile) {
  const big = mode === 'center-big';
  const wordsPerChunk = big ? 3 : 7;
  const fontSize = big ? Math.round(H * (W < H ? 0.065 : 0.09)) : Math.round(H * (W < H ? 0.038 : 0.05));
  const style = big
    ? `Style: Default,Anton,${fontSize},&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,0,0,0,0,100,100,1,0,1,${Math.round(fontSize / 9)},2,5,60,60,0,1`
    : `Style: Default,Montserrat ExtraBold,${fontSize},&H00FFFFFF,&H0000FFFF,&H00000000,&H90000000,0,0,0,0,100,100,0,0,1,${Math.round(fontSize / 12)},1,2,80,80,${Math.round(H * 0.07)},1`;
  const lines = [];
  for (const seg of segments) {
    const words = seg.text.split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const total = seg.end - seg.start;
    const chunks = [];
    for (let i = 0; i < words.length; i += wordsPerChunk) chunks.push(words.slice(i, i + wordsPerChunk));
    let t = seg.start;
    for (const c of chunks) {
      const d = total * (c.length / words.length);
      let text = assEscape(c.join(' '));
      if (big) text = `{\\fscx80\\fscy80\\t(0,90,\\fscx100\\fscy100)}${text.toUpperCase()}`;
      lines.push(`Dialogue: 0,${assTime(t)},${assTime(t + d)},Default,,0,0,0,,${text}`);
      t += d;
    }
  }
  const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${style}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
  fs.writeFileSync(outFile, ass);
  return outFile;
}

// Junta imagem + narração + música + legenda no MP4 final.
export async function finalMux({ video, narration, music, musicVolume = 0.12, subs, out }) {
  const args = ['-y', '-i', video, '-i', narration];
  if (music) args.push('-stream_loop', '-1', '-i', music);
  const vf = subs ? `[0:v]subtitles=filename=${rel(subs)}:fontsdir=assets/fonts[v]` : '[0:v]null[v]';
  const af = music
    ? `[2:a]volume=${musicVolume}[m];[1:a][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`
    : '[1:a]anull[a]';
  args.push('-filter_complex', `${vf};${af}`, '-map', '[v]', '-map', '[a]',
    ...ENC, '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out);
  await ffmpeg(args);
  return out;
}

// Thumbnail do YouTube: 1280x720 JPG (limite 2 MB).
export async function thumbnailJpg(input, out) {
  await ffmpeg(['-y', '-i', input, '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720', '-q:v', '3', out]);
  return out;
}
