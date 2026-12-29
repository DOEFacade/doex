/* DOE · Telemóvel — os registos de qualidade da fábrica por OP e produto (28 dez 2026, protótipo aprovado pelo Pedro:
   qualidade/telemovel/index.html): a leitura, a cópia, a fila e o envio, sem DOM. UMD como armazem.js (self.DoeMovelQualidade no browser,
   require em Node). O que se pede em cada OP e o que falta são as regras de qualidade-op-regras.js (QOP), geradas da app; quem é da
   Qualidade, do armazém ou operador decide-o o servidor (qualidadeOp.js), que volta a conferir tudo. Regras desta página:
   - registar não precisa de rede: o registo entra na fila «Por enviar» e conta logo neste telemóvel; aprovar para expedição precisa;
   - a hora é a do telemóvel acertada pela do servidor (desvio); o pedido leva as duas horas e o servidor só usa a diferença;
   - o mesmo registo leva sempre o mesmo id: mandado duas vezes, grava-se uma. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./qualidade-op-regras.js').QOP);
  else raiz.DoeMovelQualidade = fabrica(raiz.DoeMovelDiario, typeof QOP !== 'undefined' ? QOP : raiz.QOP);
}(typeof self !== 'undefined' ? self : this, function (D, Q) {
  'use strict';
  if (!D || !Q) return null;
  var ROTA = '/movel/qualidade-op', LS = 'doeMovel.qualidade', LIMITE_COPIA = 1500 * 1024;
  var CODIGOS_RECUSA = ['SEM_QUALIDADE', 'SEM_PERFIL', 'CONTA_EXTERNA', 'PAPEL_SEM_ESCRITA'], CODIGOS_LOGIN = ['TOKEN_REVOGADO', 'PASSWORD_ALTERADA_ENTRA_DE_NOVO', 'UNAUTHORIZED', 'TOKEN_DE_AMBITO', 'TOKEN_SEM_ESCRITA', 'CONTA_INEXISTENTE', 'CONTA_INACTIVA'];
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }

  // ── Ler ──
  /** Com cópia, pede só o que chegou depois dela. */
  function ler(deps, copia) { return D.pedir(deps, 'GET', ROTA + (copia && copia.max ? '?desde=' + copia.max + '&conj=' + encodeURIComponent(copia.conj) : '')); }
  /** O que fazer com uma leitura que falhou: { tipo: 'rede' | 'fora' | 'login' | 'erro', texto }. `fora`: esta conta não tem estes registos. */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: '' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || c === 'QUALIDADE_OP_POR_INSTALAR' || CODIGOS_RECUSA.indexOf(c) >= 0 || (r.status === 404 && !c)) return { tipo: 'fora', texto: '' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, revogado: !!m.revogado };
    return { tipo: 'erro', texto: 'Não consegui ler os registos de qualidade.' };
  }
  function juntar(evs, novos) { var ids = {}, l = novos.slice(); l.forEach(function (e) { ids[e.id] = true; }); return evs.filter(function (e) { return !ids[e.id]; }).concat(l); }
  /** A leitura junta à cópia que havia. null se a forma não se conhece. agoraMs: a hora deste telemóvel quando a resposta chegou. */
  function fundir(r, antes, agoraMs) {
    if (!obj(r) || !Array.isArray(r.ops) || !Array.isArray(r.evs) || !txt(r.hoje) || Q.QUEM.indexOf(r.quem) < 0 || (r.so && !antes)) return null;
    var d = Date.parse(r.agora) - agoraMs;
    return { hoje: r.hoje, quem: r.quem, tudo: r.tudo === true, conj: txt(r.conj), max: Number(r.max) || 0, desvio: isFinite(d) ? d : 0, impressos: lista(r.impressos), evs: juntar(antes ? (r.so ? antes.evs : antes.evs.filter(function (e) { return e.seq > r.max; })) : [], r.evs),   // o que entrou depois de o servidor ler (comEv) não se perde
      ops: r.ops.filter(function (o) { return obj(o) && txt(o.n); }).map(function (o) { return Object.assign({}, o, { num: txt(o.num), obra: txt(o.obra), desc: txt(o.desc), pecas: lista(o.pecas), pie: obj(o.pie) }); }) };
  }
  /** Um registo que o servidor acabou de gravar entra logo na cópia; a leitura seguinte traz os dos outros (o max não avança aqui). */
  function comEv(d, ev) { return obj(ev) && txt(ev.id) ? Object.assign({}, d, { evs: juntar(d.evs, [ev]) }) : d; }
  function paraGuardar(contaId, data) { var t = JSON.stringify({ contaId: String(contaId), data: data }); return t.length <= LIMITE_COPIA ? t : ''; }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    var d = o && o.contaId === String(contaId) && obj(o.data);
    return d && Array.isArray(d.ops) && Array.isArray(d.evs) && Array.isArray(d.impressos) && Q.QUEM.indexOf(d.quem) >= 0 ? d : null;   // a cópia de antes de 28 dez 2026 tinha outra forma: não serve
  }
  /** O dia, pela hora acertada pelo servidor. */
  function diaDe(ms) { var x = new Date(ms), z = function (n) { return ('0' + n).slice(-2); }; return x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate()); }
  /** As regras com o que está neste telemóvel: o que o servidor deu e o que ainda está na fila (menos o que ele recusou). */
  function motor(d, fila, agoraMs) {
    var ids = {}; d.evs.forEach(function (e) { ids[e.id] = true; });
    var pe = lista(fila).filter(function (q) { return q.estado !== 'parado' && q.ev && !ids[q.id]; }).map(function (q) { return Object.assign({}, q.ev, { pe: true }); });
    return Q.criar({ revs: Q.revisoes(d.impressos), evs: d.evs.concat(pe), ops: d.ops, hoje: diaDe(agoraMs + d.desvio), quem: d.quem, tudo: d.tudo });
  }

  // ── A fila ──
  /** Um registo para a fila. q: o que as regras receberam (com o id e a hora acertada); ev: o que devolveram; fotos: [{ campo, blob, … }].
      titulo e resumo: como se lê em «Por enviar». ras: o que estava escrito, para o reabrir se o servidor o recusar. */
  function item(q, ev, o) {
    var corpo = {}; ['id', 'op', 'd', 'r', 'm', 'k', 'val', 'nota', 'col', 'nul', 'pecas', 'viu', 'rev', 'pie'].forEach(function (k) { if (q[k] !== undefined && q[k] !== false && q[k] !== '') corpo[k] = q[k]; });
    return { id: q.id, tipo: 'qop', estado: 'a-enviar', contaId: o.contaId, contaNome: o.contaNome || '', registoId: q.op, criadoEm: o.agora.toISOString(), corpo: corpo, ev: Object.assign({}, ev, { nome: o.contaNome || '' }), ras: o.ras || null, titulo: o.titulo, resumo: o.resumo, erro: '',
      fotos: lista(o.fotos).map(function (f, i) { return { n: i + 1, campo: f.campo, tamanho: f.tamanho, sha256: f.sha256, tipo: f.tipo, blob: f.blob }; }) };
  }
  function corpoDe(q, agora) {
    var c = Object.assign({}, q.corpo, { em: q.criadoEm, agora: agora.toISOString() });
    if (q.fotos.length) c.fotos = q.fotos.map(function (f) { return { n: f.n, campo: f.campo, tamanho: f.tamanho, sha256: f.sha256, tipo: f.tipo }; });
    return c;
  }
  /** O que fazer com um registo que não entrou: { accao: 'repetir' | 'parar' | 'login', texto }. */
  function mensagem(x) {
    var c = x.code || '', s = x.status || 0;
    if (x.rede || CODIGOS_LOGIN.indexOf(c) >= 0 || s === 401 || s === 429) return D.mensagemDiario(x);
    if (c === 'QUALIDADE_OP_POR_INSTALAR' || c === 'ROUTE_NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, texto: 'Os registos de qualidade ainda estão a ser preparados no servidor. Fica no telemóvel; tento mais tarde.' };
    if (s >= 500 || !s) return { accao: 'repetir', texto: 'O servidor não respondeu bem. Fica no telemóvel; tento outra vez.', retryAfter: x.retryAfter || 0 };
    return { accao: 'parar', texto: x.message || 'O servidor não aceitou este registo.' };
  }
  function doMeio(m) { return { estado: m.accao === 'login' ? 'login' : m.accao === 'parar' ? 'parar' : 'pendente', mensagem: m.texto, rede: !!m.rede, retryAfter: m.retryAfter || 0, revogado: !!m.revogado, longo: !!m.longo }; }
  function semRede(deps) { return doMeio(D.mensagemDiario({ rede: true, online: deps.online ? deps.online() : true })); }
  /** Manda um registo e as fotografias dele. aoGravado(ev): o servidor já o tem (as fotografias seguem depois). */
  async function processar(q, deps, aoGravado) {
    if (deps.contaId && q.contaId !== deps.contaId()) return { estado: 'alheio', mensagem: 'Isto é de ' + (q.contaNome || 'outra conta') + '; só essa conta o pode enviar.' };
    if (deps.online && deps.online() === false) return semRede(deps);
    for (var volta = 0; volta < 3; volta++) {
      q.tentou = true; await deps.guardar(q);
      var x = await D.pedir(deps, 'POST', ROTA, corpoDe(q, new Date()));   // outra vez o mesmo id: a mesma resposta, com endereços de envio novos
      if (!x.ok) {
        if (x.rede && x.online === false) q.tentou = !!q.entrou;
        var m = mensagem(x); q.erro = m.texto; if (m.accao === 'parar') q.estado = 'parado';
        await deps.guardar(q); return doMeio(m);
      }
      q.erro = ''; q.entrou = true; await deps.guardar(q); if (aoGravado) aoGravado(x.data.ev);
      var ups = lista(x.data.uploads), i, f, put, cf;
      for (i = 0; i < ups.length; i++) {
        f = q.fotos.filter(function (y) { return y.n === ups[i].n; })[0]; if (!f || !f.blob) continue;
        try { put = await deps.fetch(ups[i].uploadUrl, { method: 'PUT', headers: { 'Content-Type': f.tipo }, body: f.blob }); } catch (e) { return semRede(deps); }
        if (!put.ok) break;
        cf = await D.pedir(deps, 'POST', ROTA + '/foto', { id: q.id, n: f.n });
        if (!cf.ok) { m = mensagem(cf); if (cf.code === 'IMAGEM_NAO_ENVIADA' || cf.code === 'IMAGEM_INVALIDA') break; return m.accao === 'parar' ? { estado: 'pendente', mensagem: m.texto } : doMeio(m); }
      }
      if (i >= ups.length) { q.estado = 'entregue'; await deps.guardar(q); return { estado: 'entregue' }; }
    }
    return { estado: 'pendente', mensagem: 'O envio da fotografia falhou; tento outra vez.' };
  }
  /** Aprovar para expedição: só com rede, e vale a hora do servidor. */
  function aprovar(deps, q) { var t = new Date().toISOString(); return D.pedir(deps, 'POST', ROTA, { id: q.id, op: q.op, d: 'op', r: q.op, m: 'apr', k: 'u', pecas: q.pecas, viu: q.viu, em: t, agora: t }); }
  function verFoto(deps, id, n) { return D.pedir(deps, 'GET', ROTA + '/foto?id=' + encodeURIComponent(id) + '&n=' + n); }

  // ── O código lido ──
  /** As peças que um código escrito ou lido pode ser: [{ n (a OP), p }]. O código certo primeiro; senão, uma peça cujo número está dentro do
      que se leu (uma etiqueta com mais do que o número), se for uma só. */
  function procurar(R, texto) {
    var t = Q.cod(texto), l = []; if (!t) return l;
    R.X.ops.forEach(function (o) { R.op(o.n).pecas.forEach(function (p) { l.push({ n: o.n, p: p }); }); });
    var certo = l.filter(function (x) { return x.p === t; }); if (certo.length) return certo;
    var dentro = l.filter(function (x) { var i = t.indexOf(x.p), a = t.charAt(i - 1), z = t.charAt(i + x.p.length); return i >= 0 && x.p.length > 3 && !/[A-Z0-9]/.test(a) && !/[A-Z0-9]/.test(z); });
    return dentro.length === 1 ? dentro : [];
  }

  // ── O momento que se está a preencher ──
  /** Pode guardar-se? { rot, ok, aviso }. v: { val, val0, nota, foto (há fotografia do que está mal), col, nv, k, re, pe (as peças que saem) }. */
  function barra(m, v, hoje, o) {
    var c = Q.conta(m, v.val, hoje), pt = function (i) { return i.x.tp === 'ponto'; }, mudou = !!v.col || !!v.nv || JSON.stringify(v.val) !== v.val0, soP = c.f.length > 0 && c.f.every(pt), sai = o && o.sai && !v.k;
    function r(rot, ok, aviso) { return { rot: rot, ok: ok, aviso: aviso, mal: c.x.length, tudo: ok && !c.x.length && c.f.length > 0 }; }
    if (sai && !o.podem) return r('Guardar', false, 'Ainda não há peças aprovadas para sair.');
    if (sai && !v.pe.length) return r('Guardar', false, 'Escolhe as peças que saem.');
    if (Q.soNA(m, v.val)) return r('Guardar', false, 'Nenhum ponto foi verificado.');
    if (c.x.length) {
      var t = 'Guardar por corrigir (' + c.x.length + ')', semCod = c.f.some(function (i) { return i.x.tp === 'cod'; });
      if (c.dig.length) return r(t, false, 'Escreve um número em «' + c.dig[0].x.t + '».');
      if (semCod) return r(t, false, 'Falta a peça.');
      if (!v.nota.trim()) return r(t, false, 'Escreve o que está mal ou o que se fez.');
      if (!v.foto && c.x.some(pt)) return r(t, false, 'Junta uma fotografia.');
      return r(t, true, 'Fica por corrigir, e verifica-se de novo.' + (c.f.length ? ' ' + Q.pl(c.f.length, 'campo fica por preencher.', 'campos ficam por preencher.') : ''));
    }
    if (c.dig.length) return r(v.re ? 'Corrigido e verificado' : 'Guardar', false, 'Escreve um número em «' + c.dig[0].x.t + '».');
    if (v.k && !mudou) return r(v.re ? 'Corrigido e verificado' : 'Guardar', false, 'Nada mudou.');
    if (soP && c.f.length === c.pt) return r('Tudo conforme', true, '«Tudo conforme» põe o visto em todos.');
    if (c.f.length) return r(v.re ? 'Corrigido e verificado' : 'Guardar', false, 'Falta: ' + c.f.slice(0, 2).map(function (i) { return Q.primeira(i.x.t); }).join(', ') + (c.f.length > 2 ? ' e mais ' + (c.f.length - 2) : '') + '.');
    return r(v.re ? 'Corrigido e verificado' : 'Guardar', true, v.re ? 'Tudo corrigido.' : '');
  }
  return { ROTA: ROTA, LS: LS, Q: Q, ler: ler, falha: falha, fundir: fundir, comEv: comEv, paraGuardar: paraGuardar, deGuardado: deGuardado, diaDe: diaDe, motor: motor, item: item, corpoDe: corpoDe, mensagem: mensagem, processar: processar, aprovar: aprovar, verFoto: verFoto, procurar: procurar, barra: barra };
}));
