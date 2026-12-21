// Armazenamento simples em JSON (data/db.json). Sem banco nativo para instalar fácil em qualquer PC.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');
export const VIDEOS_DIR = path.join(DATA_DIR, 'videos');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const MUSIC_DIR = path.join(DATA_DIR, 'musicas');
const DB_FILE = path.join(DATA_DIR, 'db.json');

for (const d of [DATA_DIR, VIDEOS_DIR, UPLOADS_DIR, MUSIC_DIR]) fs.mkdirSync(d, { recursive: true });

const DEFAULTS = {
  settings: {
    geminiApiKey: '',
    youtubeApiKey: '',
    oauthClientId: '',
    oauthClientSecret: '',
    port: 3333,
    models: {
      text: 'gemini-2.5-flash',
      image: 'gemini-2.5-flash-image',
      tts: 'gemini-2.5-flash-preview-tts',
      video: 'veo-3.1-fast-generate-preview',
    },
    uploadsPorDia: 6,
    produzirEmParalelo: 1,
    imagensEmParalelo: 3,
    demo: false,
  },
  channels: [],
  moldes: [],
  customStyles: [],
  ideas: [],
  videos: [],
  quota: { day: '', uploads: 0 },
};

let db = load();

function load() {
  if (!fs.existsSync(DB_FILE)) return structuredClone(DEFAULTS);
  const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  const merged = { ...structuredClone(DEFAULTS), ...raw };
  merged.settings = { ...DEFAULTS.settings, ...raw.settings, models: { ...DEFAULTS.settings.models, ...(raw.settings?.models || {}) } };
  return merged;
}

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 150);
}
export function saveNow() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

export const getDb = () => db;
export const uid = () => crypto.randomBytes(6).toString('hex');

export function list(col) { return db[col]; }
export function get(col, id) { return db[col].find((x) => x.id === id); }
export function insert(col, obj) {
  const item = { id: uid(), createdAt: new Date().toISOString(), ...obj };
  db[col].push(item);
  save();
  return item;
}
export function update(col, id, patch) {
  const item = get(col, id);
  if (!item) return null;
  Object.assign(item, patch, { updatedAt: new Date().toISOString() });
  save();
  return item;
}
export function remove(col, id) {
  const i = db[col].findIndex((x) => x.id === id);
  if (i >= 0) db[col].splice(i, 1);
  save();
}

export function settings() { return db.settings; }
export function updateSettings(patch) {
  const models = { ...db.settings.models, ...(patch.models || {}) };
  db.settings = { ...db.settings, ...patch, models };
  save();
  return db.settings;
}

// Cota diária de upload do YouTube zera à meia-noite do horário do Pacífico.
export function quotaDay() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
}
export function quotaStatus() {
  const today = quotaDay();
  if (db.quota.day !== today) db.quota = { day: today, uploads: 0 };
  return { usados: db.quota.uploads, limite: db.settings.uploadsPorDia };
}
export function addUpload() {
  quotaStatus();
  db.quota.uploads += 1;
  save();
}
