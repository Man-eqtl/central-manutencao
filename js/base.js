/* =====================================================================
   Central de Manutenção — base: conexão, utilidades, login, topo e rotas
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
const App = { eu: null, sistemas: [], charts: [], rota: '', pedidos: 0 };
const BASES = ['Floriano', 'Bom Jesus', 'São Raimundo Nonato', 'Picos', 'Oeiras'];
const REGIONAL_DA_BASE = { 'Floriano': 'Floriano', 'Bom Jesus': 'Floriano', 'São Raimundo Nonato': 'Floriano', 'Picos': 'Picos', 'Oeiras': 'Picos' };
const NIVEL_NOME = { ver: 'Ver', editar: 'Editar', admin: 'Admin' };

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (nome, extra = '') => `<i class="ti ti-${esc(nome)}" aria-hidden="true" ${extra}></i>`;
const fmtN = (n) => Number(n || 0).toLocaleString('pt-BR');
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '—');
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const titulo = (s) => String(s || '').toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/ (De|Da|Do|Das|Dos|E|Em|No|Na|Ao) /g, (m) => m.toLowerCase()).replace(/\b(Stc|Mgd|Rc|Bh|At|Ip|Uc|Sap)\b/g, (m) => m.toUpperCase());
const iniciais = (nome) => String(nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const primeiro = (nome) => String(nome || '').split(/\s+/)[0];
function dataBR(iso) { if (!iso) return '—'; const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso); }
function dataHoraBR(iso) { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); }
function hojeISO() { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function erroMsg(e) {
  const m = e?.message || e?.error_description || String(e || 'Erro');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com o servidor. Assim que voltar, a tela recarrega sozinha.';
  if (/JWT expired/i.test(m)) return 'Sua sessão expirou. Entre de novo.';
  return m;
}
function toast(msg, tipo = 'ok') {
  const t = document.createElement('div'); t.className = 'toast ' + tipo;
  t.innerHTML = ic(tipo === 'erro' ? 'alert-circle' : 'circle-check') + esc(msg);
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3600);
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch {
    const t = document.createElement('textarea'); t.value = texto; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* sem cópia */ } t.remove(); return ok;
  }
}
// números que sobem até o valor (animação dos indicadores)
function contar(el) {
  const alvo = Number(el.dataset.alvo || 0); const suf = el.dataset.suf || '';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || alvo === 0) { el.textContent = fmtN(alvo) + suf; return; }
  const t0 = performance.now(); const dur = 700;
  const passo = (t) => { const p = Math.min(1, (t - t0) / dur); const v = Math.round(alvo * (1 - Math.pow(1 - p, 3))); el.textContent = fmtN(v) + suf; if (p < 1) requestAnimationFrame(passo); };
  requestAnimationFrame(passo);
}
function animarNumeros(raiz = document) { $$('[data-alvo]', raiz).forEach(contar); }

/* ---------- modal ---------- */
function abrirModal({ titulo: tit, corpo, rodape = '', largo = false, icone = '' }) {
  const raiz = $('#modal-raiz');
  raiz.innerHTML = `<div class="fundo-modal"><div class="modal ${largo ? 'largo' : ''}" role="dialog" aria-modal="true">
    <div class="modal-cab">${icone ? ic(icone, 'style="font-size:22px;color:var(--gold-dark)"') : ''}<h2>${esc(tit)}</h2><button class="icone-btn" data-fechar aria-label="Fechar">${ic('x')}</button></div>
    <div class="modal-corpo">${corpo}</div>${rodape ? `<div class="modal-pe">${rodape}</div>` : ''}</div></div>`;
  const fundo = $('.fundo-modal', raiz);
  fundo.addEventListener('click', (e) => { if (e.target === fundo || e.target.closest('[data-fechar]')) fecharModal(); });
  return $('.modal', raiz);
}
function fecharModal() { $('#modal-raiz').innerHTML = ''; }
function confirmar(msg, { ok = 'Confirmar', perigo = false } = {}) {
  return new Promise((res) => {
    const m = abrirModal({ titulo: 'Confirmar', corpo: `<p>${msg}</p>`, rodape: `<button class="btn" data-n>Cancelar</button><button class="btn ${perigo ? 'btn-perigo' : 'btn-primario'}" data-s>${esc(ok)}</button>` });
    $('[data-n]', m).onclick = () => { fecharModal(); res(false); };
    $('[data-s]', m).onclick = () => { fecharModal(); res(true); };
  });
}
function vazio(msg, icone = 'mood-empty') { return `<div class="vazio">${ic(icone)}${esc(msg)}</div>`; }

/* ---------- gráficos ---------- */
function destruirGraficos() { App.charts.forEach((c) => c.destroy()); App.charts = []; }
function grafico(canvas, cfg) { const c = new Chart(canvas, cfg); App.charts.push(c); return c; }
if (window.Chart) {
  Chart.defaults.font.family = '"Segoe UI", Roboto, Arial, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = '#4A5D73';
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.plugins.legend.labels.boxWidth = 12;
  Chart.defaults.plugins.legend.labels.boxHeight = 12;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.pointStyle = 'rectRounded';
  Chart.defaults.plugins.tooltip.backgroundColor = '#0B2238';
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.animation.duration = 700;
}

/* ---------- acesso ---------- */
const nivelDe = (id) => App.sistemas.find((s) => s.id === id)?.nivel || null;
const sistemaDe = (id) => App.sistemas.find((s) => s.id === id);
const ehAdmin = () => !!App.eu?.admin;

/* ---------- variação diária e texto para o WhatsApp (Pareceres, Obrigações e Reclamações) ---------- */
// o botão de copiar e a opção de ocultar as setas aparecem só para quem está em CONFIG.WHATSAPP_EMAILS
// (ou, com a lista vazia, para os administradores da Central)
function podeWhats() {
  const lista = (CONFIG.WHATSAPP_USUARIOS || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  return lista.length ? lista.includes(App.euImpressao || '') : ehAdmin();
}
async function impressaoEmail(email) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email || '').trim().toLowerCase()));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}
// ocultar as setas vale para este navegador e para as três telas
const setasOcultas = () => { try { return localStorage.getItem('central:setas') === 'ocultas'; } catch { return false; } };
function alternarSetas() { try { if (setasOcultas()) localStorage.removeItem('central:setas'); else localStorage.setItem('central:setas', 'ocultas'); } catch { /* sem armazenamento */ } }
const diaMes = (iso) => dataBR(iso).slice(0, 5);
// selo no canto do cartão: queda = seta para baixo verde, alta = seta para cima vermelha
function seloVar(d, dia) {
  if (d == null || setasOcultas()) return '';
  const cls = d < 0 ? 'cai' : d > 0 ? 'sobe' : 'igual';
  return `<div class="kvar ${cls}" title="Em relação ao fechamento de ${dataBR(dia)}"><div class="kvar-n">${ic(d < 0 ? 'arrow-down' : d > 0 ? 'arrow-up' : 'equal')}<span>${d > 0 ? '+' : ''}${fmtN(d)}</span></div><div class="kvar-d">vs ${diaMes(dia)}</div></div>`;
}
const sinalWhats = (d) => (d == null ? '' : d < 0 ? `  🟢 ▼ ${fmtN(-d)}` : d > 0 ? `  🔴 ▲ ${fmtN(d)}` : '  ⚪ sem variação');
// botões "Copiar para o WhatsApp" e "Ocultar/Mostrar setas"; texto() monta a mensagem, redesenhar() refaz a tela
function botoesWhats(cls = '') {
  if (!podeWhats()) return '';
  const o = setasOcultas();
  return `<span class="whats-ferr ${cls}"><button class="btn btn-mini" data-setas title="${o ? 'Mostrar' : 'Ocultar'} as setas de variação nos cartões (só neste navegador)">${ic(o ? 'eye' : 'eye-off')} ${o ? 'Mostrar setas' : 'Ocultar setas'}</button>`
    + `<button class="btn btn-verde btn-mini" data-whats title="Copia o texto pronto com os números e a variação">${ic('brand-whatsapp')} Copiar para o WhatsApp</button></span>`;
}
function ligarWhats(raiz, texto, redesenhar) {
  const w = $('[data-whats]', raiz); if (w) w.onclick = async () => toast(await copiar(texto()) ? 'Texto copiado. É só colar no grupo do WhatsApp.' : 'Não consegui copiar.', 'ok');
  const s = $('[data-setas]', raiz); if (s) s.onclick = () => { alternarSetas(); redesenhar(); };
}

async function carregarSessao() {
  const [eu, sis] = await Promise.all([sb.rpc('central_eu'), sb.rpc('central_meus_sistemas')]);
  if (eu.error) throw eu.error;
  if (sis.error) throw sis.error;
  App.eu = eu.data; App.sistemas = sis.data || [];
  App.euImpressao = await impressaoEmail(App.eu?.email);
}

/* ---------- login ---------- */
const MARCA = () => CONFIG.LOGO_URL
  ? `<img src="${esc(CONFIG.LOGO_URL)}" alt="">`
  : `<div class="selo">${ic('bolt')}</div>`;

function senhaInvalida(s) {
  if ((s || '').length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'Use letras e números na senha.';
  return null;
}

function telaLogin(modo = 'entrar', aviso = '') {
  destruirGraficos();
  const arte = `<div class="login-arte"><div class="b1"></div><div class="b2"></div>
    <div style="display:flex;align-items:center;gap:12px;position:relative" class="marca">${MARCA()}<div style="color:#fff">${esc(CONFIG.NOME)}<small style="color:#BFD6EE">${esc(CONFIG.SUBTITULO)}</small></div></div>
    <div><h1>Todos os sistemas da <span>Manutenção</span> num lugar só.</h1>
    <p>Um login para tudo. Cada pessoa vê os sistemas e as bases que foram liberados para ela.</p></div>
    <div class="icones">${['message-report', 'gavel', 'repeat', 'calendar-check', 'checklist', 'clock-hour-4', 'shield-check', 'presentation-analytics']
      .map((n, i) => `<div style="--i:${i}">${ic(n)}</div>`).join('')}</div></div>`;
  let form;
  if (modo === 'nova_senha') {
    form = `<form class="login-card" id="f"><h2>${aviso === 'provisoria' ? 'Crie a sua senha' : 'Nova senha'}</h2>
      <p>${aviso === 'provisoria' ? 'Seu acesso foi liberado com uma senha provisória. Escolha agora a sua: pelo menos 8 caracteres, com letras e números.' : 'Pelo menos 8 caracteres, com letras e números.'}</p>
      <div id="msg"></div>
      <div class="campo"><label>Nova senha</label><input class="input" type="password" name="s1" required minlength="8" autocomplete="new-password"></div>
      <div class="campo"><label>Repita a senha</label><input class="input" type="password" name="s2" required minlength="8" autocomplete="new-password"></div>
      <button class="btn btn-primario" type="submit">${ic('lock-check')} Salvar senha</button>
      <div class="rodape-login"><button type="button" class="link-btn" id="sair">Sair</button></div></form>`;
  } else if (modo === 'pedir') {
    form = `<form class="login-card" id="f"><h2>Pedir acesso</h2><p>Escolha os sistemas e crie a sua senha. Quando o administrador liberar, é só entrar com o seu e-mail e essa senha.</p>
      <div id="msg"></div>
      <div class="campo"><label>Nome completo</label><input class="input" name="nome" required maxlength="120" autocomplete="name"></div>
      <div class="campo"><label>E-mail corporativo</label><input class="input" type="email" name="email" required placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}" autocomplete="email"></div>
      <div class="linha2"><div class="campo"><label>Base</label><select class="input" name="base" required><option value="">Escolha</option>${[...BASES, 'AT Sul', 'Gerência'].map((b) => `<option>${esc(b)}</option>`).join('')}</select></div>
      <div class="campo"><label>Função</label><select class="input" name="funcao" required><option value="">Escolha</option>${['Líder', 'Controller', 'Colaborador', 'Executivo', 'Gerente', 'Outra'].map((b) => `<option>${b}</option>`).join('')}</select></div></div>
      <div class="campo"><label>Sistemas</label><div class="sist-lista" id="sist"><div class="small muted" style="padding:8px">Carregando…</div></div></div>
      <div class="campo hidden" id="campo-mat"><label>Matrícula (para o Banco de Horas)</label><input class="input" name="matricula" inputmode="numeric" maxlength="12" placeholder="Como aparece no ponto"></div>
      <div class="linha2"><div class="campo"><label>Crie a sua senha</label><input class="input" type="password" name="s1" required minlength="8" autocomplete="new-password"></div>
      <div class="campo"><label>Repita a senha</label><input class="input" type="password" name="s2" required minlength="8" autocomplete="new-password"></div></div>
      <div class="senha-ajuda">Pelo menos 8 caracteres, com letras e números. Se você já tem login, deixe a sua senha de sempre: ela não muda.</div>
      <div class="campo"><label>Mensagem (opcional)</label><input class="input" name="msg" maxlength="300" placeholder="Para que você precisa do acesso"></div>
      <button class="btn btn-ouro" type="submit">${ic('send')} Enviar pedido</button>
      <div class="rodape-login"><button type="button" class="link-btn" id="voltar">Já tenho acesso</button></div></form>`;
  } else {
    form = `<form class="login-card" id="f"><h2>Entrar</h2><p>Use o seu e-mail corporativo e a senha.</p>
      <div id="msg">${aviso}</div>
      <div class="campo"><label>E-mail</label><input class="input" type="email" name="email" required autocomplete="username" placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}"></div>
      <div class="campo"><label>Senha</label><input class="input" type="password" name="senha" required autocomplete="current-password"></div>
      <button class="btn btn-primario" type="submit">${ic('login-2')} Entrar</button>
      <div class="rodape-login">Ainda não tem acesso? <button type="button" class="link-btn" id="pedir">Pedir acesso</button><br>
      <span class="small">Esqueceu a senha? Fale com o administrador da Central.</span></div></form>`;
  }
  $('#app').innerHTML = `<div class="login">${arte}<div class="login-lado">${form}</div></div>`;
  const f = $('#f'); const caixa = $('#msg');
  const erro = (m) => { caixa.innerHTML = `<div class="erro-box">${esc(m)}</div>`; };

  if (modo === 'nova_senha') {
    $('#sair').onclick = sair;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const inval = senhaInvalida(f.s1.value); if (inval) return erro(inval);
      if (f.s1.value !== f.s2.value) return erro('As senhas não conferem.');
      const { error } = await sb.auth.updateUser({ password: f.s1.value });
      if (error) return erro(/same.*password|different from the old/i.test(error.message) ? 'A nova senha precisa ser diferente da provisória.' : erroMsg(error));
      await sb.rpc('central_senha_trocada');
      toast('Senha salva.'); iniciar();
    };
  } else if (modo === 'pedir') {
    $('#voltar').onclick = () => telaLogin();
    sb.rpc('central_sistemas_publicos').then(({ data, error }) => {
      $('#sist').innerHTML = error ? `<div class="erro-box">${esc(erroMsg(error))}</div>`
        : (data || []).map((s) => `<label class="check"><input type="checkbox" value="${esc(s.id)}"> ${esc(s.nome)} <span class="small muted">· ${esc(s.secao)}</span></label>`).join('');
    });
    // matrícula só aparece com o Banco de Horas marcado
    $('#sist').onchange = () => { const bh = !!$('#sist input[value="bh"]:checked'); $('#campo-mat').classList.toggle('hidden', !bh); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const sist = $$('#sist input:checked').map((i) => i.value);
      if (!sist.length) return erro('Marque pelo menos um sistema.');
      const inval = senhaInvalida(f.s1.value); if (inval) return erro(inval);
      if (f.s1.value !== f.s2.value) return erro('As senhas não conferem.');
      const btn = $('button[type=submit]', f); btn.disabled = true;
      const corpo = { acao: 'solicitar', nome: f.nome.value, email: f.email.value, base: f.base.value, funcao: f.funcao.value,
        matricula: sist.includes('bh') ? f.matricula.value : null, sistemas: sist, mensagem: f.msg.value, senha: f.s1.value };
      let r;
      try {
        const { data, error } = await sb.functions.invoke(CONFIG.FUNCAO_ACESSO || 'central-acesso', { body: corpo });
        if (error) { let m = error.message; try { const j = await error.context.json(); if (j?.erro) m = j.erro; } catch { /* sem corpo */ } throw new Error(m); }
        if (data?.erro) throw new Error(data.erro);
        r = data;
      } catch (err) { btn.disabled = false; return erro(/Failed to send|fetch/i.test(err.message) ? 'Não consegui enviar agora. Tente de novo em instantes.' : err.message); }
      const txt = !r.enviados ? 'Você já tem um pedido aguardando. Assim que o administrador liberar, é só entrar.'
        : r.ja_tinha_login ? 'Pedido enviado. Você já tinha login: quando o administrador liberar, entre com a sua senha de sempre.'
        : 'Pedido enviado. Quando o administrador liberar, entre com o seu e-mail e a senha que você acabou de criar.';
      telaLogin('entrar', `<div class="ok-box">${esc(txt)}</div>`);
    };
  } else {
    $('#pedir').onclick = () => telaLogin('pedir');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', f); btn.disabled = true;
      const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim().toLowerCase(), password: f.senha.value });
      btn.disabled = false;
      if (error) return erro(/Invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.' : /banned/i.test(error.message) ? 'Seu login ainda não está liberado. Se você acabou de pedir acesso, aguarde a aprovação do administrador.' : erroMsg(error));
      iniciar();
    };
  }
}

async function sair() {
  // apaga as cópias guardadas neste navegador (outra pessoa pode usar o mesmo computador)
  try { if (typeof idb !== 'undefined') await idb.limpar(); } catch { /* nada guardado */ }
  await sb.auth.signOut(); App.eu = null; App.sistemas = []; if (typeof RC !== 'undefined') RC.dados = null; telaLogin();
}

function trocarSenha() {
  const m = abrirModal({
    titulo: 'Trocar senha', icone: 'lock',
    corpo: `<div class="small muted" style="margin-bottom:10px">Vale para a Central e para o Painel de Gestão. Pelo menos 8 caracteres, com letras e números.</div>
      <div class="campo"><label>Nova senha</label><input class="input" type="password" id="ns1"></div>
      <div class="campo"><label>Repita a senha</label><input class="input" type="password" id="ns2"></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ns-ok">Salvar</button>',
  });
  $('#ns-ok', m).onclick = async () => {
    const a = $('#ns1', m).value; const b = $('#ns2', m).value;
    const inval = senhaInvalida(a); if (inval) return toast(inval, 'erro');
    if (a !== b) return toast('As senhas não conferem.', 'erro');
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Senha alterada.');
  };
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

/* ---------- topo e rotas ---------- */
const Rotas = {};   // registradas por inicio.js, admin.js, rc.js: Rotas['rc'] = fn(alvo, partes)

function montarTopo() {
  const eu = App.eu;
  $('#app').innerHTML = `<header class="topo"><div class="topo-in">
      <div class="marca" id="ir-inicio">${MARCA()}<div>${esc(CONFIG.NOME)}<small>${esc(CONFIG.SUBTITULO)}</small></div></div>
      <div class="trilha" id="trilha"></div>
      <div class="topo-acoes">
        ${eu.admin ? `<button class="icone-btn" id="bt-pedidos" title="Pedidos de acesso">${ic('user-plus')}<span class="bolinha hidden" id="n-pedidos"></span></button>
        <button class="icone-btn" id="bt-adm" title="Administração">${ic('settings')}</button>` : ''}
        <div style="position:relative"><div class="avatar" id="bt-eu" title="${esc(eu.nome)}">${esc(iniciais(eu.nome))}</div><div id="menu-eu"></div></div>
      </div></div></header><main id="conteudo"></main>`;
  $('#ir-inicio').onclick = () => { location.hash = '#/'; };
  $('#bt-eu').onclick = (e) => {
    e.stopPropagation();
    const box = $('#menu-eu');
    if (box.innerHTML) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="menu-pop"><div class="cab"><b>${esc(eu.nome)}</b><div class="small muted">${esc(eu.email)}</div></div>
      <button id="m-senha">${ic('lock')} Trocar senha</button><button id="m-sair">${ic('logout')} Sair</button></div>`;
    $('#m-senha').onclick = () => { box.innerHTML = ''; trocarSenha(); };
    $('#m-sair').onclick = sair;
  };
  document.addEventListener('click', () => { const b = $('#menu-eu'); if (b) b.innerHTML = ''; const a = $('#menu-adm'); if (a) a.remove(); });
  if (eu.admin) {
    $('#bt-pedidos').onclick = () => { location.hash = '#/admin/pedidos'; };
    $('#bt-adm').onclick = (e) => {
      e.stopPropagation();
      if ($('#menu-adm')) { $('#menu-adm').remove(); return; }
      const pop = document.createElement('div'); pop.id = 'menu-adm'; pop.className = 'menu-pop'; pop.style.right = '50px'; pop.style.top = '56px'; pop.style.position = 'fixed';
      pop.innerHTML = `<div class="cab"><b>Administração</b></div>
        <a href="#/admin/pessoas">${ic('users')} Pessoas e acessos</a><a href="#/admin/pedidos">${ic('user-plus')} Pedidos de acesso</a><a href="#/admin/cards">${ic('layout-grid')} Cards da tela inicial</a>`;
      document.body.appendChild(pop);
    };
    atualizarPedidos();
  }
}
async function atualizarPedidos() {
  if (!ehAdmin()) return;
  const { data } = await sb.rpc('central_listar_pedidos');
  // um pedido por pessoa, não importa quantos sistemas ela pediu
  App.pedidos = new Set((data || []).map((x) => x.email)).size;
  const b = $('#n-pedidos'); if (!b) return;
  b.textContent = App.pedidos; b.classList.toggle('hidden', !App.pedidos);
}
function trilha(partes) {
  $('#trilha').innerHTML = partes.length ? `${ic('chevron-right')}` + partes.map((p, i) => i === partes.length - 1 ? `<b>${esc(p)}</b>` : `<span>${esc(p)}</span>${ic('chevron-right')}`).join('') : '';
}

async function rotear() {
  if (!App.eu) return;
  const partes = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
  const chave = partes[0] || '';
  destruirGraficos(); fecharModal();
  const alvo = $('#conteudo'); if (!alvo) return;
  window.scrollTo(0, 0);
  const fn = Rotas[chave] || Rotas[''];
  App.rota = chave;
  const nomes = { '': 'Início', admin: 'Administração', rc: App.sistemas.find((s) => s.id === 'reclamacoes')?.nome, jur: App.sistemas.find((s) => s.id === 'juridico')?.nome };
  const vez = mostrarCarregando(nomes[chave] ? `Abrindo ${nomes[chave]}…` : 'Carregando…');
  try {
    alvo.classList.remove('pagina'); void alvo.offsetWidth; alvo.classList.add('pagina');
    await fn(alvo, partes.slice(1));
  } catch (e) {
    console.error(e);
    if (ehErroDeRede(e)) Conexao.telaFalhou = true;
    alvo.innerHTML = `<div class="card"><div class="erro-box" style="margin:0">Não carregou: ${esc(erroMsg(e))}</div></div>`;
  } finally { esconderCarregando(vez); }
}

async function iniciar() {
  if (CONFIG.SUPABASE_URL.includes('COLE_AQUI') || CONFIG.SUPABASE_ANON_KEY.startsWith('COLE_AQUI')) {
    $('#app').innerHTML = '<div class="tela-cheia"><div class="card" style="max-width:460px"><h3>Configuração pendente</h3><p>Abra <b>js/config.js</b> e cole o endereço e a chave anon public do projeto do Supabase (o mesmo do Banco de Horas).</p></div></div>';
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return telaLogin(/^#\/?pedir/.test(location.hash) ? 'pedir' : 'entrar');
  try { await carregarSessao(); } catch (e) { return telaLogin('entrar', `<div class="erro-box">${esc(erroMsg(e))}</div>`); }
  if (!App.eu?.cadastrado) {
    await sb.auth.signOut();
    return telaLogin('entrar', '<div class="erro-box">Seu e-mail ainda não tem acesso à Central. Use "Pedir acesso".</div>');
  }
  if (App.eu.trocar_senha) return telaLogin('nova_senha', 'provisoria');
  montarTopo();
  rotear();
}

window.addEventListener('hashchange', rotear);
window.addEventListener('DOMContentLoaded', iniciar);
