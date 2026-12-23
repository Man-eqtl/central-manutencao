/* =====================================================================
   Painel de Gestão RH — base: conexão, login, menu, utilidades
   ===================================================================== */
'use strict';

/* ---------- conexão: tenta de novo sozinho e avisa quando cai ----------
   Quedas de poucos segundos (rede da empresa, Supabase) passam despercebidas: leituras
   são repetidas até 2 vezes. Gravações não são repetidas, para não lançar nada em dobro.
   Se continuar caindo, aparece a faixa "Sem conexão" e a tela recarrega quando volta. */
const LEITURAS_RPC = /(^central_eu$|listar|meus_sistemas|_dados$|_resumo$|_info$|_ler$|^rc_config$|_opcoes$|_publicos$|_pendentes$|_previsto$|^rotina_metas$|_ocupacao$|eh_feriado|anexos_vencidos|pessoas_gerir|pessoas_abonar|historico_ler)/;
const Conexao = { caiu: false, telaFalhou: false, t: null };
const ehErroDeRede = (e) => /Failed to fetch|NetworkError|Load failed|network/i.test(e?.message || String(e || ''));
function podeRepetir(url, init) {
  if (/\/functions\/v1\/|\/storage\/v1\/|\/auth\/v1\//.test(url)) return false;
  const m = String(init?.method || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD') return true;
  const rpc = url.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)/i);
  return !!(rpc && LEITURAS_RPC.test(rpc[1]));
}
async function fetchComRetentativa(input, init) {
  const url = typeof input === 'string' ? input : input?.url || String(input);
  const repetir = podeRepetir(url, init);
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(input, init);
      if (Conexao.caiu) conexaoVoltou();
      return r;
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      if (!repetir || n >= 2) { conexaoCaiu(); throw e; }
      await new Promise((ok) => setTimeout(ok, n === 0 ? 700 : 2000));
    }
  }
}
function faixaConexao(texto, tipo) {
  let el = document.getElementById('faixa-conexao');
  if (!el) { el = document.createElement('div'); el.id = 'faixa-conexao'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.className = 'on ' + tipo;
  el.innerHTML = `<i class="ti ti-${tipo === 'volta' ? 'wifi' : 'wifi-off'}"></i><span>${texto}</span>`;
  return el;
}
function conexaoCaiu() {
  if (Conexao.caiu) return;
  Conexao.caiu = true;
  faixaConexao('Sem conexão com o servidor. Tentando de novo…', 'caiu');
  clearInterval(Conexao.t);
  // a cada 5 s pergunta ao Supabase se ele responde (qualquer resposta serve)
  Conexao.t = setInterval(async () => {
    try { await fetch(`${CONFIG.SUPABASE_URL}/auth/v1/health`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY }, cache: 'no-store' }); conexaoVoltou(); } catch { /* ainda fora */ }
  }, 5000);
}
function conexaoVoltou() {
  if (!Conexao.caiu) return;
  Conexao.caiu = false; clearInterval(Conexao.t);
  const el = faixaConexao('Conexão de volta.', 'volta');
  setTimeout(() => el.classList.remove('on'), 2200);
  // só recarrega a tela se ela tinha falhado por causa da queda (não mexe em quem está preenchendo algo)
  if (Conexao.telaFalhou) { Conexao.telaFalhou = false; rotear(); }
}
window.addEventListener('offline', conexaoCaiu);
window.addEventListener('online', () => { if (Conexao.caiu) fetch(`${CONFIG.SUPABASE_URL}/auth/v1/health`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY } }).then(conexaoVoltou, () => {}); });

const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { global: { fetch: fetchComRetentativa } });
const BUCKET = 'rotina-evidencias';

const App = {
  eu: null,             // cadastro na Rotina (rotina_usuarios) de quem está logado, ou null
  bh: null,             // cadastro no Banco de Horas (usuario_perfil), ou null
  pessoa: null,         // { nome, email }
  usuarios: [],         // pessoas que eu posso ver
  atividades: [],       // todas as atividades
  paginaAtual: null,
  charts: [],
  urls: new Map(),      // cache de links assinados das evidências
};
const Paginas = {};     // cada arquivo registra suas páginas aqui

/* ---------- ícones (traço) ---------- */
const IC = {
  dash: '<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>',
  rotina: '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><path d="m9 14 2 2 4-4"/>',
  registros: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  relatorio: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  evid: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  auditoria: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  enviar: '<path d="M10 14 21 3M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1z"/>',
  abono: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M9 15.5l2 2 4-4"/>',
  ausencia: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M10 15l4 4M14 15l-4 4"/>',
  admin: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  menos: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  clipe: '<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
  camera: '<path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  seta: '<path d="m6 9 6 6 6-6"/>',
  lapis: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  caixa: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
  esq: '<path d="m15 18-6-6 6-6"/>',
  dir: '<path d="m9 18 6-6-6-6"/>',
  editar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  lixo: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  baixar: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  alerta: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  chave: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M17 6l3 3M15 8l2 2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  usuarios: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5.5"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  disco: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  historico: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  casa: '<path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  externo: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  seta_dir: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  seta_esq: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};
const ic = (nome, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${IC[nome] || ''}</svg>`;
const MARCA_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>';

/* ---------- texto e datas ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const DIAS_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESES_CURTO = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function hojeSP() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const dt = (iso) => new Date(iso + 'T12:00:00Z');
const isoDe = (d) => d.toISOString().slice(0, 10);
const addDias = (iso, n) => { const d = dt(iso); d.setUTCDate(d.getUTCDate() + n); return isoDe(d); };
const diaSemana = (iso) => dt(iso).getUTCDay();             // 0 = domingo
const fmtData = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const fmtDataCurta = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
const fmtDataHora = (ts) => ts ? new Date(ts).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '';
const inicioMes = (iso) => iso.slice(0, 8) + '01';
const fimMes = (iso) => { const d = dt(inicioMes(iso)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return isoDe(d); };
const ehUtil = (iso) => { const w = diaSemana(iso); return w >= 1 && w <= 5; };
function diasUteis(de, ate) { const out = []; for (let d = de; d <= ate; d = addDias(d, 1)) if (ehUtil(d)) out.push(d); return out; }
const pct = (v) => v == null ? '—' : `${Math.round(v)}%`;
const fmtBytes = (b) => b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
const iniciais = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

function periodoPreset(chave) {
  const h = hojeSP();
  if (chave === 'hoje') return { de: h, ate: h };
  if (chave === 'semana') { const w = diaSemana(h) || 7; return { de: addDias(h, 1 - w), ate: h }; }
  if (chave === 'mes_ant') { const fimAnt = addDias(inicioMes(h), -1); return { de: inicioMes(fimAnt), ate: fimAnt }; }
  if (chave === '30d') return { de: addDias(h, -29), ate: h };
  return { de: inicioMes(h), ate: h }; // mes
}

/* ---------- situações e aderência ---------- */
const SIT = {
  concluido:      { rot: 'Concluído',       cor: '#2F9E62' },
  nao_concluido:  { rot: 'Não concluído',   cor: '#D2453D' },
  nao_registrado: { rot: 'Não registrado',  cor: '#8E2F3F' },
  sem_evidencia:  { rot: 'Sem evidência',   cor: '#B86A2A' },
  rejeitado:      { rot: 'Rejeitado',       cor: '#7B57B2' },
  em_andamento:   { rot: 'Em andamento',    cor: '#D99A1E' },
  pendente:       { rot: 'Pendente',        cor: '#B8C3CF' },
  na:             { rot: 'N/A',             cor: '#9AA6B2' },
};
const FALHAS = ['nao_concluido', 'nao_registrado', 'sem_evidencia', 'rejeitado'];
const CONTA = ['concluido', ...FALHAS];
const selo = (s) => `<span class="selo s-${s}">${esc(SIT[s]?.rot || s)}</span>`;

function resumo(rows) {
  const r = { previstas: rows.length, concluidas: 0, falhas: 0, na: 0, abertas: 0, evid: 0 };
  for (const k of Object.keys(SIT)) r[k] = 0;
  for (const x of rows) {
    r[x.situacao] = (r[x.situacao] || 0) + 1;
    r.evid += x.evidencias || 0;
  }
  r.concluidas = r.concluido;
  r.falhas = FALHAS.reduce((s, k) => s + r[k], 0);
  r.abertas = r.pendente + r.em_andamento;
  // O dia de hoje só fecha às 23:59: se o período tem outros dias, hoje fica fora da aderência.
  const h = hojeSP();
  const fechadas = rows.some((x) => x.data < h) ? rows.filter((x) => x.data < h) : rows;
  r.okBase = fechadas.filter((x) => x.situacao === 'concluido').length;
  r.base = fechadas.filter((x) => CONTA.includes(x.situacao)).length;
  r.aderencia = r.base ? (r.okBase / r.base) * 100 : null;
  r.hojeFora = fechadas.length !== rows.length;
  return r;
}
function faixa(v) { if (v == null) return 'vazio'; if (v >= 95) return 'ok'; if (v >= 80) return 'warn'; return 'bad'; }
const COR_FAIXA = { ok: '#2F9E62', warn: '#D99A1E', bad: '#D2453D', vazio: '#B8C3CF' };
const ROT_FAIXA = { ok: 'Bom', warn: 'Atenção', bad: 'Crítico', vazio: 'Sem dados' };

/* ---------- interface ---------- */
function toast(msg, tipo = '') {
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 6000 : 3500);
}
function erroMsg(e) {
  const m = e?.message || String(e);
  if (/row-level security/i.test(m)) return 'Sem permissão para esta ação (o dia pode já estar fechado).';
  if (/duplicate key/i.test(m)) return 'Já existe um cadastro igual.';
  if (/foreign key/i.test(m)) return 'Não dá para apagar: existem registros ligados a este item. Desative em vez de apagar.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com o servidor. Assim que voltar, a tela recarrega sozinha.';
  return m;
}

function abrirModal({ titulo, corpo, rodape = '', largo = false, aoAbrir }) {
  const raiz = document.getElementById('modal-raiz');
  raiz.innerHTML = `<div class="modal-fundo"><div class="modal ${largo ? 'largo' : ''}">
    <div class="modal-cab"><h3>${titulo}</h3><button class="icone-btn" data-fechar>${ic('x')}</button></div>
    <div class="modal-corpo">${corpo}</div>${rodape ? `<div class="modal-rod">${rodape}</div>` : ''}</div></div>`;
  const fundo = raiz.firstElementChild;
  fundo.addEventListener('click', (e) => { if (e.target === fundo || e.target.closest('[data-fechar]')) fecharModal(); });
  if (aoAbrir) aoAbrir(fundo.querySelector('.modal'));
  return fundo.querySelector('.modal');
}
function fecharModal() { document.getElementById('modal-raiz').innerHTML = ''; }
function confirmar(msg, { ok = 'Confirmar', perigo = false } = {}) {
  return new Promise((resolve) => {
    const m = abrirModal({
      titulo: 'Confirmar', corpo: `<p style="margin:0">${msg}</p>`,
      rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn ${perigo ? 'btn-perigo' : 'btn-primario'}" data-ok>${ok}</button>`,
    });
    m.querySelector('[data-ok]').onclick = () => { fecharModal(); resolve(true); };
    m.closest('.modal-fundo').addEventListener('click', (e) => { if (e.target.closest('[data-fechar]') || e.target.classList.contains('modal-fundo')) resolve(false); });
  });
}
function carregando(el) { el.innerHTML = '<div class="bloco-carregando"><div class="spinner"></div></div>'; }
function vazio(msg, icone = 'registros') { return `<div class="vazio">${ic(icone)}<div>${esc(msg)}</div></div>`; }

function baixarCSV(nome, cab, linhas) {
  const sep = ';';
  const fmt = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const txt = '﻿' + [cab, ...linhas].map((l) => l.map(fmt).join(sep)).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function destruirGraficos() { App.charts.forEach((c) => c.destroy()); App.charts = []; }
function grafico(canvas, cfg) { const c = new Chart(canvas, cfg); App.charts.push(c); return c; }
if (window.Chart) {
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;
  Chart.defaults.color = '#7C8B9A';
  Chart.defaults.borderColor = '#E9EDF2';
  Chart.defaults.plugins.tooltip.backgroundColor = '#1E2B38';
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.maintainAspectRatio = false;
}

/* ---------- dados ---------- */
// Busca tudo, de 1000 em 1000 (limite do Supabase por consulta)
async function buscarTudo(fabrica) {
  const out = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await fabrica().range(de, de + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const previsto = (de, ate) => buscarTudo(() => sb.rpc('rotina_previsto', { p_de: de, p_ate: ate })
  .order('data').order('nome').order('usuario_id').order('ordem').order('atividade_id'));
async function metasDoMes(iso) {
  const { data, error } = await sb.rpc('rotina_metas', { p_mes: iso });
  if (error) throw error;
  return data;
}
async function carregarCadastros() {
  const [u, a] = await Promise.all([
    sb.from('rotina_usuarios').select('*').order('nome'),
    sb.from('rotina_atividades').select('*').order('ordem').order('id'),
  ]);
  if (u.error) throw u.error;
  if (a.error) throw a.error;
  App.usuarios = u.data;
  App.atividades = a.data;
}
const usuarioPorId = (id) => App.usuarios.find((u) => u.id === id);
const lideresVisiveis = () => App.usuarios.filter((u) => u.ativo && u.segue_rotina);
const ehGestor = () => !!App.eu && ['executivo', 'gerente', 'admin'].includes(App.eu.perfil);
const ehAdmin = () => App.eu?.perfil === 'admin';
// controllers que o líder acompanha (os da base dele)
const meusControllers = () => (App.eu?.perfil === 'lider'
  ? App.usuarios.filter((u) => u.perfil === 'controller' && u.ativo && u.base === App.eu.base && u.regional === App.eu.regional) : []);
// vê outras pessoas além de si: gestores e o líder que tem controller
const veOutros = () => ehGestor() || meusControllers().length > 0;
const ehController = (u) => (u?.perfil || '') === 'controller';
function podeAuditar(usuarioId) {
  const eu = App.eu; const alvo = usuarioPorId(usuarioId);
  if (eu.perfil === 'admin') return true;
  if (!alvo || alvo.id === eu.id) return false;
  if (eu.perfil === 'gerente') return true;
  if (eu.perfil === 'lider') return alvo.perfil === 'controller' && alvo.base === eu.base && alvo.regional === eu.regional;
  return eu.perfil === 'executivo' && alvo.regional === eu.regional;
}
const PERFIL_ROT = { lider: 'Líder', controller: 'Controller', executivo: 'Executivo', gerente: 'Gerente', admin: 'Administrador' };
const NOME_ROTINA = 'Acompanhamento de Rotina';
const REGIONAIS = ['Floriano', 'Picos', 'AT Sul'];
const BASES = { Floriano: ['Floriano', 'Bom Jesus', 'São Raimundo Nonato'], Picos: ['Picos', 'Oeiras'], 'AT Sul': ['AT Sul'] };

/* ---------- links das evidências ---------- */
async function linksAssinados(caminhos) {
  const agora = Date.now();
  const faltam = [...new Set(caminhos)].filter((c) => { const x = App.urls.get(c); return !x || x.exp < agora; });
  for (let i = 0; i < faltam.length; i += 100) {
    const lote = faltam.slice(i, i + 100);
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(lote, 3600);
    if (error) { console.warn(error); continue; }
    data.forEach((d) => { if (d.signedUrl) App.urls.set(d.path, { url: d.signedUrl, exp: agora + 3300 * 1000 }); });
  }
  const m = {};
  caminhos.forEach((c) => { m[c] = App.urls.get(c)?.url; });
  return m;
}
const ehImagem = (tipo, nome) => /^image\//.test(tipo || '') || /\.(jpe?g|png|webp|gif)$/i.test(nome || '');

function thumbHTML(ev, url, { removivel = false } = {}) {
  const dentro = ev.arquivo_removido
    ? `<div class="doc" title="${ev.removido_por ? `Apagado por ${esc(ev.removido_por)}${ev.removido_em ? ' em ' + fmtDataHora(ev.removido_em) : ''}` : `Apagado após ${DIAS_GUARDA} dias`}">${ic('doc')}${ev.removido_por ? 'removido' : 'apagado'}</div>`
    : ehImagem(ev.tipo, ev.nome_arquivo) && url
      ? `<img src="${esc(url)}" alt="" loading="lazy">`
      : `<div class="doc">${ic('doc')}${esc((ev.nome_arquivo || 'arquivo').slice(0, 18))}</div>`;
  return `<div class="thumb" data-ver-evid="${ev.id}" title="${esc(ev.nome_arquivo || '')}">${dentro}${removivel ? `<button class="tirar" data-tirar-evid="${ev.id}" title="Remover">×</button>` : ''}</div>`;
}
function verEvidencia(ev, url) {
  const img = ehImagem(ev.tipo, ev.nome_arquivo);
  abrirModal({
    titulo: esc(ev.nome_arquivo || 'Evidência'), largo: img,
    corpo: ev.arquivo_removido
      ? `<p class="muted">O arquivo foi apagado do armazenamento porque passou de ${DIAS_GUARDA} dias. O registro da atividade continua valendo.</p>`
      : `<div class="visor">${img && url ? `<img src="${esc(url)}" alt="">` : `<p>${ic('doc', 'style="width:40px;height:40px;stroke:#5E7489"')}</p><p>${esc(ev.nome_arquivo || '')} · ${fmtBytes(ev.tamanho)}</p>`}</div>`,
    rodape: url && !ev.arquivo_removido ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${ic('baixar')} Abrir / baixar</a>` : '',
  });
}

/* ---------- prazo de guarda das evidências ---------- */
const DIAS_GUARDA = Number(CONFIG.DIAS_GUARDA_EVIDENCIA) || 45;
function corteGuarda() { const d = new Date(); d.setDate(d.getDate() - DIAS_GUARDA); return d; }
// Apaga do armazenamento e marca o registro como expurgado (o registro continua valendo)
async function expurgarEvidencias(lista, progresso) {
  for (let i = 0; i < lista.length; i += 100) {
    const lote = lista.slice(i, i + 100);
    const r1 = await sb.storage.from(BUCKET).remove(lote.map((e) => e.caminho));
    if (r1.error) throw r1.error;
    const r2 = await sb.from('rotina_evidencias').update({ arquivo_removido: true }).in('id', lote.map((e) => e.id));
    if (r2.error) throw r2.error;
    if (progresso) progresso(Math.min(i + 100, lista.length), lista.length);
  }
}
// Roda sozinho uma vez por dia, quando o administrador abre o sistema
async function expurgoAutomatico() {
  const chave = 'rotina_expurgo_' + SISTEMA + '_' + hojeSP();
  try { if (localStorage.getItem(chave)) return; } catch { /* sem armazenamento local: roda mesmo assim */ }
  try {
    if (temRotina() && ehAdmin()) {
      const vencidas = await buscarTudo(() => sb.from('rotina_evidencias').select('id,caminho')
        .eq('arquivo_removido', false).lt('criado_em', corteGuarda().toISOString()).order('id'));
      if (vencidas.length) {
        await expurgarEvidencias(vencidas);
        toast(`${vencidas.length} arquivo(s) com mais de ${DIAS_GUARDA} dias foram apagados do armazenamento.`);
      }
    }
    // anexos de ausências (atestados) vencidos
    if (typeof expurgoAnexosAusencia === 'function') await expurgoAnexosAusencia();
    try { localStorage.setItem(chave, '1'); } catch { /* ignora */ }
  } catch (e) { console.warn('Expurgo automático falhou:', e); }
}

/* ---------- pedidos de acesso pendentes (admin) ---------- */
function marcarBadge(id, n, titulo) {
  const el = document.getElementById(id); if (!el) return;
  el.textContent = n || ''; el.classList.toggle('oculto', !n); el.title = n ? titulo : '';
}
// endereço da Central de Manutenção (o cadastro de pessoas e os pedidos de acesso ficam lá)
function centralURL(rota = '') { return (CONFIG.CENTRAL_URL || '../') + rota; }
// pedidos de acesso pendentes na Central (inclui os feitos na tela de login deste painel)
async function contarPedidosAcesso() {
  const { data, error } = await sb.rpc('central_listar_pedidos');
  if (!error) return new Set((data || []).map((x) => (['rotina', 'bh'].includes(x.sistema) ? 'rh:' + x.email : x.id))).size;
  const { count } = await sb.from('rotina_solicitacoes').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  return count || 0;
}
async function atualizarBadgePedidos() {
  const count = await contarPedidosAcesso();
  marcarBadge('badge-pedidos', count, `${count} pedido(s) de acesso aguardando na Central`);
}
// correções de apontamento esperando a minha decisão
async function contarCorrecoes() {
  if (!temRotina()) return 0;
  const { count } = await sb.from('rotina_v_auditoria').select('id', { count: 'exact', head: true })
    .eq('correcao_status', 'pendente').eq('auditado_por', App.pessoa.email);
  return count || 0;
}
// pedidos de folga esperando decisão (no meu escopo, menos os meus)
async function contarPedidosFolga() {
  if (!bhDecide()) return 0;
  let q = sb.from('folga').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  if (App.bh.colaborador_id) q = q.neq('colaborador_id', App.bh.colaborador_id);
  const { count } = await q;
  return count || 0;
}
async function atualizarBadges() {
  try {
    const conta = (fn) => (typeof fn === 'function' ? fn() : Promise.resolve(0));
    const lista = temRotina()
      ? [veOutros() ? contarCorrecoes() : 0, conta(typeof contarAusenciasPendentes === 'function' && contarAusenciasPendentes), conta(typeof contarAbonosPendentes === 'function' && contarAbonosPendentes)]
      : [contarPedidosFolga(), conta(typeof contarAusenciasPendentes === 'function' && contarAusenciasPendentes)];
    const ns = await Promise.all(lista);
    const total = ns.reduce((t, n) => t + (n || 0), 0);
    marcarBadge('badge-aprovar', total, `${total} pedido(s) esperando a sua decisão`);
  } catch (e) { console.warn(e); }
}

/* ---------- envio de arquivos ---------- */
const MAX_ARQ = 10;
const MAX_BYTES = 5 * 1024 * 1024;
async function comprimir(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/^image\/(heic|heif)$/.test(file.type)) return { blob: file, nome: file.name, tipo: file.type || 'application/octet-stream' };
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const max = 1280;
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.6));
    if (!blob) throw new Error('falha');
    return { blob, nome: file.name.replace(/\.[^.]+$/, '') + '.jpg', tipo: 'image/jpeg' };
  } catch {
    return { blob: file, nome: file.name, tipo: file.type };
  }
}
// Envia os arquivos e grava as referências. destino = { registro_id } ou { lancamento_id }
async function enviarArquivos(arquivos, usuarioId, dataIso, destino) {
  const pasta = destino.registro_id ? `r${destino.registro_id}` : `l${destino.lancamento_id}`;
  let i = 0;
  for (const f of arquivos) {
    const { blob, nome, tipo } = await comprimir(f);
    if (blob.size > MAX_BYTES) throw new Error(`"${f.name}" passa de 5 MB.`);
    const ext = (nome.match(/\.([a-z0-9]+)$/i)?.[1] || 'bin').toLowerCase();
    const caminho = `${usuarioId}/${dataIso}/${pasta}/${Date.now()}-${i++}.${ext}`;
    const up = await sb.storage.from(BUCKET).upload(caminho, blob, { contentType: tipo, upsert: false });
    if (up.error) throw up.error;
    const ins = await sb.from('rotina_evidencias').insert({ usuario_id: usuarioId, caminho, nome_arquivo: nome, tipo, tamanho: blob.size, ...destino });
    if (ins.error) { await sb.storage.from(BUCKET).remove([caminho]); throw ins.error; }
  }
}
// o administrador apaga só a imagem; o registro e o resultado continuam
async function apagarArquivoAdmin(ev) {
  const r = await sb.from('rotina_evidencias').update({ arquivo_removido: true, removido_por: App.pessoa.email, removido_em: new Date().toISOString() }).eq('id', ev.id).select('id');
  if (r.error) throw r.error;
  if (!r.data.length) throw new Error('Só o administrador da Rotina pode apagar arquivos.');
  const st = await sb.storage.from(BUCKET).remove([ev.caminho]);
  if (st.error) throw st.error;
}
async function removerEvidencia(ev) {
  const del = await sb.from('rotina_evidencias').delete().eq('id', ev.id).select();
  if (del.error) throw del.error;
  if (!del.data.length) throw new Error('Sem permissão para remover este arquivo.');
  await sb.storage.from(BUCKET).remove([ev.caminho]);
}
// HTML dos botões de anexar (o input fica escondido)
function botoesAnexo(chave) {
  return `<label class="btn btn-peq">${ic('clipe')} Arquivos<input type="file" multiple hidden data-anexo="${chave}" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"></label>
          <label class="btn btn-peq">${ic('camera')} Câmera<input type="file" hidden data-anexo="${chave}" accept="image/*" capture="environment"></label>`;
}
function thumbsNovos(arquivos, chave) {
  return arquivos.map((f, i) => {
    const img = /^image\//.test(f.type);
    if (img && !f._url) f._url = URL.createObjectURL(f);
    return `<div class="thumb novo" title="${esc(f.name)}">${img ? `<img src="${f._url}" alt="">` : `<div class="doc">${ic('doc')}${esc(f.name.slice(0, 18))}</div>`}<span class="tag-novo">novo</span><button class="tirar" data-tirar-novo="${chave}:${i}" title="Tirar">×</button></div>`;
  }).join('');
}

/* ---------- filtros de escopo (regional / base / líder) ---------- */
// Chave de visão: o líder vê "Eu | Controllers da base"; gestores, "Líderes | Controllers | Todos".
function opcoesVisao() {
  if (!App.eu) return [];
  if (App.eu.perfil === 'lider') return meusControllers().length ? [['eu', 'Eu'], ['controllers', meusControllers().length > 1 ? 'Controllers da base' : 'Meu controller']] : [];
  if (!ehGestor()) return [];
  return lideresVisiveis().some(ehController) ? [['lideres', 'Líderes'], ['controllers', 'Controllers'], ['todos', 'Todos']] : [];
}
function visaoAtual(st) {
  const op = opcoesVisao().map((o) => o[0]);
  if (!op.length) return App.eu && !ehGestor() ? 'eu' : 'todos';
  return op.includes(st.visao) ? st.visao : op[0];
}
const NOME_GRUPO = { lideres: 'Líder', controllers: 'Controller', todos: 'Pessoa', eu: 'Pessoa' };
const rotuloPessoa = (st) => NOME_GRUPO[visaoAtual(st)];
function passaVisao(perfil, uid, visao) {
  if (visao === 'eu') return uid === App.eu?.id;
  if (visao === 'controllers') return perfil === 'controller';
  if (visao === 'lideres') return perfil !== 'controller';
  return true;
}
function chaveVisaoHTML(st) {
  const op = opcoesVisao(); if (!op.length) return '';
  const v = visaoAtual(st);
  return `<div class="campo"><label>Visão</label><div class="chave" role="group">${op.map(([k, r]) => `<button type="button" data-visao="${k}" class="${v === k ? 'ativo' : ''}">${r}</button>`).join('')}</div></div>`;
}
function filtrosEscopoHTML(st, { comBase = true } = {}) {
  if (!veOutros()) return '';
  const visao = visaoAtual(st);
  if (!ehGestor()) {
    // líder: só a chave e, com mais de um controller, a escolha de quem
    const cs = meusControllers();
    return chaveVisaoHTML(st) + (visao === 'controllers' && cs.length > 1
      ? `<div class="campo largo"><label>Controller</label><select class="input" data-f="lider"><option value="">Todos</option>${cs.map((u) => `<option value="${u.id}" ${st.lider === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></div>` : '');
  }
  const lideres = lideresVisiveis().filter((u) => passaVisao(u.perfil, u.id, visao));
  const regs = [...new Set(lideres.map((u) => u.regional).filter(Boolean))];
  const regFixa = App.eu.perfil === 'executivo';
  // só bases de verdade: equipe ligada direto à regional (AT Sul) se filtra pela Regional
  const regComBases = new Set(lideres.filter((u) => u.base && u.base !== u.regional).map((u) => u.regional));
  const bases = [...new Set(lideres.filter((u) => (!st.regional || u.regional === st.regional) && u.base && (u.base !== u.regional || regComBases.has(u.regional))).map((u) => u.base))];
  if (st.base && !bases.includes(st.base)) st.base = '';
  const pessoas = lideres.filter((u) => (!st.regional || u.regional === st.regional) && (!st.base || (u.base || '(sem base)') === st.base));
  return `${chaveVisaoHTML(st)}
    ${regFixa ? '' : `<div class="campo"><label>Regional</label><select class="input" data-f="regional"><option value="">Todas</option>${regs.map((r) => `<option ${st.regional === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`}
    ${comBase ? `<div class="campo"><label>Base</label><select class="input" data-f="base" ${bases.length ? '' : 'disabled'}><option value="">Todas</option>${bases.map((b) => `<option ${st.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>` : ''}
    <div class="campo largo"><label>${NOME_GRUPO[visao]}</label><select class="input" data-f="lider"><option value="">Todos</option>${pessoas.map((u) => `<option value="${u.id}" ${st.lider === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></div>`;
}
function aplicaEscopo(rows, st) {
  const visao = visaoAtual(st);
  return rows.filter((r) => passaVisao(r.perfil ?? usuarioPorId(r.usuario_id)?.perfil, r.usuario_id, visao)
    && (!st.regional || r.regional === st.regional)
    && (!st.base || (r.base || '(sem base)') === st.base)
    && (!st.lider || r.usuario_id === st.lider));
}
function periodoHTML(st, opcoes = ['hoje', 'semana', 'mes', 'mes_ant', '30d', 'livre']) {
  const rot = { hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', mes_ant: 'Mês anterior', '30d': 'Últimos 30 dias', livre: 'Personalizado' };
  return `<div class="campo"><label>Período</label><select class="input" data-f="periodo">${opcoes.map((o) => `<option value="${o}" ${st.periodo === o ? 'selected' : ''}>${rot[o]}</option>`).join('')}</select></div>
    <div class="campo ${st.periodo === 'livre' ? '' : 'oculto'}"><label>De</label><input type="date" class="input" data-f="de" value="${st.de}"></div>
    <div class="campo ${st.periodo === 'livre' ? '' : 'oculto'}"><label>Até</label><input type="date" class="input" data-f="ate" value="${st.ate}" max="${hojeSP()}"></div>`;
}
// liga os selects data-f ao estado e chama recarregar
function ligarFiltros(raiz, st, recarregar) {
  raiz.querySelectorAll('[data-visao]').forEach((b) => {
    b.addEventListener('click', () => {
      if (st.visao === b.dataset.visao) return;
      st.visao = b.dataset.visao; st.lider = ''; st.base = ''; if (App.eu?.perfil !== 'executivo') st.regional = '';
      recarregar('visao');
    });
  });
  raiz.querySelectorAll('[data-f]').forEach((el) => {
    el.addEventListener('change', () => {
      const k = el.dataset.f;
      st[k] = el.value;
      if (k === 'periodo' && st.periodo !== 'livre') Object.assign(st, periodoPreset(st.periodo));
      if (k === 'regional') { st.base = ''; st.lider = ''; }
      if (k === 'base') st.lider = '';
      recarregar(k);
    });
  });
}

/* ---------- login ---------- */
const NOME_PORTAL = { rotina: 'Acompanhamento de Rotina', bh: 'Banco de Horas' }[window.SISTEMA] || 'Painel de Gestão';
const SUB_PORTAL = 'Central de Manutenção';
const MARCA_HTML = `<div class="marca"><div class="marca-icone">${MARCA_SVG}</div><div class="marca-texto"><b>${NOME_PORTAL}</b><span>${SUB_PORTAL}</span></div></div>`;
// senha: 8+ caracteres com letras e números (mesma regra do Banco de Horas)
function senhaInvalida(s) {
  if ((s || '').length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'Use letras e números na senha.';
  return null;
}

function telaLogin(modo = 'entrar', msg = '') {
  const app = document.getElementById('app');
  const marca = MARCA_HTML;
  if (modo === 'nova_senha') {
    app.innerHTML = `<div class="login-wrap"><form class="login-card" id="f-login">${marca}
      <h2>${msg === 'provisoria' ? 'Troque sua senha provisória' : 'Definir nova senha'}</h2><p>${msg === 'provisoria' ? 'Seu acesso foi liberado com uma senha provisória. Escolha agora a sua senha: pelo menos 8 caracteres, com letras e números.' : 'Pelo menos 8 caracteres, com letras e números.'}</p>
      <div id="login-msg"></div>
      <div class="campo"><label>Nova senha</label><input class="input" type="password" name="s1" required minlength="8" autocomplete="new-password"></div>
      <div class="campo"><label>Repita a senha</label><input class="input" type="password" name="s2" required minlength="8" autocomplete="new-password"></div>
      <button class="btn btn-primario" type="submit">Salvar senha</button>
      <div class="rodape-login"><button type="button" class="link-btn" id="troca-modo">Sair</button></div></form></div>`;
    document.getElementById('troca-modo').onclick = sair;
    document.getElementById('f-login').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target; const caixa = document.getElementById('login-msg');
      const inval = senhaInvalida(f.s1.value);
      if (inval) { caixa.innerHTML = `<div class="erro-box">${inval}</div>`; return; }
      if (f.s1.value !== f.s2.value) { caixa.innerHTML = '<div class="erro-box">As senhas não conferem.</div>'; return; }
      const { error } = await sb.auth.updateUser({ password: f.s1.value });
      if (error) { caixa.innerHTML = `<div class="erro-box">${esc(/same.*password|different from the old/i.test(error.message) ? 'A nova senha precisa ser diferente da provisória.' : erroMsg(error))}</div>`; return; }
      await sb.rpc('portal_senha_trocada');
      toast('Senha atualizada.', 'ok');
      history.replaceState(null, '', location.pathname + '#/inicio');
      iniciarSessao();
    };
    return;
  }
  // Recuperação por código: só quando há servidor de e-mail próprio (SMTP) no Supabase
  if (modo === 'codigo') {
    const emailRec = telaLogin.emailRec || '';
    app.innerHTML = `<div class="login-wrap"><form class="login-card" id="f-login">${marca}
      <h2>Criar nova senha</h2><p>Se ${esc(emailRec)} estiver cadastrado, o código chega em alguns minutos. Confira também o lixo eletrônico.</p>
      <div id="login-msg">${msg}</div>
      <div class="campo"><label>Código recebido por e-mail</label><input class="input" name="codigo" required maxlength="10" inputmode="numeric" autocomplete="one-time-code"></div>
      <div class="campo"><label>Nova senha</label><input class="input" type="password" name="s1" required minlength="8" autocomplete="new-password"></div>
      <div class="campo"><label>Repita a nova senha</label><input class="input" type="password" name="s2" required minlength="8" autocomplete="new-password"></div>
      <button class="btn btn-primario" type="submit">Salvar nova senha</button>
      <div class="rodape-login"><button type="button" class="link-btn" id="troca-modo">Voltar para o login</button></div></form></div>`;
    document.getElementById('troca-modo').onclick = () => telaLogin('entrar');
    document.getElementById('f-login').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target; const btn = f.querySelector('button[type=submit]'); const caixa = document.getElementById('login-msg');
      const inval = senhaInvalida(f.s1.value);
      if (inval) { caixa.innerHTML = `<div class="erro-box">${inval}</div>`; return; }
      if (f.s1.value !== f.s2.value) { caixa.innerHTML = '<div class="erro-box">As duas senhas não são iguais.</div>'; return; }
      btn.disabled = true;
      try {
        const v = await sb.auth.verifyOtp({ email: emailRec, token: f.codigo.value.trim(), type: 'recovery' });
        if (v.error) throw new Error('Código inválido ou vencido. Peça um novo.');
        const u = await sb.auth.updateUser({ password: f.s1.value });
        if (u.error) throw u.error;
        await sb.rpc('portal_senha_trocada');
        toast('Senha criada. Você já está dentro.', 'ok');
        await iniciarSessao();
      } catch (err) { caixa.innerHTML = `<div class="erro-box">${esc(erroMsg(err))}</div>`; }
      finally { btn.disabled = false; }
    };
    return;
  }
  if (modo === 'solicitar') {
    const bases = ['Floriano', 'Bom Jesus', 'São Raimundo Nonato', 'Picos', 'Oeiras', 'AT Sul', 'Gerência'];
    app.innerHTML = `<div class="login-wrap"><form class="login-card" id="f-login">${marca}
      <h2>Solicitar acesso</h2><p>Preencha seus dados. O administrador analisa o pedido e te passa uma senha provisória.</p>
      <div id="login-msg">${msg}</div>
      <div class="campo"><label>Nome completo</label><input class="input" name="nome" required maxlength="120" autocomplete="name"></div>
      <div class="campo"><label>E-mail corporativo</label><input class="input" type="email" name="email" required autocomplete="email" placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}"></div>
      <div class="linha-campos" style="margin-bottom:14px"><div class="campo"><label>Base</label><select class="input" name="base" required><option value="">Escolha</option>${bases.map((b) => `<option>${b}</option>`).join('')}</select></div>
        <div class="campo"><label>Função</label><select class="input" name="funcao" required><option value="">Escolha</option>${['Colaborador', 'Líder', 'Controller', 'Executivo', 'Gerente', 'Outra'].map((b) => `<option>${b}</option>`).join('')}</select></div></div>
      <div class="campo" style="margin-bottom:14px"><label>Quero acessar</label>
        <label class="check"><input type="checkbox" name="s_bh"> Banco de Horas (minhas horas e pedido de folga)</label>
        <label class="check"><input type="checkbox" name="s_rotina"> ${NOME_ROTINA}</label></div>
      <div class="campo oculto" id="campo-mat" style="margin-bottom:14px"><label>Matrícula</label><input class="input" name="matricula" inputmode="numeric" maxlength="12" placeholder="Como aparece no ponto"></div>
      <div class="campo"><label>Observação (opcional)</label><input class="input" name="obs" maxlength="300"></div>
      <button class="btn btn-primario" type="submit">Enviar pedido</button>
      <div class="rodape-login"><button type="button" class="link-btn" id="troca-modo">Voltar para o login</button></div></form></div>`;
    document.getElementById('troca-modo').onclick = () => telaLogin('entrar');
    const fl = document.getElementById('f-login');
    const ajusta = () => {
      const bh = fl.s_bh.checked; document.getElementById('campo-mat').classList.toggle('oculto', !bh); fl.matricula.required = bh && fl.funcao.value === 'Colaborador';
    };
    fl.funcao.onchange = () => {
      if (fl.funcao.value === 'Colaborador') { fl.s_bh.checked = true; fl.s_rotina.checked = false; }
      if (['Líder', 'Controller'].includes(fl.funcao.value)) fl.s_rotina.checked = true;
      ajusta();
    };
    fl.s_bh.onchange = ajusta;
    fl.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target; const btn = f.querySelector('button[type=submit]'); const caixa = document.getElementById('login-msg');
      const sistemas = [f.s_rotina.checked && 'rotina', f.s_bh.checked && 'bh'].filter(Boolean);
      if (!sistemas.length) { caixa.innerHTML = '<div class="erro-box">Marque pelo menos um sistema.</div>'; return; }
      btn.disabled = true;
      try {
        const { data, error } = await sb.rpc('rotina_solicitar_acesso', { p_nome: f.nome.value, p_email: f.email.value, p_base: f.base.value, p_funcao: f.funcao.value, p_obs: f.obs.value, p_sistemas: sistemas, p_matricula: f.s_bh.checked ? f.matricula.value : null });
        if (error) throw error;
        const txt = {
          enviado: 'Pedido enviado. Quando o administrador aprovar, ele te passa a senha provisória.',
          ja_pendente: 'Já existe um pedido seu aguardando aprovação.',
          ja_tem_acesso: 'Esse e-mail já tem acesso. Use "Entrar". Se esqueceu a senha, peça uma provisória ao administrador.',
        }[data] || 'Pedido registrado.';
        telaLogin('entrar', `<div class="ok-box">${esc(txt)}</div>`);
      } catch (err) { caixa.innerHTML = `<div class="erro-box">${esc(erroMsg(err))}</div>`; btn.disabled = false; }
    };
    return;
  }
  const comEmail = !!CONFIG.RECUPERACAO_POR_EMAIL;
  const esqueci = modo === 'esqueci';
  if (esqueci && !comEmail) {
    app.innerHTML = `<div class="login-wrap"><div class="login-card">${marca}
      <h2>Esqueceu a senha?</h2><p>Peça ao administrador do painel uma senha provisória. Ele gera na hora, em Pessoas e acessos, e no próximo acesso você cria a sua.</p>
      <button class="btn btn-primario" id="troca-modo" type="button">Voltar para o login</button></div></div>`;
    document.getElementById('troca-modo').onclick = () => telaLogin('entrar');
    return;
  }
  app.innerHTML = `<div class="login-wrap"><form class="login-card" id="f-login">${marca}
    <h2>${esqueci ? 'Recuperar senha' : 'Entrar'}</h2>
    <p>${esqueci ? 'Enviaremos um código para o seu e-mail corporativo.' : 'Um acesso só para o Banco de Horas e o Acompanhamento de Rotina.'}</p>
    <div id="login-msg">${msg}</div>
    <div class="campo"><label>E-mail corporativo</label><input class="input" type="email" name="email" required autocomplete="username" placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}"></div>
    ${esqueci ? '' : '<div class="campo"><label>Senha</label><input class="input" type="password" name="senha" required autocomplete="current-password"></div>'}
    <button class="btn btn-primario" type="submit">${esqueci ? 'Enviar código' : 'Entrar'}</button>
    <div class="rodape-login"><button type="button" class="link-btn" id="troca-modo">${esqueci ? 'Voltar para o login' : 'Esqueci minha senha'}</button>
      ${esqueci ? '' : '<div style="margin-top:10px">Ainda não tem acesso? <button type="button" class="link-btn" id="pedir">Solicitar acesso</button></div>'}</div>
  </form></div>`;
  document.getElementById('troca-modo').onclick = () => telaLogin(esqueci ? 'entrar' : 'esqueci');
  // o pedido de acesso agora é feito na Central de Manutenção (a pessoa já cria a senha lá)
  if (!esqueci) document.getElementById('pedir').onclick = () => { location.href = centralURL('#/pedir'); };
  document.getElementById('f-login').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const btn = f.querySelector('button[type=submit]');
    const email = f.email.value.trim().toLowerCase();
    const caixa = document.getElementById('login-msg');
    btn.disabled = true;
    try {
      if (esqueci) {
        const { error } = await sb.auth.resetPasswordForEmail(email);
        if (error && /rate limit/i.test(error.message)) throw new Error('Muitos pedidos de código seguidos. Espere alguns minutos e tente de novo.');
        if (error) throw error;
        telaLogin.emailRec = email;
        telaLogin('codigo');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password: f.senha.value });
        if (error) throw error;
        await iniciarSessao();
      }
    } catch (err) {
      const m = /Invalid login/i.test(err.message) ? 'E-mail ou senha incorretos.' : /banned/i.test(err.message) ? 'Seu acesso está bloqueado. Procure o administrador.' : erroMsg(err);
      caixa.innerHTML = `<div class="erro-box">${esc(m)}</div>`;
    } finally { btn.disabled = false; }
  };
}

async function sair() { await sb.auth.signOut(); App.eu = null; App.bh = null; App.pessoa = null; telaLogin(); }
function trocarSenha() {
  const m = abrirModal({
    titulo: 'Trocar senha',
    corpo: `<div class="small muted" style="margin-bottom:10px">Vale para o Banco de Horas e o Acompanhamento de Rotina. Pelo menos 8 caracteres, com letras e números.</div>
            <div class="campo"><label>Nova senha</label><input class="input" type="password" id="ns1" minlength="8"></div>
            <div class="campo"><label>Repita a senha</label><input class="input" type="password" id="ns2" minlength="8"></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ns-ok">Salvar</button>',
  });
  m.querySelector('#ns-ok').onclick = async () => {
    const a = m.querySelector('#ns1').value; const b = m.querySelector('#ns2').value;
    const inval = senhaInvalida(a);
    if (inval) return toast(inval, 'erro');
    if (a !== b) return toast('As senhas não conferem.', 'erro');
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Senha alterada.', 'ok');
  };
}

/* ---------- menu e rotas ---------- */
// Esta pasta mostra um sistema só (window.SISTEMA: 'rotina' ou 'bh'); sem ele, os dois
const SISTEMA = window.SISTEMA || 'todos';
const temRotina = () => SISTEMA !== 'bh' && !!App.eu;
const temBH = () => SISTEMA !== 'rotina' && !!App.bh;
const ehPortalAdmin = () => App.bh?.perfil === 'administrador' || App.eu?.perfil === 'admin';
const PERFIL_BH_ROT = { administrador: 'Administrador', gerente: 'Gerente', executivo: 'Executivo', consulta: 'Consulta', colaborador: 'Colaborador' };
const bhColaborador = () => temBH() && App.bh.perfil === 'colaborador';
const bhDecide = () => temBH() && ['administrador', 'gerente', 'executivo'].includes(App.bh.perfil);
const bhTemCadastro = () => temBH() && !!App.bh.colaborador_id;

function itensMenu() {
  const eu = App.eu; const itens = [];
  itens.push({ href: centralURL(), rot: 'Central de Manutenção', ic: 'seta_esq', mesmaAba: true });
  itens.push({ rota: 'inicio', rot: 'Início', ic: 'casa' });
  // cada sistema em blocos: o que eu preencho, o que espera a minha aprovação, o acompanhamento da equipe e a administração
  if (temRotina()) {
    const meu = !!eu.segue_rotina; const equipe = veOutros();
    if (meu) {
      itens.push({ sep: 'Minha rotina', grupo: 'rot-meu' });
      itens.push({ rota: 'rotina', rot: 'Rotina de hoje', ic: 'rotina' });
      if (!equipe) itens.push({ rota: 'desempenho', rot: 'Meu desempenho', ic: 'dash' });
      itens.push({ rota: 'pedidos', rot: 'Meus pedidos', ic: 'enviar' });
    }
    if (equipe) {
      itens.push({ sep: 'Acompanhamento', grupo: 'rotina' });
      itens.push({ rota: 'aprovar', rot: 'Para aprovar', ic: 'check', badge: 'badge-aprovar' });
      itens.push({ rota: 'equipe', rot: 'Rotina da equipe', ic: 'usuarios' });
      itens.push({ rota: 'desempenho', rot: 'Desempenho', ic: 'dash' });
      itens.push({ rota: 'auditar', rot: 'Auditoria', ic: 'auditoria' });
    }
    if (ehAdmin()) {
      itens.push({ sep: 'Administração', grupo: 'adm' });
      itens.push({ rota: 'admin', rot: 'Configurar a rotina', ic: 'admin' });
    }
  }
  if (temBH()) {
    if (bhTemCadastro()) {
      itens.push({ sep: 'Meu Banco de Horas', grupo: 'bh-meu' });
      itens.push({ rota: 'bh-minhas', rot: 'Minhas horas', ic: 'relogio' });
      if (!temRotina()) itens.push({ rota: 'minhas-ausencias', rot: 'Minhas ausências', ic: 'ausencia' });
    }
    if (!bhColaborador()) {
      itens.push({ sep: 'Acompanhamento', grupo: 'bh' });
      if (bhDecide()) itens.push({ rota: 'aprovar', rot: 'Para aprovar', ic: 'check', badge: 'badge-aprovar' });
      itens.push({ rota: 'bh', rot: 'Painel do BH', ic: 'dash' });
    }
    if (ehPortalAdmin()) {
      itens.push({ sep: 'Administração', grupo: 'adm' });
      if (App.bh.perfil === 'administrador') itens.push({ rota: 'bh-importar', rot: 'Importar ponto', ic: 'baixar' });
      itens.push({ rota: 'feriados', rot: 'Feriados', ic: 'cal' });
    }
  }
  return itens;
}
function linhaPerfil() {
  const partes = [];
  if (App.eu) {
    const eu = App.eu;
    const esc2 = ['lider', 'controller'].includes(eu.perfil) ? (eu.base || '') : eu.perfil === 'executivo' ? `Regional ${eu.regional}` : '';
    partes.push(PERFIL_ROT[eu.perfil] + (esc2 ? ' · ' + esc2 : ''));
  } else if (App.bh) partes.push(PERFIL_BH_ROT[App.bh.perfil] + ' (Banco de Horas)');
  return partes.join(' · ');
}
// menu em seções retráteis (o navegador lembra quais ficaram fechadas)
function gruposFechados() { try { return JSON.parse(localStorage.getItem('painel-menu-fechado') || '[]'); } catch { return []; } }
function guardarGrupos(l) { try { localStorage.setItem('painel-menu-fechado', JSON.stringify(l)); } catch { /* sem armazenamento */ } }
function menuHTML() {
  const fechados = gruposFechados(); let html = ''; let aberto = false;
  for (const i of itensMenu()) {
    if (i.sep) {
      if (aberto) html += '</div>';
      const f = fechados.includes(i.grupo);
      html += `<button type="button" class="nav-sep ${f ? 'fechado' : ''}" data-grupo="${i.grupo}" aria-expanded="${!f}">${esc(i.sep)}${ic('seta', 'class="nav-seta"')}</button><div class="nav-grupo ${f ? 'fechado' : ''}" data-g="${i.grupo}">`;
      aberto = true; continue;
    }
    html += i.href ? (i.mesmaAba ? `<a href="${esc(i.href)}" class="nav-central">${ic(i.ic)}<span>${i.rot}</span></a>` : `<a href="${esc(i.href)}" target="_blank" rel="noopener">${ic(i.ic)}<span>${i.rot}</span>${ic('externo', 'style="width:14px;height:14px;margin-left:auto;opacity:.6"')}</a>`)
      : `<a href="#/${i.rota}" data-rota="${i.rota}">${ic(i.ic)}<span>${i.rot}</span>${i.badge ? `<b class="nav-badge oculto" id="${i.badge}"></b>` : ''}</a>`;
  }
  if (aberto) html += '</div>';
  return html;
}
function ligarMenu() {
  document.querySelectorAll('.nav-sep[data-grupo]').forEach((b) => b.onclick = () => {
    const g = b.dataset.grupo; const grupo = document.querySelector(`.nav-grupo[data-g="${g}"]`);
    const fechar = !grupo.classList.contains('fechado');
    grupo.classList.toggle('fechado', fechar); b.classList.toggle('fechado', fechar); b.setAttribute('aria-expanded', String(!fechar));
    const l = gruposFechados().filter((x) => x !== g); if (fechar) l.push(g); guardarGrupos(l);
  });
}
/* ---------- animação de carregamento: o raio se desenha e acende ---------- */
// aparece só se a tela demorar mais de 0,3 s, e fica pelo menos 0,5 s para não piscar
const RAIO_D = 'M18 5 9 18h6l-2 9 10-14h-6z';
function raioSVG(px = 44) {
  const parado = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const anim = parado ? '' : '<animate attributeName="stroke-dashoffset" values="70;0;0;70" keyTimes="0;.5;.85;1" dur="1.8s" repeatCount="indefinite"/>'
    + '<animate attributeName="fill-opacity" values="0;0;1;0" keyTimes="0;.5;.7;1" dur="1.8s" repeatCount="indefinite"/>';
  return `<svg class="raio-svg" width="${px}" height="${px}" viewBox="0 0 32 32" aria-hidden="true"><path d="${RAIO_D}" fill="#E7B95B" fill-opacity="${parado ? 1 : 0}" stroke="#E7B95B" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="70" stroke-dashoffset="${parado ? 0 : 70}">${anim}</path></svg>`;
}
function raioHTML(texto = '') {
  return `<div class="raio-load" role="status" aria-live="polite"><div class="raio-selo">${raioSVG()}</div>${texto ? `<div class="raio-txt">${esc(texto)}</div>` : '<span class="sr-raio">Carregando</span>'}</div>`;
}
const Carregando = { t: null, h: null, desde: 0, vez: 0 };
// devolve o número desta abertura: quem chamou passa ele para esconder (uma tela antiga que termina depois não apaga o raio da nova)
function mostrarCarregando(texto = '', imediato = false) {
  clearTimeout(Carregando.t); clearTimeout(Carregando.h);
  const vez = ++Carregando.vez;
  const abrir = () => {
    let el = document.getElementById('carregando-raio');
    if (!el) { el = document.createElement('div'); el.id = 'carregando-raio'; document.body.appendChild(el); }
    const main = document.getElementById('conteudo');
    const topo = document.querySelector('.topo, .topo-mobile');
    el.style.left = Math.max(0, main ? main.getBoundingClientRect().left : 0) + 'px';
    el.style.top = Math.max(0, topo ? topo.getBoundingClientRect().bottom : 0) + 'px';
    el.innerHTML = raioHTML(texto);
    el.classList.add('on'); Carregando.desde = Date.now();
  };
  if (imediato) abrir(); else Carregando.t = setTimeout(abrir, 300);
  return vez;
}
function esconderCarregando(vez) {
  if (vez && vez !== Carregando.vez) return;
  clearTimeout(Carregando.t); Carregando.t = null;
  const el = document.getElementById('carregando-raio');
  if (!el || !el.classList.contains('on')) return;
  Carregando.h = setTimeout(() => el.classList.remove('on'), Math.max(0, 500 - (Date.now() - Carregando.desde)));
}

function montarLayout() {
  const p = App.pessoa;
  document.getElementById('app').innerHTML = `
    <div class="layout">
      <div class="topo-mobile"><button class="icone-btn" id="abre-menu" aria-label="Menu">${ic('menu')}</button>
        <div class="marca"><div class="marca-icone" style="width:30px;height:30px">${MARCA_SVG}</div><div class="marca-texto"><b>${NOME_PORTAL}</b></div></div></div>
      <div class="fundo-menu" id="fundo-menu"></div>
      <aside class="sidebar" id="sidebar">
        ${MARCA_HTML}
        <nav class="nav">${menuHTML()}</nav>
        <div class="usuario-box">
          <div class="quem"><div class="avatar">${esc(iniciais(p.nome))}</div><div style="min-width:0"><b>${esc(p.nome)}</b><span>${esc(linhaPerfil())}</span></div></div>
          <div class="acoes"><button class="btn" id="btn-senha">${ic('chave')} Senha</button><button class="btn" id="btn-sair">${ic('sair')} Sair</button></div>
        </div>
      </aside>
      <main class="conteudo" id="conteudo"></main>
    </div>`;
  document.getElementById('btn-sair').onclick = sair;
  document.getElementById('btn-senha').onclick = trocarSenha;
  ligarMenu();
  const sbar = document.getElementById('sidebar'); const fundo = document.getElementById('fundo-menu');
  const fechaMenu = () => { sbar.classList.remove('aberta'); fundo.classList.remove('ativo'); };
  document.getElementById('abre-menu').onclick = () => { sbar.classList.add('aberta'); fundo.classList.add('ativo'); };
  fundo.onclick = fechaMenu;
  sbar.querySelectorAll('.nav a').forEach((a) => a.addEventListener('click', fechaMenu));
}
async function rotear() {
  if (!App.pessoa) return;
  const permitidas = itensMenu().filter((i) => i.rota).map((i) => i.rota);
  let rota = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'inicio';
  if (!permitidas.includes(rota)) {
    const tem = (r) => permitidas.includes(r);
    const q = location.hash.split('?')[1];
    const ALIAS = {
      rotina: 'equipe', dashboard: 'desempenho?dashboard', relatorios: 'desempenho?relatorios', registros: 'desempenho?relatorios',
      evidencias: tem('auditar') ? 'auditar?evidencias' : 'desempenho?evidencias',
      auditoria: q === 'correcoes' ? 'aprovar?correcoes' : 'auditar?auditoria',
      abonos: tem('aprovar') && temRotina() ? 'aprovar?abonos' : 'pedidos?abonos', 'meus-abonos': 'pedidos?abonos',
      ausencias: tem('aprovar') ? 'aprovar?ausencias' : tem('pedidos') ? 'pedidos?ausencias' : 'minhas-ausencias',
      'minhas-ausencias': 'pedidos?ausencias', 'bh-aprovacoes': 'aprovar?folgas',
    };
    const destino = ALIAS[rota];
    if (destino && tem(destino.split('?')[0])) { location.replace('#/' + destino); return; }
    rota = 'inicio';
  }
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('ativo', a.dataset.rota === rota));
  // a seção da página aberta fica aberta
  const ativo = document.querySelector('.nav a.ativo'); const grupo = ativo?.closest('.nav-grupo');
  if (grupo?.classList.contains('fechado')) { grupo.classList.remove('fechado'); document.querySelector(`.nav-sep[data-grupo="${grupo.dataset.g}"]`)?.classList.remove('fechado'); }
  destruirGraficos();
  fecharModal();
  App.paginaAtual = rota;
  const alvo = document.getElementById('conteudo');
  window.scrollTo(0, 0);
  const nomeTela = itensMenu().find((i) => i.rota === rota)?.rot;
  const vez = mostrarCarregando(nomeTela ? `Abrindo ${nomeTela}…` : 'Carregando…');
  try {
    await Paginas[rota](alvo);
  } catch (e) {
    console.error(e);
    if (ehErroDeRede(e)) Conexao.telaFalhou = true;
    alvo.innerHTML = `<div class="card"><div class="erro-box" style="margin:0">Erro ao carregar: ${esc(erroMsg(e))}</div></div>`;
  } finally { esconderCarregando(vez); }
}

async function iniciarSessao() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return telaLogin();
  const email = (session.user.email || '').toLowerCase();
  // acesso à Rotina e ao Banco de Horas (cada um lê só o próprio cadastro)
  const [rot, bh] = await Promise.all([
    sb.from('rotina_usuarios').select('*').eq('email', email).maybeSingle(),
    sb.from('usuario_perfil').select('user_id,nome,email,perfil,unidade_id,ativo,precisa_trocar_senha,colaborador_id').eq('user_id', session.user.id).maybeSingle(),
  ]);
  App.eu = rot.data && rot.data.ativo ? rot.data : null;
  App.bh = bh.data && bh.data.ativo ? bh.data : null;
  const semAcesso = SISTEMA === 'rotina' ? !App.eu : SISTEMA === 'bh' ? !App.bh : (!App.eu && !App.bh);
  if (semAcesso) {
    // não sai do login: ele é o mesmo da Central e dos outros sistemas
    document.getElementById('app').innerHTML = `<div class="login-wrap"><div class="login-card">${MARCA_HTML}
      <h2 style="margin-top:18px">Sem acesso a este sistema</h2>
      <p class="muted">${rot.error ? esc(erroMsg(rot.error)) : `O seu login (${esc(email)}) ainda não tem acesso ao <b>${esc(NOME_PORTAL)}</b>. Peça na Central: o card dele mostra “Pedir acesso”.`}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px"><a class="btn btn-primario" href="${esc(centralURL())}">${ic('seta_esq')} Voltar para a Central</a><button class="btn" id="sa-sair">Sair</button></div></div></div>`;
    document.getElementById('sa-sair').onclick = sair;
    return;
  }
  if (App.eu?.trocar_senha || App.bh?.precisa_trocar_senha) { telaLogin('nova_senha', 'provisoria'); return; }
  App.pessoa = { nome: App.eu?.nome || App.bh?.nome || email, email };
  if (App.eu) await carregarCadastros();
  montarLayout();
  rotear();
  if ((temRotina() && ehAdmin()) || (temBH() && App.bh.perfil === 'administrador')) expurgoAutomatico();
  atualizarBadges();
}

window.addEventListener('hashchange', rotear);
sb.auth.onAuthStateChange((evento) => {
  if (evento === 'PASSWORD_RECOVERY') telaLogin('nova_senha');
});
window.addEventListener('DOMContentLoaded', () => {
  if (CONFIG.SUPABASE_ANON_KEY.startsWith('COLE_AQUI') || CONFIG.SUPABASE_URL.includes('COLE_AQUI')) {
    document.getElementById('app').innerHTML = '<div class="login-wrap"><div class="login-card"><h2>Configuração pendente</h2><p>Abra <b>js/config.js</b> e cole o endereço e a chave anon public do projeto do Supabase (o mesmo do Banco de Horas).</p></div></div>';
    return;
  }
  if (/type=recovery/.test(location.hash)) return; // onAuthStateChange cuida
  iniciarSessao();
});
