/* DOE · Telemóvel — o Market Place do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-comercial-v2.html): a
   lógica, sem DOM. UMD como comercial.js (self.DoeMovelMercado no browser, require em Node). São os projetos no radar que ainda não nos
   consultaram. O servidor (movelMarketplace.js) manda os vivos, já pela ordem do computador, e aceita «registar um contacto» e «projeto
   novo» (POST /movel/comercial/mercado), na fila de «Por validar» (validar.js, ligar). Regras desta página:
   - o projeto fica sempre com próxima ação: o quê, quando e quem; sem ela completa não se escolhe «Manter»;
   - o comando leva a próxima ação que se via (`visto`): se já é outra, o servidor recusa e a página diz a de agora;
   - o que se escreveu e se desfez, ou foi recusado, volta à folha. Arquivar e criar o orçamento ficam no computador. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'), require('./orcamentos.js'));
  else raiz.DoeMovelMercado = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal, raiz.DoeMovelOrcamentos);
}(typeof self !== 'undefined' ? self : this, function (D, V, OR) {
  'use strict';
  if (!D || !V || !OR) return null;
  var ROTA = '/movel/comercial/mercado', PREFIXO = 'k-', NOVO = 'novo', LIMITES = { texto: 2000, nome: 120, local: 120, origem: 500, acao: 200 };   // LIMITES_MERCADO (movelMarketplace.js)
  /** As fases, pela ordem do ecrã do computador (o mais perto do concurso primeiro). */
  var FASES = [['TECHNICAL', 'Technical Design'], ['CONCEPT', 'Concept Design'], ['IDEIA', 'Initial Concept'], ['', 'Fase por definir']], SITUACAO = { RADAR: 'No radar', CONTACTO: 'Contacto iniciado' };
  var TIPOS = [['TELEFONE', 'Telefonema'], ['EMAIL', 'Email'], ['REUNIAO', 'Reunião ou visita'], ['APRESENT', 'Apresentação DOE'], ['NOTA', 'Nota interna']];
  var A_PREPARAR = 'Gravar no Market Place pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = { SEM_COMERCIAL: 'O Market Place é só para o Comercial.', NAO_ENCONTRADO: 'Este projeto já não existe no computador. Nada ficou gravado.' };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function data(v) { return /^\d{4}-\d{2}-\d{2}$/.test(txt(v)) ? v : ''; }
  function visto(v) { v = v && typeof v === 'object' ? v : {}; return { acao: txt(v.acao), data: txt(v.data), quem: txt(v.quem) }; }

  // ── A leitura ──
  function projeto(m) {
    if (!m || typeof m !== 'object' || !txt(m.id)) return null;
    return { id: m.id, nome: OR.nome(txt(m.nome)) || 'Projeto', fase: FASES.some(function (f) { return f[0] === m.fase; }) ? txt(m.fase) : '', situacao: SITUACAO[m.situacao] ? m.situacao : 'RADAR', local: OR.nome(txt(m.local)), gabinete: txt(m.gabinete), promotor: txt(m.promotor), resp: txt(m.resp),
      acao: txt(m.acao), acaoData: data(m.acaoData || m.data), quem: txt(m.quem), visto: visto(m.visto), completa: m.completa === true, minha: m.minha === true, cts: lista(m.cts).map(OR.contacto).filter(Boolean) };
  }
  function ler(l) { return Array.isArray(l) ? l.map(projeto).filter(Boolean) : null; }
  function grupos(l) { return FASES.map(function (f) { return { k: f[0] || 'SEM', titulo: f[1], linhas: lista(l).filter(function (m) { return m.fase === f[0]; }) }; }).filter(function (g) { return g.linhas.length; }); }

  // ── As palavras ──
  function sub(m) { return [m.local, m.gabinete || m.promotor].filter(Boolean).join(' · ') || 'Local por saber'; }
  function acaoTxt(m) { return m.acao || 'Próxima ação'; }
  function proxima(m, hoje) { return OR.temAcao(m) ? OR.frase(m, acaoTxt(m), hoje) : 'Sem próxima ação'; }
  function fase(m) { return m.fase ? FASES.filter(function (f) { return f[0] === m.fase; })[0][1] : 'por definir'; }
  function acha(m, q) { return OR.acha(q, [m.nome, m.local, m.gabinete, m.promotor]); }
  /** Passa de «No radar» a «Contacto iniciado» com o primeiro contacto (uma nota não é um contacto). */
  function passa(m, tipo) { return m.situacao === 'RADAR' && tipo !== 'NOTA'; }

  // ── Os formulários ──
  // registar: { tipo, texto, px: '' | 'manter' | 'mudar', acao, data, quemId } · novo: { nome, local, fase, origem, acao, data }
  function pedeAcao(m, f) { return !m.completa || f.px === 'mudar'; }
  function vazioReg(m, hoje, eu) { return { tipo: 'TELEFONE', texto: '', px: m.completa && m.acaoData >= hoje ? 'manter' : '', acao: '', data: '', quemId: eu.id }; }
  function vazioNovo() { return { nome: '', local: '', fase: '', origem: '', acao: '', data: '' }; }
  function campoMau(t, max, rot, falta) { return String(t || '').trim() ? V.textoInvalido(t, max, rot) : (falta || ''); }
  function errosAcao(f, hoje) { return { acao: campoMau(f.acao, LIMITES.acao, 'A próxima ação', 'Escreve o que fazer a seguir.'), data: data(f.data) && f.data >= hoje ? '' : 'Indica uma data de hoje em diante.' }; }
  function errosReg(m, f, hoje) {
    var e = { texto: campoMau(f.texto, LIMITES.texto, 'O texto', 'Escreve o que se passou.'), px: m.completa && !f.px ? 'Escolhe se manténs ou mudas a próxima ação.' : '' };
    return pedeAcao(m, f) ? Object.assign(e, errosAcao(f, hoje)) : e;
  }
  function errosNovo(f, hoje) { return Object.assign({ nome: campoMau(f.nome, LIMITES.nome, 'O nome', 'Escreve o nome do projeto.'), local: campoMau(f.local, LIMITES.local, 'O local'), origem: campoMau(f.origem, LIMITES.origem, 'O texto') }, errosAcao(f, hoje)); }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function limpo(t) { return String(t || '').replace(/\r\n?/g, '\n').trim(); }
  /** x: o projeto, ou { id: 'novo', nome } num novo; o: { accao, dia, f, quem }. */
  function campos(x, o) { return { accao: o.accao, id: x.id, projeto: o.accao === NOVO ? null : x, dia: o.dia, f: Object.assign({}, o.f), quem: o.quem || '' }; }
  function corpo(q) {
    var c = q.campos, f = c.f, b = { pedidoId: q.pedidoId, accao: c.accao };
    if (c.accao === NOVO) return Object.assign(b, { nome: limpo(f.nome), local: limpo(f.local), fase: f.fase, origem: limpo(f.origem), acao: limpo(f.acao), data: f.data });
    return Object.assign(b, { id: c.id, tipo: f.tipo, texto: limpo(f.texto), dia: c.dia, visto: c.projeto.visto, proximo: pedeAcao(c.projeto, f) ? { escolha: 'mudar', texto: limpo(f.acao), data: f.data, quemId: f.quemId } : { escolha: 'manter' } });
  }
  function resposta(d) { return { id: txt(d && d.id), nome: OR.nome(txt(d && d.nome)), situacao: txt(d && d.situacao), prox: visto(d && d.prox), minha: !!(d && d.minha), repetido: !!(d && d.repetido) }; }
  function agora(p) { return p.acao || p.data ? '«' + (p.acao || 'próxima ação') + '»' + (data(p.data) ? ' a ' + D.textoDiaCurto(p.data) : '') + (p.quem ? ', de ' + p.quem : '') : ''; }
  function mudou(actual) {
    var a = actual || {}, p = agora(visto(a.prox));
    if (a.situacao === 'fechado') return 'Este projeto saiu do radar no computador. Nada ficou gravado.';
    if (a.situacao === 'acao') return 'A próxima ação mudou entretanto' + (p ? ' (agora é ' + p + ')' : ' (agora não há nenhuma)') + '. Nada ficou gravado: abre-o e escolhe outra vez.';
    if (a.situacao === 'proximo') return 'Falta a próxima ação. Nada ficou gravado: abre-o e marca uma.';
    return 'O projeto mudou entretanto. Nada ficou gravado.';
  }
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'COMERCIAL_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    return MENSAGENS[c] ? { accao: 'parar', code: c, details: null, texto: MENSAGENS[c] } : null;
  }
  function nomeDe(q) { return (q.resposta && q.resposta.nome) || OR.nome(q.campos.accao === NOVO ? limpo(q.campos.f.nome) : q.campos.projeto.nome); }
  function entregue(q) { return (q.campos.accao === NOVO ? 'No Market Place · ' : 'Guardado · ') + nomeDe(q); }
  function tituloFila(q) { return q && q.campos && q.campos.accao === NOVO ? 'Novo projeto' : 'Registar contacto'; }

  // ── A fila por cima da leitura ──
  function meus(fila, contaId) { return lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.accao === 'mercado' && q.contaId === contaId && q.estado !== 'entregue'; }); }
  /** 'enviar' (há um registo na fila), 'erro' (o servidor recusou o último) ou ''. */
  function estado(m, fila, contaId) { var l = meus(fila, contaId).filter(function (q) { return q.campos.id === m.id; }); return l.some(function (q) { return q.estado !== 'parado'; }) ? 'enviar' : (l.length ? 'erro' : ''); }
  function parado(m, fila, contaId) { return meus(fila, contaId).filter(function (q) { return q.campos.id === m.id && q.estado === 'parado'; })[0] || null; }
  /** O projeto novo que o servidor recusou, ou null. */
  function novoParado(fila, contaId) { return meus(fila, contaId).filter(function (q) { return q.campos.accao === NOVO && q.estado === 'parado'; })[0] || null; }
  /** Os projetos novos ainda por entrar, para a lista dizer «A guardar…». */
  function porEntrar(fila, contaId) { return meus(fila, contaId).filter(function (q) { return q.campos.accao === NOVO && q.estado !== 'parado'; }).map(function (q) { var f = q.campos.f; return Object.assign(projeto({ id: q.id, nome: limpo(f.nome), local: limpo(f.local), fase: f.fase, acao: limpo(f.acao), acaoData: f.data, minha: true }), { novo: true }); }); }
  /** Depois de o servidor aceitar: a lista fica como ele a deixou, sem esperar pela leitura. */
  function marcar(c, q) {
    if (!c || !Array.isArray(c.mercado)) return c;
    var r = q.resposta || {}, k = q.campos, p = visto(r.prox), dados = { situacao: SITUACAO[r.situacao] ? r.situacao : 'RADAR', acao: p.acao, acaoData: data(p.data), quem: p.quem, visto: p, completa: !!(p.acao && p.data && p.quem), minha: !!r.minha };
    if (k.accao === NOVO) { if (r.id && !c.mercado.some(function (m) { return m.id === r.id; })) c.mercado.push(Object.assign(projeto({ id: r.id, nome: r.nome || k.f.nome, local: k.f.local, fase: k.f.fase, resp: p.quem }), dados)); }
    else c.mercado.forEach(function (m) { if (m.id === k.id) Object.assign(m, dados); });
    return c;
  }
  /** Recusado porque a próxima ação já é outra: o projeto fica com a de agora, para se escolher sobre ela. */
  function comActual(m, a) { if (m && a && a.prox) { var p = visto(a.prox); Object.assign(m, { acao: p.acao, acaoData: data(p.data), quem: p.quem, visto: p, completa: a.completa === true }); } return m; }

  var api = { ROTA: ROTA, TITULO: 'Market Place', PREFIXO: PREFIXO, NOVO: NOVO, LIMITES: LIMITES, FASES: FASES, SITUACAO: SITUACAO, TIPOS: TIPOS, projeto: projeto, ler: ler, grupos: grupos, sub: sub, acaoTxt: acaoTxt, proxima: proxima, fase: fase, acha: acha, passa: passa, pedeAcao: pedeAcao, vazioReg: vazioReg, vazioNovo: vazioNovo, errosReg: errosReg, errosNovo: errosNovo,
    titulo: function (x) { return x.nome; }, campos: campos, corpo: corpo, resposta: resposta, mudou: mudou, mensagem: mensagem, entregue: entregue, tituloFila: tituloFila, nomeDe: nomeDe, estado: estado, parado: parado, novoParado: novoParado, porEntrar: porEntrar, marcar: marcar, comActual: comActual };
  V.ligar('', 'mercado', api);
  return api;
}));
