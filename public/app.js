// Painel da Fábrica Dark (JavaScript puro, sem build).
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const compact = (n) => Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
const brl = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round(s || 0) % 60).padStart(2, '0')}`;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

let S = null; // estado vindo do servidor
let tab = localStorage.tab || 'producao';
let lastHash = '';
let huntResults = [];

async function api(url, opts = {}) {
  const o = { ...opts };
  if (o.body && !(o.body instanceof FormData)) { o.headers = { 'content-type': 'application/json' }; o.body = JSON.stringify(o.body); }
  const r = await fetch(url, o);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.erro || `Erro ${r.status}`);
  return data;
}
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = `toast${err ? ' err' : ''}`;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), err ? 7000 : 3500);
}
async function act(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); await refresh(true); return r; } catch (e) { toast(e.message, true); }
}
function modal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.dataset.close !== undefined) closeModal(); });

async function refresh(force = false) {
  S = await api('/api/state');
  $('#demoBadge').classList.toggle('hidden', !S.demo);
  $('#quotaBadge').textContent = `uploads hoje ${S.quota.usados}/${S.quota.limite}`;
  const hash = JSON.stringify([S.videos, S.channels, S.moldes.length, S.styles.length, S.ideas.length]);
  if (force || hash !== lastHash) { lastHash = hash; renderLive(force); }
}
setInterval(() => refresh().catch(() => {}), 3000);
window.addEventListener('message', (e) => { if (e.data === 'canal-conectado') { toast('Canal conectado!'); refresh(true); } });

function setTab(t) {
  tab = t; localStorage.tab = t;
  $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  VIEWS[t]();
}
$$('#tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// Re-renderiza só as partes "vivas" sem apagar o que a pessoa está digitando.
function renderLive(force) {
  const busy = document.activeElement && $('#view').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (tab === 'producao' && $('#prodList')) return renderProdList();
  if (tab === 'upload' && !busy) return VIEWS.upload();
  if (force && !busy && !['ideias', 'config', 'moldes'].includes(tab)) VIEWS[tab]();
  if (force && tab === 'moldes' && !$('#moldeForm')) VIEWS.moldes();
}

const moldeOpts = (sel) => S.moldes.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.nome)}</option>`).join('');
const styleName = (id) => S.styles.find((s) => s.id === id)?.nome || '—';
const channelName = (id) => S.channels.find((c) => c.id === id)?.titulo || 'sem canal';

// ================= IDEIAS =================
function viewIdeias() {
  $('#view').innerHTML = `
    <h1>Ache o vídeo que já explodiu</h1>
    <p class="sub">Digite o nicho e clique em Caçar. Mostra vídeos com views muito acima do tamanho do canal (outliers). Use o tema e o ângulo, nunca copie o vídeo.</p>
    <div class="card"><div class="fields">
      <div class="full"><label>Nicho</label><input id="hNicho" placeholder="ex.: cuidados com gatos, segredos de pinturas famosas, aquarismo"></div>
      <div><label>Formato</label><select id="hFmt"><option value="long">Vídeos longos</option><option value="short">Shorts</option></select></div>
      <div><label>Publicados nos últimos</label><select id="hDias"><option value="30">30 dias</option><option value="90" selected>90 dias</option><option value="365">1 ano</option><option value="1825">5 anos</option></select></div>
      <div><label>Buscar em</label><select id="hLang"><option value="en">Inglês (gringo)</option><option value="pt">Português</option><option value="es">Espanhol</option></select></div>
      <div><label>Outlier mínimo</label><input id="hMin" type="number" value="5" min="1"></div>
      <div><label>Produzir com o molde</label><select id="hMolde">${moldeOpts()}</select></div>
      <div style="align-self:end"><button class="btn primary" id="hGo">Caçar</button></div>
    </div></div>
    <div id="hRes"></div>
    <h2>Ideias salvas</h2><div id="hSaved"></div>`;
  $('#hGo').onclick = async () => {
    $('#hGo').disabled = true; $('#hRes').innerHTML = '<p class="sub">Caçando…</p>';
    try {
      const r = await api('/api/ideas/hunt', { method: 'POST', body: { nicho: $('#hNicho').value, formato: $('#hFmt').value, dias: +$('#hDias').value, idioma: $('#hLang').value, minOutlier: +$('#hMin').value } });
      huntResults = r.videos;
      renderHunt(r.busca);
    } catch (e) { $('#hRes').innerHTML = ''; toast(e.message, true); }
    $('#hGo').disabled = false;
  };
  renderHunt(); renderSaved();
}
function ideaCard(v, i, saved) {
  return `<div class="card vid">
    <div class="thumb" style="background-image:url('${esc(v.thumb)}')"><span class="badge outlier tag">${v.outlier}x</span><span class="dur">${mmss(v.duracao)}</span></div>
    <div class="body"><div class="title">${esc(v.titulo)}</div>
      <div class="meta">${esc(v.canal)} · ${compact(v.inscritos)} inscritos · ${compact(v.views)} views</div>
      <div class="row" style="margin-top:10px">
        <a class="btn sm" href="https://youtu.be/${esc(v.ytId)}" target="_blank">Ver</a>
        ${saved ? `<button class="btn sm danger" data-del-idea="${v.id}">Remover</button>` : `<button class="btn sm" data-save="${i}">Salvar</button>`}
        <button class="btn sm primary" data-prod="${saved ? `s:${v.id}` : i}">Produzir</button>
      </div></div></div>`;
}
function renderHunt(busca) {
  if (!$('#hRes')) return;
  $('#hRes').innerHTML = huntResults.length
    ? `<h2>${huntResults.length} vídeos ${busca ? `· busca: "${esc(busca)}"` : ''}</h2><div class="grid">${huntResults.map((v, i) => ideaCard(v, i)).join('')}</div>`
    : (busca !== undefined ? '<div class="empty" style="margin-top:16px">Nada acima do outlier mínimo. Tente outro nicho ou um outlier menor.</div>' : '');
  bindIdeaButtons();
}
function renderSaved() {
  $('#hSaved').innerHTML = S.ideas.length ? `<div class="grid">${S.ideas.map((v) => ideaCard(v, 0, true)).join('')}</div>` : '<div class="empty">Nenhuma ideia salva ainda.</div>';
  bindIdeaButtons();
}
function bindIdeaButtons() {
  $$('[data-save]').forEach((b) => { b.onclick = () => act(() => api('/api/ideas', { method: 'POST', body: huntResults[b.dataset.save] }), 'Ideia salva').then(renderSaved); });
  $$('[data-del-idea]').forEach((b) => { b.onclick = () => act(() => api(`/api/ideas/${b.dataset.delIdea}`, { method: 'DELETE' })).then(renderSaved); });
  $$('[data-prod]').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.prod;
      const ref = k.startsWith('s:') ? S.ideas.find((x) => x.id === k.slice(2)) : huntResults[k];
      const moldeId = $('#hMolde').value;
      if (!moldeId) return toast('Crie um molde primeiro (aba Moldes).', true);
      act(() => api('/api/videos', { method: 'POST', body: { moldeId, referencias: [ref] } }), 'Enviado para a fila de produção');
    };
  });
}

// ================= MOLDES =================
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
function viewMoldes() {
  $('#view').innerHTML = `
    <div class="row"><div class="grow"><h1>Cada canal tem o seu molde</h1><p class="sub">Nicho, tom, voz, estilo de edição, thumbnail e produto ficam guardados. Todo vídeo segue o molde.</p></div>
    <button class="btn primary" id="newMolde">+ Novo molde</button></div>
    <div class="grid wide">${S.moldes.map((m) => `
      <div class="card stack">
        <div class="row"><b class="grow" style="font-size:16px">${esc(m.nome)}</b><span class="badge">${m.formato === 'short' ? 'Shorts' : 'Longo'}</span></div>
        <div class="meta">${esc(m.nicho || '')}</div>
        <div class="row"><span class="badge blue">${esc(styleName(m.estiloId))}</span><span class="badge">${esc(channelName(m.channelId))}</span><span class="badge">voz ${esc(m.voz || 'Kore')}</span></div>
        <div class="row"><button class="btn sm" data-edit="${m.id}">Editar</button><button class="btn sm danger" data-del="${m.id}">Apagar</button></div>
      </div>`).join('') || '<div class="empty">Nenhum molde. Crie o primeiro.</div>'}</div>`;
  $('#newMolde').onclick = () => moldeForm({});
  $$('[data-edit]').forEach((b) => { b.onclick = () => moldeForm(S.moldes.find((m) => m.id === b.dataset.edit)); });
  $$('[data-del]').forEach((b) => { b.onclick = () => confirm('Apagar este molde?') && act(() => api(`/api/moldes/${b.dataset.del}`, { method: 'DELETE' })).then(viewMoldes); });
}
function moldeForm(m) {
  const d = { formato: 'long', duracaoMin: 8, duracaoSeg: 45, voz: 'Kore', idioma: 'Português do Brasil', codigoIdioma: 'pt-BR', estiloId: 'palito', legendas: 'auto', movimento: 'auto', horarios: '15:00', diasSemana: [0, 1, 2, 3, 4, 5, 6], fazerThumb: true, volumeMusica: 0.12, categoria: '27', privacidade: 'public', veoCenas: 0, ...m };
  const field = (k, l, attrs = '', full = false, hint = '') => `<div class="${full ? 'full' : ''}"><label>${l}</label><input data-k="${k}" value="${esc(d[k] ?? '')}" ${attrs}>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const area = (k, l, ph = '') => `<div class="full"><label>${l}</label><textarea data-k="${k}" placeholder="${esc(ph)}">${esc(d[k] ?? '')}</textarea></div>`;
  const sel = (k, l, opts) => `<div><label>${l}</label><select data-k="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(d[k]) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  const cats = [...new Set(S.styles.map((s) => s.categoria))];
  modal(`<h1>${m.id ? 'Editar molde' : 'Novo molde'}</h1><p class="sub">Tudo aqui vira instrução para a IA em cada vídeo deste canal.</p>
    <div id="moldeForm" class="fields">
      ${field('nome', 'Nome do canal / molde', 'placeholder="Gatos em Casa"')}
      ${sel('channelId', 'Canal do YouTube', [['', '— nenhum (só produzir) —'], ...S.channels.map((c) => [c.id, c.titulo])])}
      ${sel('formato', 'Formato', [['long', 'Vídeo longo (16:9)'], ['short', 'Short vertical (9:16)']])}
      ${field('duracaoMin', 'Duração (minutos) — longos', 'type="number" min="1" max="40"')}
      ${field('duracaoSeg', 'Duração (segundos) — Shorts', 'type="number" min="15" max="170"')}
      ${field('nicho', 'Nicho do canal', 'placeholder="Cuidados com gatos: saúde, comportamento e erros de tutor"', true)}
      ${area('objetivo', 'Objetivo do canal', 'Vídeos de 8+ min modelados em vídeos gringos que explodiram. Vender o ebook.')}
      ${area('tomRoteiro', 'Tom do roteiro', 'Curioso, acolhedor, frases curtas, fatos surpreendentes')}
      <div class="full"><label>Estilo visual da edição</label>${cats.map((c) => `<div class="hint" style="margin:8px 0 6px">${esc(c)}</div><div class="styles-pick">${S.styles.filter((s) => s.categoria === c).map((s) => `<div class="style-opt ${s.id === d.estiloId ? 'sel' : ''}" data-style="${s.id}"><b>${esc(s.nome)}</b><small>${s.veo ? 'aceita Veo' : ''}</small></div>`).join('')}</div>`).join('')}</div>
      ${sel('voz', 'Voz da narração', S.vozes.map((v) => [v.id, `${v.id} — ${v.desc}`]))}
      ${field('tomVoz', 'Jeito de falar', 'placeholder="calma e acolhedora"')}
      ${field('idioma', 'Idioma do vídeo')}
      ${field('codigoIdioma', 'Código do idioma', '', false, 'pt-BR, en, es…')}
      ${field('segundosPorCena', 'Segundos por cena', 'type="number" min="2" max="20" placeholder="6 longos / 3 Shorts"', false, 'Menos segundos = mais imagens = mais custo')}
      ${sel('movimento', 'Movimento das cenas', [['auto', 'Automático do estilo'], ['kenburns', 'Zoom lento'], ['pan', 'Deslizar'], ['shake', 'Tremidinha stop-motion'], ['static', 'Parado']])}
      ${sel('legendas', 'Legendas', [['auto', 'Automático'], ['bottom', 'Embaixo'], ['center-big', 'Grandes no meio (Shorts)'], ['none', 'Sem legenda']])}
      ${sel('musica', 'Música de fundo', [['', 'Sem música'], ['aleatoria', 'Aleatória da pasta'], ...S.musicas.map((f) => [f, f])])}
      ${field('volumeMusica', 'Volume da música', 'type="number" step="0.02" min="0" max="1"')}
      <div><label>Animar cenas com Veo</label><label class="check"><input type="checkbox" data-k="animarVeo" ${d.animarVeo ? 'checked' : ''}> ligar (caro)</label></div>
      ${field('veoCenas', 'Quantas cenas animar', 'type="number" min="0" max="40"', false, 'Ex.: 3 = só o gancho inicial')}
      ${area('extraVisual', 'Detalhes visuais extras (inglês)', 'orange tabby cat named Mel appears in most scenes')}
      <div><label>Thumbnail</label><label class="check"><input type="checkbox" data-k="fazerThumb" ${d.fazerThumb !== false ? 'checked' : ''}> gerar thumbnail</label></div>
      ${field('estiloThumb', 'Estilo da thumbnail', 'placeholder="texto amarelo gigante, seta vermelha, sem pessoas"', true)}
      ${field('produto', 'Produto que é vendido', 'placeholder="Ebook de cuidados com gatos"')}
      ${field('linkProduto', 'Link do produto (vai na descrição)', 'placeholder="https://…"')}
      ${field('chamadaProduto', 'Chamada do link', 'placeholder="📘 Ebook completo:"')}
      ${field('momentoProduto', 'Quando falar do produto', 'placeholder="Anúncio do ebook em ~3:00 e no final"', true)}
      ${area('observacoes', 'Observações / regras extras do canal', 'Qualquer regra extra do canal')}
      ${field('horarios', 'Horários de postagem', 'placeholder="15:00, 19:30"', false, 'Separe por vírgula')}
      <div class="full"><label>Dias de postagem</label><div class="row">${DIAS.map((n, i) => `<label class="check"><input type="checkbox" data-dia="${i}" ${d.diasSemana.includes(i) ? 'checked' : ''}> ${n}</label>`).join('')}</div></div>
      <div><label>Agendar sozinho</label><label class="check"><input type="checkbox" data-k="autoAgendar" ${d.autoAgendar ? 'checked' : ''}> agendar e subir quando ficar pronto</label></div>
      ${sel('privacidade', 'Se não tiver data', [['public', 'Público'], ['unlisted', 'Não listado'], ['private', 'Privado']])}
      ${sel('categoria', 'Categoria', [['27', 'Educação'], ['24', 'Entretenimento'], ['22', 'Pessoas e blogs'], ['15', 'Animais'], ['20', 'Jogos'], ['28', 'Ciência e tecnologia'], ['19', 'Viagens'], ['1', 'Filmes e animação']])}
    </div>
    <div class="row" style="margin-top:20px"><button class="btn primary" id="saveMolde">Salvar molde</button><button class="btn" data-close>Cancelar</button></div>`);
  let estiloId = d.estiloId;
  $$('[data-style]').forEach((el) => { el.onclick = () => { estiloId = el.dataset.style; $$('[data-style]').forEach((x) => x.classList.toggle('sel', x === el)); }; });
  $('#saveMolde').onclick = async () => {
    const body = { estiloId };
    $$('#moldeForm [data-k]').forEach((el) => { body[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
    body.diasSemana = $$('[data-dia]').filter((x) => x.checked).map((x) => +x.dataset.dia);
    if (!body.nome) return toast('Dê um nome ao molde.', true);
    await act(() => api(m.id ? `/api/moldes/${m.id}` : '/api/moldes', { method: m.id ? 'PUT' : 'POST', body }), 'Molde salvo');
    closeModal(); viewMoldes();
  };
}

// ================= PRODUÇÃO =================
function viewProducao() {
  $('#view').innerHTML = `
    <h1>Escolha o molde e clique em Produzir</h1>
    <p class="sub">Roteiro, voz, edição e thumbnail no estilo do molde. Um tema por linha, quantos quiser: a fila produz um atrás do outro.</p>
    <div class="card"><div class="fields">
      <div><label>Molde</label><select id="pMolde">${moldeOpts()}</select></div>
      <div><label>Sugerir temas com IA</label><div class="row"><input id="pN" type="number" value="10" min="1" max="40" style="width:80px"><button class="btn" id="pSug">Sugerir</button></div></div>
      <div class="full"><label>Temas (um por linha)</label><textarea id="pTemas" style="min-height:140px" placeholder="21 sinais raros de que o seu gato escolheu você&#10;Por que o gato frajola é diferente de todos os outros"></textarea></div>
    </div><div class="row" style="margin-top:14px"><button class="btn primary" id="pGo">Produzir</button><span class="hint">Também dá pra produzir direto da aba Ideias.</span></div></div>
    <h2>Fila de produção</h2><div id="prodList"></div>`;
  $('#pSug').onclick = async () => {
    if (!$('#pMolde').value) return toast('Crie um molde primeiro.', true);
    $('#pSug').disabled = true;
    try {
      const r = await api(`/api/moldes/${$('#pMolde').value}/temas`, { method: 'POST', body: { n: +$('#pN').value } });
      $('#pTemas').value = [$('#pTemas').value.trim(), ...r.temas].filter(Boolean).join('\n');
    } catch (e) { toast(e.message, true); }
    $('#pSug').disabled = false;
  };
  $('#pGo').onclick = () => {
    const temas = $('#pTemas').value.split('\n').map((t) => t.trim()).filter(Boolean);
    if (!$('#pMolde').value) return toast('Crie um molde primeiro (aba Moldes).', true);
    act(() => api('/api/videos', { method: 'POST', body: { moldeId: $('#pMolde').value, temas } }), `${temas.length} vídeo(s) na fila`).then(() => { $('#pTemas').value = ''; });
  };
  renderProdList();
}
const STATUS = { na_fila: ['na fila', ''], produzindo: ['produzindo', 'warn'], pronto: ['pronto', 'ok'], agendado: ['aguardando upload', 'blue'], enviando: ['enviando', 'warn'], enviado: ['enviado', 'ok'], erro: ['erro', 'err'] };
const statusBadge = (s) => `<span class="badge ${STATUS[s]?.[1] || ''}">${STATUS[s]?.[0] || s}</span>`;
function renderProdList() {
  const vids = S.videos.filter((v) => ['na_fila', 'produzindo', 'erro', 'pronto'].includes(v.status));
  $('#prodList').innerHTML = vids.length ? `<div class="card" style="padding:0">${vids.map((v) => {
    const molde = S.moldes.find((m) => m.id === v.moldeId);
    return `<div class="list-row">
      <div class="mini" style="background-image:url('${esc(v.thumb || v.referencia?.thumb || '')}')"></div>
      <div><div class="row"><b>${esc(v.titulo || v.tema)}</b>${statusBadge(v.status)}</div>
        <div class="meta" style="margin:4px 0">${esc(molde?.nome || 'molde apagado')}${v.progress ? ` · ${esc(v.progress)}` : ''}${v.duracao ? ` · ${mmss(v.duracao)}` : ''}</div>
        <div class="steps">${S.steps.map((st) => `<span class="step ${v.steps?.[st] || ''}">${st}</span>`).join('')}</div>
        ${v.erro ? `<div class="err-text">${esc(v.erro)}</div>` : ''}</div>
      <div class="row">
        ${v.arquivo ? `<button class="btn sm" data-play="${v.id}">Assistir</button>` : ''}
        ${v.steps?.roteiro === 'ok' ? `<button class="btn sm" data-script="${v.id}">Roteiro</button>` : ''}
        ${v.status === 'erro' ? `<button class="btn sm primary" data-retry="${v.id}">Tentar de novo</button>` : ''}
        ${['pronto', 'erro'].includes(v.status) ? `<select class="btn sm" data-redo="${v.id}" style="width:auto"><option value="">Refazer…</option>${S.steps.map((s) => `<option value="${s}">a partir de ${s}</option>`).join('')}</select>` : ''}
        ${v.status === 'pronto' ? `<button class="btn sm primary" data-sched="${v.id}">Agendar</button>` : ''}
        ${v.status !== 'produzindo' ? `<button class="btn sm danger" data-delv="${v.id}">Apagar</button>` : ''}
      </div></div>`;
  }).join('')}</div>` : '<div class="empty">Nada na fila. Escolha um molde, escreva temas e clique em Produzir.</div>';
  bindVideoButtons();
}
function bindVideoButtons() {
  $$('[data-play]').forEach((b) => { b.onclick = () => playVideo(b.dataset.play); });
  $$('[data-script]').forEach((b) => { b.onclick = async () => { const r = await api(`/api/videos/${b.dataset.script}/roteiro`); modal(`<h1>${esc(r.titulo)}</h1><p class="sub">${r.cenas.length} cenas · thumbnail: "${esc(r.thumbnailTexto)}"</p><pre class="script">${r.cenas.map((c, i) => `${i + 1}. ${esc(c.narracao)}\n   🎬 ${esc(c.visual)}`).join('\n\n')}</pre>`); }; });
  $$('[data-retry]').forEach((b) => { b.onclick = () => act(() => api(`/api/videos/${b.dataset.retry}/retry`, { method: 'POST' }), 'De volta à fila'); });
  $$('[data-redo]').forEach((s) => { s.onchange = () => s.value && confirm(`Refazer a partir de "${s.value}"? Os arquivos dessa etapa em diante serão apagados.`) && act(() => api(`/api/videos/${s.dataset.redo}/refazer`, { method: 'POST', body: { etapa: s.value } }), 'Refazendo'); });
  $$('[data-sched]').forEach((b) => { b.onclick = () => act(() => api(`/api/videos/${b.dataset.sched}/agendar`, { method: 'POST', body: {} }), 'Agendado no próximo horário livre'); });
  $$('[data-unsched]').forEach((b) => { b.onclick = () => act(() => api(`/api/videos/${b.dataset.unsched}/desagendar`, { method: 'POST' }), 'Desagendado'); });
  $$('[data-delv]').forEach((b) => { b.onclick = () => confirm('Apagar este vídeo e os arquivos?') && act(() => api(`/api/videos/${b.dataset.delv}`, { method: 'DELETE' })); });
}
function playVideo(id) {
  const v = S.videos.find((x) => x.id === id);
  modal(`<h1>${esc(v.titulo)}</h1><video src="${esc(v.arquivo)}?t=${Date.now()}" controls autoplay></video>
    <div class="row" style="margin-top:12px"><a class="btn sm" href="${esc(v.arquivo)}" download>Baixar MP4</a>${v.thumb ? `<a class="btn sm" href="${esc(v.thumb)}" target="_blank">Ver thumbnail</a>` : ''}</div>`);
}

// ================= UPLOAD =================
function viewUpload() {
  const groups = S.moldes.map((m) => ({ m, vids: S.videos.filter((v) => v.moldeId === m.id && ['pronto', 'agendado', 'enviando', 'enviado', 'erro'].includes(v.status) && v.arquivo) })).filter((g) => g.vids.length);
  $('#view').innerHTML = `
    <div class="row"><div class="grow"><h1>Tudo pronto: título, thumbnail, descrição e tags</h1>
    <p class="sub">Agende e o app sobe sozinho, respeitando o limite diário do YouTube (${S.quota.usados}/${S.quota.limite} hoje). A publicação fica agendada no próprio YouTube.</p></div>
    <button class="btn" id="upNow">Enviar pendentes agora</button></div>
    ${groups.map(({ m, vids }) => `
      <h2>${esc(m.nome)} <span class="badge">${vids.length} vídeos</span> <span class="badge">${esc(channelName(m.channelId))}</span> <span class="badge">ritmo: ${esc(m.horarios || '15:00')}</span></h2>
      <div class="grid">${vids.map((v) => `
        <div class="card vid">
          <div class="thumb" style="background-image:url('${esc(v.thumb || '')}');cursor:pointer" data-play="${v.id}"><span class="tag">${statusBadge(v.status)}</span><span class="dur">${mmss(v.duracao)}</span></div>
          <div class="body stack">
            <input data-title="${v.id}" value="${esc(v.titulo)}" ${v.status === 'enviado' ? 'disabled' : ''}>
            ${v.status === 'enviado'
              ? `<div class="meta">Enviado · publica ${fmtDate(v.publishAt) === '—' ? 'agora' : fmtDate(v.publishAt)}</div><a class="btn sm" href="${esc(v.url)}" target="_blank">Abrir no YouTube</a>${v.aviso ? `<div class="err-text">${esc(v.aviso)}</div>` : ''}`
              : `<div class="row"><input type="datetime-local" data-when="${v.id}" value="${toLocalInput(v.publishAt)}" style="flex:1"></div>
                 <div class="row">
                   ${v.status === 'agendado' ? `<button class="btn sm" data-unsched="${v.id}">Desagendar</button>` : `<button class="btn sm primary" data-sched="${v.id}">Agendar</button>`}
                   <button class="btn sm" data-meta="${v.id}">Descrição</button>
                   <button class="btn sm danger" data-delv="${v.id}">Apagar</button>
                 </div>${v.erro ? `<div class="err-text">${esc(v.erro)}</div><button class="btn sm" data-retry="${v.id}">Tentar de novo</button>` : ''}`}
          </div></div>`).join('')}</div>`).join('') || '<div class="empty">Nenhum vídeo pronto ainda. Produza na aba Produção.</div>'}`;
  bindVideoButtons();
  $('#upNow').onclick = () => act(() => api('/api/uploads/agora', { method: 'POST' }), 'Fila de upload processada');
  $$('[data-title]').forEach((i) => { i.onchange = () => act(() => api(`/api/videos/${i.dataset.title}`, { method: 'PUT', body: { titulo: i.value } }), 'Título salvo'); });
  $$('[data-when]').forEach((i) => { i.onchange = () => act(() => api(`/api/videos/${i.dataset.when}/agendar`, { method: 'POST', body: { publishAt: i.value ? new Date(i.value).toISOString() : null } }), 'Data definida'); });
  // Agendar sem data = próximo horário livre do ritmo do molde
  $$('[data-meta]').forEach((b) => {
    b.onclick = () => {
      const v = S.videos.find((x) => x.id === b.dataset.meta);
      modal(`<h1>Descrição e tags</h1><div class="stack"><div><label>Descrição</label><textarea id="mDesc" style="min-height:220px">${esc(v.descricao)}</textarea></div>
        <div><label>Tags (separadas por vírgula)</label><textarea id="mTags">${esc((v.tags || []).join(', '))}</textarea></div>
        <button class="btn primary" id="mSave">Salvar</button></div>`);
      $('#mSave').onclick = async () => { await act(() => api(`/api/videos/${v.id}`, { method: 'PUT', body: { descricao: $('#mDesc').value, tags: $('#mTags').value } }), 'Salvo'); closeModal(); };
    };
  });
}

// ================= ESTILOS =================
function viewEstilos() {
  const cats = [...new Set(S.styles.map((s) => s.categoria))];
  $('#view').innerHTML = `
    <h1>Qualquer estilo de edição</h1>
    <p class="sub">${S.styles.length} estilos. Mande um vídeo de referência e a IA aprende o estilo, ou escreva o seu.</p>
    <div class="grid wide">
      <div class="card stack"><b>Aprender com vídeo de referência</b><div class="hint">Envie um MP4 curto (até ~1 min de preferência). O Gemini analisa o visual, o movimento e as legendas.</div>
        <input type="file" id="lFile" accept="video/*"><button class="btn primary" id="lGo">Aprender estilo</button></div>
      <div class="card stack"><b>Criar estilo manual</b><input id="cNome" placeholder="Nome do estilo"><textarea id="cPrompt" placeholder="Prompt em inglês descrevendo o visual. Ex.: vintage comic book panels, halftone dots, bold ink lines, no text"></textarea>
        <div class="row"><select id="cMotion" style="flex:1"><option value="kenburns">Zoom lento</option><option value="pan">Deslizar</option><option value="shake">Tremidinha</option><option value="static">Parado</option></select>
        <select id="cCap" style="flex:1"><option value="bottom">Legenda embaixo</option><option value="center-big">Legenda grande</option><option value="none">Sem legenda</option></select></div>
        <button class="btn" id="cGo">Criar</button></div>
    </div>
    ${cats.map((c) => `<h2>${esc(c)}</h2><div class="grid">${S.styles.filter((s) => s.categoria === c).map((s) => `
      <div class="card stack"><div class="row"><b class="grow">${esc(s.nome)}</b>${s.veo ? '<span class="badge blue">Veo</span>' : ''}</div>
      <div class="hint">${esc(s.resumo || s.prompt)}</div>
      <div class="row"><span class="badge">${esc(s.motion)}</span><span class="badge">legenda ${esc(s.captions)}</span>${s.preset ? '' : `<button class="btn sm danger" data-dels="${s.id}">Apagar</button>`}</div></div>`).join('')}</div>`).join('')}`;
  $('#lGo').onclick = async () => {
    const f = $('#lFile').files[0];
    if (!f) return toast('Escolha um vídeo.', true);
    const fd = new FormData(); fd.append('video', f);
    $('#lGo').disabled = true; $('#lGo').textContent = 'Analisando… (pode levar 1-2 min)';
    const r = await act(() => api('/api/styles/aprender', { method: 'POST', body: fd }), 'Estilo aprendido!');
    if (r) viewEstilos(); else { $('#lGo').disabled = false; $('#lGo').textContent = 'Aprender estilo'; }
  };
  $('#cGo').onclick = () => act(() => api('/api/styles', { method: 'POST', body: { nome: $('#cNome').value, prompt: $('#cPrompt').value, motion: $('#cMotion').value, captions: $('#cCap').value } }), 'Estilo criado').then(viewEstilos);
  $$('[data-dels]').forEach((b) => { b.onclick = () => act(() => api(`/api/styles/${b.dataset.dels}`, { method: 'DELETE' })).then(viewEstilos); });
}

// ================= PAINEL =================
function spark(serie) {
  if (!serie?.length) return '';
  const max = Math.max(...serie.map((p) => p.views), 1);
  const pts = serie.map((p, i) => `${(i / Math.max(serie.length - 1, 1)) * 300},${58 - (p.views / max) * 54}`).join(' ');
  return `<svg class="spark" viewBox="0 0 300 60" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#39ff7a" stroke-width="2"/></svg>`;
}
function viewPainel() {
  $('#view').innerHTML = `
    <div class="row"><div class="grow"><h1>Painel dos canais</h1><p class="sub">Views, horas assistidas, inscritos e receita estimada (AdSense) de cada canal.</p></div>
    <select id="pDias" style="width:auto"><option value="7">7 dias</option><option value="28" selected>28 dias</option><option value="90">90 dias</option><option value="365">365 dias</option></select>
    <a class="btn primary" href="/oauth/start" target="_blank" id="conn">+ Conectar canal</a></div>
    <div id="pTotal"></div>
    <div class="grid wide" id="pChans">${S.channels.map((c) => `<div class="card" data-chan="${c.id}"><div class="chan-head"><img src="${esc(c.foto || '')}" alt=""><div class="grow"><b>${esc(c.titulo)}</b><div class="meta">${num(c.inscritos)} inscritos</div></div><button class="btn sm danger" data-delc="${c.id}">Desconectar</button></div><div class="meta" style="margin-top:12px">carregando…</div></div>`).join('') || '<div class="empty">Nenhum canal conectado. Configure o login do Google em Configurações e clique em Conectar canal.</div>'}</div>`;
  if (!S.settings.temOauth) $('#conn').onclick = (e) => { e.preventDefault(); toast('Primeiro preencha o Client ID e Secret do Google em Configurações.', true); };
  $$('[data-delc]').forEach((b) => { b.onclick = () => confirm('Desconectar este canal?') && act(() => api(`/api/channels/${b.dataset.delc}`, { method: 'DELETE' })).then(viewPainel); });
  $('#pDias').onchange = loadStats;
  loadStats();
}
async function loadStats() {
  const dias = $('#pDias').value;
  const tot = { views: 0, receita: 0, inscritos: 0 };
  await Promise.all(S.channels.map(async (c) => {
    const el = $(`[data-chan="${c.id}"] .meta:last-child`);
    try {
      const s = await api(`/api/channels/${c.id}/stats?dias=${dias}`);
      tot.views += s.periodo.views; tot.receita += s.periodo.receita || 0; tot.inscritos += s.periodo.inscritos;
      el.outerHTML = `<div class="stats4">
        <div><div class="stat-l">Views</div><div class="stat">${compact(s.periodo.views)}</div></div>
        <div><div class="stat-l">Horas</div><div class="stat">${compact(s.periodo.horas)}</div></div>
        <div><div class="stat-l">Inscritos</div><div class="stat">+${compact(s.periodo.inscritos)}</div></div>
        <div><div class="stat-l">Receita</div><div class="stat">${brl(s.periodo.receita)}</div></div></div>${spark(s.serie)}`;
    } catch (e) { if (el) el.innerHTML = `<span class="err-text">${esc(e.message)}</span>`; }
  }));
  if ($('#pTotal') && S.channels.length) {
    $('#pTotal').innerHTML = `<div class="card" style="margin-bottom:14px"><div class="stats4">
      <div><div class="stat-l">Views de todos os canais</div><div class="stat">${num(tot.views)}</div></div>
      <div><div class="stat-l">Receita AdSense</div><div class="stat">${brl(tot.receita)}</div></div>
      <div><div class="stat-l">Novos inscritos</div><div class="stat">+${num(tot.inscritos)}</div></div>
      <div><div class="stat-l">Canais</div><div class="stat">${S.channels.length}</div></div></div></div>`;
  }
}

// ================= CONFIGURAÇÕES =================
function viewConfig() {
  const s = S.settings;
  $('#view').innerHTML = `
    <h1>Configurações</h1><p class="sub">As chaves ficam só no seu computador (pasta data/).</p>
    <div class="card stack">
      <b>1. Google Gemini (roteiro, voz, imagens, Veo)</b>
      <div class="fields">
        <div class="full"><label>Chave da API do Gemini</label><input id="sGem" value="${esc(s.geminiApiKey)}" placeholder="Cole aqui (aistudio.google.com → Get API key)"></div>
        <div><label>Modelo de texto</label><input data-m="text" value="${esc(s.models.text)}"></div>
        <div><label>Modelo de imagem</label><input data-m="image" value="${esc(s.models.image)}"></div>
        <div><label>Modelo de voz</label><input data-m="tts" value="${esc(s.models.tts)}"></div>
        <div><label>Modelo de vídeo (Veo)</label><input data-m="video" value="${esc(s.models.video)}"></div>
      </div>
      <div class="row"><button class="btn sm" id="sList">Ver modelos disponíveis na minha chave</button><label class="check"><input type="checkbox" id="sDemo" ${s.demo ? 'checked' : ''}> modo demonstração (não gasta nada, gera vídeos de teste)</label></div>
      <div id="sModels"></div>
    </div>
    <div class="card stack" style="margin-top:14px">
      <b>2. YouTube (conectar canais e fazer upload)</b>
      <div class="hint">Crie um "ID do cliente OAuth" do tipo <b>App para computador</b> no Google Cloud com a YouTube Data API v3 e a YouTube Analytics API ativadas. Passo a passo no README.</div>
      <div class="fields">
        <div><label>Client ID</label><input id="sCid" value="${esc(s.oauthClientId)}"></div>
        <div><label>Client Secret</label><input id="sSec" value="${esc(s.oauthClientSecret)}"></div>
        <div><label>Chave da YouTube Data API (opcional)</label><input id="sYk" value="${esc(s.youtubeApiKey)}" placeholder="só para caçar ideias sem canal conectado"></div>
      </div>
    </div>
    <div class="card stack" style="margin-top:14px">
      <b>3. Produção</b>
      <div class="fields">
        <div><label>Vídeos produzindo ao mesmo tempo</label><input id="sPar" type="number" min="1" max="4" value="${s.produzirEmParalelo}"></div>
        <div><label>Imagens geradas ao mesmo tempo</label><input id="sImg" type="number" min="1" max="8" value="${s.imagensEmParalelo}"><div class="hint">Diminua se der erro 429 (limite da conta grátis)</div></div>
        <div><label>Uploads por dia</label><input id="sUp" type="number" min="1" max="50" value="${s.uploadsPorDia}"><div class="hint">Cota padrão do YouTube ≈ 6 uploads/dia por projeto</div></div>
      </div>
    </div>
    <div class="card stack" style="margin-top:14px">
      <b>4. Músicas de fundo</b><div class="hint">Use só músicas sem direitos autorais (ex.: Biblioteca de áudio do YouTube). ${S.musicas.length} na pasta.</div>
      <div class="row"><input type="file" id="sMus" accept="audio/*" style="flex:1"><button class="btn sm" id="sMusGo">Enviar música</button></div>
    </div>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="sSave">Salvar configurações</button></div>`;
  $('#sSave').onclick = () => {
    const models = {}; $$('[data-m]').forEach((i) => { models[i.dataset.m] = i.value.trim(); });
    act(() => api('/api/settings', { method: 'PUT', body: { geminiApiKey: $('#sGem').value, oauthClientId: $('#sCid').value, oauthClientSecret: $('#sSec').value, youtubeApiKey: $('#sYk').value, demo: $('#sDemo').checked, produzirEmParalelo: $('#sPar').value, imagensEmParalelo: $('#sImg').value, uploadsPorDia: $('#sUp').value, models } }), 'Salvo').then(viewConfig);
  };
  $('#sGem').addEventListener('focus', (e) => { if (e.target.value.includes('…')) e.target.value = ''; });
  $('#sList').onclick = async () => {
    try {
      const ms = await api('/api/models');
      $('#sModels').innerHTML = `<pre class="script">${ms.map((m) => `${esc(m.name)}  (${esc(m.actions.join(', '))})`).join('\n')}</pre>`;
    } catch (e) { toast(e.message, true); }
  };
  $('#sMusGo').onclick = () => {
    const f = $('#sMus').files[0]; if (!f) return toast('Escolha um arquivo.', true);
    const fd = new FormData(); fd.append('musica', f);
    act(() => api('/api/musicas', { method: 'POST', body: fd }), 'Música enviada').then(viewConfig);
  };
}

const VIEWS = { ideias: viewIdeias, moldes: viewMoldes, producao: viewProducao, upload: viewUpload, estilos: viewEstilos, painel: viewPainel, config: viewConfig };
// Primeira vez sem chave: janela simples só para colar a chave do Gemini.
function pedirChave() {
  modal(`
    <h1>Cole sua chave do Gemini</h1>
    <p class="sub">1. Abra <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, clique em <b>Create API key</b> e copie a chave (começa com <b>AIza</b>).<br>
    2. Volte aqui e clique em <b>Colar a chave</b>. Depois clique em <b>Salvar</b>.</p>
    <div class="stack">
      <input id="kGem" placeholder="AIza..." autocomplete="off" spellcheck="false" style="font-size:16px;padding:12px">
      <div class="row">
        <button class="btn" id="kPaste">Colar a chave</button>
        <button class="btn primary" id="kSave">Salvar</button>
        <button class="btn sm" id="kLater" data-close>Agora não (modo demonstração)</button>
      </div>
      <div class="hint">Não cole a chave na janela preta: ela só mantém o app ligado. A chave fica salva só no seu computador.</div>
    </div>`);
  const inp = $('#kGem');
  inp.focus();
  $('#kPaste').onclick = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (!t) return toast('Nada copiado. Copie a chave no site do Google primeiro.', true);
      inp.value = t;
      if (!t.startsWith('AIza')) toast('Isso não parece uma chave do Gemini (deveria começar com AIza). Confira o que você copiou.', true);
    } catch { inp.focus(); toast('O navegador não deixou colar automaticamente. Clique na caixa e aperte Ctrl+V.', true); }
  };
  $('#kLater').onclick = () => { sessionStorage.semChave = '1'; closeModal(); };
  $('#kSave').onclick = async () => {
    const k = inp.value.trim();
    if (!k) return toast('Cole a chave na caixa antes de salvar.', true);
    if (k.includes('…')) return toast('Apague a caixa e cole a chave inteira.', true);
    const r = await act(() => api('/api/settings', { method: 'PUT', body: { geminiApiKey: k, demo: false } }), 'Chave salva! O app já pode usar o Gemini.');
    if (r) { closeModal(); VIEWS[tab](); }
  };
}

refresh(true).then(() => {
  setTab(tab);
  if (!S.settings.temGemini && !sessionStorage.semChave) pedirChave();
}).catch((e) => toast(e.message, true));
