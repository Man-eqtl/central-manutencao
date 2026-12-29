/* =====================================================================
   Central de Manutenção — tela inicial (cards dos sistemas)
   ===================================================================== */
'use strict';

const ICONE_SECAO = { 'Relacionamento com Cliente': 'heart-handshake', 'Operação da rede': 'bolt', 'Pessoas e rotina': 'users', 'Segurança': 'shield-check', 'Manutenção AT': 'building-broadcast-tower', 'Gestão e indicadores': 'chart-bar', 'Outros sistemas': 'apps' };

function saudacao() {
  const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }));
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}
function estadoCard(s) {
  const semLink = s.tipo === 'link' && !s.url;
  if (semLink) return 'embreve';
  return s.nivel ? 'livre' : 'bloqueado';
}
function linkDo(s) { return s.tipo === 'interno' ? (s.url || '#/' + s.id) : s.url; }

function logoHTML(s) {
  return s.logo_url
    ? `<div class="logo img"><img src="${esc(s.logo_url)}" alt="" loading="lazy" onerror="this.parentNode.classList.remove('img');this.parentNode.innerHTML='<i class=&quot;ti ti-${esc(s.icone)}&quot;></i>'"></div>`
    : `<div class="logo">${ic(s.icone || 'apps')}</div>`;
}

function cartaoHTML(s, i) {
  const est = estadoCard(s);
  const cor = s.cor || '#2A6BB0';
  let pe = '';
  if (est === 'embreve') pe = ehAdmin() ? `<span class="tag t-gold">${ic('link')} Falta o link</span>` : '<span class="tag t-gray">Em breve</span>';
  else if (est === 'bloqueado') pe = s.pedido_pendente ? `<span class="tag t-gold">${ic('hourglass')} Pedido enviado</span>` : `<button class="btn btn-mini" data-pedir="${esc(s.id)}">${ic('lock-open')} Pedir acesso</button>`;
  else {
    const bases = s.bases && s.bases.length ? ' · ' + s.bases.join(', ') : '';
    pe = `<span class="tag ${s.nivel === 'admin' ? 't-gold' : s.nivel === 'editar' ? 't-blue' : 't-ok'}">${NIVEL_NOME[s.nivel] || 'Ver'}${esc(bases)}</span><span id="alerta-${esc(s.id)}"></span>
      <span class="ir">${ic(s.opcoes?.length ? 'arrows-split-2' : s.tipo === 'link' ? 'external-link' : 'arrow-right')}</span>`;
  }
  return `<div class="cartao entra ${est === 'bloqueado' ? 'bloqueado' : ''} ${est === 'embreve' ? 'embreve' : ''}" style="--i:${i};--cor:${esc(cor)}" data-id="${esc(s.id)}" tabindex="0">
    ${est === 'embreve' ? '<div class="fita">EM BREVE</div>' : ''}${est === 'bloqueado' ? `<span class="cadeado">${ic('lock')}</span>` : ''}
    <div class="topo-c">${logoHTML(s)}<div><h3>${esc(s.nome)}</h3></div></div>
    <div class="desc">${esc(s.descricao || '')}</div>
    <div class="pe">${pe}</div></div>`;
}

const filtroInicio = { q: '', secao: '' };

// ordem das seções: a da tabela central_secoes (organizada pelo admin); seção de card que não está lá vai para o fim
async function carregarSecoes() {
  const { data, error } = await sb.from('central_secoes').select('nome, ordem, icone').order('ordem');
  App.secoes = error ? [] : (data || []); // antes do 13_layout_inicio.sql a tabela não existe: segue a ordem dos cards
  return App.secoes;
}
function secoesNaOrdem(lista, comVazias = false) {
  const daTabela = (App.secoes || []).map((x) => x.nome);
  const dosCards = [...new Set(lista.map((s) => s.secao))];
  const todas = [...daTabela, ...dosCards.filter((x) => !daTabela.includes(x))];
  return comVazias ? todas : todas.filter((x) => dosCards.includes(x));
}
const iconeSecao = (nome) => (App.secoes || []).find((x) => x.nome === nome)?.icone || ICONE_SECAO[nome] || 'apps';

Rotas[''] = async function inicio(alvo) {
  trilha([]);
  Org.ativo = false;
  try { await Promise.all([carregarSessao(), carregarSecoes()]); } catch { /* usa o que já tinha */ }
  const lista = App.sistemas;
  const liberados = lista.filter((s) => s.nivel && estadoCard(s) !== 'embreve').length;
  const secoes = secoesNaOrdem(lista);
  const agora = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });
  alvo.innerHTML = `
    <section class="hero entra">
      <div class="bolha b1"></div><div class="bolha b2"></div>
      <svg class="rede" viewBox="0 0 420 200" fill="none" stroke="#7FB8E8" stroke-width="1.5" aria-hidden="true">
        <path d="M10 170 L90 120 L160 140 L230 70 L300 95 L360 40 L410 60"/><path d="M40 190 L120 150 L200 165 L260 110 L330 130 L400 90"/>
        <g fill="#E7B95B" stroke="none"><circle cx="90" cy="120" r="3.5"/><circle cx="230" cy="70" r="3.5"/><circle cx="360" cy="40" r="3.5"/><circle cx="260" cy="110" r="3"/></g>
      </svg>
      <div class="ola">${esc(agora.charAt(0).toUpperCase() + agora.slice(1))}</div>
      <h1>${saudacao()}, ${esc(primeiro(App.eu.nome))}!</h1>
      <p>Você tem acesso a <b>${liberados}</b> ${liberados === 1 ? 'sistema' : 'sistemas'} da Central. Os outros aparecem com cadeado: é só pedir acesso.</p>
      <div class="chips" id="chips-hero"></div>
    </section>
    <div class="busca-cards">
      <div class="campo-busca">${ic('search')}<input id="q" placeholder="Buscar sistema…" value="${esc(filtroInicio.q)}"></div>
      <div class="filtro-chips" id="fsec"><button class="fchip ${!filtroInicio.secao ? 'on' : ''}" data-s="">Todos</button>${secoes.map((s) => `<button class="fchip ${filtroInicio.secao === s ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      ${ehAdmin() ? `<button class="btn btn-mini org-abrir" id="org-abrir" title="Ou segure qualquer card">${ic('layout-grid')} Organizar</button>` : ''}
    </div>
    <div id="lista-cards"></div>`;

  const desenhar = () => {
    const q = norm(filtroInicio.q);
    const vis = lista.filter((s) => (!filtroInicio.secao || s.secao === filtroInicio.secao) && (!q || norm(s.nome + ' ' + (s.descricao || '') + ' ' + s.secao).includes(q)));
    // a ordem é a que o administrador organizou (vale igual para todos)
    let i = 0;
    $('#lista-cards').innerHTML = vis.length ? secoes.filter((sec) => vis.some((s) => s.secao === sec)).map((sec) => `
      <div class="secao-bloco" data-secao="${esc(sec)}"><div class="secao-titulo entra" style="--i:${i++}">${ic(iconeSecao(sec))} ${esc(sec)}</div>
      <div class="cards">${vis.filter((s) => s.secao === sec).sort((a, b) => a.ordem - b.ordem).map((s) => cartaoHTML(s, i++)).join('')}</div></div>`).join('')
      : vazio('Nenhum sistema com esse nome.', 'search');
    carregarAlertas();
  };
  $('#q').oninput = (e) => { filtroInicio.q = e.target.value; desenhar(); };
  $('#fsec').onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; filtroInicio.secao = b.dataset.s; $$('#fsec .fchip').forEach((x) => x.classList.toggle('on', x === b)); desenhar(); };
  $('#lista-cards').onclick = (e) => {
    if (Org.ignorarClique) { Org.ignorarClique = false; return; }
    if (Org.ativo) return;
    const ped = e.target.closest('[data-pedir]');
    if (ped) { e.stopPropagation(); return pedirAcesso(ped.dataset.pedir); }
    const c = e.target.closest('.cartao'); if (!c) return;
    abrirSistema(sistemaDe(c.dataset.id));
  };
  $('#lista-cards').onkeydown = (e) => { if (!Org.ativo && e.key === 'Enter' && e.target.classList.contains('cartao')) abrirSistema(sistemaDe(e.target.dataset.id)); };
  if (ehAdmin()) {
    $('#org-abrir').onclick = () => entrarOrganizar();
    segurarParaOrganizar($('#lista-cards'));
  }
  desenhar();
  chipsHero();
};

/* =====================================================================
   Organizar a tela inicial (só administrador; vale para todos)
   Segura um card (ou clica em Organizar): os cards tremem e dá para arrastar
   cards e seções, criar e renomear seções. Concluir grava; Cancelar descarta.
   ===================================================================== */
const Org = { ativo: false, ignorarClique: false, sortables: [] };

// pressionar e segurar um card por meio segundo entra no modo de organizar
function segurarParaOrganizar(el) {
  let t = null; let xy = null;
  const parar = () => { clearTimeout(t); t = null; };
  el.addEventListener('pointerdown', (e) => {
    if (Org.ativo || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const c = e.target.closest('.cartao'); if (!c) return;
    xy = [e.clientX, e.clientY];
    t = setTimeout(() => { t = null; Org.ignorarClique = true; navigator.vibrate?.(15); entrarOrganizar(); }, 550);
  });
  el.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - xy[0], e.clientY - xy[1]) > 8) parar(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => el.addEventListener(ev, parar));
  el.addEventListener('contextmenu', (e) => { if (t || Org.ativo) e.preventDefault(); });
  // o clique que vem logo depois de segurar não abre o sistema
  el.addEventListener('pointerup', () => { if (Org.ignorarClique) setTimeout(() => { Org.ignorarClique = false; }, 400); });
}

function carregarSortable() {
  if (window.Sortable) return Promise.resolve();
  return new Promise((ok, falha) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/Sortable.min.js';
    sc.onload = ok; sc.onerror = () => falha(new Error('Não consegui carregar a função de arrastar. Confira a internet e tente de novo.'));
    document.head.appendChild(sc);
  });
}

function blocoSecaoOrg(sec, cards, antigo) {
  return `<div class="secao-bloco" data-secao="${esc(sec)}" data-antigo="${esc(antigo ?? '')}" data-icone="${esc(iconeSecao(sec))}">
    <div class="secao-titulo org-alca"><span class="org-grip">${ic('grip-vertical')}</span>${ic(iconeSecao(sec))} <span class="org-nome">${esc(sec)}</span>
      <span class="org-btns"><button class="org-btn" data-renomear title="Renomear seção">${ic('pencil')}</button><button class="org-btn org-apagar" data-apagar title="Apagar seção vazia">${ic('trash')}</button></span></div>
    <div class="cards org-cards">${cards.map((s) => `<div class="org-item" data-id="${esc(s.id)}">${cartaoHTML(s, 0)}</div>`).join('')}</div></div>`;
}

async function entrarOrganizar() {
  if (Org.ativo || !ehAdmin()) return;
  try { await carregarSortable(); } catch (e) { return toast(erroMsg(e), 'erro'); }
  Org.ativo = true;
  filtroInicio.q = ''; filtroInicio.secao = '';
  const lista = App.sistemas;
  const area = $('#lista-cards');
  area.classList.add('organizando');
  $('.busca-cards').classList.add('hidden');
  area.insertAdjacentHTML('beforebegin', `<div class="org-barra" id="org-barra">
    <div class="org-info">${ic('arrows-move')}<div><b>Organizando a tela inicial</b><span>Arraste os cards e as seções. A ordem vale para todos.</span></div></div>
    <div class="org-acoes"><button class="btn btn-mini" id="org-nova">${ic('plus')} Nova seção</button>
      <button class="btn btn-mini" id="org-cancelar">Cancelar</button>
      <button class="btn btn-mini btn-ouro" id="org-ok">${ic('check')} Concluir</button></div></div>`);
  area.innerHTML = secoesNaOrdem(lista, true).map((sec) => blocoSecaoOrg(sec, lista.filter((s) => s.secao === sec).sort((a, b) => a.ordem - b.ordem), sec)).join('');
  ligarArrastar();

  $('#org-cancelar').onclick = () => sairOrganizar();
  $('#org-ok').onclick = () => salvarOrganizacao();
  $('#org-nova').onclick = () => nomeSecao('', (nome) => {
    area.insertAdjacentHTML('afterbegin', blocoSecaoOrg(nome, [], null));
    ligarArrastar();
    area.firstElementChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  area.onclick = (e) => {
    const bloco = e.target.closest('.secao-bloco'); if (!bloco) return;
    if (e.target.closest('[data-renomear]')) {
      nomeSecao(bloco.dataset.secao, (nome) => { bloco.dataset.secao = nome; $('.org-nome', bloco).textContent = nome; }, bloco);
    } else if (e.target.closest('[data-apagar]')) {
      if ($$('.org-item', bloco).length) return toast('Só dá para apagar seção vazia. Leve os cards para outra seção antes.', 'erro');
      bloco.remove();
    }
  };
  document.addEventListener('keydown', escOrganizar);
}

function ligarArrastar() {
  Org.sortables.forEach((x) => x.destroy()); Org.sortables = [];
  const area = $('#lista-cards');
  const comum = { animation: 200, forceFallback: true, fallbackTolerance: 4, delay: 120, delayOnTouchOnly: true, ghostClass: 'org-fantasma', chosenClass: 'org-pego', fallbackClass: 'org-voando' };
  $$('.org-cards', area).forEach((el) => Org.sortables.push(new Sortable(el, { ...comum, group: 'cards', draggable: '.org-item', emptyInsertThreshold: 60 })));
  Org.sortables.push(new Sortable(area, { ...comum, draggable: '.secao-bloco', handle: '.org-alca', filter: '.org-btn', preventOnFilter: false }));
}

function nomeSecao(atual, aoConfirmar, bloco = null) {
  const m = abrirModal({
    titulo: atual ? 'Renomear seção' : 'Nova seção', icone: atual ? 'pencil' : 'plus',
    corpo: `<div class="campo"><label>Nome da seção</label><input class="input" id="sec-nome" maxlength="40" value="${esc(atual)}" placeholder="Operação da rede"></div>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="sec-ok">${ic('check')} ${atual ? 'Renomear' : 'Criar'}</button>`,
  });
  const inp = $('#sec-nome', m); inp.focus(); inp.select();
  const ok = () => {
    const nome = inp.value.trim().replace(/\s+/g, ' ');
    if (!nome) return toast('Escreva o nome da seção.', 'erro');
    const outra = $$('#lista-cards .secao-bloco').find((b) => b !== bloco && norm(b.dataset.secao) === norm(nome));
    if (outra) return toast('Já existe uma seção com esse nome.', 'erro');
    fecharModal(); aoConfirmar(nome);
  };
  $('#sec-ok', m).onclick = ok;
  inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
}

function lerOrganizacao() {
  return $$('#lista-cards .secao-bloco').map((b) => ({
    nome: b.dataset.secao, antigo: b.dataset.antigo || null, icone: b.dataset.icone || 'apps',
    cards: $$('.org-item', b).map((x) => x.dataset.id),
  }));
}

async function salvarOrganizacao() {
  const layout = lerOrganizacao();
  if (!layout.length) return toast('Deixe pelo menos uma seção.', 'erro');
  const btn = $('#org-ok'); btn.disabled = true;
  const { error } = await sb.rpc('central_salvar_layout', { p: layout });
  if (error) {
    btn.disabled = false;
    return toast(/central_salvar_layout|does not exist|schema cache/i.test(error.message) ? 'Falta rodar o 13_layout_inicio.sql no Supabase.' : erroMsg(error), 'erro');
  }
  toast('Tela inicial organizada. Já vale para todos.');
  sairOrganizar();
}

function escOrganizar(e) { if (e.key === 'Escape' && Org.ativo && !$('.modal')) sairOrganizar(); }

function sairOrganizar() {
  Org.sortables.forEach((x) => x.destroy()); Org.sortables = [];
  Org.ativo = false;
  document.removeEventListener('keydown', escOrganizar);
  rotear(); // redesenha com a ordem salva (ou a antiga, se cancelou)
}

function abrirSistema(s) {
  if (!s) return;
  const est = estadoCard(s);
  if (est === 'embreve') { if (ehAdmin()) location.hash = '#/admin/cards?' + s.id; return; }
  if (est === 'bloqueado') return;
  if (s.opcoes?.length) { escolherDestino(s); return; }
  const url = linkDo(s);
  if (s.tipo === 'interno') location.hash = url.startsWith('#') ? url : '#/' + s.id;
  else if (s.tipo === 'portal') { mostrarCarregando(`Abrindo ${s.nome}…`, true); location.href = url; }
  else window.open(url, '_blank', 'noopener');
}

// card com mais de um destino (ex.: Reincidências → painel ou bot do Telegram)
function escolherDestino(s) {
  const m = abrirModal({
    titulo: s.nome, icone: s.icone || 'apps',
    corpo: `<p class="muted" style="margin-top:0">Para onde você quer ir?</p>
      <div class="destinos">${s.opcoes.map((o, i) => `<button class="destino" data-i="${i}" style="--cor:${esc(o.cor || s.cor || '#2A6BB0')}">
        ${o.logo_url ? `<span class="ico img"><img src="${esc(o.logo_url)}" alt="" onerror="this.parentNode.classList.remove('img');this.parentNode.innerHTML='<i class=&quot;ti ti-${esc(o.icone || 'apps')}&quot;></i>'"></span>` : `<span class="ico ${o.icone === 'brand-telegram' ? 'redondo' : ''}">${ic(o.icone || 'external-link')}</span>`}<span class="txt"><b>${esc(o.nome)}</b><span>${esc(o.descricao || '')}</span></span><span class="seta">${ic('external-link')}</span></button>`).join('')}</div>`,
  });
  $('.destinos', m).onclick = (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const o = s.opcoes[Number(b.dataset.i)];
    if (o?.url) { window.open(o.url, '_blank', 'noopener'); fecharModal(); }
  };
}

function pedirAcesso(id) {
  const s = sistemaDe(id);
  const m = abrirModal({
    titulo: 'Pedir acesso', icone: 'lock-open',
    corpo: `<p style="margin-top:0">Pedido de acesso a <b>${esc(s.nome)}</b>. O administrador recebe e escolhe o que você pode ver.</p>
      <div class="campo"><label>Mensagem (opcional)</label><textarea class="input" id="pm" maxlength="400" placeholder="Para que você precisa do acesso, quais bases…"></textarea></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-ouro" id="pok">' + ic('send') + ' Enviar pedido</button>',
  });
  $('#pok', m).onclick = async () => {
    const { data, error } = await sb.rpc('central_pedir', { p_sistema: id, p_mensagem: $('#pm', m).value });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal();
    toast(data === 'ja_pendente' ? 'Você já tinha pedido esse acesso.' : data === 'ja_tem_acesso' ? 'Você já tem esse acesso.' : 'Pedido enviado ao administrador.');
    rotear();
  };
}

// números ao vivo nos cards e no topo da tela
async function carregarAlertas() {
  if (nivelDe('reclamacoes')) {
    const { data } = await sb.rpc('rc_resumo');
    const el = $('#alerta-reclamacoes');
    if (data && el) el.innerHTML = data.atrasadas ? `<span class="alerta-c"><span class="dot"></span>${fmtN(data.atrasadas)} atrasada${data.atrasadas > 1 ? 's' : ''}</span>` : '<span class="tag t-ok">Nada atrasado</span>';
    App.rcResumo = data;
  }
  if (nivelDe('vistorias')) {
    const { data } = await sb.rpc('vis_resumo');
    const el = $('#alerta-vistorias');
    if (data && el) el.innerHTML = data.atrasadas ? `<span class="alerta-c"><span class="dot"></span>${fmtN(data.atrasadas)} atrasada${data.atrasadas > 1 ? 's' : ''}</span>` : '<span class="tag t-ok">Nada atrasado</span>';
  }
  if (nivelDe('reguladores')) {
    const { data } = await sb.rpc('at_resumo');
    const el = $('#alerta-reguladores');
    if (data && el) el.innerHTML = data.atrasados ? `<span class="alerta-c"><span class="dot"></span>${fmtN(data.atrasados)} atrasado${data.atrasados > 1 ? 's' : ''}</span>` : `<span class="tag t-ok">${fmtN(data.abertos)} em andamento</span>`;
  }
  if (nivelDe('juridico')) {
    const { data } = await sb.rpc('jur_resumo');
    const el = $('#alerta-juridico');
    if (data && el) el.innerHTML = data.vencidos ? `<span class="alerta-c" title="Multa em aberto: R$ ${Math.round(data.multa).toLocaleString('pt-BR')}"><span class="dot"></span>${fmtN(data.vencidos)} vencido${data.vencidos > 1 ? 's' : ''}</span>` : '<span class="tag t-ok">Nada vencido</span>';
  }
}
async function chipsHero() {
  const box = $('#chips-hero'); if (!box) return;
  const chips = [];
  if (ehAdmin()) { await atualizarPedidos(); if (App.pedidos) chips.push(`<span class="chip" data-ir="#/admin/pedidos">${ic('user-plus')} <b>${App.pedidos}</b> ${App.pedidos === 1 ? 'pedido de acesso' : 'pedidos de acesso'}</span>`); }
  if (nivelDe('reclamacoes')) {
    const { data } = await sb.rpc('rc_resumo'); App.rcResumo = data;
    if (data?.atrasadas) chips.push(`<span class="chip" data-ir="#/rc/notas?atrasadas">${ic('alert-triangle')} <b>${fmtN(data.atrasadas)}</b> reclamações atrasadas</span>`);
    if (data?.sem_tipo && ['editar', 'admin'].includes(nivelDe('reclamacoes'))) chips.push(`<span class="chip" data-ir="#/rc/classificar">${ic('tag')} <b>${fmtN(data.sem_tipo)}</b> sem tipo de reclamação</span>`);
  }
  if (!chips.length) chips.push(`<span class="chip">${ic('circle-check')} Tudo em dia por aqui</span>`);
  box.innerHTML = chips.join('');
  box.onclick = (e) => { const c = e.target.closest('[data-ir]'); if (c) location.hash = c.dataset.ir; };
}
