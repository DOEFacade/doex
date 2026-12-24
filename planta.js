/* DOE · Telemóvel — a planta da obra: a lógica (24 dez 2026). Pura: sem DOM nem armazenamento, testada em Node.
   O desenho é planta-mapa.js (gerado da app) e os ecrãs são planta-ecra.js. Rotas (plantaObra.js): GET /movel/planta?obra= e
   POST /movel/planta (marcar ou tirar o sítio de um trabalho em falta ou de um bloqueio que já existe). O sítio de um registo novo
   segue com ele, na fila (`marca` no «criar»: trabalhos.js, bloqueios.js), e por isso também funciona sem rede. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./trabalhos.js'), require('./bloqueios.js'), require('./planta-mapa.js'));
  else raiz.DoeMovelPl = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelTf, raiz.DoeMovelBc, raiz.PobMapa);
}(typeof self !== 'undefined' ? self : this, function (D, T, B, M) {
  'use strict';
  var OBRAS_NA_CACHE = 3, VALE = 60000, VALE_URL = 50 * 60000;   // os endereços das imagens duram uma hora
  var TOM = { 'neg-t': 'neg', 'ama-t': 'ama', 'pos-t': 'pos', 'neu-t': 'neu' };

  function ler(deps, obra) { return D.pedir(deps, 'GET', '/movel/planta?obra=' + encodeURIComponent(obra)); }
  /** m: { plantaId, x, y }, ou null para tirar a marca. k: 'TF|id' ou 'BC|id'. */
  function comando(deps, obra, k, m, pedidoId) {
    var i = k.indexOf('|'), c = { accao: m ? 'marcar' : 'tirar', pedidoId: pedidoId, obraId: obra, entidade: k.slice(0, i), id: k.slice(i + 1) };
    if (m) { c.plantaId = m.plantaId; c.x = m.x; c.y = m.y; }
    return D.pedir(deps, 'POST', '/movel/planta', c);
  }
  /** Este servidor ainda não tem a planta (a Edge de antes, ou o SQL por correr): as entradas não aparecem. */
  function porInstalar(r) { return !r.ok && (r.code === 'ROUTE_NOT_FOUND' || r.code === 'PLANTA_POR_INSTALAR' || r.code === 'TOKEN_DE_AMBITO'); }
  function mensagem(r) { return r.rede ? 'Sem rede: tenta outra vez quando houver.' : r.status === 401 ? 'A sessão acabou: entra outra vez.' : r.message || 'O servidor não aceitou. Tenta outra vez.'; }

  // ── A cópia no telemóvel, sem os endereços das imagens (caducam) ──
  function semUrls(d) { return JSON.parse(JSON.stringify(d, function (k, v) { return k === 'url' ? undefined : v; })); }
  function urls(d) { var u = {}; (d.plantas || []).forEach(function (p) { (p.imagens || []).forEach(function (i) { u[p.id + '|' + i.n] = i.url; }); }); return u; }
  function guardar(cache, obra, d, agora) {
    var x = cache.pl && typeof cache.pl === 'object' ? cache.pl : (cache.pl = {});
    x[obra] = { data: semUrls(d), lidoEm: (agora || new Date()).toISOString() };
    Object.keys(x).sort(function (a, b) { return String(x[b].lidoEm).localeCompare(String(x[a].lidoEm)); }).slice(OBRAS_NA_CACHE).forEach(function (k) { delete x[k]; });
    return cache;
  }
  function de(cache, obra) { var x = cache && cache.pl && cache.pl[obra]; return x && x.data ? x : null; }
  /** Há por onde andar: a implantação ou uma planta de um piso. */
  function temPlantas(d) { return !!(d && (M.impl(d) || M.pisos(d).length)); }

  /** Um trabalho ou um bloqueio, como o mapa o mostra. */
  function problema(ent, t, hoje, numeros) {
    var p = ent === 'TF' ? T.palavra(t, hoje) : B.palavra(t, hoje), n = numeros && numeros[ent + '|' + t.id];
    return { k: ent + '|' + t.id, cod: '', curto: M.curto(ent, n || ''), texto: (ent === 'TF' ? t.texto : t.precisa) || '', estado: p.p, tom: TOM[p.c] || '', resp: p.f || '',
      issueId: (t.localizacao && t.localizacao.issueId) || '', aberto: ent === 'TF' ? !t.feitoEm && !t.anuladoEm : B.grupoDe(t) !== 'fech' };
  }
  /** Tudo o que o mapa mostra (o formato de planta-mapa.js). o: { data, tfs, bcs (null = por ler), fila (os comandos por enviar desta conta), hoje, podeRegistar }. */
  function dados(o) {
    var d = o.data, marcas = {}, probs = [], fotos = {};
    (d.marcas || []).forEach(function (m) { marcas[m.e + '|' + m.id] = { plantaId: m.plantaId, x: m.x, y: m.y }; });
    (o.fila || []).forEach(function (q) { var m = q.accao === 'criar' && q.obraId === d.obraId && q.campos && q.campos.marca; if (m) marcas[(q.tipo === 'bc' ? 'BC|' : 'TF|') + q.registoId] = m; });
    [['TF', o.tfs], ['BC', o.bcs]].forEach(function (g) {
      (g[1] || []).forEach(function (t) { var p = problema(g[0], t, o.hoje, d.numeros); if (p.aberto && p.issueId) fotos[p.issueId] = (fotos[p.issueId] || 0) + (t.fotos || []).length; probs.push(p); });
    });
    var locais = (d.locais || []).map(function (l) {
      var mt = M.montTxt(l.montagem, o.hoje, D.textoDiaMes), mat = M.matTxt(l.material, o.hoje, D.textoDiaMes);
      var g = (d.equipas || []).filter(function (e) { return e.issueId === l.issueId; }).map(function (e) { return e.nome + (e.homens > 1 ? ' (' + e.homens + ')' : ''); });
      return { id: l.issueId, nome: l.nome || l.codigo, produto: l.produto || '', codigo: l.codigo || '', pct: l.pct, mont: mt[0], montTom: mt[1], mat: mat[0], matTom: mat[1], gente: g.join(', '), fotos: fotos[l.issueId] || 0 };
    });
    return { dist: d.dist, plantas: d.plantas || [], marcas: marcas, podeMarcar: d.podeMarcar === true && !!o.podeRegistar, podeGerir: false, probs: probs, locais: locais };
  }
  /** O que o cartão do Hoje diz: { com, sem, locais }. */
  function resumo(d) {
    var ab = d.probs.filter(function (p) { return p.aberto; }), sitios = {}, com = 0;
    ab.forEach(function (p) { var s = M.sitio(d, d.marcas[p.k]); if (!s) return; com++; sitios[p.issueId || M.nomePiso(d, s)] = true; });
    return { com: com, sem: ab.length - com, locais: Object.keys(sitios).length };
  }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function textoResumo(r) {
    if (!r.com && !r.sem) return 'Sem problemas abertos';
    if (!r.com) return pl(r.sem, 'problema', 'problemas') + ' sem sítio marcado';
    return pl(r.com, 'problema', 'problemas') + ' em ' + pl(r.locais, 'local', 'locais') + (r.sem ? ', ' + r.sem + ' sem sítio' : '');
  }

  // ── O sítio num formulário: f.sitio = { marca, auto }; auto é a Localização que o sítio sugeriu ('' = nenhuma por perto) ──
  function locDe(d, id) { var l = id && d.locais.filter(function (x) { return x.id === id; })[0]; return l ? { issueId: l.id, codigo: l.codigo, nome: l.nome, produto: l.produto } : null; }
  /** A Localização sai do sítio tocado. Uma que a pessoa escolheu à mão só cede a outra que esteja mesmo ali. */
  function porSitio(f, d, m, issueId) {
    var l = locDe(d, issueId || M.localPerto(d, M.sitio(d, m))), sugerida = f.locAuto || !f.loc || (f.sitio && f.sitio.auto === f.loc.issueId);
    if (l || sugerida) { f.loc = l; f.locAuto = false; }
    f.sitio = { marca: { plantaId: m.plantaId, x: m.x, y: m.y }, auto: l ? l.issueId : '' };
    return f;
  }
  /** Escolheu-se outra Localização à mão: a marca deixa de servir? (Sem nenhuma por perto, a pessoa está a dizer qual é.) */
  function deixaDeServir(f, d) {
    var id = f.loc && f.loc.issueId; if (!f.sitio || !id || id === f.sitio.auto) return false;
    return !!f.sitio.auto || M.discorda(d, f.sitio.marca, id);
  }
  function onde(d, m) { var s = m && M.sitio(d, m); return s ? M.nomePiso(d, s) : ''; }

  return { VALE: VALE, VALE_URL: VALE_URL, ler: ler, comando: comando, porInstalar: porInstalar, mensagem: mensagem, urls: urls, guardar: guardar, de: de, temPlantas: temPlantas,
    dados: dados, resumo: resumo, textoResumo: textoResumo, porSitio: porSitio, deixaDeServir: deixaDeServir, onde: onde };
}));
