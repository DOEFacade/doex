/* DOE · Telemóvel — o operário de fábrica (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «Operário de
   fábrica»): a lógica, sem DOM. UMD como df.js (self.DoeMovelOperario no browser, require em Node). A conta é SÓ de telemóvel; quem é
   operário, a equipa, a semana e as OPs decide-os o servidor (GET /movel/operario, movelOperario.js). Regras desta página:
   - não regista produção (é do chefe de equipa): só lê, e regista ocorrências, que na fábrica indicam a OP;
   - «hoje» só vale no dia em que foi lido; a lista de OPs de outro dia serve para escolher (o servidor confere a OP ao receber);
   - o que o servidor não sabe não se inventa: sem equipa, sem OP ou sem rede, a página di-lo. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'));
  else raiz.DoeMovelOperario = fabrica(raiz.DoeMovelDiario);
}(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  if (!D) return null;
  var ROTA = '/movel/operario', LS = 'doeMovel.operario', LIMITE_COPIA = 200 * 1024;
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var CODIGOS_RECUSA = ['SEM_FABRICA', 'SEM_PERFIL', 'CONTA_EXTERNA', 'PAPEL_SEM_ESCRITA'];
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }

  // ── A leitura ──
  function ler(deps) { return D.pedir(deps, 'GET', ROTA); }
  /** O que fazer com uma leitura que falhou (a regra de df.js). Uma recusa tira este Hoje da conta sem barulho. */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: '' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'embreve', texto: '' };   // a Edge de antes
    if (CODIGOS_RECUSA.indexOf(c) >= 0) return { tipo: 'recusa', code: c, texto: '' };
    if (c === 'DEMASIADOS_PEDIDOS' || r.status === 429) { var s = r.retryAfter > 0 ? r.retryAfter : 60; return { tipo: 'repetir', retryAfter: s, texto: 'Demasiados pedidos seguidos. Volto a ler daqui a ' + D.textoEspera(s) + '.' }; }
    if (c === 'DB_INDISPONIVEL' || r.status >= 500 || r.status === 0) return { tipo: 'repetir', retryAfter: r.retryAfter || 0, texto: 'O servidor está ocupado. Volto a ler daqui a pouco.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, revogado: !!m.revogado };
    return { tipo: 'erro', texto: r.message || 'Não consegui ler a tua equipa.' };
  }
  function limparOp(o) {
    if (!obj(o) || !txt(o.id) || !txt(o.rotulo)) return null;
    var b = obj(o.obra);
    return { id: o.id, rotulo: o.rotulo, desc: txt(o.desc), obra: b ? { codigo: txt(b.codigo), nome: txt(b.nome) } : null, minha: o.minha === true, concluida: o.concluida === true, fim: /^\d{4}-\d{2}-\d{2}$/.test(txt(o.fim)) ? o.fim : '' };
  }
  /** A cópia de uma leitura: só o que a página usa. null se a forma não se conhece. */
  function fundir(r) {
    if (!obj(r) || !Array.isArray(r.ops) || !txt(r.hoje)) return null;
    var e = obj(r.equipa);
    return { hoje: r.hoje, lidoEm: txt(r.lidoEm), trabalha: r.trabalha === true, registar: r.registar === true, truncado: r.truncado === true, semObra: r.semObra > 0 ? r.semObra : 0,
      equipa: e ? { nome: txt(e.nome), chefe: txt(e.chefe) } : null,
      chefe: r.chefe === true,   // só as OPs, para a ocorrência; o Hoje é o deles: o chefe de equipa (23 dez 2026), o Diretor de Fabrico e o Responsável de Produção (24 dez)
      equipaDeHoje: r.equipaDeHoje === true,   // false (também na Edge de antes): não se sabe quem falta hoje
      hojeEquipa: lista(r.hojeEquipa).filter(function (p) { return obj(p) && txt(p.nome); }).map(function (p) { return { nome: p.nome, chefe: p.chefe === true, eu: p.eu === true }; }),
      semana: lista(r.semana).filter(function (s) { return obj(s) && txt(s.titulo); }).map(function (s) { return { titulo: s.titulo, dias: txt(s.dias), chefe: txt(s.chefe), hoje: s.hoje === true }; }),
      minhas: lista(r.minhas).map(limparOp).filter(Boolean), ops: r.ops.map(limparOp).filter(function (o) { return o && o.obra; }) };
  }
  function paraGuardar(contaId, data) { var t = JSON.stringify({ contaId: String(contaId), data: data }); return t.length <= LIMITE_COPIA ? t : ''; }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) ? fundir(o.data) : null;
  }

  // ── As palavras ──
  /** «23 dez» de um AAAA-MM-DD. */
  function diaMes(v) { var p = txt(v).split('-'); return p.length === 3 ? Number(p[2]) + ' ' + MESES[Number(p[1]) - 1] : ''; }
  /** «OP 26-109 · Painéis ALC». */
  function tituloOp(o) { return o ? [o.rotulo, o.desc].filter(Boolean).join(' · ') : ''; }
  /** «Alcântara Offices · ALC». */
  function obraOp(o) { return o && o.obra ? [o.obra.nome, o.obra.codigo].filter(Boolean).join(' · ') : ''; }
  function subOp(o, equipa) { return [equipa ? equipa.nome : '', o.fim ? 'fim planeado ' + diaMes(o.fim) : 'sem fim planeado'].filter(Boolean).join(' · '); }
  function papel(p) { return [p.chefe ? 'chefe de equipa' : '', p.eu ? 'tu' : ''].filter(Boolean).join(' · '); }
  /** O topo: a próxima ação. x: { d: os dados de HOJE (null se não os há), rascunho, porEnviar, parados (as que o servidor não aceitou) }. */
  function topo(x) {
    var d = x.d;
    if (x.parados) return x.parados === 1 ? '1 ocorrência não chegou: toca em «envio com erro» para a ver' : x.parados + ' ocorrências não chegaram: toca em «envios com erro» para as ver';
    if (x.rascunho) return 'Tens uma ocorrência por acabar: toca em «Registar»';
    if (x.porEnviar) return x.porEnviar === 1 ? '1 ocorrência por enviar: segue sozinha quando houver rede' : x.porEnviar + ' ocorrências por enviar: seguem sozinhas quando houver rede';
    if (d && !d.equipa) return 'Ainda não tens equipa esta semana: fala com o chefe de equipa';
    if (d && !d.trabalha) return 'Nada para fazer: hoje não é dia de trabalho';
    return 'Nada para fazer agora: o chefe regista o dia';
  }
  /** O número do herói, ou null (sem equipa, dia sem trabalho, leitura de outro dia). */
  function numero(d) { return d && d.equipa && d.trabalha && d.hojeEquipa.length ? { n: String(d.hojeEquipa.length), t: d.equipaDeHoje ? 'na tua equipa hoje' : 'na tua equipa esta semana' } : null; }
  function semAcentos(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  /** A pesquisa da folha «Escolher a OP»: pelo número, o material, a obra ou o código. */
  function filtrar(ops, q) {
    var ps = semAcentos(q).split(/\s+/).filter(Boolean);
    return lista(ops).filter(function (o) { var h = semAcentos([o.rotulo, o.desc, obraOp(o)].join(' ')); return ps.every(function (p) { return h.indexOf(p) >= 0; }); });
  }
  /** O que o rascunho da ocorrência guarda da OP escolhida (para se ler sem rede). */
  function paraRascunho(o) { return { id: o.id, rotulo: o.rotulo, desc: o.desc, obra: { codigo: o.obra.codigo, nome: o.obra.nome } }; }

  return { ROTA: ROTA, LS: LS, ler: ler, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, diaMes: diaMes, limparOp: limparOp, tituloOp: tituloOp, obraOp: obraOp,
    subOp: subOp, papel: papel, topo: topo, numero: numero, filtrar: filtrar, paraRascunho: paraRascunho };
}));
