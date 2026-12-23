/* DOE · Telemóvel — os orçamentos do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-comercial-v2.html): a
   lógica, sem DOM. UMD como comercial.js (self.DoeMovelOrcamentos no browser, require em Node). O servidor (movelComercialLista.js) manda
   TODOS os orçamentos, uma linha por proposta, e os projetos do Market Place; aqui contam-se, filtram-se e escrevem-se. Regras desta página:
   - os números do Hoje e as listas que eles abrem saem das MESMAS linhas, pelas mesmas funções;
   - a vermelho só o que é da própria pessoa e está atrasado; o que é de outra começa pelo nome dela, sem cor;
   - o que é «para hoje» (`hojeFu`), quem aguarda resposta (`aguarda`), de quem é (`meu`, `minha`) e o estado (`est`) diz-os o servidor;
   - as obras estão gravadas em maiúsculas: `nome` escreve-as com letra normal, só no ecrã. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'));
  else raiz.DoeMovelOrcamentos = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal);
}(typeof self !== 'undefined' ? self : this, function (D, V) {
  'use strict';
  if (!D || !V) return null;
  /** Os estados do computador, com as palavras dele (ORC_STATUS_CFG, orcStatusCfgDe) e a ordem dos filtros (ORC_FILTRO_ESTADOS). */
  var ESTADOS = { NEGOCIACAO: 'Negociação', FOLLOW_UP: 'Follow-up', ARQUITECTURA: 'Arquitectura', ENVIADA: 'Enviada', EM_ESTUDO: 'Em análise', RECEBIDO: 'Recebido', PARADA: 'Parada', ORCAMENTACAO: 'Budget', CONCURSO: 'Concurso', SEM: 'Sem estado',
    GANHO: 'Ganha', PERDIDA: 'Perdida', CLIENTE_PERDEU: 'Cliente Perdeu', SEM_INTERESSE: 'Sem Interesse' };
  var CURSO = ['NEGOCIACAO', 'FOLLOW_UP', 'ARQUITECTURA', 'ENVIADA', 'EM_ESTUDO', 'RECEBIDO', 'PARADA', 'ORCAMENTACAO', 'CONCURSO', 'SEM'], FECHO = ['GANHO', 'PERDIDA', 'CLIENTE_PERDEU', 'SEM_INTERESSE'];
  var FILTROS = { hoje: 'Para hoje', sr: 'Sem resposta', semr: 'Sem responsável', fech: 'Fechados' };
  var MINUSCULAS = ['de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'nos', 'nas'];
  function lista(v) { return Array.isArray(v) ? v : []; }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  // ── As palavras ──
  /** «ALCÂNTARA OFFICES» → «Alcântara Offices»; siglas sem vogais, números romanos e códigos ficam. Um nome já com minúsculas não se toca. */
  function nome(s) {
    s = String(s || ''); if (s !== s.toUpperCase() || s === s.toLowerCase()) return s;
    return s.split(' ').map(function (w, i) {
      var l = w.toLowerCase();
      if (i && MINUSCULAS.indexOf(l) >= 0) return l;
      if (/^[IVX]+$/.test(w) || (w.length <= 4 && !/[AEIOUÁÉÍÓÚÂÊÔÃÕÀ]/.test(w)) || /\d/.test(w)) return w;
      return l.replace(/(^|[^a-zà-ÿ])([a-zà-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); });
    }).join(' ');
  }
  /** «412 k€», «1,2 M€», «850 €»; '' sem valor. */
  function valor(v) {
    if (!v) return '';
    if (v < 1000) return V.eur(v);
    var k = Math.round(v / 1000);
    return k < 1000 ? k + ' k€' : String(Math.round(v / 1e5) / 10).replace('.', ',') + ' M€';
  }
  /** «hoje», «amanhã», «ontem», «ter 5 jan» */
  function dia(d, hoje) { var n = D.difDias(hoje, d); return n === 0 ? 'hoje' : (n === 1 ? 'amanhã' : (n === -1 ? 'ontem' : D.textoDiaCurto(d))); }
  /** Quando é uma ação: «hoje», «era para ontem», «era para 10 nov», «ter 5 jan». */
  function quando(d, hoje) { return d >= hoje ? dia(d, hoje) : 'era para ' + (D.difDias(d, hoje) === 1 ? 'ontem' : D.textoDiaMes(d)); }
  /** O dia de um registo do histórico: «hoje», «ontem», «5 dez», «5 dez 2025». */
  function diaHist(d, hoje) { var n = D.difDias(d, hoje); return n === 0 ? 'hoje' : (n === 1 ? 'ontem' : D.textoDiaMes(d) + (n > 300 ? ' ' + d.slice(0, 4) : '')); }
  function min(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  /** O que há a fazer: «Ligar» diz a quem. */
  function oque(x) { return /^ligar$/i.test(x.acao) && x.contacto ? 'Ligar a ' + x.contacto : (x.acao || 'Follow-up'); }
  /** A próxima ação numa linha: a da própria diz só o que fazer; a de outra pessoa começa pelo nome dela. */
  function frase(x, t, hoje) { var q = x.acaoData ? ' · ' + quando(x.acaoData, hoje) : ''; return (x.minha || !x.quem ? t : x.quem + ': ' + min(t)) + q; }
  function temAcao(x) { return !!(x.acao || x.acaoData); }
  function proxima(x, hoje) { return temAcao(x) ? frase(x, oque(x), hoje) : (semDono(x) ? 'Ainda sem responsável' : 'Sem próxima ação'); }
  function estado(x) { return ESTADOS[x.est] || ESTADOS.SEM; }
  function enviada(x) { return !x.enviada ? '' : (x.dias ? 'há ' + pl(x.dias, 'dia', 'dias') : 'hoje'); }

  // ── De quem é, e o que pede atenção ──
  function emCurso(x) { return CURSO.indexOf(x.est) >= 0; }
  function semDono(x) { return !x.com && !x.orc; }
  /** A vermelho: é da própria pessoa e já passou o dia. Num orçamento, só o que conta como atrasado no Hoje (`hojeFu`: a ação esquecida de
      uma parada não conta, como no computador). */
  function atrasada(x, hoje) { return x.minha && !!x.acaoData && x.acaoData < hoje && (!x.est || (x.hojeFu && emCurso(x))); }
  function temMeus(d) { return lista(d.lista).some(function (x) { return x.meu; }); }
  /** Abre em «Todos» o Diretor Comercial e quem não tem orçamentos em curso em seu nome. */
  function todos(d) { return d.diretor || !lista(d.lista).some(function (x) { return x.meu && emCurso(x); }); }
  function paraHoje(d, tds) { return lista(d.lista).filter(function (x) { return x.hojeFu && emCurso(x) && (tds || x.minha); }); }
  function mercadoHoje(d, tds) { return lista(d.mercado).filter(function (m) { return !!m.acaoData && m.acaoData <= d.hoje && (tds || m.minha); }); }
  /** As outras propostas da mesma obra (outros clientes), com esta. */
  function irmas(d, x) { return lista(d && d.lista).filter(function (y) { return y.orcId === x.orcId && y.propId; }); }
  function conta(l, hoje, um, varios) {
    var n = l.filter(function (x) { return x.acaoData < hoje; }).length;
    return { sub: n ? pl(n, um, varios) : '', neg: l.some(function (x) { return atrasada(x, hoje); }) };
  }
  /** O Hoje, das mesmas linhas das listas: { todos, temMeus, fu, mk, meus, curso, semResposta, semDono, mercado }. */
  function resumo(d) {
    var T = todos(d), c = lista(d.lista).filter(emCurso), meus = c.filter(function (x) { return x.meu; }), fu = paraHoje(d, T), mk = mercadoHoje(d, T), a, h = d.hoje;
    var r = { todos: T, temMeus: meus.length > 0, meus: meus.length, curso: c.length, semDono: c.filter(semDono).length, semResposta: (T ? c : meus).filter(function (x) { return x.aguarda; }).length, mercado: lista(d.mercado).length, fu: null, mk: null };
    if (fu.length) { a = conta(fu, h, 'atrasado', 'atrasados'); r.fu = { titulo: pl(fu.length, 'follow-up', 'follow-ups') + (T ? '' : (fu.length === 1 ? ' teu' : ' teus')) + ' para hoje', sub: a.sub, neg: a.neg }; }
    if (mk.length === 1) r.mk = { id: mk[0].id, titulo: mk[0].acao || 'Próxima ação', sub: 'Market Place · ' + mk[0].nome + (mk[0].acaoData < h ? ' · ' + quando(mk[0].acaoData, h) : ''), neg: atrasada(mk[0], h) };
    else if (mk.length) { a = conta(mk, h, 'atrasada', 'atrasadas'); r.mk = { id: '', titulo: mk.length + ' ações do Market Place', sub: a.sub, neg: a.neg }; }
    return r;
  }
  // ── As listas ──
  function porData(a, b) { return (a.acaoData || '9').localeCompare(b.acaoData || '9') || a.obra.localeCompare(b.obra, 'pt') || a.id.localeCompare(b.id); }
  /** «Os meus» ou «Todos», em curso ou com um filtro (um estado, 'hoje', 'sr', 'semr', 'fech'): [{ k, titulo, linhas }]. */
  function grupos(d, amb, fil) {
    var T = amb === 'todos', l = lista(d.lista).filter(function (x) { return T || x.meu; });
    if (!fil) return CURSO.map(function (e) { var g = l.filter(function (x) { return x.est === e; }).sort(porData); return { k: e, titulo: ESTADOS[e] + ' · ' + g.length, linhas: g }; }).filter(function (g) { return g.linhas.length; });
    var f = { hoje: function (x) { return x.hojeFu && emCurso(x); }, sr: function (x) { return x.aguarda; }, semr: function (x) { return semDono(x) && emCurso(x); }, fech: function (x) { return !emCurso(x); } }[fil] || function (x) { return x.est === fil; };
    var r = fil === 'hoje' ? paraHoje(d, T) : l.filter(f);
    r.sort(fil === 'sr' ? function (a, b) { return b.dias - a.dias || porData(a, b); } : (fil === 'fech' || FECHO.indexOf(fil) >= 0 ? function (a, b) { return b.numero.localeCompare(a.numero) || porData(a, b); } : porData));
    return [{ k: fil, titulo: (fil === 'hoje' ? (T ? 'Follow-ups da equipa para hoje' : 'Os teus follow-ups de hoje') : rotulo(fil)) + (r.length ? ' · ' + r.length : ''), linhas: r }];
  }
  function rotulo(fil) { return FILTROS[fil] || ESTADOS[fil] || ''; }
  function acha(q, campos) { var n = norm(q).trim(); return !n || norm(campos.join(' ')).indexOf(n) >= 0; }
  function achaOrc(x, q) { return acha(q, [x.obra, x.numero, x.cliente, x.contacto]); }
  /** Quem é o contacto de uma proposta: { id, nome, empresa, cargo, tel, telTexto }, ou null. */
  function pessoa(x) { return x.contacto ? { id: x.ctId, nome: x.contacto, empresa: x.empresa || x.cliente, cargo: x.cargo, tel: x.tel, telTexto: x.telTexto } : null; }
  function contacto(c) { return c && typeof c === 'object' && typeof c.nome === 'string' && c.nome ? { id: String(c.id || ''), nome: c.nome, empresa: String(c.empresa || ''), cargo: String(c.cargo || ''), tel: /^\+?\d{6,15}$/.test(String(c.tel || '')) ? c.tel : '', telTexto: String(c.telTexto || '') } : null; }
  function subPessoa(p) { return [p.empresa, p.cargo].filter(Boolean).join(' · '); }
  /** O histórico, uma linha por coisa: [{ t, sub }]. */
  function historico(l, hoje) { return lista(l).filter(function (h) { return h && h.t && /^\d{4}-\d{2}-\d{2}$/.test(h.dia); }).map(function (h) { return { t: String(h.t), sub: diaHist(h.dia, hoje) + (h.quem ? ' · ' + (h.tu ? 'tu' : h.quem) : '') }; }); }

  return { ESTADOS: ESTADOS, CURSO: CURSO, FECHO: FECHO, FILTROS: FILTROS, pl: pl, norm: norm, nome: nome, valor: valor, dia: dia, quando: quando, diaHist: diaHist, oque: oque, frase: frase, temAcao: temAcao, proxima: proxima, estado: estado, enviada: enviada, emCurso: emCurso, semDono: semDono, atrasada: atrasada,
    temMeus: temMeus, todos: todos, paraHoje: paraHoje, mercadoHoje: mercadoHoje, irmas: irmas, resumo: resumo, grupos: grupos, rotulo: rotulo, acha: acha, achaOrc: achaOrc, pessoa: pessoa, contacto: contacto, subPessoa: subPessoa, historico: historico };
}));
