// Biblioteca de estilos de edição. Cada estilo define como as cenas são desenhadas e como o vídeo é montado.
// motion: kenburns (zoom lento), pan (desliza), shake (tremidinha de stop-motion), static
// captions: 'bottom' (legenda embaixo), 'center-big' (palavras grandes no meio, estilo Shorts), 'none'
import { getDb } from './store.js';

export const PRESET_STYLES = [
  {
    id: 'palito', nome: 'Bonecos de palito', categoria: 'Desenho',
    prompt: 'simple hand-drawn stick figure illustration, thick black marker lines, round heads with expressive simple faces, flat pastel colored background shapes, minimal props, clean white paper texture, humorous storytelling comic style, no text',
    motion: 'kenburns', captions: 'bottom', veo: false,
  },
  {
    id: 'stickman-suspense', nome: 'Stickman suspense', categoria: 'Desenho',
    prompt: 'stick figure character with white round head and beanie, dark moody cartoon background, dramatic lighting, suspense atmosphere, flat 2D vector illustration, cinematic composition, no text',
    motion: 'kenburns', captions: 'bottom', veo: false,
  },
  {
    id: 'historia-animada', nome: 'História animada 2D', categoria: 'Desenho',
    prompt: 'flat 2D animated explainer illustration, bold outlines, warm color palette, expressive cartoon characters, storybook composition, no text',
    motion: 'kenburns', captions: 'bottom', veo: false,
  },
  {
    id: 'documentario-realista', nome: 'Documentário realista', categoria: 'Imagens IA',
    prompt: 'photorealistic cinematic documentary photograph, natural lighting, shallow depth of field, 35mm lens, highly detailed, National Geographic quality, no text, no watermark',
    motion: 'kenburns', captions: 'bottom', veo: false,
  },
  {
    id: 'pintura-classica', nome: 'Pintura clássica', categoria: 'Imagens IA',
    prompt: 'classical oil painting in the style of old European masters, rich textures, dramatic chiaroscuro lighting, museum quality artwork, no text',
    motion: 'pan', captions: 'bottom', veo: false,
  },
  {
    id: 'pets-fofos', nome: 'Pets fofos realista', categoria: 'Imagens IA',
    prompt: 'adorable photorealistic pet photography, cozy home interior, soft warm light, expressive animal faces, sharp focus, no text',
    motion: 'kenburns', captions: 'bottom', veo: false,
  },
  {
    id: 'massinha', nome: 'Stop-motion massinha', categoria: 'Stop-motion / 3D',
    prompt: 'claymation stop-motion scene, plasticine characters with visible fingerprints and clay texture, handcrafted miniature set, soft studio lighting, tilt-shift miniature look, no text',
    motion: 'shake', captions: 'bottom', veo: true,
  },
  {
    id: 'croche', nome: 'Stop-motion crochê', categoria: 'Stop-motion / 3D',
    prompt: 'amigurumi crochet stop-motion scene, everything made of knitted yarn and felt, cozy handmade miniature diorama, soft daylight, macro photography, no text',
    motion: 'shake', captions: 'bottom', veo: true,
  },
  {
    id: 'papel', nome: 'Stop-motion papel', categoria: 'Stop-motion / 3D',
    prompt: 'layered paper cut-out stop-motion diorama, craft paper textures, visible paper edges and shadows between layers, handmade feel, soft lighting, no text',
    motion: 'shake', captions: 'bottom', veo: true,
  },
  {
    id: 'low-poly', nome: 'Ilha low-poly', categoria: 'Stop-motion / 3D',
    prompt: 'low-poly 3D render, faceted geometric shapes, vibrant gradient colors, isometric miniature world, soft global illumination, no text',
    motion: 'pan', captions: 'bottom', veo: true,
  },
  {
    id: 'ps1', nome: 'Low-poly retrô PS1', categoria: 'Stop-motion / 3D',
    prompt: 'retro 1990s PlayStation 1 style 3D graphics, low resolution textures, vertex jitter look, low-poly models, nostalgic video game scene, no text',
    motion: 'pan', captions: 'bottom', veo: true,
  },
  {
    id: 'voxel', nome: 'Mundo de blocos (voxel)', categoria: 'Stop-motion / 3D',
    prompt: 'voxel art 3D scene made of cubic blocks, blocky sandbox game aesthetic, bright daylight, pixel textures on blocks, no text, no logos',
    motion: 'kenburns', captions: 'bottom', veo: true,
  },
  {
    id: 'anime-80', nome: 'Anime anos 80', categoria: 'Desenho',
    prompt: '1980s retro anime cel animation still, synthwave sunset colors, film grain, hand-painted backgrounds, VHS aesthetic, no text',
    motion: 'pan', captions: 'bottom', veo: true,
  },
  {
    id: 'cartoon-1930', nome: 'Cartoon 1930', categoria: 'Desenho',
    prompt: '1930s rubber hose vintage cartoon style, black and white with sepia tint, film scratches, bouncy exaggerated characters, no text',
    motion: 'shake', captions: 'bottom', veo: false,
  },
  {
    id: 'pixel-rpg', nome: 'Pixel RPG', categoria: 'Desenho',
    prompt: '16-bit pixel art RPG game scene, crisp pixels, vibrant limited palette, top-down or side view fantasy world, no text, no UI',
    motion: 'pan', captions: 'bottom', veo: false,
  },
  {
    id: 'popup', nome: 'Livro pop-up', categoria: 'Stop-motion / 3D',
    prompt: 'pop-up book paper craft scene rising from an open book, folded paper elements, warm lamp light, whimsical miniature, no text',
    motion: 'kenburns', captions: 'bottom', veo: true,
  },
  {
    id: 'aquarela', nome: 'Aquarela', categoria: 'Desenho',
    prompt: 'soft watercolor illustration, delicate washes and paper texture, gentle pastel tones, children book quality, no text',
    motion: 'kenburns', captions: 'bottom', veo: false,
  },
  {
    id: 'dormir', nome: 'Histórias pra dormir', categoria: 'Imagens IA',
    prompt: 'dreamy night-time illustration, moonlight, calm deep blue palette, soft glow, peaceful cozy fairy-tale atmosphere, no text',
    motion: 'kenburns', captions: 'none', veo: false,
  },
];

export function allStyles() {
  return [...PRESET_STYLES.map((s) => ({ ...s, preset: true })), ...getDb().customStyles];
}

export function getStyle(id) {
  return allStyles().find((s) => s.id === id) || PRESET_STYLES[0];
}
