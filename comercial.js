/* DOE · Telemóvel — o perfil do Comercial (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «Comercial»): a
   lógica, sem DOM. UMD como compras.js (self.DoeMovelComercial no browser, require em Node). O servidor (movelComercial.js) diz, no
   campo `comercial` do GET /movel/validar e SÓ a quem é do Comercial, que follow-ups são para hoje ou já passaram e que propostas estão
   sem resposta (as regras do computador); aqui só se escreve cada coisa numa linha e se leva a «Nota de visita» (POST
   /movel/comercial/nota) na fila de «Por validar» (validar.js, ligar). Regras desta página:
   - nenhuma regra do que é follow-up nem de quem é: é tudo do servidor, e só vale no dia em que foi lido;
   - a nota pede o próximo follow-up, como o «+ Registar» do computador (só numa proposta em curso: `pede`); as datas sugeridas vêm do
     servidor, e o que se grava é a data que se mostrou; se a próxima ação mudou entretanto, o servidor recusa e a página diz a de agora;
   - a nota não muda estados nem valores;
   - «guardada» só quando o servidor a aceita; até lá a linha diz «A guardar…» e o texto fica à vista;
   - um texto escrito nunca se perde calado: o Desfazer e a recusa do servidor devolvem-no à folha. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'));
  else raiz.DoeMovelComercial = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal);
}(typeof self !== 'undefined' ? self : this, function (D, V) {
  'use strict';
  if (!D || !V) return null;
  var ROTA = '/movel/comercial/nota', TITULO = 'Nota de visita', PREFIXO = 'n-', TEXTO_MAX = 2000;   // LIMITES_COMERCIAL.texto (movelComercial.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/, LISTAS = ['followups', 'semResposta'];
  var A_PREPARAR = 'Anotar visitas pelo telemóvel ainda está a ser preparado no servidor. A nota fica no telemóvel; tento mais tarde.';
  var MENSAGENS = { SEM_COMERCIAL: 'Anotar uma visita é só para o Comercial.', NAO_ENCONTRADO: 'Esta proposta já não existe no computador. A nota não ficou gravada.' };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : ''; }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

  function accao(v) { v = v && typeof v === 'object' ? v : {}; return { acao: txt(v.acao), data: txt(v.data), quem: txt(v.quem) }; }

  // ── A leitura ──
  function proposta(x) {
    if (!x || typeof x !== 'object' || !txt(x.orcId) || !txt(x.propId)) return null;
    return { id: x.orcId + '|' + x.propId, orcId: x.orcId, propId: x.propId, cod: txt(x.cod), obra: txt(x.obra) || 'Orçamento', cliente: txt(x.cliente), contacto: txt(x.contacto), tel: /^\+?\d{6,15}$/.test(txt(x.tel)) ? x.tel : '', telTexto: txt(x.telTexto),
      valor: num(x.valor), enviada: dia(x.enviada), dias: num(x.dias), alerta: x.alerta === true, falado: x.falado === true, acao: txt(x.acao), acaoData: dia(x.acaoData), atraso: num(x.atraso), quem: txt(x.quem), minha: x.minha === true,
      pede: x.pede === true, prox: accao(x.prox), fuQuem: txt(x.fuQuem) };
  }
  /** O campo `comercial` como a página o usa, ou null (a conta não é do Comercial, ou a Edge de antes). Listas `null` = não se sabe. */
  function fundir(c) {
    if (!c || typeof c !== 'object' || !LISTAS.every(function (k) { return k in c && (c[k] === null || Array.isArray(c[k])); })) return null;
    var dt = c.datas || {}, o = { hoje: dia(c.hoje), datas: { 7: dia(dt[7]), 30: dia(dt[30]) }, ambito: c.ambito === 'todos' ? 'todos' : 'meus', diretor: c.diretor === true, comandos: c.comandos === true, porInstalar: c.porInstalar === true, soLeitura: c.soLeitura === true };
    LISTAS.forEach(function (k) { o[k] = c[k] ? c[k].map(proposta).filter(Boolean) : null; });
    o.nFollowups = o.followups ? Math.max(num(c.nFollowups), o.followups.length) : null; o.nSemResposta = o.semResposta ? Math.max(num(c.nSemResposta), o.semResposta.length) : null;
    return o;
  }
  function paraGuardar(c) { return c || null; }
  function todas(c) { var ids = {}, out = []; if (c) LISTAS.forEach(function (k) { lista(c[k]).forEach(function (x) { if (!ids[x.id]) { ids[x.id] = 1; out.push(x); } }); }); return out; }
  function achar(c, id) { return todas(c).filter(function (x) { return x.id === id; })[0] || null; }
  /** Depois de o servidor aceitar uma nota: fica «nota de hoje» e com a próxima ação que ficou; o follow-up que passou para outro dia
      (ou que deixou de haver) sai da lista de hoje. Sem esperar pela leitura. */
  function marcarNota(c, id, r) {
    if (!c || !r) return c;
    var mexeu = r.escolha === 'data' || r.escolha === 'sem';
    LISTAS.forEach(function (k) { lista(c[k]).forEach(function (x) { if (x.id !== id) return; if (r.data === c.hoje) x.falado = true; if (!mexeu) return; x.prox = accao(r.prox); x.acao = x.prox.acao; x.quem = x.prox.quem || x.quem; if (x.acaoData) { x.acaoData = x.prox.data; x.atraso = 0; } }); });
    if (mexeu && c.followups) { var antes = c.followups.length; c.followups = c.followups.filter(function (x) { return x.id !== id || (!!x.acaoData && x.acaoData <= c.hoje); }); c.nFollowups = Math.max(0, c.nFollowups - (antes - c.followups.length)); }
    return c;
  }
  /** O servidor recusou porque a próxima ação já é outra: a linha fica com a de agora, para se escolher sobre ela. */
  function comActual(x, a) { if (x && a && a.prox) { x.prox = accao(a.prox); x.pede = a.pede === true; x.fuQuem = txt(a.fuQuem); } return x; }
  function marcarActual(c, id, a) { LISTAS.forEach(function (k) { lista(c && c[k]).forEach(function (x) { if (x.id === id) comActual(x, a); }); }); return c; }

  // ── As palavras ──
  /** «412 k€», «1,2 M€», «850 €» (o formato curto do protótipo); '' sem valor. */
  function valor(v) {
    if (!v) return '';
    if (v < 1000) return V.eur(v);
    var k = Math.round(v / 1000);
    return k < 1000 ? k + ' k€' : String(Math.round(v / 1e5) / 10).replace('.', ',') + ' M€';
  }
  function dias(n) { return pl(n, 'dia', 'dias'); }
  function quando(x) { return !x.atraso ? 'é para hoje' : (x.atraso === 1 ? 'era para ontem' : 'era para ' + D.textoDiaCurto(x.acaoData)); }
  function pessoa(x) { return x.contacto || x.cliente; }
  /** A próxima ação é falar com alguém? («Ligar», «Follow-up», «Follow-up da proposta Rev. 1», ou nenhuma escrita) */
  function deFalar(x) { return !x.acao || /^(ligar|follow-?up)/i.test(x.acao); }
  function titulo(x) { return x.obra + (pessoa(x) ? ' · ' + pessoa(x) : ''); }
  function meusDaFila(fila, contaId, x) { return lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.accao === 'nota' && q.contaId === contaId && q.registoId === PREFIXO + x.id && q.estado !== 'entregue'; }); }
  /** 'enviar' (há uma nota na fila), 'erro' (o servidor recusou a última) ou ''. */
  function estado(x, fila, contaId) { var m = meusDaFila(fila, contaId, x); return m.some(function (q) { return q.estado !== 'parado'; }) ? 'enviar' : (m.length ? 'erro' : ''); }
  /** O texto que ainda está na fila para esta proposta, ou ''. */
  function textoNaFila(fila, contaId, x) { var m = meusDaFila(fila, contaId, x), q = m.filter(function (y) { return y.estado !== 'parado'; })[0] || m[0]; return (q && q.campos && q.campos.texto) || ''; }
  /** O próximo follow-up que ainda está na fila, em palavras; '' sem ele. */
  function proximoNaFila(fila, contaId, x) { var m = meusDaFila(fila, contaId, x), q = m.filter(function (y) { return y.estado !== 'parado'; })[0]; return q ? resumoProximo(q.campos) : ''; }
  function resumoProximo(c) { var p = c && c.proximo; return !p ? '' : (p.escolha === 'data' ? 'próximo follow-up a ' + D.textoDiaCurto(p.data) : (p.escolha === 'manter' ? 'a próxima ação mantém-se' : 'sem próximo follow-up')); }
  function curto(t, n) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; }
  /** O que se diz de uma nota por guardar, à frente do resto da linha. */
  function daNota(est, texto, prox) { return est === 'enviar' ? 'nota «' + curto(texto, 40) + '»' + (prox ? ' · ' + prox : '') : (est === 'erro' ? 'a nota não entrou · ' : ''); }
  /** A linha de um follow-up: { titulo, sub, cor, icone, alerta, pilula }. */
  function linhaFollow(x, est, texto, prox) {
    var falar = deFalar(x);
    return { titulo: falar ? (pessoa(x) ? 'Ligar a ' + pessoa(x) : 'Fazer follow-up') : x.acao, icone: falar ? 'tel' : 'cal',
      sub: est === 'enviar' ? daNota(est, texto, prox) + ' · ' + x.obra : daNota(est, texto) + [x.obra, quando(x), x.falado && est !== 'erro' ? 'nota de hoje' : '', x.minha || !x.quem ? '' : 'de ' + x.quem].filter(Boolean).join(' · '),
      cor: est === 'erro' || x.atraso ? 'neg' : 'ama', alerta: est === 'erro' || (!!x.atraso && est !== 'enviar'), pilula: est === 'enviar' ? 'A guardar…' : '', corPilula: 'ama' };
  }
  /** A linha de uma proposta sem resposta: a obra, o valor e o contacto, e há quantos dias foi enviada. */
  function linhaProposta(x, est, texto, todosOs, prox) {
    return { titulo: x.obra, icone: 'guia', cor: est === 'erro' ? 'neg' : 'ama', alerta: est === 'erro', sub: est === 'enviar' ? daNota(est, texto, prox) : daNota(est, texto) + ([valor(x.valor), pessoa(x), x.falado && est !== 'erro' ? 'nota de hoje' : '', todosOs && !x.minha && x.quem ? 'de ' + x.quem : ''].filter(Boolean).join(' · ') || 'sem contacto na proposta'),
      pilula: est === 'enviar' ? 'A guardar…' : (x.dias ? x.dias + ' d' : (x.enviada ? 'hoje' : '')), corPilula: est !== 'enviar' && x.alerta ? 'neg' : 'ama', falada: est === 'enviar' ? '' : (x.dias ? 'sem resposta há ' + dias(x.dias) + (x.alerta ? ', fora do prazo' : '') : '') };
  }
  /** O follow-up de que o topo fala: o primeiro da pessoa (o servidor manda o mais atrasado à frente); os que já têm nota de hoje depois. */
  function alvo(c, est) { var l = c && c.followups ? c.followups.filter(function (x) { return x.minha && est(x) !== 'enviar'; }) : []; return l.filter(function (x) { return !x.falado; })[0] || l[0] || null; }
  /** A frase sobre o follow-up `a`. */
  function fraseDe(a) {
    if (!deFalar(a)) return { antes: 'A seguir: ', em: a.acao, depois: ' · ' + a.obra + ', ' + quando(a) };
    if (!pessoa(a)) return { antes: 'Faz o follow-up de ', em: a.obra, depois: ', ' + quando(a) };
    return { antes: a.tel ? (a.atraso ? 'Liga já a ' : 'Liga a ') : 'Fala com ', em: pessoa(a), depois: ', ' + quando(a) };
  }
  /** A frase do topo, a próxima ação: { antes, em, depois }; null = não se sabe (fica a saudação).
      o: { c (o campo do dia, ou null), est (o estado da nota de cada linha), pendentes (n.º de «Por validar»), certo } */
  function topo(o) {
    var c = o.c, p = o.pendentes || 0, sabe = !!(c && c.followups), a = alvo(c, o.est);
    if (a) {
      var t = fraseDe(a); if (a.falado) t.depois += ' · já tem nota de hoje';
      return t;
    }
    if (sabe) {
      var resto = c.followups.filter(function (x) { return o.est(x) !== 'enviar'; }).length + (c.nFollowups - c.followups.length);
      if (resto) return { antes: '', em: pl(resto, 'follow-up', 'follow-ups'), depois: ' do Comercial para hoje' };
    }
    if (p) return { antes: 'Tens ', em: p + (p === 1 ? ' coisa' : ' coisas'), depois: ' para decidir' };
    if (!sabe) return null;
    var fora = lista(c.semResposta).filter(function (x) { return x.alerta; }).length;
    if (fora) return { antes: '', em: pl(fora, 'proposta', 'propostas'), depois: ' sem resposta fora do prazo: liga ao cliente' };
    return o.certo && !c.nFollowups ? { antes: 'Sem follow-ups por fazer: está tudo em dia', em: '', depois: '' } : null;
  }
  function numero(c) {
    if (!c || !c.followups) return { n: '–', t: 'follow-ups para hoje' };
    var at = c.followups.filter(function (x) { return x.atraso; }).length;
    return { n: String(c.nFollowups), t: c.nFollowups === 1 ? 'follow-up para hoje' : 'follow-ups para hoje', est: at ? pl(at, 'atrasado', 'atrasados') : '', ocre: true };
  }
  /** De quem são as listas, quando não são só as da pessoa. */
  function deQuem(c) { return c.ambito !== 'todos' ? '' : (c.diretor ? 'São os de todo o Comercial.' : 'Não há orçamentos em curso em teu nome: aqui estão os de todo o Comercial.'); }
  /** «412 k€ · há 18 dias» */
  function daProposta(x) { return [valor(x.valor), x.enviada ? (x.dias ? 'enviada há ' + dias(x.dias) : 'enviada hoje') : 'por enviar'].filter(Boolean).join(' · '); }
  // ── O próximo follow-up (as regras de orcFu*, comercial-dashboard.js: as mesmas escolhas, nenhuma marcada à partida) ──
  // px: { k: '' | 'manter' | '7' | '30' | 'data' | 'sem', data } — a escolha na folha; `d`: { hoje, datas } da leitura.
  /** «Enviar revisão» a qui 17 dez; '' sem próxima ação. */
  function accaoTexto(p) { return p.acao || p.data ? '«' + (p.acao || 'próxima ação') + '»' + (p.data ? ' a ' + D.textoDiaCurto(p.data) : '') : ''; }
  /** As escolhas: [[k, rótulo]]. «Manter» só com uma próxima ação de hoje em diante. */
  function opcoes(x, d) {
    var dt = d.datas || {}, l = [];
    if (dia(x.prox.data) && x.prox.data >= d.hoje) l.push(['manter', 'Manter · ' + D.textoDiaCurto(x.prox.data)]);
    ['7', '30'].forEach(function (k) { if (dt[k]) l.push([k, '+' + k + ' dias · ' + D.textoDiaCurto(dt[k])]); });
    return l.concat([['data', 'Outra data'], ['sem', 'Sem próximo follow-up']]);
  }
  /** A escolha que ainda serve (a folha reabre, ou o dia mudou); senão, nenhuma. */
  function escolhaValida(x, d, px) { return px && opcoes(x, d).some(function (o) { return o[0] === px.k; }) && (px.k !== 'data' || px.data >= d.hoje) ? { k: px.k, data: px.data || '' } : { k: '', data: '' }; }
  function dataDe(px, d) { return px.k === '7' || px.k === '30' ? d.datas[px.k] : (px.k === 'data' ? dia(px.data) : ''); }
  function proximoInvalido(x, d, px) {
    if (!x.pede) return '';
    if (!px.k) return 'Escolhe quando é o próximo follow-up.';
    if (px.k !== 'data') return '';
    return !dia(px.data) ? 'Indica a data do próximo follow-up.' : (px.data < d.hoje ? 'O próximo follow-up não pode ser no passado.' : '');
  }
  /** O que segue no comando: { escolha, data, visto }, ou null numa proposta que não o pede. */
  function proximoDe(x, d, px) { return !x.pede ? null : { escolha: px.k === 'manter' || px.k === 'sem' ? px.k : 'data', data: dataDe(px, d), visto: accao(x.prox) }; }
  function botao(x, d, px) {
    var dt = dataDe(px, d);
    return !x.pede || !px.k || (px.k === 'data' && !dt) ? 'Guardar nota' : (px.k === 'manter' ? 'Guardar nota e manter a próxima ação' : (px.k === 'sem' ? 'Guardar nota sem próximo follow-up' : 'Guardar nota e marcar ' + D.textoDiaCurto(dt)));
  }
  /** O que a folha da nota diz que vai acontecer. */
  function oQueAcontece(x, d, px) {
    var t = 'A nota fica na proposta de ' + x.obra + ', com a data de hoje e o teu nome. ', a = accaoTexto(x.prox), dt = dataDe(px, d);
    if (!x.pede) return t + 'Esta proposta não está em curso: não leva próximo follow-up' + (a ? ', e ' + a + ' fica como está.' : '.');
    if (px.k === 'manter') return t + a + ' fica como está.';
    if (px.k === 'sem') return t + 'A proposta fica sem próxima ação' + (a ? ': ' + a + ' sai, e a tarefa fica concluída.' : '.');
    return !dt ? t.trim() : t + 'O próximo follow-up fica marcado para ' + D.textoDiaCurto(dt) + (x.fuQuem ? ', em nome de ' + x.fuQuem : '') + (a ? ', no lugar de ' + a : '') + '.';
  }
  function textoInvalido(t) { return String(t || '').trim() ? V.textoInvalido(t, TEXTO_MAX, 'A nota') : 'Escreve o que ficou combinado.'; }
  function feito(x) { return 'A guardar a nota de ' + x.obra; }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function campos(x, o) { return { orcId: x.orcId, propId: x.propId, dia: o.dia, texto: String(o.texto || '').replace(/\r\n?/g, '\n').trim(), obra: x.obra, contacto: x.contacto, cliente: x.cliente, proximo: o.proximo || null, pede: x.pede, fuQuem: x.fuQuem }; }
  function corpo(q) { var c = q.campos || {}; return { pedidoId: q.pedidoId, orcId: c.orcId, propId: c.propId, dia: c.dia, texto: c.texto, proximo: c.proximo || null }; }
  /** A proposta de uma nota da fila que já não vem na leitura: o bastante para mostrar o texto e a escrever outra vez, sobre a próxima
      ação que o servidor disse ao recusar. */
  function daFila(q) { var c = q.campos || {}; return comActual(proposta({ orcId: c.orcId, propId: c.propId, obra: c.obra, contacto: c.contacto, cliente: c.cliente, pede: c.pede, fuQuem: c.fuQuem, prox: c.proximo && c.proximo.visto }), (q.details || {}).actual); }
  function resposta(d) { return { repetido: !!(d && d.repetido), obra: txt(d && d.obra), data: dia(d && d.data), escolha: txt(d && d.escolha), prox: accao(d && d.prox) }; }
  /** O 409 MUDOU: a proposta já não aceita notas, ou a próxima ação já não é a que se viu. */
  function mudou(actual) {
    var s = (actual || {}).situacao;
    if (s === 'arquivado') return 'O orçamento foi arquivado no computador: a nota não ficou gravada.';
    if (s === 'fora') return 'Este cliente já saiu do projeto: a nota não ficou gravada. Vê a obra no computador.';
    var a = accao((actual || {}).prox), at = accaoTexto(a);
    if (s === 'acao') return 'A próxima ação mudou entretanto' + (at ? ' (agora é ' + at + (a.quem ? ', de ' + a.quem : '') + ')' : ' (agora não há nenhuma)') + '. A nota não ficou gravada: abre-a e escolhe outra vez.';
    if (s === 'fechada') return 'A proposta deixou de estar em curso: já não leva próximo follow-up. A nota não ficou gravada: abre-a e guarda outra vez.';
    if (s === 'proximo') return 'Falta dizer quando é o próximo follow-up. A nota não ficou gravada: abre-a e escolhe.';
    return 'A proposta mudou entretanto: a nota não ficou gravada.';
  }
  /** Só o que é próprio deste comando; o resto (rede, sessão, 409) é a mensagem() de validar.js (null). */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'COMERCIAL_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (MENSAGENS[c]) return { accao: 'parar', code: c, details: null, texto: MENSAGENS[c] };
    return null;
  }
  function entregue(q) {
    var r = q.resposta || {}, e = r.escolha;
    return 'Nota guardada · fica na proposta de ' + (r.obra || (q.campos && q.campos.obra) || '') + (e === 'data' ? ' · próximo follow-up a ' + D.textoDiaCurto(r.prox.data) : (e === 'manter' ? ' · mantém-se ' + accaoTexto(r.prox) : (e === 'sem' ? ' · sem próximo follow-up' : '')));
  }

  var api = { ROTA: ROTA, TITULO: TITULO, PREFIXO: PREFIXO, TEXTO_MAX: TEXTO_MAX, MENSAGENS: MENSAGENS, fundir: fundir, paraGuardar: paraGuardar, todas: todas, achar: achar, marcarNota: marcarNota, marcarActual: marcarActual, proximoNaFila: proximoNaFila, resumoProximo: resumoProximo, accaoTexto: accaoTexto, opcoes: opcoes, escolhaValida: escolhaValida, proximoInvalido: proximoInvalido, proximoDe: proximoDe, botao: botao,
    valor: valor, quando: quando, pessoa: pessoa, deFalar: deFalar, titulo: titulo, estado: estado, textoNaFila: textoNaFila, curto: curto, linhaFollow: linhaFollow, linhaProposta: linhaProposta, alvo: alvo, topo: topo, numero: numero, deQuem: deQuem,
    daProposta: daProposta, oQueAcontece: oQueAcontece, textoInvalido: textoInvalido, feito: feito, campos: campos, corpo: corpo, daFila: daFila, resposta: resposta, mudou: mudou, mensagem: mensagem, entregue: entregue };
  V.ligar('comercial', 'nota', api);
  return api;
}));
