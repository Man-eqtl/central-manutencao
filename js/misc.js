/* =====================================================================
   Central de Manutenção — Efetividade das miscelâneas  (#/misc)
   Os números vêm prontos do PC (enviar_miscelaneas.py), um bloco por base.
   Cada pessoa recebe só as bases liberadas para ela; a tela soma as bases.
   ===================================================================== */
'use strict';

const MISC = {
  porBase: null, info: null, base: '', ano: null,   // ano: null = o mais recente
  alim: { ord: 'arv', todos: false },
  efet: { st: '', cod: '', q: '', pag: 0, aberto: null },
  aten: { ind: '', q: '', pag: 0 },
  eqs: { q: '', ord: 'tot' },
};
const MISC_COR = { 'Floriano': '#B8862E', 'Bom Jesus': '#2A6BB0', 'São Raimundo Nonato': '#1E8A5A', 'Picos': '#C0392B', 'Oeiras': '#7B5EA7' };
const MISC_TINTA = { 'Floriano': '#F3E6CC', 'Bom Jesus': '#D3E3F4', 'São Raimundo Nonato': '#D2EBDF', 'Picos': '#F4D6D2', 'Oeiras': '#E6DFF0' };
const MISC_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MISC_PODAS = ['PODABT', 'PODAMT', 'PODADD'];
const MISC_MOTIVO = {
  gps: { n: 'Só GPS, e o GPS se repete', d: 'Sem poste nem UC; a coordenada aparece em mais de 3 dias diferentes', cor: '#C0392B', curto: 'GPS repetido' },
  poste: { n: 'Poste informado não achado', d: 'O número não está no cadastro de postes com cliente', cor: '#D9A441', curto: 'Poste não achado' },
  longe: { n: 'Longe de qualquer trafo', d: 'Achamos o lugar, mas não há trafo em operação a até 300 m', cor: '#2A6BB0', curto: 'Longe de trafo' },
  uc: { n: 'UC informada não achada', d: 'A instalação não tem coordenada no cadastro', cor: '#9AA8B8', curto: 'UC não achada' },
  nada: { n: 'Sem nenhuma identificação', d: 'Sem poste, UC nem GPS', cor: '#C5CFDA', curto: 'Sem nada' },
};
const MISC_ST = {
  resolveu: { n: 'Resolveu', d: 'nenhuma ocorrência nos 90 dias depois', tag: 't-ok', cor: '#1E8A5A' },
  melhorou: { n: 'Melhorou', d: 'menos ocorrências que nos 90 dias antes', tag: 't-blue', cor: '#2A6BB0' },
  continua: { n: 'Continua', d: 'igual ou mais ocorrências que antes', tag: 't-bad', cor: '#C0392B' },
  obs: { n: 'Em observação', d: 'serviço feito há menos de 90 dias', tag: 't-warn', cor: '#B7791F' },
};

/* ---------- visual próprio do módulo (entra uma vez) ---------- */
(function cssMisc() {
  if (document.getElementById('misc-css')) return;
  const s = document.createElement('style'); s.id = 'misc-css';
  s.textContent = `
  .mdica{position:relative;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;color:var(--ink-3);cursor:help;vertical-align:middle;outline:none}
  .mdica:hover,.mdica:focus{color:var(--navy)} .mdica .ti{font-size:15px}
  .mdica .mpop{display:none;position:absolute;left:-10px;top:calc(100% + 8px);z-index:40;width:max-content;max-width:300px;background:var(--navy-2);color:#fff;border-radius:12px;padding:10px 12px;font:500 12.5px/1.45 "Segoe UI",Roboto,Arial,sans-serif;text-transform:none;letter-spacing:0;box-shadow:0 12px 30px rgba(11,34,56,.3);white-space:normal;text-align:left}
  .mdica .mpop b{display:block;color:var(--gold);margin-bottom:3px}
  .mdica:hover .mpop,.mdica:focus .mpop{display:block}
  .kpi .mdica{margin-left:auto}
  .mseg{display:flex;gap:6px;flex-wrap:wrap}
  .mdefs{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:12px;color:var(--ink-2);margin:8px 0 12px}
  .mrk{display:grid;grid-template-columns:34px minmax(120px,170px) minmax(80px,1fr) 104px 96px 104px;gap:10px;align-items:center;padding:7px 4px;border-bottom:1px solid #EDF1F6;font-size:12.5px}
  .mrk.cab{font-size:11.5px;font-weight:700;color:var(--ink-2);border-bottom:1px solid var(--line);padding-top:0}
  .mrk .pos{font-weight:800;color:var(--navy)} .mrk .num{text-align:right} .mrk .sub{font-size:11.5px;color:var(--ink-3)}
  .mrk .tr{height:12px;border-radius:6px;background:#EEF1F5;overflow:hidden} .mrk .tr div{height:100%;border-radius:6px;transition:width .8s var(--ease)}
  .mrk .on{font-weight:800}
  .mapa-box{background:var(--surface-2);border:1px solid var(--line-2);border-radius:12px;padding:8px}
  .mapa-box svg{display:block;width:100%;height:auto;max-height:470px}
  .mapa-box path{stroke:#fff;stroke-width:1.4} .mapa-box path:hover{filter:brightness(.94)}
  .mleg{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--ink-2);margin-top:8px}
  .mleg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
  .mpassos{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
  .mpassos > div{background:var(--sky-soft);border-radius:12px;padding:12px 14px;font-size:12.5px;color:var(--ink-2)}
  .mpassos > div:last-child{background:var(--navy);color:#D7E5F3} .mpassos > div:last-child b{color:#fff}
  .mpassos .k{font-size:20px;font-weight:800;color:var(--navy)} .mpassos b{display:block;color:var(--ink);margin:2px 0 3px;font-size:13px}
  .mpassos > div:last-child .k{color:var(--gold)}
  .mpilha{display:flex;height:14px;border-radius:7px;overflow:hidden;background:#EEF1F5} .mpilha div{height:100%}
  .mlinha{display:grid;grid-template-columns:170px minmax(0,1fr) 140px;gap:10px;align-items:center;margin-bottom:10px;font-size:12.5px}
  .mlinha .v{text-align:right;white-space:nowrap} .mlinha .v b{color:var(--ink)} .mlinha .v span{color:var(--ink-3)}
  .meq{display:flex;flex-direction:column;gap:5px;margin-bottom:14px}
  .meq .t{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap} .meq .t .p{margin-left:auto;font-weight:800;color:var(--bad)}
  .meq .chips{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--ink-2)} .meq .chips .ti{color:var(--bad)}
  .mtl{position:relative;height:56px;margin:8px 0 2px}
  .mtl .a,.mtl .d{position:absolute;top:14px;height:28px} .mtl .a{left:0;width:calc(50% - 2px);background:#EEF1F5;border-radius:8px 0 0 8px} .mtl .d{right:0;width:calc(50% - 2px);background:#FBEAE8;border-radius:0 8px 8px 0}
  .mtl .m{position:absolute;left:50%;top:4px;width:3px;height:48px;margin-left:-1.5px;background:var(--navy);border-radius:2px}
  .mtl .p{position:absolute;top:22px;width:12px;height:12px;margin-left:-6px;border-radius:50%;border:2px solid #fff}
  .mcomp{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .mcomp > div{background:var(--surface-2);border-radius:12px;padding:12px 14px}
  .mcomp .n{font-size:26px;font-weight:800;margin-top:2px;line-height:1.1}
  .mcomp .bom{background:var(--ok-soft)} .mcomp .bom .n{color:var(--ok)}
  @media (max-width:1100px){.mpassos{grid-template-columns:1fr 1fr}.mrk{grid-template-columns:30px 130px minmax(60px,1fr) 84px 84px 84px}}`;
  document.head.appendChild(s);
})();

// a caixa da dica não pode sair da tela: ajusta a posição na hora de abrir
function ajustarDica(e) {
  const d = e.target.closest?.('.mdica'); if (!d) return; const p = d.querySelector('.mpop'); if (!p) return;
  const r = d.getBoundingClientRect(); const w = p.offsetWidth || 300;
  p.style.left = Math.round(Math.max(12 - r.left, Math.min(-10, innerWidth - 16 - w - r.left))) + 'px';
}
document.addEventListener('mouseover', ajustarDica); document.addEventListener('focusin', ajustarDica);
const dica = (titulo_, txt) => `<span class="mdica" tabindex="0" role="note" aria-label="${esc(titulo_ + ': ' + txt)}">${ic('info-circle')}<span class="mpop"><b>${esc(titulo_)}</b>${esc(txt)}</span></span>`;
const mKpi = (lbl, valor, pe, cls = '', d = '') => `<div class="card kpi entra ${cls}"><div class="lbl">${lbl}${d}</div><div class="val">${valor}</div><div class="pe">${pe}</div></div>`;
const mSec = (icone, txt, extra = '') => `<div class="secao-titulo">${ic(icone)} ${txt}${extra ? ` <span class="small muted" style="text-transform:none;letter-spacing:0;font-weight:400">· ${extra}</span>` : ''}</div>`;
const pctN = (a, b) => (b ? Math.round((100 * a) / b) : 0);

/* ---------- dados ---------- */
async function miscCarregar(forcar = false) {
  if (MISC.porBase && !forcar) return;
  const i = await sb.rpc('misc_info'); if (i.error) throw i.error;
  MISC.info = i.data || {};
  const anos = MISC.info.anos || [];
  if (!anos.includes(MISC.ano)) MISC.ano = anos[0] ?? null;
  const r = await sb.rpc('misc_ler', MISC.ano ? { p_ano: MISC.ano } : {}); if (r.error) throw r.error;
  MISC.porBase = {};
  (r.data || []).forEach((x) => { (MISC.porBase[x.base] ||= {})[x.secao] = x.dados; });
}
const miscBases = () => BASES.filter((b) => MISC.porBase[b] && (!MISC.base || MISC.base === b));
const somaMeses = (lista) => lista.reduce((a, v) => a.map((x, i) => x + (v?.[i] || 0)), Array(12).fill(0));

// tudo o que as telas usam, somado nas bases escolhidas
function miscVisao() {
  const bs = miscBases(); const P = (b, s) => MISC.porBase[b]?.[s];
  const R = bs.map((b) => P(b, 'resumo') || {});
  const soma = (k) => R.reduce((a, r) => a + (r[k] || 0), 0);
  const ref = R.map((r) => r.ref).filter(Boolean).sort().pop();
  const tipos = {}; bs.forEach((b) => Object.entries(P(b, 'tipos') || {}).forEach(([c, m]) => { tipos[c] = somaMeses([tipos[c], m]); }));
  const motivos = {}; bs.forEach((b) => Object.entries(P(b, 'local')?.motivos || {}).forEach(([k, n]) => { motivos[k] = (motivos[k] || 0) + n; }));
  const comp = bs.map((b) => P(b, 'compara') || {});
  const cs = (k) => comp.reduce((a, c) => a + (c[k] || 0), 0);
  const chiMed = comp.reduce((a, c) => a + (c.chi_arv_medio || 0) * (c.n || 0), 0) / Math.max(1, cs('n'));
  return {
    bases: bs, ref, inicio: R.map((r) => r.inicio).filter(Boolean).sort()[0], gerado: R.map((r) => r.gerado_em).filter(Boolean).sort().pop(),
    misc: soma('misc'), loc: soma('loc'), em_reinc: soma('em_reinc'), reinc_ano: soma('reinc_ano'), reinc_atend: soma('reinc_atend'),
    porBase: bs.map((b, i) => ({ b, ...R[i] })),
    meses: somaMeses(bs.map((b) => P(b, 'meses')?.total)), mesesLoc: somaMeses(bs.map((b) => P(b, 'meses')?.loc)), mesesPoda: somaMeses(bs.map((b) => P(b, 'meses')?.podabt)),
    mapa: bs.flatMap((b) => (P(b, 'mapa') || []).map((p) => [p[0], p[1], b])),
    alim: bs.flatMap((b) => (P(b, 'alim') || []).map(([a, arv, chi, poda, misc]) => ({ a, b, arv, chi, poda, misc }))),
    tipos, equipesCod: bs.flatMap((b) => (P(b, 'equipes_cod') || []).map(([e, c, n]) => ({ e, c, n, b }))),
    efet: bs.flatMap((b) => (P(b, 'efet') || []).map(([disp, alim, cod, equipe, data, antes, depois, arvA, arvD, chiA, chiD, st, dias, causas, mun]) =>
      ({ disp, alim, cod, equipe, data, antes, depois, arvA, arvD, chiA, chiD, st, dias, causas, mun, b }))),
    comp: { n: cs('n'), tot: cs('tot'), arv: cs('arv'), eTot: cs('e_tot'), eArv: cs('e_arv'), chiMed },
    aten: bs.flatMap((b) => (P(b, 'atencao') || []).map(([disp, alim, mun, n, arv, chi, ult]) => ({ disp, alim, mun, n, arv, chi, ult, b }))),
    motivos,
    locMeses: { total: somaMeses(bs.map((b) => P(b, 'local')?.meses?.total)), ok: somaMeses(bs.map((b) => P(b, 'local')?.meses?.ok)) },
    locEquipes: bs.flatMap((b) => (P(b, 'local')?.equipes || []).map(([e, tot, ok, gps, poste, longe, uc, nada]) => ({ e, b, tot, ok, gps, poste, longe, uc, nada }))),
    locPontos: bs.flatMap((b) => (P(b, 'local')?.pontos || []).map(([e, mun, n, dias, tot]) => ({ e, mun, n, dias, tot, b }))),
    locBase: bs.map((b) => ({ b, tot: P(b, 'resumo')?.misc || 0, m: P(b, 'local')?.motivos || {} })),
    podabt: bs.reduce((a, b) => ({ total: a.total + (P(b, 'local')?.podabt?.total || 0), ok: a.ok + (P(b, 'local')?.podabt?.ok || 0) }), { total: 0, ok: 0 }),
  };
}
const nomeCod = (c) => c;
const mesAtual = (v) => (v.ref ? Number(v.ref.slice(5, 7)) - 1 : 11);

/* ---------- casca ---------- */
Rotas.misc = async function misc(alvo, partes) {
  if (!nivelDe('miscelaneas')) { location.hash = '#/'; return; }
  const aba = partes[0] || 'geral';
  const s = sistemaDe('miscelaneas');
  alvo.innerHTML = `<div class="esqueleto" style="height:90px;margin-bottom:16px"></div><div class="grade g4">${'<div class="esqueleto" style="height:120px"></div>'.repeat(4)}</div>`;
  await miscCarregar(partes[1] === 'recarregar');
  const abas = [['geral', 'layout-dashboard', 'Visão geral'], ['tipos', 'category', 'Tipos de serviço'], ['efet', 'checks', 'Efetividade por componente'],
    ['atencao', 'alert-triangle', 'Pontos de atenção'], ['local', 'map-pin-question', 'Localização do registro']];
  trilha([s?.nome || 'Efetividade das miscelâneas', abas.find((a) => a[0] === aba)?.[2] || '']);
  const temDados = Object.keys(MISC.porBase).length > 0;
  const v = temDados ? miscVisao() : null;
  const nv = MISC.info?.nivel || nivelDe('miscelaneas');
  alvo.innerHTML = `<div class="cab-modulo entra"><div class="logo" style="--cor:${esc(s?.cor || '#2A6BB0')}">${ic(s?.icone || 'chart-dots-3')}</div>
      <div><h1>Efetividade das miscelâneas</h1><div class="sub">${v ? `Miscelâneas de ${dataBR(v.inicio)} a ${dataBR(v.ref)} · atualizado em ${dataHoraBR(v.gerado)}` : 'Nenhum dado enviado ainda'}</div></div>
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center">
        ${(MISC.info?.anos || []).length ? `<div class="campo" style="margin:0;min-width:100px"><select class="input" id="mano" aria-label="Ano" style="padding:7px 9px">${MISC.info.anos.map((a) => `<option value="${a}" ${MISC.ano === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div>` : ''}
        <div class="campo" style="margin:0;min-width:200px"><select class="input" id="mbase" style="padding:7px 9px"><option value="">${MISC.info?.bases ? 'Minhas bases' : 'Todas as bases'}</option>${BASES.filter((b) => MISC.porBase[b]).map((b) => `<option ${MISC.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>
        <button class="btn btn-mini" id="mrec" title="Baixa os números de novo">${ic('refresh')}</button>
        <span class="tag ${nv === 'admin' ? 't-gold' : 't-blue'}">${NIVEL_NOME[nv] || 'Ver'}${MISC.info?.bases ? ' · ' + esc(MISC.info.bases.join(', ')) : ''}</span></div></div>
    <div class="abas">${abas.map(([k, i, n]) => `<button class="aba ${k === aba ? 'on' : ''}" data-a="${k}">${ic(i)} ${esc(n)}</button>`).join('')}</div>
    <div id="m-corpo"></div>`;
  $('.abas', alvo).onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) location.hash = '#/misc/' + b.dataset.a; };
  $('#mbase').onchange = (e) => { MISC.base = e.target.value; MISC.efet.pag = 0; MISC.aten.pag = 0; MISC.efet.aberto = null; rotear(); };
  const sa = $('#mano'); if (sa) sa.onchange = async (e) => {
    MISC.ano = Number(e.target.value); MISC.porBase = null;
    Object.assign(MISC.efet, { pag: 0, aberto: null, cod: '' }); MISC.aten.pag = 0; rotear();
  };
  $('#mrec').onclick = async () => { await miscCarregar(true); toast('Números atualizados.'); rotear(); };
  const corpo = $('#m-corpo');
  if (!v) {
    corpo.innerHTML = `<div class="card">${vazio(nv === 'admin' ? 'Ainda não chegou nenhum dado. Rode o enviar_miscelaneas.py no PC.' : 'Ainda não há dados das suas bases.', 'inbox')}</div>`;
    return;
  }
  const telas = { geral: mGeral, tipos: mTipos, efet: mEfet, atencao: mAtencao, local: mLocal };
  await (telas[aba] || mGeral)(corpo, v);
  animarNumeros(corpo);
};
const nAnim = (n, suf = '') => `<span data-alvo="${Math.round(n || 0)}" data-suf="${suf}">${fmtN(n)}${suf}</span>`;

/* =====================================================================
   1. Visão geral
   ===================================================================== */
function mGeral(corpo, v) {
  const ma = mesAtual(v);
  corpo.innerHTML = `<div class="grade g4">
      ${mKpi('Miscelâneas', nAnim(v.misc), 'concluídas no ano', 'navy', dica('Miscelâneas', 'Atividades MISTEC concluídas no ano, das bases que você vê.'))}
      ${mKpi('Ligadas a um trafo', nAnim(pctN(v.loc, v.misc), '%'), `${fmtN(v.loc)} de ${fmtN(v.misc)} miscelâneas`, pctN(v.loc, v.misc) >= 60 ? 'ok' : 'warn',
        dica('Ligadas a um trafo', 'Miscelâneas em que achamos o local do serviço (equipamento, poste, UC ou GPS confiável) e um trafo em operação a até 300 m. Só essas entram na efetividade. Veja a aba Localização do registro.'))}
      ${mKpi('Em trafo reincidente', nAnim(pctN(v.em_reinc, v.loc), '%'), `${fmtN(v.em_reinc)} das ligadas a um trafo`, '',
        dica('Em trafo reincidente', 'Miscelânea feita num trafo que teve 2 ou mais ocorrências nos 90 dias antes do serviço. Mostra quanto da força vai para onde o problema se repete.'))}
      ${mKpi('Reincidentes atendidos', nAnim(pctN(v.reinc_atend, v.reinc_ano), '%'), `${fmtN(v.reinc_atend)} de ${fmtN(v.reinc_ano)} trafos reincidentes no ano`, '',
        dica('Reincidentes atendidos', 'Trafos que ficaram reincidentes no ano (2 ou mais ocorrências em até 90 dias) e que receberam uma miscelânea enquanto estavam reincidentes.'))}</div>
    <div class="grade g2" style="margin-top:14px">
      <div class="card entra"><h3>Miscelâneas por base</h3><div class="cap">Em azul-escuro, as ligadas a um trafo</div>
        ${v.porBase.slice().sort((a, b) => b.misc - a.misc).map((x) => { const mx = Math.max(...v.porBase.map((y) => y.misc), 1);
          return `<div class="mlinha"><b>${esc(x.b)}</b><div style="width:${(100 * x.misc) / mx}%"><div class="mpilha"><div style="flex:${x.loc};background:var(--navy-3)"></div><div style="flex:${x.misc - x.loc};background:var(--sky)"></div></div></div>
            <div class="v"><b>${fmtN(x.misc)}</b> <span>${pct(x.loc, x.misc)} ligadas</span></div></div>`; }).join('')}
        <div class="mleg"><span><i style="background:var(--navy-3)"></i>Ligadas a um trafo</span><span><i style="background:var(--sky)"></i>Sem trafo achado</span></div></div>
      <div class="card entra"><h3>Miscelâneas por mês</h3><div class="cap">Todas as bases escolhidas, somadas${ma < 11 ? ` · ${MISC_MESES[ma]} ainda em andamento` : ''}</div><div class="graf baixo"><canvas id="mg-mes"></canvas></div></div></div>
    <div class="grade g2" style="margin-top:14px">
      <div class="card entra"><h3>Onde estão as miscelâneas</h3><div class="cap">Municípios pintados pela base · cada ponto é uma miscelânea ligada a um trafo (amostra)</div><div id="mg-mapa"></div></div>
      <div class="card entra" id="mg-alim"></div></div>`;
  grafico($('#mg-mes'), { type: 'bar', data: { labels: MISC_MESES.slice(0, ma + 1), datasets: [
    { label: 'Ligadas a um trafo', data: v.mesesLoc.slice(0, ma + 1), backgroundColor: '#1A4468', borderRadius: 4, maxBarThickness: 34, stack: 's' },
    { label: 'Sem trafo achado', data: v.meses.slice(0, ma + 1).map((x, i) => x - v.mesesLoc[i]), backgroundColor: '#7FB8E8', borderRadius: 4, maxBarThickness: 34, stack: 's' }] },
    options: { plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { footer: (it) => 'Total: ' + fmtN(v.meses[it[0].dataIndex]) } } },
      scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, grid: { color: '#EDF1F6' }, ticks: { callback: (x) => fmtN(x) } } } } });
  $('#mg-mapa').innerHTML = mapaSVG(v);
  desenharAlim(v);
}

function mapaSVG(v) {
  if (typeof MISC_MAPA === 'undefined') return vazio('Mapa indisponível (falta o js/misc_mapa.js).', 'map-off');
  const M = MISC_MAPA; const on = new Set(v.bases);
  const P = (lat, lon) => [((lon - M.x0) * M.k * 100).toFixed(1), ((M.y0 - lat) * 100).toFixed(1)];
  const mun = M.mun.map(([n, b, d]) => `<path d="${d}" fill="${on.has(b) ? MISC_TINTA[b] : '#ECEFF3'}"><title>${esc(n)} · base ${esc(b)}</title></path>`).join('');
  const pts = v.mapa.map(([la, lo, b]) => { const [x, y] = P(la, lo); return `<circle cx="${x}" cy="${y}" r="2.6" fill="${MISC_COR[b]}" fill-opacity=".8"/>`; }).join('');
  return `<div class="mapa-box"><svg viewBox="-6 -6 ${M.w + 12} ${M.h + 12}" role="img" aria-label="Mapa do sul do Piauí com as miscelâneas ligadas a um trafo">${mun}<g>${pts}</g></svg></div>
    <div class="mleg">${v.bases.map((b) => `<span><i style="background:${MISC_COR[b]}"></i>${esc(b)}</span>`).join('')}</div>`;
}

const ALIM_CRIT = {
  arv: { n: 'Ocorrências por árvore', cor: '#C0392B', f: (x) => fmtN(x.arv) },
  poda: { n: 'Miscelâneas de poda', cor: '#1E8A5A', f: (x) => fmtN(x.poda) },
  chi: { n: 'CHI perdido', cor: '#1A4468', f: (x) => fmtN(Math.round(x.chi)) },
};
function desenharAlim(v) {
  const box = $('#mg-alim'); const st = MISC.alim; const k = st.ord;
  const ord = v.alim.slice().sort((a, b) => b[k] - a[k] || b.arv - a.arv);
  const lista = st.todos ? ord : ord.slice(0, 10);
  const mx = Math.max(1, ...ord.map((x) => x[k]));
  const top = (c) => new Set(v.alim.slice().sort((a, b) => b[c] - a[c]).slice(0, 10).map((x) => x.a));
  const comum = [...top('arv')].filter((a) => top('poda').has(a)).length;
  const tF = top('arv'); const somaTop = (set, c) => v.alim.filter((x) => set.has(x.a)).reduce((s, x) => s + x[c], 0);
  const totArv = v.alim.reduce((s, x) => s + x.arv, 0); const totPoda = v.alim.reduce((s, x) => s + x.poda, 0);
  box.innerHTML = `<div style="display:flex;align-items:center;gap:6px"><h3 style="margin:0">Alimentadores: ocorrências por árvore × miscelâneas de poda</h3>
      ${dica('Nota do agente de IA', `${comum ? `${comum} dos 10 alimentadores com mais ocorrências por árvore também estão entre os 10 com mais miscelâneas de poda.` : 'Nenhum alimentador está ao mesmo tempo entre os 10 com mais ocorrências por árvore e os 10 com mais miscelâneas de poda.'} Os 10 com mais ocorrências por árvore somam ${pct(somaTop(tF, 'arv'), totArv)} delas e recebem ${pct(somaTop(tF, 'poda'), totPoda)} das miscelâneas de poda. Só entram as miscelâneas ligadas a um trafo: uma base que registra mal pode aparecer com pouca poda por falta de registro.`)}</div>
    <div class="cap" style="margin-top:3px">No ano · escolha por qual coluna ordenar</div>
    <div class="mseg">${Object.entries(ALIM_CRIT).map(([c, x]) => `<button class="fchip ${c === k ? 'on' : ''}" data-o="${c}">${x.n}</button>`).join('')}</div>
    <div class="mdefs"><span><b style="color:#C0392B">Ocorrências por árvore:</b> interrupções não programadas causadas por árvore</span><span><b style="color:#1A4468">CHI perdido:</b> clientes × horas sem energia nessas ocorrências</span><span><b style="color:#1E8A5A">Miscelâneas de poda:</b> PODABT, PODAMT e PODADD no alimentador</span></div>
    <div style="overflow-x:auto"><div style="min-width:560px">
      <div class="mrk cab"><span>#</span><span>Alimentador</span><span></span><span class="num">Ocorrências por árvore</span><span class="num">CHI perdido</span><span class="num">Miscelâneas de poda</span></div>
      ${lista.map((x, i) => `<div class="mrk"><span class="pos">${i + 1}º</span><div><b>${esc(x.a)}</b><div class="sub">${esc(x.b)}</div></div>
        <div class="tr"><div style="width:${(100 * x[k]) / mx}%;background:${ALIM_CRIT[k].cor}"></div></div>
        <span class="num ${k === 'arv' ? 'on' : ''}" style="color:#C0392B">${fmtN(x.arv)}</span><span class="num ${k === 'chi' ? 'on' : ''}">${fmtN(Math.round(x.chi))}</span><span class="num ${k === 'poda' ? 'on' : ''}" style="color:#17694A">${fmtN(x.poda)}</span></div>`).join('') || vazio('Sem alimentadores com dados.')}
    </div></div>
    ${ord.length > 10 ? `<div style="margin-top:10px"><button class="btn btn-mini" id="malim-todos">${st.todos ? ic('chevron-up') + ' Mostrar só os 10 primeiros' : ic('chevron-down') + ` Ver os ${ord.length} alimentadores`}</button></div>` : ''}`;
  $$('[data-o]', box).forEach((b) => { b.onclick = () => { st.ord = b.dataset.o; desenharAlim(v); }; });
  const t = $('#malim-todos', box); if (t) t.onclick = () => { st.todos = !st.todos; desenharAlim(v); };
}

/* =====================================================================
   2. Tipos de serviço
   ===================================================================== */
function mTipos(corpo, v) {
  const tot = Object.entries(v.tipos).map(([c, m]) => ({ c, n: m.reduce((a, x) => a + x, 0), m })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const soma = tot.reduce((a, x) => a + x.n, 0); const top = tot.slice(0, 12); const mx = top[0]?.n || 1;
  const poda = tot.filter((x) => MISC_PODAS.includes(x.c)).reduce((a, x) => a + x.n, 0);
  const top5 = tot.slice(0, 5).map((x) => x.c); const cores = ['#1A4468', '#2A6BB0', '#7FB8E8', '#B8862E', '#1E8A5A', '#9AA8B8'];
  const porBase = v.bases.map((b) => { const t = MISC.porBase[b].tipos || {}; const s = (c) => (t[c] || []).reduce((a, x) => a + x, 0);
    const all = Object.keys(t).reduce((a, c) => a + s(c), 0); return { b, all, seg: [...top5.map(s), all - top5.reduce((a, c) => a + s(c), 0)] }; });
  const ma = mesAtual(v);
  corpo.innerHTML = `<div class="grade g4">
      ${mKpi('Serviço mais feito', esc(top[0]?.c || '—'), top[0] ? `${pct(top[0].n, soma)} das miscelâneas (${fmtN(top[0].n)})` : '', 'navy')}
      ${mKpi('Miscelâneas de poda', nAnim(pctN(poda, soma), '%'), `${fmtN(poda)} de PODABT, PODAMT e PODADD`, 'ok')}
      ${mKpi('Os 5 serviços mais feitos', nAnim(pctN(tot.slice(0, 5).reduce((a, x) => a + x.n, 0), soma), '%'), 'do total de miscelâneas')}
      ${mKpi('Tipos de serviço usados', nAnim(tot.length), 'códigos diferentes no ano')}</div>
    <div class="grade g2" style="margin-top:14px">
      <div class="card entra"><h3>Serviços mais feitos</h3><div class="cap">Quantidade de miscelâneas por código, no ano</div>
        ${top.map((x) => `<div class="barra-h"><div class="l">${esc(x.c)}</div><div class="trilho"><div style="width:${(100 * x.n) / mx}%;background:${MISC_PODAS.includes(x.c) ? 'var(--ok)' : 'var(--navy-3)'}"></div></div><div class="v">${fmtN(x.n)}</div></div>`).join('')}
        <div class="mleg"><span><i style="background:var(--ok)"></i>Poda</span><span><i style="background:var(--navy-3)"></i>Outros serviços</span></div></div>
      <div class="card entra"><h3>O que cada base faz</h3><div class="cap">% das miscelâneas da base por serviço</div>
        ${porBase.map((x) => `<div class="mlinha"><b>${esc(x.b)}</b><div class="mpilha" style="height:16px">${x.seg.map((n, i) => (n ? `<div style="flex:${n};background:${cores[i]}" title="${esc(i < 5 ? top5[i] : 'Outros')}: ${fmtN(n)}"></div>` : '')).join('')}</div>
          <div class="v"><b>${fmtN(x.all)}</b> <span>miscelâneas</span></div></div>`).join('')}
        <div class="mleg">${[...top5, 'Outros'].map((c, i) => `<span><i style="background:${cores[i]}"></i>${esc(c)}</span>`).join('')}</div></div></div>
    <div class="card entra" style="margin-top:14px"><h3>Os 5 serviços mais feitos, mês a mês</h3><div class="cap">Quantidade de miscelâneas</div><div class="graf"><canvas id="mt-mes"></canvas></div></div>
    ${mSec('users', 'Serviços por equipe', 'clique no título da coluna para ordenar')}
    <div class="filtros"><div class="campo" style="flex:3"><label>Buscar equipe</label><input class="input" id="mt-q" value="${esc(MISC.eqs.q)}" placeholder="Ex.: PI-FAO"></div></div>
    <div id="mt-eq"></div>`;
  grafico($('#mt-mes'), { type: 'line', data: { labels: MISC_MESES.slice(0, ma + 1), datasets: tot.slice(0, 5).map((x, i) => ({ label: x.c, data: x.m.slice(0, ma + 1), borderColor: cores[i], backgroundColor: cores[i], tension: 0.3, pointRadius: 3 })) },
    options: { plugins: { legend: { position: 'bottom' } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EDF1F6' } } } } });
  const cols = tot.slice(0, 6).map((x) => x.c);
  const desenhar = () => {
    const g = {}; v.equipesCod.forEach((r) => { const e = (g[r.e] ||= { e: r.e, nb: {}, tot: 0 }); e[r.c] = (e[r.c] || 0) + r.n; e.tot += r.n; e.nb[r.b] = (e.nb[r.b] || 0) + r.n; });
    Object.values(g).forEach((x) => { x.b = Object.entries(x.nb).sort((a, b) => b[1] - a[1])[0][0]; });
    const q = norm(MISC.eqs.q); const k = MISC.eqs.ord;
    const L = Object.values(g).filter((x) => !q || norm(x.e).includes(q) || norm(x.b).includes(q)).sort((a, b) => (b[k] || 0) - (a[k] || 0));
    $('#mt-eq').innerHTML = `<div class="card" style="padding:0"><div class="tw" style="border:0;max-height:520px"><table><thead><tr><th>Equipe</th><th>Base</th>
      ${['tot', ...cols].map((c) => `<th class="ord num" data-k="${esc(c)}">${c === 'tot' ? 'Total' : esc(c)}${k === c ? '<span class="ar">▼</span>' : ''}</th>`).join('')}<th class="num">Outros</th></tr></thead>
      <tbody>${L.map((x) => `<tr><td><b>${esc(x.e)}</b></td><td>${esc(x.b)}</td><td class="num"><b>${fmtN(x.tot)}</b></td>${cols.map((c) => `<td class="num">${x[c] ? fmtN(x[c]) : '<span class="muted">0</span>'}</td>`).join('')}
        <td class="num">${fmtN(x.tot - cols.reduce((a, c) => a + (x[c] || 0), 0))}</td></tr>`).join('') || `<tr><td colspan="${cols.length + 4}">${vazio('Nenhuma equipe com esse nome.')}</td></tr>`}</tbody></table></div></div>`;
    $('#mt-eq thead').onclick = (e) => { const th = e.target.closest('[data-k]'); if (th) { MISC.eqs.ord = th.dataset.k; desenhar(); } };
  };
  let h; $('#mt-q').oninput = (e) => { clearTimeout(h); h = setTimeout(() => { MISC.eqs.q = e.target.value; desenhar(); }, 200); };
  desenhar();
}

/* =====================================================================
   3. Efetividade por componente
   ===================================================================== */
function mEfet(corpo, v) {
  const E = v.efet; const c = (s) => E.filter((x) => x.st === s).length;
  const acomp = E.filter((x) => x.st !== 'obs').length;
  const f = MISC.efet; const cods = [...new Set(E.map((x) => x.cod))].sort();
  const cp = v.comp; const evit = cp.eArv - cp.arv;
  corpo.innerHTML = `<div class="grade g5">
      ${mKpi('Reincidentes acompanhados', nAnim(acomp), 'trafos com os 90 dias depois completos', 'navy',
        dica('Reincidentes acompanhados', 'Trafos que receberam uma miscelânea quando estavam reincidentes (2 ou mais ocorrências nos 90 dias antes). Contamos as ocorrências do trafo e da chave que o protege, 90 dias antes e 90 dias depois do serviço.'))}
      ${['resolveu', 'melhorou', 'continua'].map((s) => mKpi(MISC_ST[s].n, `<span style="color:${MISC_ST[s].cor}">${nAnim(c(s))}</span>`, `${pct(c(s), acomp)} · ${MISC_ST[s].d}`, s === 'continua' ? 'bad' : s === 'resolveu' ? 'ok' : '')).join('')}
      ${mKpi('Em observação', `<span style="color:var(--warn)">${nAnim(c('obs'))}</span>`, MISC_ST.obs.d, 'warn')}</div>
    <div class="grade g21" style="margin-top:14px">
      <div>
        <div class="filtros">
          <div class="campo"><label>Situação</label><select class="input ${f.st ? 'ativo' : ''}" id="me-st"><option value="">Todas</option>${Object.entries(MISC_ST).map(([k, x]) => `<option value="${k}" ${f.st === k ? 'selected' : ''}>${x.n}</option>`).join('')}</select></div>
          <div class="campo"><label>Serviço</label><select class="input ${f.cod ? 'ativo' : ''}" id="me-cod"><option value="">Todos</option>${cods.map((k) => `<option ${f.cod === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
          <div class="campo" style="flex:2.4"><label>Buscar</label><input class="input ${f.q ? 'ativo' : ''}" id="me-q" value="${esc(f.q)}" placeholder="Componente, alimentador, equipe, município…"></div>
          <button class="btn limpar" id="me-xls" title="Exportar a lista para Excel">${ic('file-spreadsheet')}</button></div>
        <div id="me-tab"></div></div>
      <div class="card entra"><div style="display:flex;align-items:center;gap:6px"><h3 style="margin:0">Comparado a reincidentes parecidos sem miscelânea</h3>
          ${dica('Como comparamos', 'Para cada trafo reincidente atendido, olhamos trafos da mesma base, na mesma data, com o mesmo número de ocorrências antes, a última ocorrência na mesma faixa de dias e o mesmo histórico no ano anterior, sem miscelânea a até 500 m. Esses trafos podem ter recebido outras ações; só não receberam miscelânea.')}</div>
        <div class="cap" style="margin-top:3px">${fmtN(cp.n)} trafos atendidos com um par parecido · 90 dias depois do serviço</div>
        ${cp.n ? `<div class="mcomp"><div class="${cp.arv < cp.eArv ? 'bom' : ''}"><div class="small"><b>Ocorrências por árvore</b></div><div class="n">${fmtN(cp.arv)}</div><div class="small">nos parecidos: <b>${fmtN(Math.round(cp.eArv))}</b></div>
            <div class="small" style="font-weight:700;margin-top:4px">${cp.eArv ? (cp.arv <= cp.eArv ? `${pct(cp.eArv - cp.arv, cp.eArv)} a menos` : `${pct(cp.arv - cp.eArv, cp.eArv)} a mais`) : '—'}</div></div>
          <div><div class="small"><b>Todas as ocorrências</b></div><div class="n">${fmtN(cp.tot)}</div><div class="small">nos parecidos: <b>${fmtN(Math.round(cp.eTot))}</b></div>
            <div class="small" style="font-weight:700;margin-top:4px">${cp.eTot ? (Math.abs(cp.tot - cp.eTot) / cp.eTot < 0.05 ? 'praticamente igual' : cp.tot < cp.eTot ? `${pct(cp.eTot - cp.tot, cp.eTot)} a menos` : `${pct(cp.tot - cp.eTot, cp.eTot)} a mais`) : '—'}</div></div></div>
          ${evit > 0 ? `<div class="ok-box" style="margin:12px 0 0">Cerca de <b>${fmtN(Math.round(evit))}</b> ocorrências por árvore a menos, ≈ <b>${fmtN(Math.round(evit * cp.chiMed))}</b> de CHI ${dica('CHI evitado', 'Ocorrências por árvore a menos que nos trafos parecidos, vezes o CHI médio de uma ocorrência por árvore nas bases escolhidas. É uma estimativa.')}</div>` : ''}`
          : vazio('Ainda não há trafos atendidos com 90 dias completos.', 'hourglass')}
        <h3 style="margin-top:18px">Situação por base</h3><div class="cap">Trafos reincidentes acompanhados</div>
        ${v.bases.map((b) => { const l = E.filter((x) => x.b === b && x.st !== 'obs'); const n = l.length || 1;
          return `<div class="mlinha" style="grid-template-columns:130px minmax(0,1fr) 44px"><b>${esc(b)}</b><div class="mpilha">${['resolveu', 'melhorou', 'continua'].map((s) => { const k = l.filter((x) => x.st === s).length; return k ? `<div style="flex:${k};background:${MISC_ST[s].cor}" title="${MISC_ST[s].n}: ${k}"></div>` : ''; }).join('')}</div><div class="v"><b>${fmtN(l.length)}</b></div></div>`; }).join('')}
        <div class="mleg">${['resolveu', 'melhorou', 'continua'].map((s) => `<span><i style="background:${MISC_ST[s].cor}"></i>${MISC_ST[s].n}</span>`).join('')}</div></div></div>`;
  const lista = () => { const q = norm(f.q); return E.filter((x) => (!f.st || x.st === f.st) && (!f.cod || x.cod === f.cod) && (!q || norm([x.disp, x.alim, x.equipe, x.mun, x.b].join(' ')).includes(q)))
    .sort((a, b) => (b.st === 'continua') - (a.st === 'continua') || b.antes - a.antes || b.depois - a.depois); };
  const desenhar = () => {
    const L = lista(); const P = 50; const pags = Math.max(1, Math.ceil(L.length / P)); if (f.pag >= pags) f.pag = pags - 1;
    const pg = L.slice(f.pag * P, (f.pag + 1) * P);
    $('#me-tab').innerHTML = `<div class="card" style="padding:0"><div class="tw" style="border:0;max-height:620px"><table><thead><tr><th>Componente</th><th>Base</th><th>Alimentador</th><th>Serviço</th><th>Data</th>
        <th class="num">Ocorrências antes</th><th class="num">Ocorrências depois</th><th>Situação</th></tr></thead>
      <tbody>${pg.map((x) => { const k = x.disp + '|' + x.data; return `<tr class="lin ${MISC.efet.aberto === k ? 'sel' : ''}" data-k="${esc(k)}"><td><b>${esc(x.disp)}</b></td><td>${esc(x.b)}</td><td>${esc(x.alim)}</td><td>${esc(x.cod)}</td><td>${dataBR(x.data)}</td>
        <td class="num">${fmtN(x.antes)}</td><td class="num"><b>${fmtN(x.depois)}</b></td><td><span class="tag ${MISC_ST[x.st].tag}">${MISC_ST[x.st].n}</span></td></tr>
        ${MISC.efet.aberto === k ? `<tr class="det"><td colspan="8">${detalheEfet(x)}</td></tr>` : ''}`; }).join('') || `<tr><td colspan="8">${vazio('Nada com esses filtros.', 'circle-check')}</td></tr>`}</tbody></table></div></div>
      <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${f.pag ? '' : 'disabled'}>‹</button> Página ${f.pag + 1} de ${pags} · ${fmtN(L.length)} componentes <button class="btn btn-mini" data-p="1" ${f.pag < pags - 1 ? '' : 'disabled'}>›</button>` : `${fmtN(L.length)} componentes`} · clique na linha para ver o detalhe</div>`;
    $('#me-tab tbody').onclick = (e) => { const tr = e.target.closest('tr.lin'); if (!tr) return; MISC.efet.aberto = MISC.efet.aberto === tr.dataset.k ? null : tr.dataset.k; desenhar(); };
    $('#me-tab .pager').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { f.pag += Number(b.dataset.p); desenhar(); } };
  };
  const filtro = (id, k) => { $(id).onchange = (e) => { f[k] = e.target.value; f.pag = 0; e.target.classList.toggle('ativo', !!f[k]); desenhar(); }; };
  filtro('#me-st', 'st'); filtro('#me-cod', 'cod');
  let h; $('#me-q').oninput = (e) => { clearTimeout(h); h = setTimeout(() => { f.q = e.target.value; f.pag = 0; e.target.classList.toggle('ativo', !!f.q); desenhar(); }, 250); };
  $('#me-xls').onclick = () => {
    const rows = lista().map((x) => ({ 'Componente': x.disp, 'Base': x.b, 'Alimentador': x.alim, 'Município': x.mun, 'Serviço': x.cod, 'Equipe': x.equipe, 'Data': x.data,
      'Ocorrências 90 dias antes': x.antes, 'Ocorrências 90 dias depois': x.depois, 'Por árvore antes': x.arvA, 'Por árvore depois': x.arvD, 'CHI antes': x.chiA, 'CHI depois': x.chiD, 'Situação': MISC_ST[x.st].n }));
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Efetividade');
    XLSX.writeFile(wb, `Efetividade miscelaneas ${(v.ref || '').replace(/-/g, '')}.xlsx`);
  };
  desenhar();
}
function detalheEfet(x) {
  const pos = (d) => Math.max(1, Math.min(99, ((d + 90) / 180) * 100));
  const pts = (x.dias || []).map((d) => `<div class="p" style="left:${pos(d)}%;background:${d <= 0 ? '#7A8BA0' : '#C0392B'}" title="${d <= 0 ? -d + ' dias antes' : d + ' dias depois'}"></div>`).join('');
  const mc = Math.max(1, ...(x.causas || []).map((c) => c[1]));
  const indic = x.st === 'continua' ? '<div class="erro-box" style="margin:10px 0 0">Continua desligando: vale mandar para a carteira de defeitos ou para o bot de reincidências, que cobra diagnóstico e ação.</div>'
    : x.st === 'obs' ? '<div class="nota-topo" style="margin:10px 0 0">Serviço recente: a situação fecha quando completar 90 dias.</div>' : '';
  return `<div class="det-grade"><div><div class="f"><b>${esc(x.disp)}</b> · ${esc(x.alim)} · ${esc(titulo(x.mun))} · base ${esc(x.b)}</div>
      <div class="f">Miscelânea <b>${esc(x.cod)}</b> em ${dataBR(x.data)} pela equipe ${esc(x.equipe)}</div>
      <div class="mtl"><div class="a"></div><div class="d"></div><div class="m"></div>${pts}</div>
      <div class="small" style="display:flex;justify-content:space-between"><span><b>${x.antes}</b> ocorrências nos 90 dias antes (${x.arvA} por árvore)</span><span><b style="color:var(--bad)">${x.depois}</b> nos 90 dias depois (${x.arvD} por árvore)</span></div>${indic}</div>
    <div><div class="f"><b>Causas depois do serviço</b></div>${(x.causas || []).length ? x.causas.map(([c, n]) => `<div class="barra-h" style="grid-template-columns:150px 1fr 30px"><div class="l" title="${esc(c)}">${esc(c)}</div><div class="trilho"><div style="width:${(100 * n) / mc}%;background:var(--bad)"></div></div><div class="v">${n}</div></div>`).join('') : '<div class="small muted">Nenhuma ocorrência depois do serviço.</div>'}
      <div class="f" style="margin-top:8px">CHI: ${fmtN(x.chiA)} antes · ${fmtN(x.chiD)} depois</div></div></div>`;
}

/* =====================================================================
   4. Pontos de atenção
   ===================================================================== */
const indicacao = (x) => (x.arv * 2 >= x.n ? 'Poda' : 'Inspeção');
function mAtencao(corpo, v) {
  const A = v.aten.map((x) => ({ ...x, ind: indicacao(x) })); const f = MISC.aten;
  const comArv = A.filter((x) => x.arv > 0).length; const chi = A.reduce((a, x) => a + x.chi, 0);
  const semLoc = v.misc - v.loc;
  corpo.innerHTML = `<div class="grade g4">
      ${mKpi('Reincidentes sem miscelânea', `<span style="color:var(--bad)">${nAnim(A.length)}</span>`, `2 ou mais ocorrências nos 90 dias até ${dataBR(v.ref)} e nenhuma miscelânea a até 500 m em 12 meses`, 'bad',
        dica('Reincidentes sem miscelânea', `Trafos com 2 ou mais ocorrências (no trafo ou na chave que o protege) entre ${dataBR(new Date(Date.parse(v.ref) - 89 * 864e5).toISOString().slice(0, 10))} e ${dataBR(v.ref)}, sem nenhuma miscelânea localizada a até 500 m nos 12 meses até essa data.`))}
      ${mKpi('Com ocorrência por árvore', nAnim(comArv), `${pct(comArv, A.length)} deles: onde a poda tem mais chance de resultado`, 'ok')}
      ${mKpi('CHI perdido neles', nAnim(Math.round(chi)), `nos 90 dias até ${dataBR(v.ref)}`, 'navy')}
      ${mKpi('Miscelâneas sem trafo achado', nAnim(pctN(semLoc, v.misc), '%'), `${fmtN(semLoc)} miscelâneas: podem ter ido a alguns destes trafos sem a gente saber`, 'warn')}</div>
    ${mSec('list-details', 'Reincidentes que ainda não receberam miscelânea', 'ordem: mais ocorrências primeiro')}
    <div class="filtros">
      <div class="campo"><label>Indicação</label><select class="input ${f.ind ? 'ativo' : ''}" id="ma-ind"><option value="">Todas</option><option ${f.ind === 'Poda' ? 'selected' : ''}>Poda</option><option ${f.ind === 'Inspeção' ? 'selected' : ''}>Inspeção</option></select></div>
      <div class="campo" style="flex:3"><label>Buscar</label><input class="input ${f.q ? 'ativo' : ''}" id="ma-q" value="${esc(f.q)}" placeholder="Componente, alimentador, município…"></div>
      <button class="btn btn-ouro" id="ma-xls" style="flex:none">${ic('file-spreadsheet')} Exportar para programação</button></div>
    <div id="ma-tab"></div>
    <div class="small muted" style="margin-top:6px">Indicação: <b>Poda</b> quando metade ou mais das ocorrências recentes foi por árvore; senão, <b>Inspeção</b> para achar a causa.</div>`;
  const lista = () => { const q = norm(f.q); return A.filter((x) => (!f.ind || x.ind === f.ind) && (!q || norm([x.disp, x.alim, x.mun, x.b].join(' ')).includes(q))).sort((a, b) => b.n - a.n || b.chi - a.chi); };
  const desenhar = () => {
    const L = lista(); const P = 50; const pags = Math.max(1, Math.ceil(L.length / P)); if (f.pag >= pags) f.pag = pags - 1;
    $('#ma-tab').innerHTML = `<div class="card" style="padding:0"><div class="tw" style="border:0;max-height:640px"><table><thead><tr><th>Componente</th><th>Base</th><th>Alimentador</th><th>Município</th>
      <th class="num">Ocorrências 90 dias</th><th class="num">Por árvore</th><th class="num">CHI 90 dias</th><th>Última ocorrência</th><th>Indicação</th></tr></thead>
      <tbody>${L.slice(f.pag * P, (f.pag + 1) * P).map((x) => `<tr><td><b>${esc(x.disp)}</b></td><td>${esc(x.b)}</td><td>${esc(x.alim)}</td><td>${esc(titulo(x.mun))}</td>
        <td class="num"><b>${fmtN(x.n)}</b></td><td class="num">${fmtN(x.arv)}</td><td class="num">${fmtN(x.chi)}</td><td>${dataBR(x.ult)}</td>
        <td><span class="tag ${x.ind === 'Poda' ? 't-ok' : 't-blue'}">${x.ind}</span></td></tr>`).join('') || `<tr><td colspan="9">${vazio('Nenhum reincidente sem miscelânea com esses filtros.', 'circle-check')}</td></tr>`}</tbody></table></div></div>
      <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${f.pag ? '' : 'disabled'}>‹</button> Página ${f.pag + 1} de ${pags} · ${fmtN(L.length)} trafos <button class="btn btn-mini" data-p="1" ${f.pag < pags - 1 ? '' : 'disabled'}>›</button>` : `${fmtN(L.length)} trafos`}</div>`;
    $('#ma-tab .pager').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { f.pag += Number(b.dataset.p); desenhar(); } };
  };
  $('#ma-ind').onchange = (e) => { f.ind = e.target.value; f.pag = 0; e.target.classList.toggle('ativo', !!f.ind); desenhar(); };
  let h; $('#ma-q').oninput = (e) => { clearTimeout(h); h = setTimeout(() => { f.q = e.target.value; f.pag = 0; e.target.classList.toggle('ativo', !!f.q); desenhar(); }, 250); };
  $('#ma-xls').onclick = () => {
    const rows = lista().map((x) => ({ 'Componente': x.disp, 'Base': x.b, 'Alimentador': x.alim, 'Município': x.mun, 'Ocorrências nos últimos 90 dias': x.n,
      'Por árvore': x.arv, 'CHI 90 dias': x.chi, 'Última ocorrência': x.ult, 'Indicação': x.ind }));
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Pontos de atenção');
    XLSX.writeFile(wb, `Reincidentes sem miscelanea ${(v.ref || '').replace(/-/g, '')}.xlsx`);
  };
  desenhar();
}

/* =====================================================================
   5. Localização do registro
   ===================================================================== */
function mLocal(corpo, v) {
  const nl = v.misc - v.loc; const M = v.motivos; const ordem = ['gps', 'poste', 'longe', 'uc', 'nada'];
  const mxM = Math.max(1, ...ordem.map((k) => M[k] || 0));
  const ma = mesAtual(v);
  // equipes que gravam muitos serviços no mesmo ponto
  const gp = {}; v.locPontos.forEach((p) => { (gp[p.e] ||= { e: p.e, b: p.b, tot: p.tot, pts: [] }).pts.push(p); });
  const eqp = Object.values(gp).map((x) => ({ ...x, rep: x.pts.reduce((a, p) => a + p.n, 0) })).sort((a, b) => b.rep - a.rep).slice(0, 6);
  const eqs = v.locEquipes.filter((x) => x.tot >= 150).map((x) => ({ ...x, pc: x.ok / x.tot })).sort((a, b) => a.pc - b.pc).slice(0, 10);
  corpo.innerHTML = `<div class="grade g4">
      ${mKpi('Miscelâneas', nAnim(v.misc), 'concluídas no ano', 'navy')}
      ${mKpi('Ligadas a um trafo', nAnim(v.loc), `${pct(v.loc, v.misc)} · entram na efetividade`, 'ok')}
      ${mKpi('Não ligadas', `<span style="color:var(--bad)">${nAnim(nl)}</span>`, `${pct(nl, v.misc)} · ficam fora de todo o acompanhamento`, 'bad')}
      ${mKpi('Só com GPS repetido', nAnim(M.gps || 0), `${pct(M.gps || 0, nl)} das não ligadas`, 'warn',
        dica('GPS repetido', 'A miscelânea não traz poste nem UC, e a coordenada de GPS dela aparece em mais de 3 dias diferentes. Um serviço de campo não acontece no mesmo ponto dia após dia, então esse GPS não mostra onde a equipe trabalhou.'))}</div>
    <div class="card entra" style="margin-top:14px"><h3>Como ligamos a miscelânea a um trafo</h3><div class="cap">A primeira informação que dá um ponto é usada</div>
      <div class="mpassos"><div><div class="k">1</div><b>Equipamento citado</b>Número do trafo ou da chave na observação</div><div><div class="k">2</div><b>Poste</b>Poste informado e achado no cadastro de clientes</div>
        <div><div class="k">3</div><b>UC</b>Instalação informada, com coordenada no cadastro</div><div><div class="k">4</div><b>GPS confiável</b>Coordenada que aparece em até 3 dias</div>
        <div><div class="k">5</div><b>Trafo a até 300 m</b>Do ponto achado até um trafo em operação</div></div></div>
    <div class="grade g2" style="margin-top:14px">
      <div class="card entra"><h3>Por que não ligamos</h3><div class="cap">${fmtN(nl)} miscelâneas não ligadas, pelo ponto em que pararam</div>
        ${ordem.map((k) => `<div class="mlinha" style="grid-template-columns:230px minmax(0,1fr) 100px"><div><b>${MISC_MOTIVO[k].n}</b><div class="small muted">${MISC_MOTIVO[k].d}</div></div>
          <div class="mpilha"><div style="width:${Math.max(1, (100 * (M[k] || 0)) / mxM)}%;background:${MISC_MOTIVO[k].cor}"></div></div><div class="v"><b>${fmtN(M[k] || 0)}</b> <span>${pct(M[k] || 0, nl)}</span></div></div>`).join('')}
        <div class="nota-topo" style="margin-top:6px">${pct(M.gps || 0, nl)} das não ligadas não trazem poste nem UC. Isso se corrige no preenchimento em campo.</div></div>
      <div class="card entra"><h3>Não ligadas por base</h3><div class="cap">% das miscelâneas da base, por motivo</div>
        ${v.locBase.slice().sort((a, b) => (b.tot - (b.m.ok || 0)) / Math.max(1, b.tot) - (a.tot - (a.m.ok || 0)) / Math.max(1, a.tot)).map((x) => { const n = x.tot - (x.m.ok || 0);
          return `<div class="mlinha"><b>${esc(x.b)}</b><div class="mpilha" style="height:16px">${ordem.map((k) => (x.m[k] ? `<div style="width:${(100 * x.m[k]) / Math.max(1, x.tot)}%;background:${MISC_MOTIVO[k].cor}" title="${MISC_MOTIVO[k].curto}: ${fmtN(x.m[k])}"></div>` : '')).join('')}</div>
          <div class="v"><b>${pct(n, x.tot)}</b> <span>${fmtN(n)}</span></div></div>`; }).join('')}
        <div class="mleg">${ordem.slice(0, 4).map((k) => `<span><i style="background:${MISC_MOTIVO[k].cor}"></i>${MISC_MOTIVO[k].curto}</span>`).join('')}</div></div></div>
    <div class="grade g2" style="margin-top:14px">
      <div class="card entra"><h3>Equipes que gravam muitos serviços no mesmo ponto</h3><div class="cap">A barra é o total de miscelâneas da equipe no ano. Em vermelho, as gravadas com a mesma coordenada de GPS, dia após dia.</div>
        ${eqp.map((x) => `<div class="meq"><div class="t"><b>${esc(x.e)}</b><span class="small muted">${esc(x.b)} · ${fmtN(x.tot)} miscelâneas no ano</span><span class="p">${pct(x.rep, x.tot)} no mesmo lugar</span></div>
          <div class="mpilha">${x.pts.map((p, i) => `<div style="width:${(100 * p.n) / Math.max(1, x.tot)}%;background:${i ? '#E0675A' : '#C0392B'};border-right:2px solid #fff"></div>`).join('')}</div>
          <div class="chips">${x.pts.map((p) => `<span>${ic('map-pin-filled')} <b>${esc(titulo(p.mun))}</b>: ${fmtN(p.n)} serviços em ${fmtN(p.dias)} dias</span>`).join('')}</div></div>`).join('') || vazio('Nenhuma equipe com GPS repetido.', 'circle-check')}</div>
      <div class="card entra"><h3>Ligadas a um trafo, mês a mês</h3><div class="cap">% das miscelâneas do mês · a linha dourada é quanto do mês foi PODABT</div><div class="graf"><canvas id="ml-mes"></canvas></div>
        <div class="nota-topo" style="margin-top:8px">A PODABT é o serviço com pior registro: ${pct(v.podabt.ok, v.podabt.total)} delas foram ligadas a um trafo.</div></div></div>
    ${mSec('users', 'Equipes que mais precisam melhorar o registro', 'equipes com 150 miscelâneas ou mais, da menor % ligada para a maior')}
    <div class="card" style="padding:0"><div class="tw" style="border:0;max-height:none"><table><thead><tr><th>Equipe</th><th>Base</th><th class="num">Miscelâneas</th><th class="num">Ligadas a um trafo</th>
      <th class="num">GPS repetido</th><th class="num">Poste não achado</th><th class="num">Longe de trafo</th><th>O que cobrar</th></tr></thead>
      <tbody>${eqs.map((x) => `<tr><td><b>${esc(x.e)}</b></td><td>${esc(x.b)}</td><td class="num">${fmtN(x.tot)}</td><td class="num"><span class="tag ${x.pc >= 0.7 ? 't-ok' : x.pc >= 0.45 ? 't-warn' : 't-bad'}">${pct(x.ok, x.tot)}</span></td>
        <td class="num">${fmtN(x.gps)}</td><td class="num">${fmtN(x.poste)}</td><td class="num">${fmtN(x.longe)}</td><td class="small">${x.poste > x.gps / 2 ? 'Conferir o número do poste informado' : 'Informar poste ou UC em toda miscelânea'}</td></tr>`).join('') || `<tr><td colspan="8">${vazio('Nenhuma equipe com 150 miscelâneas ou mais.')}</td></tr>`}</tbody></table></div></div>
    <div style="margin-top:10px;display:flex;justify-content:flex-end"><button class="btn" id="ml-xls">${ic('file-spreadsheet')} Exportar todas as equipes</button></div>`;
  const pc = v.locMeses.total.map((t, i) => (t ? Math.round((100 * v.locMeses.ok[i]) / t) : null)).slice(0, ma + 1);
  const pd = v.mesesPoda.map((p, i) => (v.meses[i] ? Math.round((100 * p) / v.meses[i]) : null)).slice(0, ma + 1);
  grafico($('#ml-mes'), { type: 'bar', data: { labels: MISC_MESES.slice(0, ma + 1), datasets: [
    { type: 'bar', label: '% ligadas a um trafo', data: pc, backgroundColor: pc.map((x) => (x >= 50 ? '#2A6BB0' : '#C0392B')), borderRadius: 4, maxBarThickness: 30, order: 2 },
    { type: 'line', label: '% do mês que foi PODABT', data: pd, borderColor: '#E7B95B', backgroundColor: '#E7B95B', tension: 0.3, pointRadius: 3, order: 1 }] },
    options: { plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${c.raw}%` } } }, scales: { x: { grid: { display: false } }, y: { min: 0, max: 100, grid: { color: '#EDF1F6' }, ticks: { callback: (x) => x + '%' } } } } });
  $('#ml-xls').onclick = () => {
    const rows = v.locEquipes.slice().sort((a, b) => a.ok / a.tot - b.ok / b.tot).map((x) => ({ 'Equipe': x.e, 'Base': x.b, 'Miscelâneas': x.tot, 'Ligadas a um trafo': x.ok, '% ligadas': Math.round((100 * x.ok) / x.tot),
      'GPS repetido': x.gps, 'Poste não achado': x.poste, 'Longe de trafo': x.longe, 'UC não achada': x.uc, 'Sem identificação': x.nada }));
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Registro por equipe');
    XLSX.writeFile(wb, `Registro das miscelaneas por equipe ${(v.ref || '').replace(/-/g, '')}.xlsx`);
  };
}
