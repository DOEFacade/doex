/* DOE · Telemóvel — «As minhas ocorrências» (24 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-ocorrencias-datas.html,
   parte 1): a lógica, sem DOM. UMD como operario.js (self.DoeMovelOcorrencias no browser, require em Node). Quem vê o quê, em que ponto está
   cada uma e com quem decide-os o servidor (GET /movel/ocorrencias, movelOcorrencias.js); aqui ficam as palavras. Regras desta página:
   - só de leitura: triar, tratar e fechar é no computador;
   - nunca mostra custos (o servidor não os manda);
   - o que a página não sabe, di-lo: sem rede é o que se sabia às tantas, e «ainda não enviaste nenhuma» só com a leitura feita. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'));
  else raiz.DoeMovelOcorrencias = fabrica(raiz.DoeMovelDiario);
}(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  if (!D) return null;
  var ROTA = '/movel/ocorrencias', LS = 'doeMovel.ocorrencias', LIMITE_COPIA = 300 * 1024;
  var ESTADO = { triagem: 'Por triar', correcao: 'Em correção', tratamento: 'Em tratamento', fecho: 'À espera de fecho', fechada: 'Fechada' };
  var ACAO = { RECLAMAR_FORNECEDOR: 'Reclamar fornecedor', FABRICAR_NOVAMENTE: 'Fabricar novamente', REAPROVEITAR_FABRICA: 'Reaproveitar em fábrica', REPARAR_OBRA: 'Reparar em obra',
    ENVIADO_OBRA: 'Enviar para obra', DEVOLVIDO_ARMAZEM: 'Devolver ao armazém', SUCATA: 'Sucata', OUTRO: 'Outro' };   // OCC_ACAO_CFG do computador
  var VISTA = { minhas: 'Minhas', obras: 'Das obras', contigo: 'Contigo' };
  var LEAD = { minhas: 'Toca numa para ver em que ponto está.', obras: 'As das obras em que és o Diretor de Obra.', contigo: 'As que esperam pela tua triagem ou que tratas.' };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function dia(v) { return /^\d{4}-\d{2}-\d{2}$/.test(txt(v)) ? v : ''; }

  // ── A leitura ──
  function ler(deps) { return D.pedir(deps, 'GET', ROTA); }
  function urlFoto(deps, id, n) { return D.pedir(deps, 'GET', ROTA + '/foto?id=' + encodeURIComponent(id) + '&n=' + encodeURIComponent(n)); }
  /** O que fazer com uma leitura que falhou: { tipo: 'rede' | 'embreve' | 'recusa' | 'login' | 'erro', texto }. */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: '' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'embreve', texto: 'O servidor ainda não mostra aqui as ocorrências. Por agora, só no computador.' };   // a Edge de antes
    if (c === 'SEM_PERFIL' || c === 'PAPEL_SEM_ESCRITA') return { tipo: 'recusa', texto: r.message || 'A tua conta não tem ocorrências.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, revogado: !!m.revogado };
    return { tipo: 'erro', texto: '' };
  }
  function limparOc(o) {
    if (!obj(o) || !txt(o.id) || !ESTADO[o.estado]) return null;
    var q = obj(o.quem), b = obj(o.obra), p = obj(o.op);
    return { id: o.id, numero: txt(o.numero), em: lista(o.em).filter(function (x) { return !!VISTA[x]; }), estado: o.estado, fase: txt(o.fase), quem: q && txt(q.nome) ? { nome: q.nome, eu: q.eu === true } : null,
      prazo: dia(o.prazo), fechadaEm: dia(o.fechadaEm), acao: ACAO[o.acao] ? o.acao : '', correcao: txt(o.correcao), descricao: txt(o.descricao),
      produtos: lista(o.produtos).filter(function (x) { return obj(x) && txt(x.tipo); }).map(function (x) { return { tipo: x.tipo, defeito: txt(x.defeito) }; }),
      op: p && txt(p.rotulo) ? { rotulo: p.rotulo, desc: txt(p.desc) } : null, obra: b ? { codigo: txt(b.codigo), nome: txt(b.nome) } : null, por: txt(o.por), criadaEm: txt(o.criadaEm), dia: dia(o.dia),
      fotos: lista(o.fotos).filter(function (f) { return obj(f) && Number.isInteger(f.n); }).map(function (f) { return { n: f.n, estado: f.estado === 'falta' || f.estado === 'arquivo' ? f.estado : 'ok' }; }) };
  }
  /** A cópia de uma leitura: só o que a página usa. null se a forma não se conhece. */
  function fundir(r) {
    if (!obj(r) || !Array.isArray(r.ocorrencias) || !dia(r.hoje)) return null;
    return { hoje: r.hoje, lidoEm: txt(r.lidoEm), jaEnviou: r.jaEnviou === true, truncado: r.truncado === true, vistas: ['minhas'].concat(lista(r.vistas).filter(function (v) { return v !== 'minhas' && !!VISTA[v]; })),
      ocorrencias: r.ocorrencias.map(limparOc).filter(Boolean) };
  }
  function paraGuardar(contaId, data) { var t = JSON.stringify({ contaId: String(contaId), data: data }); return t.length <= LIMITE_COPIA ? t : ''; }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) ? fundir(o.data) : null;
  }

  // ── As palavras ──
  /** «hoje», «22 dez», «9 dez 2025» (de outro ano). */
  function quando(d, hoje) { return !d ? '' : d === hoje ? 'hoje' : D.textoDiaMes(d) + (d.slice(0, 4) !== String(hoje).slice(0, 4) ? ' ' + d.slice(0, 4) : ''); }
  function diaDoIso(iso) { var x = new Date(iso), z = function (n) { return ('0' + n).slice(-2); }; return !iso || isNaN(x.getTime()) ? '' : x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate()); }
  function diaDe(o) { return diaDoIso(o.criadaEm) || o.dia; }
  /** «Por triar», «Em tratamento · Compras», «Fechada a 18 dez». */
  function estado(o, hoje) { return o.estado === 'fechada' ? 'Fechada' + (o.fechadaEm ? (o.fechadaEm === hoje ? ' hoje' : ' a ' + quando(o.fechadaEm, hoje)) : '') : ESTADO[o.estado] + (o.fase ? ' · ' + o.fase : ''); }
  /** A OP, ou a obra se não a tem. */
  function onde(o) { return o.op ? o.op.rotulo : o.obra ? o.obra.nome || o.obra.codigo : ''; }
  /** As três linhas de uma ocorrência na lista. */
  function linha(o, hoje) {
    return { titulo: o.descricao || 'Sem descrição', estado: estado(o, hoje) + (o.estado !== 'fechada' && o.quem ? (o.quem.eu ? ' · contigo' : ' · com ' + o.quem.nome) : ''), sub: [o.numero, onde(o), quando(diaDe(o), hoje)].filter(Boolean).join(' · ') };
  }
  /** As de uma lista: { abertas, fechadas }. */
  function separar(d, vista) { var l = d.ocorrencias.filter(function (o) { return o.em.indexOf(vista) >= 0; }); return { abertas: l.filter(function (o) { return o.estado !== 'fechada'; }), fechadas: l.filter(function (o) { return o.estado === 'fechada'; }) }; }
  function ponto(o, hoje) { return [['Estado', estado(o, hoje)]].concat(o.estado !== 'fechada' && o.quem ? [['Quem trata', o.quem.nome]] : [], o.prazo ? [['Prazo', quando(o.prazo, hoje)]] : []); }
  function decidido(o) { return (o.acao ? [['Decisão', ACAO[o.acao]]] : []).concat(o.correcao ? [['Correção', o.correcao, 1]] : []); }
  /** O que se diz sem nada decidido. */
  function semDecisao(o) {
    if (o.estado !== 'triagem' || !o.quem) return 'Ainda nada escrito no computador.';
    return 'Ainda nada. Falta a ' + (o.quem.eu ? 'tua triagem, no computador' : o.quem.nome === 'Direção' ? 'triagem da Direção' : 'triagem de ' + o.quem.nome) + '.';
  }
  function produtos(o, classif) {
    var df = (classif && classif.defeitos) || {};
    return o.produtos.map(function (p) { var k = lista(df[p.tipo]).filter(function (x) { return x.key === p.defeito; })[0]; return p.tipo + (k ? ' · ' + k.label : ''); }).join('; ');
  }
  function enviado(o, hoje, classif) {
    var pr = produtos(o, classif), h = o.criadaEm ? D.horaDe(o.criadaEm) : '';
    return [['Descrição', o.descricao || '—', 1]].concat(pr ? [['Produto', pr]] : [], o.op ? [['OP', [o.op.rotulo.replace(/^OP (?=\d)/, ''), o.op.desc].filter(Boolean).join(' · ')]] : [], o.obra ? [['Obra', o.obra.nome || o.obra.codigo]] : [],
      o.por ? [['Registada por', o.por]] : [], [['Enviada', [quando(diaDe(o), hoje), h].filter(Boolean).join(', ') || '—']]);
  }
  function titulo(d) { return d && d.vistas.length > 1 ? 'Ocorrências' : 'As minhas ocorrências'; }
  /** O pormenor da linha no «+». */
  function descMais(d) {
    var ob = !!d && d.vistas.indexOf('obras') >= 0, ct = !!d && d.vistas.indexOf('contigo') >= 0;
    return ob && ct ? 'As que enviaste, as das tuas obras e as que estão contigo' : ob ? 'As que enviaste e as das tuas obras' : ct ? 'As que enviaste e as que estão contigo' : 'O que enviaste e em que ponto está';
  }
  /** «às 09:30», «a 22 dez, às 09:30»: de quando é a cópia. */
  function idade(d, hoje) { var x = diaDoIso(d.lidoEm), h = D.horaDe(d.lidoEm); return !x ? '' : (x === hoje ? '' : 'a ' + quando(x, hoje) + ', ') + 'às ' + h; }
  /** As que ainda estão neste telemóvel, sem as que o servidor já tem na lista. */
  function porEnviar(pend, d) {
    var ha = {}; if (d) d.ocorrencias.forEach(function (o) { ha[o.id] = 1; });
    return lista(pend).filter(function (r) { return r && !ha[r.id]; });
  }

  return { ROTA: ROTA, LS: LS, ACAO: ACAO, VISTA: VISTA, LEAD: LEAD, ler: ler, urlFoto: urlFoto, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, quando: quando, diaDoIso: diaDoIso, estado: estado, linha: linha,
    separar: separar, ponto: ponto, decidido: decidido, semDecisao: semDecisao, enviado: enviado, onde: onde, diaDe: diaDe, titulo: titulo, descMais: descMais, idade: idade, porEnviar: porEnviar };
}));
