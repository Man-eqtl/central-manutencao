/* =====================================================================
   Central de Manutenção — Pareceres e Obrigações de Fazer (jurídico)
   Cada tela mostra um tipo por vez (pareceres OU obrigações), escolhido
   nos dois cartões do topo do módulo.
   ===================================================================== */
'use strict';

const JUR = { itens: null, info: null, hist: null, base: '', pessoa: null, tipo: 'par',
  t: { par: { ord: 'sit', dir: -1, pag: 0, abertos: new Set() }, of: { ord: 'multa', dir: -1, pag: 0, abertos: new Set() }, pessoa: { pag: 0, abertos: new Set() } },
  respOrd: { k: 'venc', dir: -1 } };
try { const t = localStorage.getItem('jur:tipo'); if (t === 'par' || t === 'of') JUR.tipo = t; } catch (e) { /* sem armazenamento */ }

const TIPOS = {
  par: { nome: 'Pareceres comerciais', curto: 'Pareceres', um: 'parecer', varios: 'pareceres', v1: 'vencido', vN: 'vencidos', p1: 'pendente', cor: '#2A6BB0', fundo: '#EAF2FB', icone: 'file-text',
    desc: 'Parecer comercial que o jurídico pede para responder ao processo' },
  of: { nome: 'Obrigações de fazer', curto: 'Obrigações', um: 'obrigação', varios: 'obrigações', v1: 'vencida', vN: 'vencidas', p1: 'pendente', cor: '#B26B00', fundo: '#FBF3E4', icone: 'tool',
    desc: 'Serviço em campo determinado pela justiça: enquanto não cumpre, corre multa' },
};
const T = () => TIPOS[JUR.tipo];
const J_FAIXAS = ['Vencido 1–30 dias', 'Vencido 31–90 dias', 'Vencido 91–180 dias', 'Vencido > 180 dias'];
const J_FAIXA_COR = ['#F0A79C', '#E06A58', '#BE3A2C', '#7E1A12'];
const jFaixa = (a) => (a <= 30 ? 0 : a <= 90 ? 1 : a <= 180 ? 2 : 3);
const jNivel = () => JUR.info?.nivel || nivelDe('juridico');
const jAdmin = () => jNivel() === 'admin';
const jPodeBase = (b) => ['editar', 'admin'].includes(jNivel()) && (!JUR.info?.bases || JUR.info.bases.includes(b));
const diasEntre = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
const jRef = () => JUR.info?.ref || JUR.info?.hoje || hojeISO();
const plural = (n, s, p) => `${fmtN(n)} ${n === 1 ? s : p}`;
const reais = (n) => 'R$ ' + Math.round(n || 0).toLocaleString('pt-BR');
const reaisC = (n) => { n = n || 0; if (Math.abs(n) >= 1e6) return 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi'; if (Math.abs(n) >= 1e4) return 'R$ ' + Math.round(n / 1e3).toLocaleString('pt-BR') + ' mil'; return reais(n); };

/* ---------- dados (cópia no navegador + só o que mudou) ---------- */
async function jurBaixar(desde) {
  const out = [];
  for (let de = 0; de < 300000; de += 1000) {
    const { data, error } = await sb.rpc('jur_dados', desde ? { p_desde: desde } : {}).range(de, de + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) break;
  }
  return out;
}
async function jurCarregar(forcar = false) {
  if (JUR.itens && !forcar) return;
  const r = await sb.rpc('jur_info'); if (r.error) throw r.error;
  JUR.info = r.data;
  const chave = 'jur:' + App.eu.email;
  const ass = JSON.stringify([JUR.info.nivel, JUR.info.bases]);
  const g = forcar === 'tudo' ? null : await idb.ler(chave);
  const ok = g && g.ass === ass && Date.now() - g.quando < 7 * 864e5;
  let linhas;
  if (ok) {
    const novas = await jurBaixar(new Date(new Date(g.em).getTime() - 10 * 60000).toISOString());
    const m = new Map(g.linhas.map((x) => [x.chave, x]));
    novas.forEach((x) => (x.ativo ? m.set(x.chave, x) : m.delete(x.chave)));
    linhas = [...m.values()]; JUR.carga = { tipo: 'parcial', vieram: novas.length };
  } else { linhas = await jurBaixar(null); JUR.carga = { tipo: 'completa', vieram: linhas.length }; }
  await idb.gravar(chave, { ass, em: JUR.info.agora, quando: ok ? g.quando : Date.now(), linhas });
  JUR.linhas = linhas;
  jurPreparar();
  const h = await sb.rpc('jur_historico_ler'); JUR.hist = h.data || [];
}
function respDe(base) { const r = JUR.info.responsaveis?.[base]; return r?.nome || 'Sem responsável'; }
function jurPreparar() {
  const ref = jRef();
  JUR.itens = JUR.linhas.map((l) => {
    const x = { ...l.dados, k: l.tipo, key: l.chave, comp: l.comp };
    x.base = l.base || 'Sem base';
    x.resp = BASES.includes(x.base) ? respDe(x.base) : 'Sem responsável';
    x.prazo = x.k === 'par' ? x.lim : x.fim;
    x.done = x.k === 'par' ? x.concl : x.cump;
    x.criadoD = x.k === 'par' ? x.criado : x.cad;
    x.atraso = x.pend && x.prazo ? diasEntre(ref, x.prazo) : null;
    x.venc = !!(x.pend && x.atraso > 0);
    x.noPrazo = !x.pend && x.done && x.prazo ? x.done <= x.prazo : null;
    x.multa = Number(x.multa || 0); x.vm = Number(x.vm || 0);
    x.diaria = x.k === 'of' && x.venc && x.tm === 'DIARIA' ? x.vm : 0;
    x.c = compDe(x, ref);
    return x;
  });
}
function compDe(x, ref) {
  const e = x.comp; if (!e || !e.compromisso) return { st: x.pend ? 'sem' : null, e };
  if (x.pend) return { st: e.compromisso < ref ? 'vencido' : 'emdia', d: e.compromisso, e };
  return { st: x.done && x.done <= e.compromisso ? 'cumprido' : 'cumpridoAtraso', d: e.compromisso, e };
}
// itens do tipo escolhido (e da base do filtro, se houver)
const jDoTipo = (l, k = JUR.tipo) => l.filter((x) => x.k === k);
// filtro de regional e de bases (várias escolhas; vazio = todas)
JUR.reg = []; JUR.base = [];
function jBasesSel() {
  if (JUR.base.length) return JUR.base;
  if (JUR.reg.length) return [...BASES.filter((b) => JUR.reg.includes(REGIONAL_DA_BASE[b])), ...(JUR.reg.includes('Sem regional') ? ['Sem base'] : [])];
  return null;
}
const jOk = (b) => { const s = jBasesSel(); return !s || s.includes(b); };
const jFiltrado = () => !!jBasesSel();
const juntar = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0]);
function jOnde() {
  if (JUR.base.length) return (JUR.base.length > 1 ? 'Bases ' : 'Base ') + juntar(JUR.base);
  if (JUR.reg.length) return (JUR.reg.length > 1 ? 'Regionais ' : 'Regional ') + juntar(JUR.reg);
  return 'Todas as bases';
}
const jVis = (k = JUR.tipo) => JUR.itens.filter((x) => x.k === k && jOk(x.base));

// métricas de uma lista de itens de UM tipo
function jM(l) {
  const ref = jRef(); const d = (n) => new Date(Date.parse(ref) - n * 864e5).toISOString().slice(0, 10);
  const pend = l.filter((x) => x.pend); const venc = pend.filter((x) => x.venc);
  const conc = l.filter((x) => !x.pend && x.done && x.done >= d(365));
  return {
    pend: pend.length, venc: venc.length, v7: pend.filter((x) => x.atraso != null && x.atraso > -7 && x.atraso <= 0).length,
    velho: Math.max(0, ...pend.map((x) => x.atraso || 0)), conc: conc.length, noPrazo: conc.filter((x) => x.noPrazo).length,
    multa: pend.reduce((s, x) => s + x.multa, 0), comMulta: pend.filter((x) => x.multa > 0).length,
    diaria: pend.reduce((s, x) => s + x.diaria, 0), nDiaria: pend.filter((x) => x.diaria > 0).length,
    semComp: venc.filter((x) => x.c.st === 'sem').length, compVenc: pend.filter((x) => x.c.st === 'vencido').length, compEmDia: pend.filter((x) => x.c.st === 'emdia').length,
    compCumpr: l.filter((x) => !x.pend && x.c.st === 'cumprido').length, compCumprAtr: l.filter((x) => !x.pend && x.c.st === 'cumpridoAtraso').length,
    ent30: l.filter((x) => !x.pend && x.done && x.done > d(30) && x.done <= ref).length, ent28: l.filter((x) => !x.pend && x.done && x.done > d(28) && x.done <= ref).length,
  };
}
function kpiTxt(lbl, icone, valor, pe, cls = '', extra = '') { return `<div class="card kpi entra ${cls}${extra ? ' com-var' : ''}">${extra}<div class="lbl">${ic(icone)} ${lbl}</div><div class="val">${valor}</div><div class="pe">${pe}</div></div>`; }

/* ---------- variação em relação ao fechamento do dia anterior ----------
   Usa o histórico diário que o site já grava a cada carga (o mesmo do gráfico
   de Evolução): pega o último dia ANTES da data de posição atual e soma as
   bases visíveis (ou só a base do filtro). Sem dia anterior, não há seta. */
function jAnterior(k = JUR.tipo) {
  const ref = jRef(); const [kp, kv] = k === 'of' ? ['op', 'ov'] : ['pp', 'pv'];
  const hs = (JUR.hist || []).filter((h) => h.data && String(h.data).slice(0, 10) < ref && jOk(h.base));
  if (!hs.length) return null;
  const dia = hs.reduce((a, h) => (String(h.data).slice(0, 10) > a ? String(h.data).slice(0, 10) : a), '');
  const doDia = hs.filter((h) => String(h.data).slice(0, 10) === dia);
  return { dia, pend: doDia.reduce((s, h) => s + Number(h[kp] || 0), 0), venc: doDia.reduce((s, h) => s + Number(h[kv] || 0), 0) };
}
// texto pronto para colar no grupo
function textoWhats() {
  const t = T(); const m = jM(jVis()); const a = jAnterior();
  const vN = t.vN[0].toUpperCase() + t.vN.slice(1);
  return [`*${t.nome} · ${dataBR(jRef())}*`, jOnde(), '',
    `Pendentes: *${fmtN(m.pend)}*${sinalWhats(a ? m.pend - a.pend : null)}`,
    `${vN}: *${fmtN(m.venc)}*${sinalWhats(a ? m.venc - a.venc : null)}`, '',
    a ? `_Variação em relação ao fechamento de ${dataBR(a.dia)}._` : '_Ainda não há um dia anterior guardado para comparar._'].join('\n');
}
const secao = (icone, txt, extra = '') => `<div class="secao-titulo">${ic(icone)} ${txt}${extra ? ` <span class="small muted" style="text-transform:none;letter-spacing:0;font-weight:400">· ${extra}</span>` : ''}</div>`;

/* ---------- casca: cabeçalho, escolha do tipo e abas ---------- */
function cartoesTipo() {
  const base = JUR.itens.filter((x) => jOk(x.base));
  return `<div class="jtipos">${['par', 'of'].map((k) => {
    const t = TIPOS[k]; const m = jM(jDoTipo(base, k)); const on = k === JUR.tipo;
    return `<button class="jtipo ${on ? 'on' : ''}" data-tipo="${k}" style="--tc:${t.cor};--tf:${t.fundo}">
      <div class="ico">${ic(t.icone)}</div>
      <div class="txt"><div class="nm">${t.nome}${on ? ` <span class="ver">${ic('eye')} analisando</span>` : ''}</div><div class="ds">${t.desc}</div></div>
      <div class="nums"><div><b>${fmtN(m.pend)}</b><span>${m.pend === 1 ? 'pendente' : 'pendentes'}</span></div>
        <div><b class="v">${fmtN(m.venc)}</b><span>${m.venc === 1 ? t.v1 : t.vN}</span></div>
        ${k === 'of' ? `<div><b class="v">${reaisC(m.multa)}</b><span>em multa</span></div>` : `<div><b>${fmtN(m.semComp)}</b><span>sem compromisso</span></div>`}</div></button>`;
  }).join('')}</div>`;
}
// botões Regional e Base do cabeçalho (cada um aceita várias escolhas)
function jFiltroBotoes() {
  const regs = [...new Set(JUR.itens.map((x) => REGIONAL_DA_BASE[x.base] || 'Sem regional'))].sort();
  const bases = [...BASES, 'Sem base'].filter((b) => JUR.itens.some((x) => x.base === b) && (!JUR.reg.length || JUR.reg.includes(REGIONAL_DA_BASE[b] || 'Sem regional')));
  const txt = (l, rot, todos, nome = (v) => v) => (!l.length ? todos : l.length <= 2 ? l.map(nome).join(', ') : `${l.length} ${rot}`);
  const bt = (id, rot, l, todos, nome) => `<div class="campo" style="margin:0;min-width:170px"><label class="small muted">${rot}</label><button type="button" class="input msel ${l.length ? 'ativo' : ''}" data-jm="${id}"><span>${esc(txt(l, id === 'reg' ? 'regionais' : 'bases', todos, nome))}</span>${ic('chevron-down')}</button></div>`;
  JUR._ops = { reg: regs.map((r) => [r, r === 'Sem regional' ? r : 'Regional ' + r]), base: bases.map((b) => [b, b]) };
  return bt('reg', 'Regional', JUR.reg, 'Todas', (r) => (r === 'Sem regional' ? r : 'Regional ' + r)) + bt('base', 'Base', JUR.base, 'Todas');
}
function jAbrirFiltro(btn) {
  const id = btn.dataset.jm; const vals = id === 'reg' ? JUR.reg : JUR.base;
  const html = JUR._ops[id].map(([v, t]) => `<label class="check"><input type="checkbox" value="${esc(v)}" ${vals.includes(v) ? 'checked' : ''}> ${esc(t)}</label>`).join('');
  abrirMselGen(btn, html, vals, (novos) => {
    if (id === 'reg') { JUR.reg = novos; if (novos.length) JUR.base = JUR.base.filter((b) => novos.includes(REGIONAL_DA_BASE[b] || 'Sem regional')); } else JUR.base = novos;
    Object.values(JUR.t).forEach((x) => { x.pag = 0; }); rotear();
  });
}
Rotas.jur = async function jur(alvo, partes) {
  if (!nivelDe('juridico')) { location.hash = '#/'; return; }
  let aba = partes[0] || 'geral';
  if (aba === 'par' || aba === 'of') { JUR.tipo = aba; aba = 'fila'; }
  if (aba === 'pessoa' && !JUR.pessoa) aba = 'bases';
  if (aba !== 'pessoa') JUR.pessoa = null;
  const s = sistemaDe('juridico');
  alvo.innerHTML = `<div class="esqueleto" style="height:90px;margin-bottom:16px"></div><div class="grade g2">${'<div class="esqueleto" style="height:120px"></div>'.repeat(2)}</div>`;
  await jurCarregar(partes[1] === 'recarregar');
  const t = T(); const mv = jM(jVis());
  const analise = !['importar', 'config'].includes(aba);
  const abas = [['geral', 'layout-dashboard', 'Visão geral'], ['bases', 'building-community', 'Bases e responsáveis'], ...(JUR.pessoa ? [['pessoa', 'user', 'Responsável: ' + primeiro(JUR.pessoa)]] : []),
    ['fila', 'list-details', 'Fila de ' + t.varios, mv.venc], ['evolucao', 'chart-line', 'Evolução'],
    ...(jAdmin() ? [['importar', 'cloud-upload', 'Atualizar bases'], ['config', 'adjustments', 'Configurar']] : [])];
  trilha([s?.nome || 'Pareceres e obrigações de fazer', ...(analise ? [t.nome] : []), abas.find((a) => a[0] === aba)?.[2] || '']);
  const cg = JUR.info.cargas || {};
  const quando = [cg.par, cg.of].filter(Boolean).map((c) => c.feita_em).sort().pop();
  alvo.innerHTML = `<div class="cab-modulo entra"><div class="logo" style="--cor:${esc(s?.cor || '#7B57B2')}">${ic(s?.icone || 'gavel')}</div>
      <div><h1>Pareceres e obrigações de fazer</h1><div class="sub">Gerência de Manutenção · posição de ${dataBR(jRef())}${quando ? ' · bases atualizadas em ' + dataHoraBR(quando) : ' · nenhuma base enviada ainda'}</div></div>
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center">
        ${jFiltroBotoes()}
        <button class="btn btn-mini" id="jrec" title="Baixa tudo do banco de novo">${ic('refresh')}</button>
        <span class="tag ${jAdmin() ? 't-gold' : jNivel() === 'editar' ? 't-blue' : 't-ok'}">${NIVEL_NOME[jNivel()]}${JUR.info.bases ? ' · ' + esc(JUR.info.bases.join(', ')) : ''}</span></div></div>
    ${analise && JUR.itens.length ? cartoesTipo() : ''}
    <div class="abas" style="--tc:${analise ? t.cor : 'var(--navy)'}">${abas.map(([k, i, n, b]) => `<button class="aba ${k === aba ? 'on' : ''}" data-a="${k}">${ic(i)} ${esc(n)}${b ? ` <span class="n">${b}</span>` : ''}${k === 'pessoa' ? `<span class="fechar-aba" data-fechar title="Fechar e voltar">${ic('x')}</span>` : ''}</button>`).join('')}</div>
    <div id="j-corpo" style="--tc:${t.cor};--tf:${t.fundo}"></div>`;
  $('.abas', alvo).onclick = (e) => { if (e.target.closest('[data-fechar]')) { fecharPessoa(); return; } const b = e.target.closest('[data-a]'); if (b) location.hash = '#/jur/' + b.dataset.a; };
  $('.jtipos', alvo)?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]'); if (!b || b.dataset.tipo === JUR.tipo) return;
    JUR.tipo = b.dataset.tipo; try { localStorage.setItem('jur:tipo', JUR.tipo); } catch (er) { /* ok */ }
    rotear();
  });
  $$('[data-jm]', alvo).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); jAbrirFiltro(b); }; });
  $('#jrec').onclick = async () => { await jurCarregar('tudo'); toast('Bases recarregadas.'); rotear(); };
  const corpo = $('#j-corpo');
  if (!JUR.itens.length && analise) {
    corpo.innerHTML = `<div class="card">${vazio(jAdmin() ? 'Nenhum item ainda. Suba as duas planilhas do dia em "Atualizar bases".' : 'Nenhum item nas suas bases ainda.', 'inbox')}</div>`; return;
  }
  const telas = { geral: jGeral, bases: jBases, pessoa: jPessoa, fila: jFila, evolucao: jEvolucao, importar: jImportar, config: jConfig };
  await (telas[aba] || jGeral)(corpo);
};

/* ---------- visão geral (do tipo escolhido) ---------- */
function kpisTipo(m) {
  const t = T(); const a = jAnterior();
  const k1 = kpiTxt(`${t.curto} pendentes`, t.icone, fmtN(m.pend), `${fmtN(m.v7)} vencem em até 7 dias`, '', a ? seloVar(m.pend - a.pend, a.dia) : '');
  const k2 = kpiTxt(`${t.curto} ${t.vN}`, 'alert-triangle', fmtN(m.venc), m.pend ? `${pct(m.venc, m.pend)} do pendente · mais antigo há ${fmtN(m.velho)} dias` : '—', m.venc ? 'bad' : 'ok', a ? seloVar(m.venc - a.venc, a.dia) : '');
  if (JUR.tipo === 'par') return k1 + k2
    + kpiTxt('Entregues no prazo', 'circle-check', pct(m.noPrazo, m.conc), `${fmtN(m.noPrazo)} de ${fmtN(m.conc)} pareceres concluídos em 12 meses`, m.conc && m.noPrazo / m.conc >= 0.9 ? 'ok' : 'warn')
    + kpiTxt('Entregas em 30 dias', 'checks', fmtN(m.ent30), 'pareceres concluídos no último mês', m.ent30 ? 'ok' : 'warn');
  return k1 + k2
    + kpiTxt('Multa atualizada', 'coin', reaisC(m.multa), `soma de ${plural(m.comMulta, 'obrigação pendente', 'obrigações pendentes')} com multa`, 'navy')
    + kpiTxt('Multa crescendo por dia', 'clock-dollar', reaisC(m.diaria), `${plural(m.nDiaria, 'obrigação vencida', 'obrigações vencidas')} com multa diária`, m.diaria ? 'bad' : 'ok');
}
function kpisComp(m) {
  const t = T();
  return kpiTxt(`${t.curto} ${t.vN} sem compromisso`, 'calendar-off', fmtN(m.semComp), `de ${plural(m.venc, t.um + ' ' + t.v1, t.varios + ' ' + t.vN)}`, m.semComp ? 'bad' : 'ok')
    + kpiTxt('Compromissos vencidos', 'calendar-x', fmtN(m.compVenc), 'a data prometida passou e segue pendente', m.compVenc ? 'bad' : 'ok')
    + kpiTxt('Compromissos em dia', 'calendar-event', fmtN(m.compEmDia), 'pendentes com data prometida no futuro', 'ok')
    + kpiTxt('Cumpridos no compromisso', 'calendar-check', pct(m.compCumpr, m.compCumpr + m.compCumprAtr), `${fmtN(m.compCumpr)} na data prometida · ${fmtN(m.compCumprAtr)} depois`, m.compCumprAtr ? 'warn' : 'ok');
}
function graficoBases(l) {
  const bs = [...BASES, 'Sem base'].filter((b) => l.some((x) => x.base === b && x.venc));
  const linhas = bs.map((b) => { const v = l.filter((x) => x.base === b && x.venc); const seg = [0, 0, 0, 0]; v.forEach((x) => seg[jFaixa(x.atraso)]++); return { b, seg, tot: v.length }; })
    .sort((a, b) => (a.b === 'Sem base') - (b.b === 'Sem base') || b.tot - a.tot);
  const mx = Math.max(1, ...linhas.map((x) => x.tot));
  return (linhas.map((x) => `<div class="barra-h"><div class="l">${esc(x.b)}<div class="small muted" style="font-weight:400">${esc(BASES.includes(x.b) ? primeiro(respDe(x.b)) : 'sem responsável')}</div></div>
      <div class="trilho" style="height:16px;background:transparent;width:${Math.max(3, (100 * x.tot) / mx)}%">${x.seg.map((v, i) => (v ? `<div style="flex:${v};background:${J_FAIXA_COR[i]}" title="${J_FAIXAS[i]}: ${v}"></div>` : '')).join('')}</div>
      <div class="v">${fmtN(x.tot)}</div></div>`).join('') || vazio('Nada vencido.', 'circle-check'))
    + `<div class="small muted" style="display:flex;gap:12px;flex-wrap:wrap;margin-top:8px">${J_FAIXAS.map((f, i) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${J_FAIXA_COR[i]};margin-right:5px"></span>${f}</span>`).join('')}</div>`;
}
function tabelaMultas(l) {
  const ab = l.filter((x) => x.pend && x.multa > 0).sort((a, b) => b.multa - a.multa);
  const top = ab.slice(0, 10); const tot = ab.reduce((s, x) => s + x.multa, 0); const st = top.reduce((s, x) => s + x.multa, 0);
  if (!top.length) return vazio('Nenhuma obrigação com multa em aberto.', 'circle-check');
  return `<div class="nota-topo">Estas ${top.length} obrigações somam <b>${reaisC(st)}</b>, ou seja, ${pct(st, tot)} de toda a multa em aberto (${reaisC(tot)}).</div>
    <div class="tw" style="border:0;max-height:none"><table class="t-rank"><thead><tr><th>#</th><th>Nº interno</th><th>Base e responsável</th><th>Município</th><th>Assunto</th><th>Advogado</th><th class="num">Vencida há</th><th class="num">Multa por dia</th><th class="num">Multa atualizada</th></tr></thead><tbody>
    ${top.map((x, i) => `<tr class="lin" data-num="${esc(x.num)}"><td class="muted">${i + 1}</td><td><b>${esc(x.num)}</b></td><td><b>${esc(x.base)}</b><div class="small muted">${esc(x.resp)}</div></td>
      <td>${esc(titulo(x.mun))}</td><td>${esc(titulo(x.ass))}</td><td class="small">${esc(titulo(x.adv) || '—')}</td>
      <td class="num">${x.venc ? `<span class="tag t-bad">${fmtN(x.atraso)} dias</span>` : '<span class="tag t-ok">no prazo</span>'}</td>
      <td class="num">${x.tm === 'DIARIA' && x.vm ? reais(x.vm) : '<span class="muted">—</span>'}</td>
      <td class="num"><b style="color:var(--bad)">${reais(x.multa)}</b><div class="mini-barra"><div style="width:${(100 * x.multa) / top[0].multa}%"></div></div></td></tr>`).join('')}</tbody></table></div>`;
}
function tabelaAtrasados(l) {
  const top = l.filter((x) => x.venc).sort((a, b) => b.atraso - a.atraso).slice(0, 10);
  if (!top.length) return vazio('Nenhum parecer vencido.', 'circle-check');
  return `<div class="tw" style="border:0;max-height:none"><table class="t-rank"><thead><tr><th>#</th><th>Nº interno</th><th>Base e responsável</th><th>Município</th><th>Assunto</th><th>Tipo de ação</th><th>Advogado</th><th class="num">Vencido há</th><th>Compromisso</th></tr></thead><tbody>
    ${top.map((x, i) => `<tr class="lin" data-num="${esc(x.num)}"><td class="muted">${i + 1}</td><td><b>${esc(x.num)}</b></td><td><b>${esc(x.base)}</b><div class="small muted">${esc(x.resp)}</div></td>
      <td>${esc(titulo(x.mun))}</td><td>${esc(titulo(x.ass))}</td><td>${esc(titulo(x.tipo || ''))}</td><td class="small">${esc(titulo(x.adv) || '—')}</td>
      <td class="num"><span class="tag t-bad">${fmtN(x.atraso)} dias</span></td><td>${compTag(x)}</td></tr>`).join('')}</tbody></table></div>`;
}
async function jGeral(corpo) {
  const t = T(); const l = jVis(); const m = jM(l);
  corpo.innerHTML = `${secao(t.icone, t.nome, esc(jOnde())).replace(/<\/div>$/, botoesWhats('sec-btn') + '</div>')}<div class="grade g4">${kpisTipo(m)}</div>
    ${secao('calendar-check', 'Compromissos de entrega', 'datas prometidas pelos responsáveis para ' + t.varios + ' pendentes')}<div class="grade g4">${kpisComp(m)}</div>
    <div class="card entra" style="margin-top:14px"><h3>${t.curto} ${t.vN} por base</h3><div class="cap">Quantidade por faixa de atraso. O nome abaixo da base é o responsável.</div>${graficoBases(l)}</div>
    <div class="card entra" id="jtop" style="margin-top:14px">${JUR.tipo === 'of'
      ? '<h3>Maiores multas em aberto</h3><div class="cap">As 10 obrigações pendentes com a maior multa atualizada. Clique na linha para abrir na fila.</div>' + tabelaMultas(l)
      : '<h3>Pareceres mais atrasados</h3><div class="cap">Os 10 pareceres pendentes há mais tempo depois da data limite. Clique na linha para abrir na fila.</div>' + tabelaAtrasados(l)}</div>`;
  $('#jtop').onclick = (e) => { const it = e.target.closest('[data-num]'); if (!it) return; JUR.busca = { [JUR.tipo]: it.dataset.num }; location.hash = '#/jur/fila'; };
  ligarWhats(corpo, textoWhats, () => jGeral(corpo));
}

/* ---------- bases e responsáveis (do tipo escolhido) ---------- */
function resumoBasesJ() {
  return [...BASES, 'Sem base'].map((b) => { const l = jDoTipo(JUR.itens).filter((x) => x.base === b); return { b, resp: BASES.includes(b) ? respDe(b) : 'Sem responsável', apoio: JUR.info.responsaveis?.[b]?.apoio || '', m: jM(l) }; })
    .filter((x) => x.m.pend || x.b !== 'Sem base').sort((a, b) => (a.b === 'Sem base') - (b.b === 'Sem base') || b.m.venc - a.m.venc || b.m.multa - a.m.multa);
}
// a aba do responsável é temporária: some ao voltar ou ao trocar de aba
function abrirPessoa(nome) { JUR.voltar = (location.hash.split('/')[2] || 'bases').replace('pessoa', 'bases'); JUR.pessoa = nome; JUR.t.pessoa.pag = 0; JUR.t.pessoa.abertos.clear(); location.hash = '#/jur/pessoa'; }
function fecharPessoa() { JUR.pessoa = null; location.hash = '#/jur/' + (JUR.voltar || 'bases'); }
async function jBases(corpo) {
  const t = T(); const of = JUR.tipo === 'of'; const rb = resumoBasesJ();
  const g = {}; jDoTipo(JUR.itens).forEach((x) => (g[x.resp] ||= []).push(x));
  const rs = Object.entries(g).map(([nome, l]) => ({ nome, bases: [...new Set(l.map((x) => x.base))], m: jM(l) })).filter((x) => x.m.pend);
  const sk = JUR.respOrd; const val = (x, k) => (k === 'nome' ? x.nome : k === 'bases' ? x.bases.join(', ') : k === 'pc' ? (x.m.pend ? x.m.venc / x.m.pend : 0) : x.m[k]);
  rs.sort((a, b) => { const x = val(a, sk.k); const y = val(b, sk.k); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR')) * sk.dir || b.m.multa - a.m.multa; });
  const ga = {}; jVis().filter((x) => x.pend).forEach((x) => (ga[x.adv || '(sem advogado)'] ||= []).push(x));
  const advs = Object.entries(ga).map(([nome, l]) => ({ nome, pend: l.length, venc: l.filter((x) => x.venc).length, multa: l.reduce((s, x) => s + x.multa, 0), bases: [...new Set(l.map((x) => x.base))].join(', ') }))
    .sort((a, b) => b.venc - a.venc || b.pend - a.pend);
  const cols = [['nome', 'Responsável'], ['bases', 'Base'], ['pend', 'Pendentes', 1], ['venc', t.vN[0].toUpperCase() + t.vN.slice(1), 1], ['pc', '% ' + t.v1, 1],
    ...(of ? [['multa', 'Multa atualizada', 1], ['diaria', 'Multa por dia', 1]] : []), ['semComp', 'Sem compromisso', 1], ['compVenc', 'Comp. vencidos', 1], ['ent30', 'Entregas 30d', 1], ['velho', 'Maior atraso (dias)', 1]];
  const cel = (k, x) => { const v = val(x, k); if (k === 'nome') return `<b>${esc(v)}</b>`; if (k === 'bases') return esc(v); if (k === 'multa' || k === 'diaria') return v ? reais(v) : '—'; if (k === 'pc') return pct(x.m.venc, x.m.pend);
    if (['venc', 'semComp', 'compVenc'].includes(k)) return v ? `<span class="tag ${k === 'compVenc' ? 't-warn' : 't-bad'}">${fmtN(v)}</span>` : '<span class="muted">0</span>'; return fmtN(v); };
  corpo.innerHTML = `${secao('trophy', `Ranking das bases · ${t.nome}`, 'ordem: mais ' + t.vN + ' primeiro. Clique no card para ver a fila do responsável')}
    <div class="bases-cards">${rb.map((x, i) => { const m = x.m; const ok = m.pend - m.venc; return `<div class="bcard entra" style="--i:${i}" data-resp="${esc(x.resp)}">
      <div class="top"><div class="rk">${i + 1}º</div><div style="min-width:0"><div class="nm">${esc(x.b)}</div><div class="rs">${esc(x.resp)}${x.apoio ? ' · apoio: ' + esc(x.apoio) : ''}</div></div></div>
      <div class="corpo"><div class="nums"><div><span>${t.curto} ${t.vN}</span><b style="color:${m.venc ? 'var(--bad)' : 'var(--ink)'}">${fmtN(m.venc)}</b></div>
        <div><span>${t.curto} pendentes</span><b>${fmtN(m.pend)}</b></div>
        ${of ? `<div class="mt" title="${reais(m.multa)}"><span>Multa atualizada</span><b class="m" style="color:${m.multa ? 'var(--bad)' : 'var(--ink)'}">${reaisC(m.multa)}</b></div>` : ''}</div>
        <div class="pilha" title="${m.venc} ${t.vN} · ${ok} no prazo">${m.venc ? `<div style="flex:${m.venc};background:var(--bad)"></div>` : ''}${ok ? `<div style="flex:${ok};background:var(--ok)"></div>` : ''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${m.semComp ? `<span class="tag t-bad">${fmtN(m.semComp)} sem compromisso</span>` : ''}${m.compVenc ? `<span class="tag t-warn">${plural(m.compVenc, 'compromisso vencido', 'compromissos vencidos')}</span>` : ''}
          <span class="tag t-blue">${plural(m.ent30, 'entrega', 'entregas')} em 30 dias</span>${m.velho ? `<span class="tag t-gray">mais antigo: ${fmtN(m.velho)} dias</span>` : ''}</div></div></div>`; }).join('')}</div>
    ${secao('users', `Ranking por responsável · ${t.nome}`, 'clique no título da coluna para ordenar')}
    <div class="card" style="padding:0"><div class="tw" style="border:0"><table id="jresp"><thead><tr>${cols.map(([k, n, nu]) => `<th class="ord ${nu ? 'num' : ''}" data-k="${k}">${n}${sk.k === k ? `<span class="ar">${sk.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${rs.map((x, i) => `<tr class="lin" data-resp="${esc(x.nome)}">${cols.map(([k, , nu]) => `<td class="${nu ? 'num' : ''}">${k === 'nome' ? `<span class="muted" style="margin-right:6px">${i + 1}º</span>` : ''}${cel(k, x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    ${secao('scale', `Advogados internos · ${t.nome}`, 'a quem pedir ajuda em cada processo')}
    <div class="card" style="padding:0"><div class="tw" style="border:0;max-height:420px"><table><thead><tr><th>Advogado</th><th class="num">Pendentes</th><th class="num">${t.vN[0].toUpperCase() + t.vN.slice(1)}</th>${of ? '<th class="num">Multa atualizada</th>' : ''}<th>Bases</th></tr></thead>
      <tbody>${advs.map((a) => `<tr class="lin" data-adv="${esc(a.nome)}"><td><b>${esc(titulo(a.nome))}</b></td><td class="num">${a.pend}</td><td class="num">${a.venc ? `<span class="tag t-bad">${a.venc}</span>` : 0}</td>${of ? `<td class="num">${a.multa ? reais(a.multa) : '—'}</td>` : ''}<td class="wrap">${esc(a.bases)}</td></tr>`).join('')}</tbody></table></div></div>`;
  $('.bases-cards', corpo).onclick = (e) => { const c = e.target.closest('[data-resp]'); if (c) abrirPessoa(c.dataset.resp); };
  $('#jresp thead').onclick = (e) => { const th = e.target.closest('[data-k]'); if (!th) return; if (sk.k === th.dataset.k) sk.dir *= -1; else { sk.k = th.dataset.k; sk.dir = ['nome', 'bases'].includes(sk.k) ? 1 : -1; } jBases(corpo); };
  $('#jresp tbody').onclick = (e) => { const tr = e.target.closest('[data-resp]'); if (tr) abrirPessoa(tr.dataset.resp); };
  corpo.querySelector('[data-adv]')?.closest('tbody').addEventListener('click', (e) => { const tr = e.target.closest('[data-adv]'); if (tr) { JUR.busca = { [JUR.tipo]: tr.dataset.adv }; location.hash = '#/jur/fila'; } });
}

/* ---------- visão da pessoa ---------- */
function contatoDe(nome) {
  const bs = BASES.filter((b) => respDe(b) === nome); const rs = bs.map((b) => JUR.info.responsaveis?.[b] || {});
  return { bases: bs, whats: rs.find((r) => r.whats)?.whats || '', email: rs.find((r) => r.email)?.email || '', apoio: [...new Set(rs.map((r) => r.apoio).filter(Boolean))].join(', ') };
}
const jPrioridade = (l) => l.slice().sort((a, b) => (b.c.st === 'vencido') - (a.c.st === 'vencido') || b.venc - a.venc || b.multa - a.multa || (b.atraso ?? -9999) - (a.atraso ?? -9999));
function linhaItem(x, i) {
  const sit = x.venc ? `vencid${x.k === 'of' ? 'a' : 'o'} há ${fmtN(x.atraso)} dias` : x.atraso != null ? (x.atraso === 0 ? 'vence hoje' : `vence em ${-x.atraso} dias`) : 'sem prazo';
  let s = `${i}. ${x.num} · ${titulo(x.mun)} · ${titulo(x.ass)} · ${sit}`;
  if (x.k === 'of' && x.multa) s += ` · multa ${reais(x.multa)}`;
  if (x.c.st === 'vencido') s += ` · compromisso era ${dataBR(x.c.d)}`; else if (x.c.st === 'emdia') s += ` · compromisso ${dataBR(x.c.d)}`;
  if (x.adv) s += ` · adv. ${titulo(x.adv)}`;
  return s;
}
// a mensagem traz os dois tipos, cada um no seu bloco
function mensagemJ(nome, l, ct, wa, incluir) {
  const b = (s) => (wa ? `*${s}*` : s); const max = 8;
  const L = [b(`Pendências do jurídico · ${ct.bases.length ? 'Base ' + ct.bases.join(', ') : nome}`), `Olá, ${primeiro(nome)}! Posição de ${dataBR(jRef())}.`];
  for (const k of ['par', 'of']) {
    if (!incluir[k]) continue;
    const t = TIPOS[k]; const lt = jDoTipo(l, k); const m = jM(lt);
    L.push('', b(`${wa ? (k === 'par' ? '📄 ' : '🏗️ ') : ''}${t.nome.toUpperCase()}`));
    if (!m.pend) { L.push(`Nenhum${k === 'of' ? 'a' : ''} ${t.um} ${t.p1}. 👏`); continue; }
    let r = `${plural(m.pend, t.p1, t.p1 + 's')} · ${b(plural(m.venc, t.v1, t.vN))}`;
    if (k === 'of' && m.multa) r += ` · multa ${reais(m.multa)}${m.diaria ? ` (cresce ${reais(m.diaria)} por dia)` : ''}`;
    L.push(r);
    if (m.semComp) L.push(`Sem data de compromisso: ${m.semComp}`);
    if (m.compVenc) L.push(`Compromissos vencidos: ${m.compVenc}`);
    const pr = jPrioridade(lt.filter((x) => x.pend && (x.venc || x.c.st === 'vencido' || (x.atraso != null && x.atraso > -7))));
    pr.slice(0, max).forEach((x, i) => L.push(linhaItem(x, i + 1)));
    if (pr.length > max) L.push(`(+ ${plural(pr.length - max, 'item', 'itens')} no painel)`);
  }
  L.push('', 'Preciso de uma data de compromisso para cada item vencido. Dúvida no processo: o advogado está indicado em cada item.');
  L.push(`Painel: ${location.origin + location.pathname}#/jur`);
  return L.join('\n');
}
function excelPessoas(nomes) {
  const wb = XLSX.utils.book_new(); const usados = new Set();
  nomes.forEach((nome) => {
    const l = jPrioridade(JUR.itens.filter((x) => x.resp === nome && x.pend)).sort((a, b) => (a.k === 'par' ? 0 : 1) - (b.k === 'par' ? 0 : 1));
    const rows = l.map((x) => ({ 'Tipo': x.k === 'par' ? 'Parecer comercial' : 'Obrigação de fazer', 'Situação': x.venc ? 'Vencido' : 'No prazo', 'Dias de atraso': x.venc ? x.atraso : null,
      'Base': x.base, 'Nº interno': x.num, 'Processo': x.proc, 'Município': x.mun, 'Assunto': x.ass, 'Tipo / decisão': x.k === 'par' ? x.tipo : x.dec, 'Data limite': x.prazo,
      'Multa atualizada': x.k === 'of' ? x.multa : null, 'Tipo da multa': x.k === 'of' ? x.tm : null, 'Notas de serviço': x.notas || null, 'Advogado interno': x.adv,
      'Compromisso': x.c.d || null, 'Observação': x.c.e?.obs || null, 'O que fazer (descrição)': x.desc, 'Link': x.link || null }));
    let aba = nome.replace(/[[\]:*?/\\]/g, '').slice(0, 28) || 'Sem nome'; while (usados.has(aba)) aba = aba.slice(0, 26) + '_'; usados.add(aba);
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Sem itens pendentes': '' }]);
    ws['!cols'] = Object.keys(rows[0] || { a: 1 }).map((k) => ({ wch: k === 'O que fazer (descrição)' ? 60 : Math.max(12, Math.min(30, k.length + 4)) }));
    XLSX.utils.book_append_sheet(wb, ws, aba);
  });
  XLSX.writeFile(wb, `Juridico ${nomes.length === 1 ? norm(nomes[0]).toLowerCase() : 'por responsavel'} ${jRef().replace(/-/g, '')}.xlsx`);
}
const JUR_INCLUIR = { par: true, of: true };
async function jPessoa(corpo) {
  const t = T(); const of = JUR.tipo === 'of';
  const nome = JUR.pessoa; const todos = JUR.itens.filter((x) => x.resp === nome); const l = jDoTipo(todos); const m = jM(l); const ct = contatoDe(nome);
  corpo.innerHTML = `<div class="card entra"><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div class="avatar" style="width:54px;height:54px;font-size:19px">${esc(iniciais(nome))}</div>
      <div><h2 style="margin:0;color:var(--navy)">${esc(nome)}</h2><div class="small muted">${ct.bases.length ? 'Responsável pela base ' + esc(ct.bases.join(', ')) : 'Itens sem base definida'}${ct.apoio ? ' · apoio: ' + esc(ct.apoio) : ''}${ct.whats ? ' · WhatsApp ' + esc(ct.whats) : ''}${ct.email ? ' · ' + esc(ct.email) : ''}</div></div>
      <button class="btn" id="jvoltar" style="margin-left:auto">${ic('arrow-left')} Voltar para ${esc({ bases: 'Bases e responsáveis', geral: 'Visão geral', fila: 'a fila', evolucao: 'Evolução' }[JUR.voltar] || 'Bases e responsáveis')}</button></div></div>
    ${secao(t.icone, `${t.nome} de ${primeiro(nome)}`)}
    <div class="grade g4">${kpiTxt(`${t.curto} ${t.vN}`, 'alert-triangle', fmtN(m.venc), `de ${plural(m.pend, t.p1, t.p1 + 's')} · mais antigo há ${fmtN(m.velho)} dias`, m.venc ? 'bad' : 'ok')}
      ${of ? kpiTxt('Multa atualizada', 'coin', reaisC(m.multa), m.diaria ? `crescendo ${reaisC(m.diaria)} por dia` : 'sem multa diária correndo', 'navy') : kpiTxt('Entregues no prazo', 'circle-check', pct(m.noPrazo, m.conc), `${fmtN(m.noPrazo)} de ${fmtN(m.conc)} em 12 meses`, m.conc && m.noPrazo / m.conc >= 0.9 ? 'ok' : 'warn')}
      ${kpiTxt(`${t.curto} ${t.vN} sem compromisso`, 'calendar-off', fmtN(m.semComp), plural(m.compVenc, 'compromisso vencido', 'compromissos vencidos'), m.semComp ? 'warn' : 'ok')}
      ${kpiTxt('Entregas em 30 dias', 'checks', fmtN(m.ent30), `${t.varios} ${of ? 'cumpridas' : 'concluídos'} no último mês`, m.ent30 ? 'ok' : 'warn')}</div>
    <div class="grade g2" style="margin-top:14px"><div class="card entra"><h3>Mensagem de cobrança</h3><div class="cap">Pareceres e obrigações vêm em blocos separados. Dá para editar antes de copiar.</div>
        <div class="ferr" style="margin-bottom:8px"><label class="check"><input type="checkbox" data-inc="par" ${JUR_INCLUIR.par ? 'checked' : ''}> Pareceres</label><label class="check"><input type="checkbox" data-inc="of" ${JUR_INCLUIR.of ? 'checked' : ''}> Obrigações de fazer</label></div>
        <textarea class="msg" id="jmsg"></textarea><div class="ferr" style="margin:10px 0 0">
        <button class="btn btn-verde" id="jcopy">${ic('brand-whatsapp')} Copiar para o WhatsApp</button><a class="btn btn-verde hidden" id="jwa" target="_blank" rel="noopener">${ic('external-link')} Abrir conversa</a>
        <button class="btn" id="jmail">${ic('mail')} E-mail</button><button class="btn" id="jxls">${ic('file-spreadsheet')} Excel</button></div></div>
      <div class="card entra"><h3>Advogados nas ${t.varios} desta pessoa</h3><div class="cap">Pendentes por advogado interno (vermelho = vencido)</div><div id="jadv"></div>
        <h3 style="margin-top:16px">Compromissos</h3><div class="cap">Datas prometidas nas ${t.varios}</div><div id="jcomp"></div></div></div>
    ${secao('list-details', `Fila de ${t.varios} de ${primeiro(nome)}`, 'ordem: compromisso vencido, maior multa, maior atraso')}<div id="jfila"></div>`;
  $('#jvoltar').onclick = fecharPessoa;
  const msg = () => { $('#jmsg').value = mensagemJ(nome, todos, ct, true, JUR_INCLUIR); };
  msg();
  $$('[data-inc]', corpo).forEach((c) => { c.onchange = () => { JUR_INCLUIR[c.dataset.inc] = c.checked; msg(); }; });
  const dig = ct.whats.replace(/\D/g, ''); const fone = dig.length >= 10 && dig.length <= 11 ? '55' + dig : dig.length >= 12 ? dig : '';
  $('#jwa').classList.toggle('hidden', !fone);
  $('#jwa').onclick = () => { $('#jwa').href = `https://wa.me/${fone}?text=${encodeURIComponent($('#jmsg').value)}`; };
  $('#jcopy').onclick = async () => toast(await copiar($('#jmsg').value) ? 'Mensagem copiada. É só colar no WhatsApp.' : 'Não consegui copiar.');
  $('#jmail').onclick = () => { let body = mensagemJ(nome, todos, ct, false, JUR_INCLUIR); if (body.length > 1800) body = body.slice(0, 1750) + '\n(...lista completa no painel)'; location.href = `mailto:${encodeURIComponent(ct.email)}?subject=${encodeURIComponent('Pendências do jurídico · ' + (ct.bases.join(', ') || nome) + ' · ' + dataBR(jRef()))}&body=${encodeURIComponent(body)}`; };
  $('#jxls').onclick = () => excelPessoas([nome]);
  const ga = {}; l.filter((x) => x.pend).forEach((x) => { const a = x.adv || '(sem advogado)'; (ga[a] ||= { n: 0, v: 0 }).n++; if (x.venc) ga[a].v++; });
  const ak = Object.keys(ga).sort((a, b) => ga[b].n - ga[a].n); const mx = Math.max(1, ...ak.map((a) => ga[a].n));
  $('#jadv').innerHTML = ak.slice(0, 8).map((a) => `<div class="barra-h"><div class="l" title="${esc(a)}">${esc(titulo(a))}</div><div class="trilho" style="width:${(100 * ga[a].n) / mx}%;background:transparent">${ga[a].v ? `<div style="flex:${ga[a].v};background:var(--bad)" title="${ga[a].v} vencidos"></div>` : ''}${ga[a].n - ga[a].v ? `<div style="flex:${ga[a].n - ga[a].v};background:var(--ok)"></div>` : ''}</div><div class="v">${ga[a].n}</div></div>`).join('') || vazio('Sem pendências');
  const cs = [['Vencidos sem compromisso', m.semComp, 'var(--bad)'], ['Compromisso vencido', m.compVenc, 'var(--gold)'], ['Compromisso em dia', m.compEmDia, 'var(--blue)'], ['Entregue no compromisso', m.compCumpr, 'var(--ok)'], ['Entregue depois', m.compCumprAtr, '#8A5A10']];
  const cm = Math.max(1, ...cs.map((c) => c[1]));
  $('#jcomp').innerHTML = cs.map(([tx, v, c]) => `<div class="barra-h" style="grid-template-columns:190px 1fr 44px"><div class="l" style="font-weight:500">${tx}</div><div class="trilho"><div style="width:${(100 * v) / cm}%;background:${c}"></div></div><div class="v">${v}</div></div>`).join('');
  jTabela($('#jfila'), 'pessoa', of ? ['sit', 'num', 'mun', 'ass', 'dec', 'prazo', 'vm', 'multa', 'adv', 'comp', 'link'] : ['sit', 'num', 'mun', 'ass', 'acao', 'prazo', 'adv', 'comp'], jPrioridade(l.filter((x) => x.pend)));
}

/* ---------- filas ---------- */
function sitTag(x) {
  const a = x.k === 'of' ? 'a' : 'o';
  if (!x.pend) return x.noPrazo === false ? `<span class="tag t-warn">${x.k === 'of' ? 'Cumprida' : 'Concluído'} fora do prazo</span>` : `<span class="tag t-ok">${x.k === 'of' ? 'Cumprida' : 'Concluído'}</span>`;
  if (x.atraso == null) return '<span class="tag t-gray">Sem data limite</span>';
  if (x.atraso > 0) return `<span class="tag t-bad">Vencid${a} há ${fmtN(x.atraso)}d</span>`;
  if (x.atraso > -7) return `<span class="tag t-warn">${x.atraso === 0 ? 'Vence hoje' : 'Vence em ' + -x.atraso + 'd'}</span>`;
  return `<span class="tag t-ok">No prazo · ${-x.atraso}d</span>`;
}
function compTag(x) {
  const c = x.c; if (!c.st) return '<span class="muted">—</span>';
  const r = c.e?.n_reprog ? ` <span title="reprogramado ${c.e.n_reprog}x">↻${c.e.n_reprog}</span>` : '';
  if (c.st === 'sem') return `<span class="tag ${x.venc ? 't-bad' : 't-gray'}">Sem compromisso</span>`;
  if (c.st === 'vencido') return `<span class="tag t-warn" title="${esc(c.e.obs || '')}">Venceu ${dataBR(c.d)}${r}</span>`;
  if (c.st === 'emdia') return `<span class="tag t-blue" title="${esc(c.e.obs || '')}">${dataBR(c.d)}${r}</span>`;
  if (c.st === 'cumprido') return `<span class="tag t-ok">Cumpriu (${dataBR(c.d)})</span>`;
  return `<span class="tag t-warn">Atrasou (prometido ${dataBR(c.d)})</span>`;
}
const JCOL = {
  sit: { l: 'Situação', f: sitTag, s: (x) => (x.pend ? x.atraso ?? -9999 : -99999) },
  base: { l: 'Base', f: (x) => `<b>${esc(x.base)}</b><div class="small muted">${esc(x.resp)}</div>`, s: (x) => x.base },
  num: { l: 'Nº interno', f: (x) => esc(x.num) }, proc: { l: 'Processo', f: (x) => esc(x.proc) },
  mun: { l: 'Município', f: (x) => esc(titulo(x.mun)) },
  ass: { l: 'Assunto', f: (x) => esc(titulo(x.ass)), w: 1 }, acao: { l: 'Tipo de ação', f: (x) => esc(titulo(x.tipo || '')) }, dec: { l: 'Decisão', f: (x) => esc(titulo(x.dec || '')) },
  prazo: { l: 'Data limite', f: (x) => dataBR(x.prazo), s: (x) => x.prazo || '' },
  multa: { l: 'Multa atualizada', f: (x) => (x.multa ? `<b style="color:${x.multa >= 10000 ? 'var(--bad)' : 'var(--ink)'}">${reais(x.multa)}</b>` : '—'), n: 1, s: (x) => x.multa },
  vm: { l: 'Valor da multa', f: (x) => (x.vm ? reais(x.vm) + (x.tm === 'DIARIA' ? '/dia' : '') : '—'), n: 1, s: (x) => x.vm },
  adv: { l: 'Advogado', f: (x) => esc(titulo(x.adv) || '—'), s: (x) => x.adv || '' },
  comp: { l: 'Compromisso', f: compTag, s: (x) => x.c.d || (x.c.st === 'sem' && x.venc ? '0' : '1') },
  link: { l: '', f: (x) => (x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Abrir ${ic('external-link')}</a>` : ''), sem: 1 },
};
const JCOLS = { par: ['sit', 'base', 'num', 'proc', 'mun', 'ass', 'acao', 'prazo', 'adv', 'comp'], of: ['sit', 'base', 'num', 'proc', 'mun', 'ass', 'dec', 'prazo', 'vm', 'multa', 'adv', 'comp', 'link'] };

// estado = chave em JUR.t (par, of ou pessoa); colunas = lista de JCOL
function jTabela(alvo, estado, colunas, lista) {
  const E = JUR.t[estado]; const cols = colunas.map((k) => ({ k, ...JCOL[k] })); const P = 50; const ordena = estado !== 'pessoa';
  if (ordena) {
    const c = cols.find((x) => x.k === E.ord) || cols[0]; const sv = c.s || ((x) => x[c.k]);
    lista.sort((a, b) => { const x = sv(a) ?? ''; const y = sv(b) ?? ''; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true })) * E.dir || (b.atraso ?? -9999) - (a.atraso ?? -9999); });
  }
  const pags = Math.max(1, Math.ceil(lista.length / P)); if (E.pag >= pags) E.pag = pags - 1;
  const pg = lista.slice(E.pag * P, (E.pag + 1) * P);
  alvo.innerHTML = `<div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr>${cols.map((c) => `<th class="${c.sem || !ordena ? '' : 'ord'} ${c.n ? 'num' : ''}" data-k="${c.k}">${c.l}${E.ord === c.k && ordena ? `<span class="ar">${E.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('')}</tr></thead>
    <tbody>${pg.map((x) => `<tr class="lin" data-key="${esc(x.key)}">${cols.map((c) => `<td class="${c.n ? 'num' : ''} ${c.w ? 'wrap' : ''}">${c.f(x)}</td>`).join('')}</tr>${E.abertos.has(x.key) ? `<tr class="det"><td colspan="${cols.length}">${jDetalhe(x)}</td></tr>` : ''}`).join('') || `<tr><td colspan="${cols.length}">${vazio('Nada por aqui com esses filtros.', 'circle-check')}</td></tr>`}</tbody></table></div></div>
    <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${E.pag ? '' : 'disabled'}>‹</button> Página ${E.pag + 1} de ${pags} · ${fmtN(lista.length)} itens <button class="btn btn-mini" data-p="1" ${E.pag < pags - 1 ? '' : 'disabled'}>›</button>` : `${fmtN(lista.length)} ${lista.length === 1 ? 'item' : 'itens'}`}</div>`;
  const redesenhar = () => jTabela(alvo, estado, colunas, lista);
  $('thead', alvo).onclick = (e) => { if (!ordena) return; const th = e.target.closest('[data-k]'); if (!th || JCOL[th.dataset.k].sem) return; if (E.ord === th.dataset.k) E.dir *= -1; else { E.ord = th.dataset.k; E.dir = ['sit', 'multa', 'vm'].includes(E.ord) ? -1 : 1; } E.pag = 0; redesenhar(); };
  $('tbody', alvo).onclick = (e) => { if (e.target.closest('.comp-box')) return; const tr = e.target.closest('tr.lin'); if (!tr) return; const k = tr.dataset.key; E.abertos.has(k) ? E.abertos.delete(k) : E.abertos.add(k); redesenhar(); };
  $('.pager', alvo).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { E.pag += Number(b.dataset.p); redesenhar(); } };
  $$('form[data-key]', alvo).forEach((f) => { f.onsubmit = (e) => jSalvarComp(e, redesenhar); });
  $$('[data-limpar]', alvo).forEach((b) => { b.onclick = () => { const f = b.closest('form'); f.d.value = ''; f.o.value = ''; f.requestSubmit(); }; });
}
function jDetalhe(x) {
  const F = (l, v) => (v ? `<div class="f"><b>${l}:</b> ${esc(v)}</div>` : '');
  const info = F('Parte contrária', x.parte) + (x.proc ? F('Processo', x.proc) : '') + (x.k === 'par'
    ? F('Descrição', x.desc) + F('Abertura do assunto', x.abert) + F('Detalhamento', x.det) + F('Observação', x.obs) + F('Conta contrato', x.uc) + F('Órgão', x.orgao) + F('Categoria', x.cat) + F('Impacto', x.imp) + F('Escritório', x.esc) + F('Criado em', dataBR(x.criadoD)) + (x.done ? F('Concluído em', dataBR(x.done)) : '') + F('ID da tarefa', x.id)
    : F('O que precisa ser feito', x.desc) + F('Conta contrato', x.uc) + F('Notas de serviço', x.notas) + F('Tipo da multa', titulo(x.tm || '')) + (x.vmax ? F('Teto da multa', reais(x.vmax)) : '') + F('Nível de criticidade', x.crit == null ? '' : String(x.crit)) + F('Data inicial', x.ini ? dataBR(x.ini) : '') + F('Cadastro da OF', dataBR(x.criadoD)) + (x.done ? F('Cumprida em', dataBR(x.done)) : '') + F('Órgão', x.orgao) + F('Categoria', x.cat) + F('Escritório', x.esc) + F('ID da obrigação', x.id));
  const e = x.c.e || {};
  const hist = (e.hist || []).slice().reverse().map((h) => `<div>${dataHoraBR(h.em)} · ${esc(h.por || '')} · ${h.compromisso ? 'compromisso ' + dataBR(h.compromisso) : 'sem data'}${h.obs ? ' · ' + esc(h.obs) : ''}</div>`).join('');
  const comp = jPodeBase(x.base)
    ? `<div class="comp-box"><h4>Compromisso de entrega · ${esc(x.resp)}</h4><form data-key="${esc(x.key)}">
        <div class="ferr" style="margin-bottom:8px"><label class="small">Data prometida <input type="date" class="input" name="d" value="${esc(e.compromisso || '')}" style="width:auto"></label>${compTag(x)}</div>
        <textarea class="input" name="o" placeholder="Observação (equipe programada, material, evidência enviada ao jurídico…)">${esc(e.obs || '')}</textarea>
        <div class="ferr" style="margin:8px 0 0"><button class="btn btn-primario btn-mini" type="submit">${ic('device-floppy')} Salvar</button>${e.compromisso || e.obs ? `<button class="btn btn-mini" type="button" data-limpar>Limpar</button>` : ''}<span class="small muted">${e.em ? 'Última alteração ' + dataHoraBR(e.em) : ''}</span></div></form>
        ${hist ? `<div class="hist"><b>Histórico</b>${hist}</div>` : ''}</div>`
    : `<div class="comp-box"><h4>Compromisso de entrega · ${esc(x.resp)}</h4><div>${compTag(x)}</div>${e.obs ? `<div style="white-space:pre-wrap;margin-top:6px">${esc(e.obs)}</div>` : ''}${hist ? `<div class="hist"><b>Histórico</b>${hist}</div>` : ''}</div>`;
  return `<div class="det-grade"><div>${info}<div class="f"><b>Advogado interno:</b> ${esc(x.adv || '—')} <span class="muted">(para dúvidas sobre o processo)</span></div></div><div>${comp}</div></div>`;
}
async function jSalvarComp(e, depois) {
  e.preventDefault(); const f = e.target; const btn = $('button[type=submit]', f); btn.disabled = true;
  const { data, error } = await sb.rpc('jur_salvar_compromisso', { p_chave: f.dataset.key, p_compromisso: f.d.value || null, p_obs: f.o.value });
  if (error) { btn.disabled = false; return toast(erroMsg(error), 'erro'); }
  const l = JUR.linhas.find((x) => x.chave === f.dataset.key); if (l) l.comp = data;
  jurPreparar(); toast('Compromisso salvo.');
  const novo = JUR.itens.find((x) => x.key === f.dataset.key); const ant = depois;
  if (novo) rotear(); else ant();
}


const filtroFila = { par: { sit: 'pend', comp: '', q: '' }, of: { sit: 'pend', comp: '', q: '' } };
async function jFila(corpo) {
  const tipo = JUR.tipo; const t = T(); const ff = filtroFila[tipo];
  if (JUR.busca?.[tipo]) { ff.q = JUR.busca[tipo]; ff.sit = 'pend'; JUR.t[tipo].pag = 0; JUR.busca = null; }
  const sits = tipo === 'par' ? [['pend', 'Pendentes'], ['venc', 'Só vencidos'], ['7d', 'Vencem em 7 dias'], ['conc', 'Concluídos (13 meses)'], ['all', 'Todos']]
    : [['pend', 'Pendentes'], ['venc', 'Só vencidas'], ['multa', 'Vencidas com multa'], ['7d', 'Vencem em 7 dias'], ['conc', 'Cumpridas (13 meses)'], ['all', 'Todas']];
  corpo.innerHTML = `${secao(t.icone, `Fila de ${t.varios}`, 'clique na linha para ver o detalhe e registrar o compromisso')}
    <div class="filtros">
      <div class="campo"><label>Situação</label><select class="input ${ff.sit !== 'pend' ? 'ativo' : ''}" id="fsit">${sits.map(([v, n]) => `<option value="${v}" ${ff.sit === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="campo"><label>Compromisso</label><select class="input ${ff.comp ? 'ativo' : ''}" id="fcomp"><option value="">Todos</option><option value="sem" ${ff.comp === 'sem' ? 'selected' : ''}>Sem compromisso</option><option value="vencido" ${ff.comp === 'vencido' ? 'selected' : ''}>Compromisso vencido</option><option value="emdia" ${ff.comp === 'emdia' ? 'selected' : ''}>Compromisso em dia</option></select></div>
      <div class="campo" style="flex:3"><label>Buscar</label><input class="input ${ff.q ? 'ativo' : ''}" id="fq" value="${esc(ff.q)}" placeholder="Nº interno, processo, assunto, município, nota de serviço, advogado…"></div>
      <button class="btn limpar" id="fexp" title="Exportar a lista para Excel">${ic('file-spreadsheet')}</button></div>
    <div id="jfila"></div>`;
  const lista = () => {
    const q = norm(ff.q);
    return jVis().filter((x) => (ff.sit === 'all' || (ff.sit === 'pend' && x.pend) || (ff.sit === 'venc' && x.venc) || (ff.sit === 'multa' && x.venc && x.multa > 0)
      || (ff.sit === '7d' && x.pend && x.atraso != null && x.atraso > -7 && x.atraso <= 0) || (ff.sit === 'conc' && !x.pend))
      && (!ff.comp || x.c.st === ff.comp) && (!q || norm([x.num, x.proc, x.ass, x.mun, x.notas, x.desc, x.parte, x.id, x.adv, x.base, x.resp].join(' ')).includes(q)));
  };
  const desenhar = () => jTabela($('#jfila'), tipo, JCOLS[tipo], lista());
  $('#fsit').onchange = (e) => { ff.sit = e.target.value; JUR.t[tipo].pag = 0; e.target.classList.toggle('ativo', ff.sit !== 'pend'); desenhar(); };
  $('#fcomp').onchange = (e) => { ff.comp = e.target.value; JUR.t[tipo].pag = 0; e.target.classList.toggle('ativo', !!ff.comp); desenhar(); };
  let h; $('#fq').oninput = (e) => { clearTimeout(h); h = setTimeout(() => { ff.q = e.target.value; JUR.t[tipo].pag = 0; e.target.classList.toggle('ativo', !!ff.q); desenhar(); }, 250); };
  $('#fexp').onclick = () => {
    const rows = lista().map((x) => ({ 'Situação': x.pend ? (x.venc ? 'Vencido' : 'No prazo') : 'Concluído', 'Dias de atraso': x.venc ? x.atraso : null, 'Base': x.base, 'Responsável': x.resp, 'Nº interno': x.num, 'Processo': x.proc, 'Parte contrária': x.parte,
      'Município': x.mun, 'Assunto': x.ass, [tipo === 'par' ? 'Tipo de ação' : 'Decisão']: tipo === 'par' ? x.tipo : x.dec, 'Data limite': x.prazo, ...(tipo === 'of' ? { 'Tipo da multa': x.tm, 'Valor da multa': x.vm, 'Multa atualizada': x.multa, 'Notas de serviço': x.notas, 'Link': x.link } : {}),
      'Advogado': x.adv, 'Compromisso': x.c.d || null, 'Observação': x.c.e?.obs || null, 'Descrição': x.desc }));
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, tipo === 'par' ? 'Pareceres' : 'Obrigações');
    XLSX.writeFile(wb, `${tipo === 'par' ? 'Fila pareceres' : 'Fila obrigacoes'} ${jRef().replace(/-/g, '')}.xlsx`);
  };
  desenhar();
}

/* ---------- evolução (do tipo escolhido) ---------- */
async function jEvolucao(corpo) {
  const t = T(); const of = JUR.tipo === 'of';
  const rb = resumoBasesJ().filter((x) => jOk(x.b));
  const ref = jRef();
  const meses = []; { const [a, mm] = ref.split('-').map(Number); for (let i = 11; i >= 0; i--) { const d = new Date(a, mm - 1 - i, 1); meses.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); } }
  corpo.innerHTML = `${secao(t.icone, `Evolução · ${t.nome}`)}
    <div class="card entra"><h3>Ritmo por base: quanto falta para zerar ${of ? 'as obrigações vencidas' : 'os pareceres vencidos'}</h3><div class="cap">Entregas das últimas 4 semanas comparadas ao que está vencido hoje</div>
      <div class="tw" style="max-height:none"><table><thead><tr><th>Base</th><th>Responsável</th><th class="num">${t.vN[0].toUpperCase() + t.vN.slice(1)} hoje</th><th class="num">Entregas em 4 semanas</th><th class="num">Ritmo por semana</th><th>No ritmo atual, zera em</th><th class="num">Por semana para zerar em 8 semanas</th></tr></thead><tbody>
      ${rb.map((x) => { const ps = x.m.ent28 / 4; const sem = ps > 0 ? Math.ceil(x.m.venc / ps) : null;
        return `<tr><td><b>${esc(x.b)}</b></td><td>${esc(x.resp)}</td><td class="num">${x.m.venc ? `<span class="tag t-bad">${x.m.venc}</span>` : 0}</td><td class="num">${x.m.ent28}</td><td class="num">${ps.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</td>
        <td>${!x.m.venc ? '<span class="tag t-ok">Nada vencido</span>' : sem == null ? '<span class="tag t-bad">Sem entregas: o atraso não diminui</span>' : sem > 52 ? `<span class="tag t-bad">Mais de 1 ano (${sem} semanas)</span>` : sem > 8 ? `<span class="tag t-warn">${sem} semanas</span>` : `<span class="tag t-ok">${plural(sem, 'semana', 'semanas')}</span>`}</td><td class="num"><b>${Math.ceil(x.m.venc / 8)}</b></td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="grade g2" style="margin-top:14px"><div class="card entra"><h3>${t.curto} pendentes e ${t.vN} por dia</h3><div class="cap">Uma marca por dia em que as bases foram atualizadas</div><div class="graf"><canvas id="je1"></canvas></div></div>
      <div class="card entra">${of ? '<h3>Multa atualizada em aberto por dia</h3><div class="cap">Soma da multa das obrigações pendentes</div>' : '<h3>Pareceres entregues no prazo, por mês</h3><div class="cap">Concluídos até a data limite e depois dela</div>'}<div class="graf"><canvas id="je2"></canvas></div></div></div>
    <div class="card entra" style="margin-top:14px"><h3>${t.curto}: entradas x ${of ? 'cumprimentos' : 'entregas'} por mês</h3><div class="cap">${of ? 'Cadastradas e cumpridas' : 'Criados e concluídos'} em cada mês</div><div class="graf"><canvas id="je3"></canvas></div></div>`;
  const hs = (JUR.hist || []).filter((h) => jOk(h.base));
  const dias = [...new Set(hs.map((h) => h.data))].sort();
  const soma = (d, k) => hs.filter((h) => h.data === d).reduce((s, h) => s + Number(h[k] || 0), 0);
  const lin = (nome, dados, cor) => ({ label: nome, data: dados, borderColor: cor, backgroundColor: cor, tension: 0.3, pointRadius: 4, pointBorderColor: '#fff', pointBorderWidth: 2 });
  const opL = { plugins: { legend: { position: 'bottom' } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EDF1F6' } } } };
  const [kp, kv] = of ? ['op', 'ov'] : ['pp', 'pv'];
  grafico($('#je1'), { type: 'line', data: { labels: dias.map(dataBR), datasets: [lin('Pendentes', dias.map((d) => soma(d, kp)), t.cor), lin(t.vN[0].toUpperCase() + t.vN.slice(1), dias.map((d) => soma(d, kv)), '#C0392B')] }, options: opL });
  if (of) {
    grafico($('#je2'), { type: 'line', data: { labels: dias.map(dataBR), datasets: [{ ...lin('Multa', dias.map((d) => soma(d, 'multa')), '#123552'), fill: true, backgroundColor: 'rgba(18,53,82,.08)' }] },
      options: { ...opL, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ' ' + reais(c.raw) } } }, scales: { ...opL.scales, y: { ...opL.scales.y, ticks: { callback: (v) => reaisC(v) } } } } });
  } else {
    const l = jVis('par').filter((x) => !x.pend && x.done);
    grafico($('#je2'), { type: 'bar', data: { labels: meses.map(mesNome), datasets: [
      { label: 'No prazo', data: meses.map((mm) => l.filter((x) => x.done.startsWith(mm) && x.noPrazo).length), backgroundColor: '#1E8E5A', borderRadius: 4, maxBarThickness: 22 },
      { label: 'Depois do prazo', data: meses.map((mm) => l.filter((x) => x.done.startsWith(mm) && x.noPrazo === false).length), backgroundColor: '#E06A58', borderRadius: 4, maxBarThickness: 22 }] },
      options: { plugins: { legend: { position: 'bottom' } }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, grid: { color: '#EDF1F6' }, ticks: { precision: 0 } } } } });
  }
  const l = jVis();
  grafico($('#je3'), { type: 'bar', data: { labels: meses.map(mesNome), datasets: [
    { label: 'Entradas', data: meses.map((mm) => l.filter((x) => (x.criadoD || '').startsWith(mm)).length), backgroundColor: '#9AA8B8', borderRadius: 4, maxBarThickness: 22 },
    { label: of ? 'Cumpridas' : 'Entregues', data: meses.map((mm) => l.filter((x) => !x.pend && (x.done || '').startsWith(mm)).length), backgroundColor: t.cor, borderRadius: 4, maxBarThickness: 22 }] },
    options: { plugins: { legend: { position: 'bottom' } }, scales: { x: { grid: { display: false } }, y: { grid: { color: '#EDF1F6' }, ticks: { precision: 0 } } } } });
}

/* ---------- atualizar bases (leitura das planilhas no navegador) ---------- */
const kH = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]/g, '');
function colGetter(cab) {
  const H = cab.map(kH);
  return (...nomes) => { for (const n of nomes) { const k = kH(n); let i = H.indexOf(k); if (i < 0) i = H.findIndex((h) => h && h.startsWith(k)); if (i >= 0) return (r) => r[i]; } return () => null; };
}
const txt = (v) => (v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(v)) : String(v).trim());
const numero = (v) => { if (typeof v === 'number') return v; if (v == null) return null; const s = String(v).replace(/[R$\s]/g, ''); if (!/\d/.test(s)) return null; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isNaN(n) ? null : n; };
function lerJuridico(wb) {
  for (const nome of ['Controle', ...wb.SheetNames]) {
    const ws = wb.Sheets[nome]; if (!ws || !ws['!ref']) continue;
    // a planilha das obrigações vem com a área usada até a última linha do Excel: corta no que tem dado
    let maxR = 0; for (const k in ws) { if (k[0] === '!') continue; const r = XLSX.utils.decode_cell(k).r; if (r > maxR) maxR = r; }
    const rg = XLSX.utils.decode_range(ws['!ref']); rg.e.r = Math.min(rg.e.r, maxR); ws['!ref'] = XLSX.utils.encode_range(rg);
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false, defval: null });
    for (let i = 0; i < Math.min(8, rows.length); i++) {
      const h = (rows[i] || []).map(kH);
      if (h.includes(kH('ID da tarefa'))) return { tipo: 'par', cab: rows[i], linhas: rows.slice(i + 1), aba: nome };
      if (h.includes(kH('ID da obrigação'))) return { tipo: 'of', cab: rows[i], linhas: rows.slice(i + 1), aba: nome };
    }
  }
  return null;
}
function montarItens(t, ref, cfg) {
  const g = colGetter(t.cab); const areas = new Set((cfg.areas || []).map(norm)); const regs = new Set((cfg.regionais || []).map(norm));
  const area = g('Área responsável pelo cumprimento', 'Área responsável'); const reg = g('Regional'); const parte = cfg.mostrar_parte !== false;
  const corte = new Date(Date.parse(ref) - 400 * 864e5).toISOString().slice(0, 10);
  const out = []; let foraArea = 0;
  for (const r of t.linhas) {
    if (!r || r.every((v) => v == null || v === '')) continue;
    if (!areas.has(norm(area(r))) || !regs.has(norm(reg(r)))) { foraArea++; continue; }
    if (t.tipo === 'par') {
      const c = { id: g('ID da tarefa'), criado: g('Data de criação'), concl: g('Data de conclusão'), lim: g('Data limite'), num: g('Número interno'), proc: g('Número do processo'), parte: g('Parte contrária'),
        orgao: g('Orgão'), cat: g('Categoria da Ação'), ass: g('Assunto'), mun: g('Município'), adv: g('Advogado Interno'), esc: g('Escritório'), imp: g('Impacto'), tipo: g('Tipo de ação'),
        st: g('Status do compromisso'), stp: g('Status do processo'), desc: g('Descrição'), abert: g('Abertura do Assunto'), det: g('Detalhamento do Assunto'), obs: g('Observação'), uc: g('Contas contratos') };
      const st = norm(c.st(r)); const pend = st !== 'CONCLUIDO'; const concl = lerData(c.concl(r));
      if (!pend && (!concl || concl < corte)) continue;
      out.push({ id: txt(c.id(r)), num: txt(c.num(r)), proc: txt(c.proc(r)), parte: parte ? txt(c.parte(r)) : '', orgao: txt(c.orgao(r)), cat: txt(c.cat(r)), ass: txt(c.ass(r)) || '(sem assunto)',
        mun: txt(c.mun(r)).toUpperCase(), reg: norm(reg(r)), adv: txt(c.adv(r)), esc: txt(c.esc(r)), imp: txt(c.imp(r)), tipo: txt(c.tipo(r)).replace(/_/g, ' '), st, stp: txt(c.stp(r)),
        desc: txt(c.desc(r)).slice(0, 1500), abert: txt(c.abert(r)), det: txt(c.det(r)).slice(0, 800), obs: txt(c.obs(r)).slice(0, 800), uc: txt(c.uc(r)).slice(0, 120),
        criado: lerData(c.criado(r)), lim: lerData(c.lim(r)), concl, pend });
    } else {
      const c = { id: g('ID da obrigação'), num: g('Número interno'), cad: g('Data de cadastro da OF'), ini: g('Data inicial'), fim: g('Data final'), parte: g('Parte Contrária'), proc: g('Número do processo'),
        orgao: g('Orgão'), ass: g('Assunto'), uc: g('Contas Contratos'), adv: g('Advogado interno'), esc: g('Escritório'), dec: g('Tipo da decisão'), desc: g('Descrição|Observação', 'Descrição'),
        st: g('Status da obrigação'), cump: g('Data do Cumprimento'), mun: g('Município'), cat: g('Categoria do processo'), notas: g('Notas de serviços'), tm: g('Tipo da multa'),
        vm: g('Valor da multa'), vmax: g('Valor máximo da multa'), link: g('Link da obrigação'), vat: g('Valor atualizado multa'), crit: g('Nível de criticidade') };
      const st = norm(c.st(r)); const pend = !['CUMPRIDO', 'CUMPRIDA'].includes(st); const cump = lerData(c.cump(r));
      if (!pend && (!cump || cump < corte)) continue;
      const crit = numero(c.crit(r));
      out.push({ id: txt(c.id(r)), num: txt(c.num(r)), proc: txt(c.proc(r)), parte: parte ? txt(c.parte(r)) : '', orgao: txt(c.orgao(r)), ass: txt(c.ass(r)) || '(sem assunto)',
        uc: txt(c.uc(r)).slice(0, 120), adv: txt(c.adv(r)), esc: txt(c.esc(r)), dec: txt(c.dec(r)), desc: txt(c.desc(r)).slice(0, 1500), st, mun: txt(c.mun(r)).toUpperCase(), reg: norm(reg(r)),
        cat: txt(c.cat(r)), notas: txt(c.notas(r)).slice(0, 200), tm: norm(c.tm(r)).replace(/_/g, ' '), vm: numero(c.vm(r)) || 0, vmax: numero(c.vmax(r)), multa: pend ? numero(c.vat(r)) || 0 : 0,
        crit: crit == null ? null : Math.round(crit), link: txt(c.link(r)), cad: lerData(c.cad(r)), ini: lerData(c.ini(r)), fim: lerData(c.fim(r)), cump, pend });
    }
  }
  return { itens: out.filter((x) => x.id), foraArea };
}
async function jImportar(corpo) {
  if (!jAdmin()) { location.hash = '#/jur'; return; }
  const cg = JUR.info.cargas || {};
  corpo.innerHTML = `<div class="grade g21"><div><div class="soltar entra" id="jsoltar">${ic('cloud-upload')}<h3 style="margin:8px 0 4px;color:var(--navy)">Arraste as duas planilhas do dia aqui</h3>
      <div>Parecer Comercial e Obrigações de fazer de Processos e Liminares · .xlsx</div><div class="small muted" style="margin-top:10px">Pode soltar as duas juntas ou uma de cada vez. O site reconhece cada uma pelas colunas.</div></div>
      <input type="file" id="jarq" accept=".xlsx,.xls,.XLSX" multiple hidden><div id="jprev" style="margin-top:14px"></div></div>
    <div class="card entra"><h3>O que acontece ao subir</h3><div class="cap">Cada planilha é uma foto completa do dia</div>
      <div class="small" style="line-height:1.8">${ic('circle-check', 'style="color:var(--ok)"')} Fica só a área ${esc((JUR.info.config.areas || []).join(', '))}, regionais ${esc((JUR.info.config.regionais || []).map(titulo).join(' e '))}<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Base pelo município (a mesma tabela das Reclamações)<br>${ic('circle-check', 'style="color:var(--ok)"')} Item que saiu da planilha sai do painel<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Compromissos e observações ficam guardados<br>${ic('circle-check', 'style="color:var(--ok)"')} Data de posição = "Data Atual" da base de obrigações</div>
      <h3 style="margin-top:16px">Últimas cargas</h3><div class="small">${['par', 'of'].map((k) => cg[k] ? `<div style="padding:6px 0;border-bottom:1px solid var(--line-2)"><b>${k === 'par' ? 'Pareceres' : 'Obrigações'}</b> · ${dataHoraBR(cg[k].feita_em)} · ${fmtN(cg[k].linhas)} itens · posição ${dataBR(cg[k].ref)}</div>` : '').join('') || '<span class="muted">Nenhuma ainda.</span>'}</div></div></div>`;
  const zona = $('#jsoltar'); const inp = $('#jarq');
  zona.onclick = () => inp.click();
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('sobre'); }));
  zona.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) previa([...e.dataTransfer.files]); });
  inp.onchange = () => { if (inp.files.length) previa([...inp.files]); inp.value = ''; };
  async function previa(arqs) {
    const box = $('#jprev'); box.innerHTML = '<div class="card"><div class="spinner" style="margin:auto"></div><div class="small muted" style="text-align:center;margin-top:8px">Lendo as planilhas…</div></div>';
    await new Promise((r) => setTimeout(r, 30));
    const achados = {};
    for (const f of arqs) {
      try { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false, cellStyles: false, cellHTML: false }); const t = lerJuridico(wb); if (t) achados[t.tipo] = { ...t, arquivo: f.name }; else toast(`Não reconheci "${f.name}".`, 'erro'); }
      catch (e) { toast(`Erro ao ler "${f.name}": ${erroMsg(e)}`, 'erro'); }
    }
    if (!achados.par && !achados.of) { box.innerHTML = '<div class="erro-box">Nenhuma das planilhas foi reconhecida (colunas "ID da tarefa" ou "ID da obrigação").</div>'; return; }
    let ref = JUR.info.hoje;
    if (achados.of) { const g = colGetter(achados.of.cab)('Data Atual'); const ds = achados.of.linhas.map((r) => lerData(g(r))).filter(Boolean).sort(); if (ds.length) ref = ds[ds.length - 1]; }
    const montados = {}; for (const k of ['par', 'of']) if (achados[k]) montados[k] = montarItens(achados[k], ref, JUR.info.config);
    const mun = JUR.info.municipios || {};
    const semBase = [...new Set(Object.values(montados).flatMap((m) => m.itens).filter((x) => !mun[norm(x.mun)]).map((x) => x.mun))];
    const atuais = (k) => new Set(JUR.linhas.filter((l) => l.tipo === k).map((l) => l.chave));
    box.innerHTML = `<div class="card entra"><h3>${ic('file-spreadsheet')} Conferência antes de subir</h3>
      ${['par', 'of'].filter((k) => montados[k]).map((k) => { const it = montados[k].itens; const at = atuais(k); const novos = it.filter((x) => !at.has(k + ':' + x.id)).length; const sai = [...at].filter((c) => !it.some((x) => k + ':' + x.id === c)).length;
        return `<div style="margin-bottom:10px"><b>${k === 'par' ? 'Pareceres' : 'Obrigações de fazer'}</b> <span class="small muted">· ${esc(achados[k].arquivo)}</span>
          <div class="passos"><div><b>${fmtN(it.length)}</b>itens da manutenção (${fmtN(it.filter((x) => x.pend).length)} pendentes)</div><div><b>${fmtN(novos)}</b>novos</div><div><b>${fmtN(sai)}</b>saem do painel</div></div>
          <div class="small muted">${fmtN(montados[k].foraArea)} linhas de outras áreas ou regionais ficaram de fora.</div></div>`; }).join('')}
      <div class="small">Data de posição: <b>${dataBR(ref)}</b>${achados.of ? ' (Data Atual da base de obrigações)' : ''}</div>
      ${semBase.length ? `<div class="small" style="color:var(--warn);margin-top:6px">${plural(semBase.length, 'município sem base', 'municípios sem base')}: ${esc(semBase.join(', '))}. Ajuste em Configurar depois da carga.</div>` : ''}
      <div id="jprog" class="small muted" style="margin-top:10px"></div>
      <div class="ferr" style="justify-content:flex-end;margin:10px 0 0"><button class="btn" id="jcanc">Cancelar</button><button class="btn btn-primario" id="jsubir">${ic('cloud-upload')} Subir bases</button></div></div>`;
    $('#jcanc').onclick = () => { box.innerHTML = ''; };
    $('#jsubir').onclick = async (ev) => {
      ev.currentTarget.disabled = true; const prog = $('#jprog'); const res = [];
      try {
        for (const k of ['par', 'of']) {
          if (!montados[k]) continue;
          const it = montados[k].itens; const nome = k === 'par' ? 'pareceres' : 'obrigações';
          const ini = await sb.rpc('jur_carga_inicio', { p_tipo: k, p_arquivo: achados[k].arquivo }); if (ini.error) throw ini.error;
          for (let i = 0; i < it.length; i += 250) {
            prog.textContent = `Enviando ${nome}: ${fmtN(Math.min(i + 250, it.length))} de ${fmtN(it.length)}…`;
            const r = await sb.rpc('jur_carga_lote', { p_carga: ini.data, p_linhas: it.slice(i, i + 250) }); if (r.error) throw r.error;
          }
          const fim = await sb.rpc('jur_carga_fim', { p_carga: ini.data, p_ref: ref, p_linhas: it.length }); if (fim.error) throw fim.error;
          res.push(`<b>${k === 'par' ? 'Pareceres' : 'Obrigações'}</b>: ${fmtN(it.length)} itens, ${fmtN(fim.data.alterados)} novos ou alterados, ${fmtN(fim.data.sairam)} saíram`);
        }
        box.innerHTML = `<div class="ok-box entra" style="font-size:14px">${ic('circle-check')} Bases atualizadas. ${res.join(' · ')}.</div>`;
        JUR.itens = null; await jurCarregar(true);
      } catch (e) { prog.innerHTML = `<div class="erro-box">${esc(erroMsg(e))}</div>`; $('#jsubir').disabled = false; }
    };
  }
}

/* ---------- configurar ---------- */
async function jConfig(corpo) {
  if (!jAdmin()) { location.hash = '#/jur'; return; }
  const cfg = JUR.info.config; const rp = JUR.info.responsaveis || {}; const mun = JUR.info.municipios || {};
  const itensMun = {}; JUR.itens.forEach((x) => { const k = norm(x.mun); (itensMun[k] ||= { mun: x.mun, n: 0 }).n += x.pend ? 1 : 0; });
  const semBase = Object.entries(itensMun).filter(([k]) => !mun[k]);
  corpo.innerHTML = `<div class="grade g2">
    <div class="card entra"><h3>Responsável por base</h3><div class="cap">Aparece nos rankings, na visão da pessoa e nas mensagens. WhatsApp com DDD.</div>
      ${BASES.map((b) => { const r = rp[b] || {}; return `<div data-b="${esc(b)}" style="border-bottom:1px solid var(--line-2);padding:8px 0"><b>${esc(b)}</b> <span class="small muted">· Regional ${esc(REGIONAL_DA_BASE[b])}</span>
        <div class="linha2" style="margin-top:6px"><input class="input" data-c="nome" value="${esc(r.nome || '')}" placeholder="Responsável"><input class="input" data-c="apoio" value="${esc(r.apoio || '')}" placeholder="Apoio (controller)"></div>
        <div class="linha2" style="margin-top:6px"><input class="input" data-c="whats" value="${esc(r.whats || '')}" placeholder="WhatsApp (89 99999-0000)"><input class="input" data-c="email" value="${esc(r.email || '')}" placeholder="e-mail"></div></div>`; }).join('')}
      <div class="ferr" style="margin-top:12px"><button class="btn btn-primario" id="jsr">${ic('device-floppy')} Salvar responsáveis</button><button class="btn" id="jxall">${ic('file-spreadsheet')} Excel com uma aba por responsável</button></div></div>
    <div><div class="card entra"><h3>O que entra no painel</h3><div class="cap">Filtro aplicado nas planilhas na hora de subir (vale a partir da próxima carga)</div>
        <div class="campo"><label>Áreas responsáveis (uma por linha, como está na planilha)</label><textarea class="input" id="jareas" style="min-height:70px">${esc((cfg.areas || []).join('\n'))}</textarea></div>
        <div class="campo"><label>Regionais</label><input class="input" id="jregs" value="${esc((cfg.regionais || []).join(', '))}"></div>
        <label class="check"><input type="checkbox" id="jparte" ${cfg.mostrar_parte !== false ? 'checked' : ''}> Guardar o nome da parte contrária</label>
        <button class="btn btn-primario" id="jsc">${ic('device-floppy')} Salvar</button></div>
      <div class="card entra" style="margin-top:14px"><h3>Municípios sem base</h3><div class="cap">Municípios dos itens que não estão na tabela município → base. A escolha vale também para as Reclamações.</div>
        ${semBase.length ? semBase.map(([k, v]) => `<div class="ferr" data-m="${esc(v.mun)}" style="margin-bottom:6px"><span style="flex:1"><b>${esc(titulo(v.mun))}</b> <span class="small muted">· ${v.n} pendentes</span></span><select class="input" style="max-width:220px"><option value="">Escolha a base…</option>${BASES.map((b) => `<option>${esc(b)}</option>`).join('')}</select></div>`).join('')
          + `<button class="btn btn-primario" id="jsm">${ic('device-floppy')} Salvar municípios</button>` : vazio('Todos os municípios têm base.', 'circle-check')}</div></div></div>`;
  $('#jsr').onclick = async () => {
    for (const d of $$('[data-b]', corpo)) {
      const v = (c) => $(`[data-c="${c}"]`, d).value;
      const { error } = await sb.rpc('jur_salvar_responsavel', { p_base: d.dataset.b, p_nome: v('nome'), p_apoio: v('apoio'), p_whats: v('whats'), p_email: v('email') });
      if (error) return toast(erroMsg(error), 'erro');
    }
    toast('Responsáveis salvos.'); await jurCarregar('tudo'); rotear();
  };
  $('#jxall').onclick = () => excelPessoas([...new Set(JUR.itens.filter((x) => x.pend).map((x) => x.resp))].sort());
  $('#jsc').onclick = async () => {
    const { error } = await sb.rpc('jur_salvar_config', { p_areas: $('#jareas').value.split('\n').map((s) => s.trim()).filter(Boolean), p_regionais: $('#jregs').value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean), p_mostrar_parte: $('#jparte').checked });
    if (error) return toast(erroMsg(error), 'erro'); toast('Salvo. Vale a partir da próxima carga.'); await jurCarregar(true); rotear();
  };
  const sm = $('#jsm'); if (sm) sm.onclick = async () => {
    let n = 0;
    for (const d of $$('[data-m]', corpo)) { const b = $('select', d).value; if (!b) continue; const { error } = await sb.rpc('central_salvar_municipio', { p_municipio: d.dataset.m, p_base: b }); if (error) return toast(erroMsg(error), 'erro'); n++; }
    toast(`${plural(n, 'município salvo', 'municípios salvos')}.`); await jurCarregar(true); rotear();
  };
}
