/* DOE · Telemóvel — os módulos montados no alçado: a lógica (24 dez 2026). Pura: sem DOM, testada em Node.
   Rotas (modulosObra.js): GET /movel/modulos?obra=, POST /movel/modulos (só marcar, desmarcar e registar) e /movel/modulos/foto.
   Sem rede, o que se marca e regista fica numa fila deste telemóvel (por conta) e segue por ordem; o servidor não grava duas vezes
   o mesmo pedido. A fotografia precisa de rede. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'));
  else raiz.DoeMovelMd = fabrica(raiz.DoeMovelDiario);
}(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  var OBRAS_NA_CACHE = 3, VALE = 60000;
  var PROBLEMAS = ['Peça danificada', 'Fixações e apertos', 'Alinhamento e nível', 'Vedantes e juntas', 'Falta material', 'Outra'];
  var PONTOS = ['Peça sem danos', 'Fixações e apertos', 'Alinhamento e nível', 'Vedantes e juntas'];
  /** Os pontos de um registo, iguais aos do computador (mdlPontos). */
  function pontos(tipo) {
    if (!tipo) return PONTOS.map(function (p) { return { nome: p, ok: true }; });
    var mau = tipo === 'Peça danificada' ? 'Peça sem danos' : tipo;
    return PONTOS.indexOf(mau) === -1 ? null : PONTOS.map(function (p) { return { nome: p, ok: p !== mau }; });
  }
  /** O que o PIE em vigor pede a cada módulo (CMOD05): alinhamento em todos e a completa na amostra. null: não há PIE que o peça, e valem os
      pontos de sempre. A mesma regra do computador (mdlPlano, modulos-obra-dados.js; paridade em qualidade-obra.test.js). */
  function plano(d, ids) {
    var pie = d && d.pie, imp = function (k) { return ((pie && pie.impressos) || []).filter(function (i) { return i.k === k; })[0]; }, A = imp('CMOD05A'), C = imp('CMOD05');
    if (!A && !C) return null;
    var mont = d.modulos.filter(function (m) { return !m.retirado && m.estado !== 'POR_MONTAR'; }), feitas = pie.completas || [], am = {}, falta = C ? Math.max(0, Math.ceil(mont.length * C.pc / 100) - feitas.length) : 0;
    var por = mont.filter(function (m) { return m.estado === 'SEM_REGISTO'; }).sort(function (a, b) { return String(a.montadoEm).localeCompare(String(b.montadoEm)) || a.ref.localeCompare(b.ref); });
    por.slice(0, falta).forEach(function (m) { am[m.id] = true; });
    var sobra = falta - por.length;
    var comp = ids.filter(function (id) { return C && (!A || am[id] || feitas.indexOf(id) !== -1 || (!por.some(function (m) { return m.id === id; }) && sobra-- > 0)); });
    var g = [{ k: 'CMOD05A', ids: ids.filter(function (id) { return comp.indexOf(id) === -1; }), i: A }, { k: 'CMOD05', ids: comp, i: C }].filter(function (x) { return x.ids.length; }), todos = [];
    [C, A].forEach(function (i) { (i ? i.pontos : []).forEach(function (q) { if (!todos.some(function (y) { return y.t === q.t; })) todos.push({ k: i.k, id: q.id, t: q.t }); }); });
    return { grupos: g.map(function (x) { return { k: x.k, ids: x.ids, pontos: x.i.pontos }; }), todos: todos };
  }
  /** O que se verifica, em linhas: uma por impresso (os da amostra dizem quais são). */
  function pontosTexto(d, ids) {
    var pl = plano(d, ids); if (!pl) return [PONTOS.join(' · ')];
    return pl.grupos.map(function (g) {
      var refs = pl.grupos.length > 1 && g.k === 'CMOD05' ? d.modulos.filter(function (m) { return g.ids.indexOf(m.id) >= 0; }).map(function (m) { return m.ref; }).join(', ') + ', inspeção completa: ' : '';
      return refs + g.pontos.map(function (q) { return q.t; }).join(' · ');
    });
  }
  function problemas(d) { var pl = plano(d, []); return pl ? pl.todos.map(function (q) { return q.t; }).concat(['Peça danificada', 'Falta material', 'Outra']) : PROBLEMAS; }
  /** Os registos de uns módulos: um só sem PIE, um por impresso com PIE (o servidor põe os pontos e a revisão). tipo: '' é conforme. */
  function registos(d, ids, tipo) {
    var pl = plano(d, ids), base = tipo ? { accao: 'registar', resultado: 'PROBLEMA', problemaTipo: tipo } : { accao: 'registar', resultado: 'OK' };
    if (!pl) { var pts = pontos(tipo); return [Object.assign(base, { ids: ids }, pts ? { pontos: pts } : {})]; }
    return pl.grupos.map(function (g) {
      var q = tipo ? g.pontos.filter(function (x) { return x.t === tipo; }).map(function (x) { return { k: g.k, id: x.id }; })[0] || pl.todos.filter(function (x) { return x.t === tipo; })[0] : null;
      return Object.assign({}, base, { ids: g.ids, pieId: d.pie.id, impresso: q ? q.k : g.k }, q ? { ponto: q.id } : {});
    });
  }
  /** O que a pessoa viu de cada módulo: o servidor não passa por cima do que mudou entretanto. */
  function visto(d, ids) {
    var de = {}; ((d && d.modulos) || []).forEach(function (m) { if (ids.indexOf(m.id) >= 0) de[m.id] = m.estado + '|' + (m.montadoEm || ''); });
    return de;
  }
  var ESTADOS = { POR_MONTAR: 'Por montar', SEM_REGISTO: 'Registo em falta', CONFORME: 'Conforme', PROBLEMA: 'Com problema', REPARADA: 'Reparada', SEM_REPARACAO: 'Sem reparação' };
  function grupo(m) { return m.estado === 'POR_MONTAR' ? 'por' : m.estado === 'SEM_REGISTO' ? 'falta' : m.estado === 'CONFORME' || m.estado === 'REPARADA' ? 'ok' : 'mau'; }

  function ler(deps, obra) { return D.pedir(deps, 'GET', '/movel/modulos?obra=' + encodeURIComponent(obra)); }
  function comando(deps, corpo) { return D.pedir(deps, 'POST', '/movel/modulos', corpo); }
  function porInstalar(r) { return !r.ok && (r.code === 'ROUTE_NOT_FOUND' || r.code === 'MODULOS_POR_INSTALAR' || r.code === 'TOKEN_DE_AMBITO'); }
  /** Vale a pena tentar outra vez mais tarde (sem rede, servidor em baixo, demasiados pedidos, sessão acabada). */
  function tentaDepois(r) { return !!(r.rede || r.status === 401 || r.status === 429 || r.status >= 500); }

  function guardar(cache, obra, d, agora) {
    var x = cache.md && typeof cache.md === 'object' ? cache.md : (cache.md = {});
    x[obra] = { data: JSON.parse(JSON.stringify(d, function (k, v) { return k === 'url' ? undefined : v; })), lidoEm: (agora || new Date()).toISOString() };
    Object.keys(x).sort(function (a, b) { return String(x[b].lidoEm).localeCompare(String(x[a].lidoEm)); }).slice(OBRAS_NA_CACHE).forEach(function (k) { delete x[k]; });
    return cache;
  }
  function de(cache, obra) { var x = cache && cache.md && cache.md[obra]; return x && x.data ? x : null; }

  /** A inspeção completa ficou feita? Com um problema só se afirma o ponto que falhou: os outros ficam por verificar (pieDaMontagem, movelQualidade.js). */
  function completa(pie, k) {
    var i = k.impresso === 'CMOD05' && pie.impressos.filter(function (x) { return x.k === 'CMOD05'; })[0];
    return !!i && (k.resultado !== 'PROBLEMA' || (!!k.ponto && i.pontos.length < 2));
  }
  /** O que o servidor disse, com o que ainda está por enviar por cima (cópia; não mexe na original). */
  function comFila(d, fila) {
    if (!d) return null;
    var c = JSON.parse(JSON.stringify(d)), por = {};
    (c.modulos || []).forEach(function (m) { por[m.id] = m; });
    (fila || []).forEach(function (q) {
      var k = q.corpo; if (!k || k.obraId !== c.obraId) return;
      (k.ids || []).forEach(function (id) {
        var m = por[id]; if (!m) return;
        if (k.accao === 'marcar' && m.estado === 'POR_MONTAR') { m.estado = 'SEM_REGISTO'; m.montadoEm = k.data; }
        else if (k.accao === 'desmarcar') { m.estado = 'POR_MONTAR'; m.montadoEm = null; m.problemaTipo = ''; m.problemaNota = ''; }
        else if (k.accao === 'registar') { m.estado = k.resultado === 'PROBLEMA' ? 'PROBLEMA' : 'CONFORME'; m.problemaTipo = k.problemaTipo || ''; m.problemaNota = k.nota || ''; if (c.pie) { c.pie.completas = c.pie.completas.filter(function (x) { return x !== id; }); if (completa(c.pie, k)) c.pie.completas.push(id); } }
        m.porEnviar = true;
      });
    });
    return c;
  }
  function vivos(d) { return ((d && d.modulos) || []).filter(function (m) { return !m.retirado; }); }
  function resumo(d) {
    var l = vivos(d), r = { total: l.length, montados: 0, por: 0, ok: 0, falta: 0, mau: 0 };
    l.forEach(function (m) { r[grupo(m)]++; if (m.estado !== 'POR_MONTAR') r.montados++; });
    return r;
  }
  function textoResumo(r) {
    if (r.falta) return r.falta + (r.falta === 1 ? ' módulo montado sem registo' : ' módulos montados sem registo');
    return r.montados + ' de ' + r.total + ' módulos montados' + (r.mau ? ', ' + r.mau + ' com problema' : '');
  }
  /** Os alçados com módulos, pela ordem do servidor. */
  function alcados(d) { var com = {}; vivos(d).forEach(function (m) { com[m.alcadoId] = true; }); return ((d && d.alcados) || []).filter(function (a) { return !a.retirado && com[a.id]; }); }
  /** A grelha de um alçado: as linhas de cima para baixo, como se vê a fachada. */
  function grelha(d, a) {
    var por = {}; vivos(d).forEach(function (m) { if (m.alcadoId === a.id) por[m.linha + ':' + m.coluna] = m; });
    var linhas = [];
    for (var l = a.pisos - 1; l >= 0; l--) {
      var c = []; for (var k = 0; k < a.colunas; k++) c.push(por[l + ':' + k] || null);
      linhas.push({ piso: (a.pisoBase || 0) + l, celulas: c });
    }
    return linhas;
  }
  /** «1040 a 1045, B.01-2043»: os números escritos, contra os módulos da obra → { ids, achados, fora, jaEstavam }. */
  function lerNumeros(texto, d) {
    var l = vivos(d), porRef = {}, porNum = {};
    l.forEach(function (m) { porRef[m.ref.toLowerCase()] = m; (porNum[m.numero] = porNum[m.numero] || []).push(m); });
    var r = { ids: [], achados: [], fora: [], jaEstavam: [] }, visto = {}, tipo = '';
    function junta(m, escrito) {
      if (!m) { r.fora.push(escrito); return; }
      if (visto[m.id]) return; visto[m.id] = true;
      if (m.estado === 'POR_MONTAR') { r.ids.push(m.id); r.achados.push(m.ref); } else r.jaEstavam.push(m.ref);
    }
    function um(t, n) { if (t) return porRef[(t + '-' + n).toLowerCase()]; var x = porNum[n] || []; return x.length === 1 ? x[0] : null; }
    String(texto || '').replace(/(\d)\s+a\s+(?=[A-Za-z0-9.]*-?\d)/gi, '$1~').split(/[\s,;]+/).forEach(function (bocado) {
      if (!bocado) return;
      var p = bocado.split('~'), ult = function (s) { var i = s.lastIndexOf('-'); return i < 0 ? { t: '', n: s } : { t: s.slice(0, i), n: s.slice(i + 1) }; };
      var a = ult(p[0]), b = p.length > 1 ? ult(p[1]) : null;
      if (a.t) tipo = a.t;
      if (!/^\d{1,8}$/.test(a.n) || (b && !/^\d{1,8}$/.test(b.n))) { r.fora.push(bocado.replace('~', ' a ')); return; }
      var de = +a.n, ate = b ? +b.n : de;
      if (ate < de || ate - de > 399) { r.fora.push(bocado.replace('~', ' a ')); return; }
      for (var i = de; i <= ate; i++) { var n = a.n.length > String(i).length ? ('00000000' + i).slice(-a.n.length) : String(i); junta(um(a.t, n) || (tipo ? um(tipo, n) : null), (a.t || tipo ? (a.t || tipo) + '-' : '') + n); }
    });
    return r;
  }
  return { PONTOS: PONTOS, pontos: pontos, plano: plano, pontosTexto: pontosTexto, problemas: problemas, registos: registos, visto: visto, VALE: VALE, PROBLEMAS: PROBLEMAS, ESTADOS: ESTADOS, grupo: grupo, ler: ler, comando: comando, porInstalar: porInstalar, tentaDepois: tentaDepois,
    guardar: guardar, de: de, comFila: comFila, vivos: vivos, resumo: resumo, textoResumo: textoResumo, alcados: alcados, grelha: grelha, lerNumeros: lerNumeros };
}));
