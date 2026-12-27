/* DOE · Telemóvel — os registos de qualidade da fábrica (24 dez 2026, protótipo aprovado pelo Pedro: qualidade/fabrica.html): a lógica, sem
   DOM. UMD como operario.js (self.DoeMovelQualidade no browser, require em Node). Quem é da Qualidade, o PIE em vigor de cada obra e em que
   ponto está cada peça decide-os o servidor (movelQualidade.js). Regras desta página:
   - a app não sabe que peças estão em fabrico: quem regista escreve os números (ou o que chegou) e a amostra conta sobre o que se juntou;
   - a peça só sai da lista com todos os pontos exigidos, com visto ou N/A (o servidor confere);
   - registar precisa de rede; o que está marcado numa peça fica neste telemóvel até se guardar. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'));
  else raiz.DoeMovelQualidade = fabrica(raiz.DoeMovelDiario);
}(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  if (!D) return null;
  var ROTA = '/movel/qualidade', LS = 'doeMovel.qualidade', LIMITE_COPIA = 400 * 1024, OUTRO = '_outro', POR_LOTE = 400;
  var ESTADOS = ['POR_FAZER', 'INCOMPLETA', 'CORRIGIR', 'VERIFICAR', 'CONFORME', 'SEM_REPARACAO'];
  var CODIGOS_RECUSA = ['SEM_QUALIDADE', 'SEM_PERFIL', 'CONTA_EXTERNA', 'PAPEL_SEM_ESCRITA'];
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

  // ── O servidor ──
  function ler(deps) { return D.pedir(deps, 'GET', ROTA); }
  function percurso(deps, id) { return D.pedir(deps, 'GET', ROTA + '/percurso?id=' + encodeURIComponent(id)); }
  function comando(deps, corpo) { return D.pedir(deps, 'POST', ROTA, corpo); }
  function foto(deps, id, n) { return D.pedir(deps, 'POST', ROTA + '/foto', { id: id, n: n }); }
  /** O que fazer com uma leitura que falhou: { tipo: 'rede' | 'fora' | 'login' | 'erro', texto }. `fora`: esta conta não tem estes registos. */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: '' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || c === 'QUALIDADE_POR_INSTALAR' || CODIGOS_RECUSA.indexOf(c) >= 0 || (r.status === 404 && !c)) return { tipo: 'fora', texto: '' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, revogado: !!m.revogado };
    return { tipo: 'erro', texto: 'Não consegui ler os registos de qualidade.' };
  }
  function limparPontos(l) { return lista(l).filter(function (p) { return obj(p) && txt(p.id) && txt(p.t); }).map(function (p) { return { id: p.id, g: txt(p.g), t: p.t }; }); }
  function limparReg(r) {
    if (!obj(r) || !txt(r.id) || ESTADOS.indexOf(r.estado) < 0) return null;
    return { id: r.id, impresso: txt(r.impresso), nome: txt(r.nome), estado: r.estado, pieId: txt(r.pieId), pieRevisao: txt(r.pieRevisao), exigidos: limparPontos(r.exigidos), pontos: obj(r.pontos) || {}, outro: r.outro === true,
      nota: txt(r.nota), por: txt(r.por), versao: r.versao, fotos: Number(r.fotos) || 0, em: txt(r.em) };
  }
  /** A cópia de uma leitura: só o que a página usa. null se a forma não se conhece. */
  function fundir(r) {
    if (!obj(r) || !Array.isArray(r.obras) || !txt(r.hoje)) return null;
    return { hoje: r.hoje, obras: r.obras.filter(function (o) { return obj(o) && txt(o.id); }).map(function (o) {
      var p = obj(o.pie);
      return { id: o.id, codigo: txt(o.codigo), nome: txt(o.nome), contagem: obj(o.contagem) || {}, registos: lista(o.registos).map(limparReg).filter(Boolean).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt', { numeric: true }); }),
        pie: p ? { id: txt(p.id), revisao: txt(p.revisao), impressos: lista(p.impressos).filter(obj).map(function (i) { return { k: txt(i.k), cod: txt(i.cod), nome: txt(i.nome), pc: Number(i.pc) || 0, pontos: limparPontos(i.pontos) }; }) } : null };
    }) };
  }
  function paraGuardar(contaId, data) { var t = JSON.stringify({ contaId: String(contaId), data: data }); return t.length <= LIMITE_COPIA ? t : ''; }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) ? fundir(o.data) : null;
  }

  // ── O que falta ──
  function obraDe(d, id) { return (d ? d.obras : []).filter(function (o) { return o.id === id; })[0] || null; }
  function regDe(d, id) { var r = null; (d ? d.obras : []).forEach(function (o) { o.registos.forEach(function (x) { if (x.id === id) r = x; }); }); return r; }
  function impressoDe(o, k) { return ((o && o.pie && o.pie.impressos) || []).filter(function (i) { return i.k === k; })[0] || null; }
  function eMaterial(k) { return k !== 'CMOD06'; }
  /** O que está por fazer num impresso: { pend, incompletas, porFazer, exige (quantas o PIE pede do que se juntou), falta, amostra: {id: true} }.
      A 100% são todas. Abaixo disso conta-se sobre o que se juntou aqui; as incompletas já começaram e contam. */
  function situacao(o, k) {
    var i = impressoDe(o, k), pend = (o ? o.registos : []).filter(function (r) { return r.impresso === k && (r.estado === 'POR_FAZER' || r.estado === 'INCOMPLETA'); });
    var inc = pend.filter(function (r) { return r.estado === 'INCOMPLETA'; }), por = pend.filter(function (r) { return r.estado === 'POR_FAZER'; }), ct = obj(o && o.contagem[k]) || {};
    var pc = i ? i.pc : 0, total = Math.max(Number(ct.total) || 0, pend.length), exige = pc >= 100 ? total : Math.ceil(total * pc / 100), am = {};
    var falta = Math.min(por.length, Math.max(0, exige - (Number(ct.comecadas) || 0)));
    por.slice(0, falta).forEach(function (r) { am[r.id] = true; });
    return { imp: i, pc: pc, pend: inc.concat(por), total: total, exige: exige, falta: falta + inc.length, amostra: am };
  }
  function comEstado(o, e) { return (o ? o.registos : []).filter(function (r) { return r.estado === e; }); }
  function feitas(o) { return (o ? o.registos : []).filter(function (r) { return r.estado === 'CONFORME' || r.estado === 'SEM_REPARACAO'; }).sort(function (a, b) { return b.em.localeCompare(a.em); }); }
  function faltaObra(o) {
    var n = comEstado(o, 'CORRIGIR').length + comEstado(o, 'VERIFICAR').length;
    ((o && o.pie && o.pie.impressos) || []).forEach(function (i) { n += situacao(o, i.k).falta; });
    return n;
  }
  function faltaTotal(d) { return (d ? d.obras : []).reduce(function (a, o) { return a + faltaObra(o); }, 0); }
  function pede(pc) { return pc >= 100 ? 'Todas as peças' : 'Amostra de ' + pc + '%'; }
  /** A frase por baixo do título da lista, sem inventar: o que o PIE pede do que se juntou. */
  function fraseLista(s, k) {
    var pecas = eMaterial(k) ? ['registo', 'registos'] : ['peça', 'peças'];
    if (!s.total) return '';
    if (s.pc >= 100) return 'O PIE pede todas.';
    return 'O PIE pede ' + s.pc + '%: ' + pl(s.exige, pecas[0], pecas[1]) + ' de ' + s.total + ' que juntaste aqui.' + (s.falta ? '' : ' Já está: o resto é opcional.');
  }

  // ── Os números das peças ──
  /** «C.01-4559 a 4567, 4570» → { pecas: [{ tipo, numero }], fora: [o que não se percebeu] }. O tipo segue de um número para o seguinte. */
  function lerPecas(texto) {
    var r = { pecas: [], fora: [] }, visto = {}, tipo = '';
    String(texto || '').replace(/(\d)\s*(?:\ba\b|–)\s*(?=[A-Za-z0-9.]*-?\d)/gi, '$1~').split(/[\s,;]+/).forEach(function (b) {
      if (!b) return;
      var p = b.split('~').map(function (s) { var i = s.lastIndexOf('-'); return i < 0 ? { t: '', n: s } : { t: s.slice(0, i).toUpperCase(), n: s.slice(i + 1) }; }), a = p[0], z = p[1] || null;
      if (p.length > 2 || !/^\d{1,8}$/.test(a.n) || !/^[A-Za-z0-9.]{0,12}$/.test(a.t) || (z && (!/^\d{1,8}$/.test(z.n) || (z.t && z.t !== a.t)))) { r.fora.push(b.replace(/~/g, ' a ')); return; }
      if (a.t) tipo = a.t;
      var de = +a.n, ate = z ? +z.n : de;
      if (ate < de || ate - de >= POR_LOTE) { r.fora.push(b.replace('~', ' a ')); return; }
      for (var i = de; i <= ate; i++) { var n = String(i); while (n.length < a.n.length) n = '0' + n; var ref = tipo + '-' + n; if (!visto[ref]) { visto[ref] = true; r.pecas.push({ tipo: tipo, numero: n }); } }
    });
    return r;
  }

  // ── Uma peça ──
  /** Os pontos de um registo: os da revisão com que começou; por começar, os do PIE em vigor. */
  function pontosDe(o, r) { if (r.pieId) return r.exigidos; var i = impressoDe(o, r.impresso); return i ? i.pontos : []; }
  function grupos(l) { var g = [], ult = null; l.forEach(function (p) { if (!ult || ult.g !== p.g) { ult = { g: p.g, l: [] }; g.push(ult); } ult.l.push(p); }); return g; }
  /** O que o ecrã mostra de uma peça. A verificar de novo só se vê o que estava para corrigir. */
  function ficha(o, r) {
    var todos = pontosDe(o, r), re = r.estado === 'VERIFICAR';
    return { re: re, pontos: re ? todos.filter(function (p) { return r.pontos[p.id] === 'x'; }) : todos };
  }
  /** As marcas com que a peça abre: { <ponto>: 'c' | 'na' | 'x', _outro: 'x' }. */
  function marcasDe(r) { var v = {}; if (r.estado === 'VERIFICAR') return v; Object.keys(r.pontos).forEach(function (k) { v[k] = r.pontos[k]; }); if (r.outro) v[OUTRO] = 'x'; return v; }
  function conta(f, vis) {
    var n = f.pontos.filter(function (p) { return vis[p.id] === 'c' || vis[p.id] === 'na'; }).length, x = f.pontos.filter(function (p) { return vis[p.id] === 'x'; }).length + (vis[OUTRO] === 'x' ? 1 : 0);
    return { n: n, x: x, tot: f.pontos.length };
  }
  function botao(f, vis) {
    var c = conta(f, vis);
    return c.x ? 'Marcar para corrigir (' + c.x + ')' : f.re ? 'Corrigido e verificado' : !c.n ? 'Tudo conforme' : c.n === c.tot ? 'Guardar' : 'Guardar (' + c.n + ' de ' + c.tot + ' vistos)';
  }
  /** O que ainda impede de guardar ('' = nada). temFoto: há uma fotografia nova, ou a peça já tinha uma. */
  function falta(vis, nota, temFoto) { if (vis[OUTRO] === 'x' && !String(nota || '').trim()) return 'Escreve o que está mal'; return Object.keys(vis).some(function (k) { return vis[k] === 'x'; }) && !temFoto ? 'Junta uma fotografia' : ''; }
  function nota(f, vis, fal) { var c = conta(f, vis); return c.x ? fal || 'Depois de corrigida, volta para verificar' : f.re ? '' : !c.n ? '«Tudo conforme» põe o visto em todos' : c.n < c.tot ? 'A peça fica por fazer até ter todos os pontos' : ''; }
  /** Os campos do comando «registar» de uma peça. Sem nada marcado, «Tudo conforme» põe o visto em todos; a verificar, o que não se voltou a apontar está corrigido. */
  function corpoRegistar(f, vis, txtNota) {
    var c = conta(f, vis), p = {}, todas = f.re || (!c.n && !c.x);
    f.pontos.forEach(function (x) { var v = vis[x.id] || (todas ? 'c' : ''); if (v) p[x.id] = v; });
    var o = { pontos: p, outro: vis[OUTRO] === 'x' }; if (String(txtNota || '').trim()) o.nota = String(txtNota).trim();
    return o;
  }
  /** Um registo por começar prende-se ao PIE em vigor: as marcas dadas noutra revisão não valem nesta. */
  function pieMudou(o, r, pieId) { return !r.pieId && !!(o && o.pie) && !!pieId && pieId !== o.pie.id; }
  function nomesMal(o, r) { var l = pontosDe(o, r).filter(function (p) { return r.pontos[p.id] === 'x'; }).map(function (p) { return p.t; }); if (r.nota) l.push(r.nota); else if (r.outro) l.push('Outra coisa'); return l.join(', '); }
  function subFeita(o, r) {
    if (r.estado === 'SEM_REPARACAO') return 'Sem reparação';
    var na = Object.keys(r.pontos).filter(function (k) { return r.pontos[k] === 'na'; }).length;
    return 'Conforme' + (na ? ' (' + na + ' N/A)' : '');
  }
  /** O que se diz depois de guardar. estado: o que o servidor devolveu. */
  function dito(nome, estado, f, corpo) {
    if (estado === 'CORRIGIR') return nome + ': marcada para corrigir';
    if (estado === 'INCOMPLETA') { var fal = f.pontos.length - Object.keys(corpo.pontos).length; return nome + (f.re ? ': corrigida. Ainda há pontos por ver' : ': incompleta, ' + (fal === 1 ? 'falta 1 ponto' : 'faltam ' + fal + ' pontos')); }
    if (estado === 'VERIFICAR') return nome + ': falta verificar de novo';
    if (estado === 'SEM_REPARACAO') return nome + ': sem reparação';
    if (estado !== 'CONFORME') return nome + ': registo guardado';   // sem estado conhecido nunca se diz «conforme»
    return nome + (f.re ? ': corrigida e verificada' : ': conforme');
  }
  var ACCOES = { FABRICA_JUNTA: 'Entrou na lista', FABRICA_CONFORME: 'Conforme', FABRICA_INCOMPLETA: 'Incompleta', FABRICA_CORRIGIR: 'Para corrigir', FABRICA_CORRIGIDA: 'Já está corrigida', FABRICA_SEM_REPARACAO: 'Sem reparação', FABRICA_RETIRADA: 'Tirada da lista' };
  function linhasPercurso(per) {
    return lista(per).filter(obj).map(function (e) {
      var mal = lista(e.pontos).filter(function (p) { return p.v === 'x'; }).map(function (p) { return p.nome; }), v = lista(e.pontos).filter(function (p) { return p.v === 'c' || p.v === 'na'; }).length;
      var sub = e.accao === 'FABRICA_INCOMPLETA' ? v + ' de ' + e.pontos.length + ' pontos vistos' : e.accao === 'FABRICA_CORRIGIR' ? mal.concat(e.nota ? [e.nota] : []).join(', ') : e.accao === 'FABRICA_CORRIGIDA' ? txt(e.nota) : '';
      return { titulo: ACCOES[e.accao] || 'Registo', sub: sub, quem: [txt(e.nome), txt(e.pieRevisao)].filter(Boolean).join(' · '), em: txt(e.em), fotos: lista(e.fotos) };
    }).reverse();
  }
  return { ROTA: ROTA, LS: LS, OUTRO: OUTRO, POR_LOTE: POR_LOTE, pl: pl, ler: ler, percurso: percurso, comando: comando, foto: foto, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, obraDe: obraDe, regDe: regDe, impressoDe: impressoDe,
    eMaterial: eMaterial, situacao: situacao, comEstado: comEstado, feitas: feitas, faltaObra: faltaObra, faltaTotal: faltaTotal, pede: pede, fraseLista: fraseLista, lerPecas: lerPecas, pontosDe: pontosDe, grupos: grupos, ficha: ficha, marcasDe: marcasDe,
    conta: conta, botao: botao, falta: falta, nota: nota, pieMudou: pieMudou, corpoRegistar: corpoRegistar, nomesMal: nomesMal, subFeita: subFeita, dito: dito, linhasPercurso: linhasPercurso };
}));
