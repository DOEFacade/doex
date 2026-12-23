/* DOE · Telemóvel — o perfil do Comercial (22 dez 2026; refeito a 23 dez pelo protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-comercial-v2.html): a lógica, sem DOM. UMD como compras.js (self.DoeMovelComercial no browser, require em Node). O servidor
   (movelComercial.js) manda, no campo `comercial` do GET /movel/validar e SÓ a quem é do Comercial, todos os orçamentos (`lista`, uma linha
   por proposta), o Market Place, as reuniões e a equipa. Aqui: a leitura (`fundir`), a cópia no telemóvel e «Registar follow-up ou visita»
   (POST /movel/comercial/nota), na fila de «Por validar» (validar.js, ligar). As palavras e os filtros das linhas são de orcamentos.js; o
   Market Place é de mercado.js; as reuniões, de reunioes.js. Regras desta página:
   - o que é para hoje só vale no dia em que foi lido; os orçamentos, os valores e os telefones de outro dia mostram-se, com a data da leitura;
   - o registo pede o próximo follow-up, como o «+ Registar» do computador (só numa proposta em curso: `pede`); as datas sugeridas vêm do
     servidor, e o que se grava é a data que se mostrou; se a próxima ação mudou entretanto, o servidor recusa e a página diz a de agora;
   - a nota não muda estados nem valores;
   - «Guardado» só quando o servidor aceita; até lá a linha diz «A guardar…», com Desfazer;
   - um texto escrito nunca se perde calado: o Desfazer e a recusa do servidor devolvem-no à folha. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'), require('./orcamentos.js'), require('./mercado.js'), require('./reunioes.js'), require('./visitas.js'));
  else raiz.DoeMovelComercial = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal, raiz.DoeMovelOrcamentos, raiz.DoeMovelMercado, raiz.DoeMovelReunioes, raiz.DoeMovelVisitas);
}(typeof self !== 'undefined' ? self : this, function (D, V, OR, MK, RE, VI) {
  'use strict';
  if (!D || !V || !OR || !MK || !RE || !VI) return null;
  var ROTA = '/movel/comercial/nota', TITULO = 'Registar follow-up ou visita', PREFIXO = 'n-', TEXTO_MAX = 2000;   // LIMITES_COMERCIAL.texto (movelComercial.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/, COPIA_MAX = 200 * 1024;   // a cópia no telemóvel: acima disto, sem os fechados (LIMITE_COPIA de validar.js é para tudo o que está por validar)
  /** Os tipos do computador (ORC_COM_TIPOS), com o que se pergunta em cada um. */
  var TIPOS = [['FOLLOWUP', 'Follow-up', 'O que se passou'], ['REUNIAO', 'Reunião ou visita', 'O que se decidiu'], ['NOTA', 'Nota interna', 'A nota']];
  var A_PREPARAR = 'Registar pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = { SEM_COMERCIAL: 'Registar aqui é só para o Comercial.', NAO_ENCONTRADO: 'Esta proposta já não existe no computador. O registo não ficou gravado.', SEM_PERMISSAO: 'Não estás nesta reunião: só quem lá está regista o que se decidiu.' };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : ''; }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

  function accao(v) { v = v && typeof v === 'object' ? v : {}; return { acao: txt(v.acao), data: txt(v.data), quem: txt(v.quem) }; }

  // ── A leitura ──
  /** Uma linha: uma proposta, ou (sem `propId`) um orçamento ainda sem proposta. O servidor não manda o que está vazio. */
  function proposta(x) {
    if (!x || typeof x !== 'object' || !txt(x.orcId)) return null;
    return { id: x.orcId + '|' + txt(x.propId), orcId: x.orcId, propId: txt(x.propId), cod: txt(x.cod), obra: OR.nome(txt(x.obra)) || 'Orçamento', cliente: txt(x.cliente), contacto: txt(x.contacto), tel: /^\+?\d{6,15}$/.test(txt(x.tel)) ? x.tel : '', telTexto: txt(x.telTexto),
      valor: num(x.valor), enviada: dia(x.enviada), dias: num(x.dias), falado: x.falado === true, acao: txt(x.acao), acaoData: dia(x.acaoData), quem: txt(x.quem), minha: x.minha === true, pede: x.pede === true, prox: accao(x.prox), fuQuem: txt(x.fuQuem),
      numero: txt(x.numero), com: txt(x.com), orc: txt(x.orc), meu: x.meu === true, est: OR.ESTADOS[x.est] ? x.est : 'SEM', aguarda: x.aguarda === true, hojeFu: x.hojeFu === true, ctId: txt(x.ctId), empresa: txt(x.empresa), cargo: txt(x.cargo) };
  }
  /** O campo `comercial` como a página o usa, ou null (a conta não é do Comercial, ou a Edge de antes, sem `lista`). Uma lista a `null` não
      se conseguiu ler: diz-se, não se dá por vazia. */
  function fundir(c) {
    if (!c || typeof c !== 'object' || !('lista' in c) || !(c.lista === null || Array.isArray(c.lista))) return null;
    var dt = c.datas || {}, eu = c.eu || {};
    return { hoje: dia(c.hoje), eu: { id: txt(eu.id), nome: txt(eu.nome) }, datas: { 7: dia(dt[7]), 30: dia(dt[30]) }, diretor: c.diretor === true, comandos: c.comandos === true, porInstalar: c.porInstalar === true, soLeitura: c.soLeitura === true,
      reunioesOk: c.reunioesOk === true && c.comandos === true, mercadoOk: c.mercadoOk === true && c.comandos === true, semFechados: c.semFechados === true,
      lista: c.lista ? c.lista.map(proposta).filter(Boolean) : null, mercado: MK.ler(c.mercado), equipa: RE.gente(c.equipa),
      reunioes: Array.isArray(c.reunioes) ? RE.ordenar(c.reunioes.map(function (r) { return RE.reuniao(r, proposta); }).filter(Boolean)) : null, gente: RE.gente(c.gente),
      visitasOk: c.visitasOk === true, visitas: VI.ler(c.visitas), empresas: VI.empresas(c.empresas) };
  }
  function semVazios(x) { var r = {}; Object.keys(x).forEach(function (k) { var v = x[k]; if (v && !(k === 'prox' && !v.acao && !v.data && !v.quem)) r[k] = v; }); return r; }
  /** A cópia para ver sem rede: sem os campos vazios e, se for grande demais, sem os orçamentos fechados (`semFechados`: o filtro di-lo). */
  function paraGuardar(c) {
    if (!c) return null;
    var g = function (l) { return Object.assign({}, c, { lista: l && l.map(semVazios), mercado: c.mercado && c.mercado.map(semVazios) }); }, o = g(c.lista);
    if (c.lista && JSON.stringify(o).length > COPIA_MAX) { o = g(c.lista.filter(OR.emCurso)); o.semFechados = true; }
    // depois, a Agenda (sem rede, deixa de se ver) e só no fim os orçamentos: o que não cabe fica por ler, nunca por vazio
    if (JSON.stringify(o).length > COPIA_MAX) Object.assign(o, { visitas: null, empresas: [] });
    return JSON.stringify(o).length > COPIA_MAX ? Object.assign(o, { lista: null, mercado: null }) : o;
  }
  /** Todas as linhas de propostas, também a de cada reunião (a mesma proposta duas vezes). */
  function linhas(c) { return !c ? [] : lista(c.lista).concat(lista(c.reunioes).map(function (r) { return r.prop; }).filter(Boolean)); }
  function achar(c, id) { return linhas(c).filter(function (x) { return x.id === id; })[0] || null; }
  function souEu(c, nome) { var n = OR.norm(nome).trim(); return !!n && !!c && !!c.eu && n === OR.norm(c.eu.nome).trim(); }
  /** Depois de o servidor aceitar uma nota: a linha fica com a próxima ação que ficou. Sem esperar pela leitura. */
  function marcarNota(c, id, r) {
    if (!c || !r) return c;
    var mexeu = r.escolha === 'data' || r.escolha === 'sem';
    linhas(c).forEach(function (x) {
      if (x.id !== id) return; if (r.data === c.hoje) x.falado = true; if (!mexeu) return;
      x.prox = accao(r.prox); x.acao = x.prox.acao; x.acaoData = dia(x.prox.data); x.quem = x.prox.quem; x.minha = souEu(c, x.quem); x.hojeFu = !!x.acaoData && x.acaoData <= c.hoje;
    });
    if (r.reuniaoId && c.reunioes) c.reunioes = c.reunioes.filter(function (x) { return x.id !== r.reuniaoId; });
    return c;
  }
  /** O servidor recusou porque a próxima ação já é outra: a linha fica com a de agora, para se escolher sobre ela. */
  function comActual(x, a) { if (x && a && a.prox) { x.prox = accao(a.prox); x.pede = a.pede === true; x.fuQuem = txt(a.fuQuem); } return x; }
  function marcarActual(c, id, a) { linhas(c).forEach(function (x) { if (x.id === id) comActual(x, a); }); return c; }

  // ── As palavras ──
  function titulo(x) { return x.obra + (x.cliente || x.contacto ? ' · ' + (x.cliente || x.contacto) : ''); }
  function meusDaFila(fila, contaId, x) { return lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.accao === 'nota' && q.contaId === contaId && q.registoId === PREFIXO + x.id && q.estado !== 'entregue'; }); }
  /** 'enviar' (há uma nota na fila), 'erro' (o servidor recusou a última) ou ''. */
  function estado(x, fila, contaId) { var m = meusDaFila(fila, contaId, x); return m.some(function (q) { return q.estado !== 'parado'; }) ? 'enviar' : (m.length ? 'erro' : ''); }
  /** O registo desta proposta que o servidor recusou, ou null. */
  function parada(fila, contaId, x) { return meusDaFila(fila, contaId, x).filter(function (q) { return q.estado === 'parado'; })[0] || null; }
  /** O texto que ainda está na fila para esta proposta, ou ''. */
  function textoNaFila(fila, contaId, x) { var m = meusDaFila(fila, contaId, x), q = m.filter(function (y) { return y.estado !== 'parado'; })[0] || m[0]; return (q && q.campos && q.campos.texto) || ''; }
  /** O próximo follow-up que ainda está na fila, em palavras; '' sem ele. */
  function proximoNaFila(fila, contaId, x) { var m = meusDaFila(fila, contaId, x), q = m.filter(function (y) { return y.estado !== 'parado'; })[0]; return q ? resumoProximo(q.campos) : ''; }
  function resumoProximo(c) { var p = c && c.proximo; return !p ? '' : (p.escolha === 'data' ? 'próximo follow-up a ' + D.textoDiaCurto(p.data) : (p.escolha === 'manter' ? 'a próxima ação mantém-se' : 'sem próximo follow-up')); }
  function curto(t, n) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; }
  // ── O próximo follow-up (as regras de orcFu*, comercial-dashboard.js: as mesmas escolhas, nenhuma marcada à partida) ──
  // px: { k: '' | 'manter' | '7' | '30' | 'data' | 'sem', data } — a escolha na folha; `d`: { hoje, datas } da leitura.
  /** «Enviar revisão» a qui 17 dez; '' sem próxima ação. */
  function accaoTexto(p) { return p.acao || p.data ? '«' + (p.acao || 'próxima ação') + '»' + (p.data ? ' a ' + D.textoDiaCurto(p.data) : '') : ''; }
  /** As escolhas: [[k, rótulo]]. «Manter» só com uma próxima ação de hoje em diante. */
  function opcoes(x, d) {
    var dt = d.datas || {}, l = [];
    if (dia(x.prox.data) && x.prox.data >= d.hoje) l.push(['manter', 'Manter · ' + OR.dia(x.prox.data, d.hoje)]);
    ['7', '30'].forEach(function (k) { if (dt[k]) l.push([k, '+' + k + ' dias · ' + OR.dia(dt[k], d.hoje)]); });
    return l.concat([['data', 'Outra data'], ['sem', 'Sem próximo follow-up']]);
  }
  /** A escolha que ainda serve (a folha reabre, ou o dia mudou); senão, nenhuma. */
  function escolhaValida(x, d, px) { return px && opcoes(x, d).some(function (o) { return o[0] === px.k; }) && (px.k !== 'data' || px.data >= d.hoje) ? { k: px.k, data: px.data || '' } : { k: '', data: '' }; }
  function dataDe(px, d) { return px.k === '7' || px.k === '30' ? d.datas[px.k] : (px.k === 'data' ? dia(px.data) : ''); }
  function proximoInvalido(x, d, px) {
    if (!x.pede) return '';
    if (!px.k) return 'Escolhe quando é o próximo follow-up.';
    if (px.k !== 'data') return '';
    return px.data >= d.hoje && dia(px.data) ? '' : 'Indica uma data de hoje em diante.';
  }
  /** O que segue no comando: { escolha, data, visto }, ou null numa proposta que não o pede. */
  function proximoDe(x, d, px) { return !x.pede ? null : { escolha: px.k === 'manter' || px.k === 'sem' ? px.k : 'data', data: dataDe(px, d), visto: accao(x.prox) }; }
  function botao(x, d, px) { var dt = x.pede ? dataDe(px, d) : ''; return dt ? 'Guardar e marcar ' + OR.dia(dt, d.hoje) : 'Guardar'; }
  /** O que a folha do registo diz que vai acontecer. `n`: quantos clientes tem a obra; `eu`: o nome da pessoa. */
  function oQueAcontece(x, d, px, n, eu) {
    var dt = x.pede ? dataDe(px, d) : '', a = x.prox.acao, para = !x.fuQuem || OR.norm(x.fuQuem) === OR.norm(eu) ? 'ti' : x.fuQuem;
    return 'Fica no histórico da proposta' + (n > 1 && x.cliente ? ' de ' + x.cliente + (n > 2 ? ', não nas dos outros clientes' : ', não na do outro cliente') : '') + ', com o teu nome.' +
      (dt ? ' O próximo follow-up fica para ' + para + (a ? ', no lugar de «' + a + '»' : '') + '.' : (x.pede && px.k === 'sem' && a ? ' «' + a + '» deixa de estar marcado.' : ''));
  }
  function textoInvalido(t) { return String(t || '').trim() ? V.textoInvalido(t, TEXTO_MAX, 'O texto') : 'Escreve o que se passou.'; }
  function tipoDe(t) { return TIPOS.filter(function (y) { return y[0] === t; })[0] || TIPOS[1]; }   // sem tipo: «Reunião», como até 23 dez
  function tituloFila(q) { return tipoDe(q && q.campos && q.campos.tipo)[1]; }
  /** Que tipos se podem escolher: os três, ou só a visita (sem o SQL de 23 dez). */
  function tipos(c) { return c && c.reunioesOk ? TIPOS : [TIPOS[1]]; }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function campos(x, o) { return { orcId: x.orcId, propId: x.propId, dia: o.dia, texto: String(o.texto || '').replace(/\r\n?/g, '\n').trim(), tipo: tipoDe(o.registo)[0], reuniaoId: o.reuniaoId || '', reuniao: o.reuniao || null, obra: x.obra, contacto: x.contacto, cliente: x.cliente, proximo: o.proximo || null, pede: x.pede, fuQuem: x.fuQuem }; }
  function corpo(q) { var c = q.campos || {}; var b = { pedidoId: q.pedidoId, orcId: c.orcId, propId: c.propId, dia: c.dia, texto: c.texto, tipo: tipoDe(c.tipo)[0], proximo: c.proximo || null }; if (c.reuniaoId) b.reuniaoId = c.reuniaoId; return b; }
  /** A proposta de uma nota da fila que já não vem na leitura: o bastante para mostrar o texto e a escrever outra vez, sobre a próxima
      ação que o servidor disse ao recusar. */
  function daFila(q) { var c = q.campos || {}; return comActual(proposta({ orcId: c.orcId, propId: c.propId, obra: c.obra, contacto: c.contacto, cliente: c.cliente, pede: c.pede, fuQuem: c.fuQuem, prox: c.proximo && c.proximo.visto }), (q.details || {}).actual); }
  function resposta(d) { return { repetido: !!(d && d.repetido), obra: txt(d && d.obra), data: dia(d && d.data), reuniaoId: txt(d && d.reuniaoId), escolha: txt(d && d.escolha), prox: accao(d && d.prox) }; }
  /** O 409 MUDOU: a proposta já não aceita notas, ou a próxima ação já não é a que se viu. */
  function mudou(actual) {
    var s = (actual || {}).situacao;
    if (s === 'arquivado') return 'O orçamento foi arquivado no computador: o registo não ficou gravado.';
    if (s === 'fora') return 'Este cliente já saiu do projeto: o registo não ficou gravado. Vê a obra no computador.';
    if (s === 'reuniao-cancelada') return 'Esta reunião já não está marcada: o registo não ficou gravado. Regista na proposta.';
    if (s === 'reuniao-registada') return 'O que se decidiu nesta reunião já foi registado: este não ficou gravado.';
    var a = accao((actual || {}).prox), at = accaoTexto(a);
    if (s === 'acao') return 'A próxima ação mudou entretanto' + (at ? ' (agora é ' + at + (a.quem ? ', de ' + a.quem : '') + ')' : ' (agora não há nenhuma)') + '. O registo não ficou gravado: abre-o e escolhe outra vez.';
    if (s === 'fechada') return 'A proposta deixou de estar em curso: já não leva próximo follow-up. O registo não ficou gravado: abre-o e guarda outra vez.';
    if (s === 'proximo') return 'Falta dizer quando é o próximo follow-up. O registo não ficou gravado: abre-o e escolhe.';
    return 'A proposta mudou entretanto: o registo não ficou gravado.';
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
  function entregue(q) { return 'Guardado · ' + (OR.nome((q.resposta || {}).obra) || (q.campos && q.campos.obra) || ''); }

  var api = { ROTA: ROTA, TITULO: TITULO, PREFIXO: PREFIXO, TEXTO_MAX: TEXTO_MAX, MENSAGENS: MENSAGENS, fundir: fundir, paraGuardar: paraGuardar, achar: achar, souEu: souEu, marcarNota: marcarNota, marcarActual: marcarActual, proximoNaFila: proximoNaFila, resumoProximo: resumoProximo, accaoTexto: accaoTexto, opcoes: opcoes, escolhaValida: escolhaValida, proximoInvalido: proximoInvalido, proximoDe: proximoDe, botao: botao,
    titulo: titulo, estado: estado, parada: parada, textoNaFila: textoNaFila, curto: curto, oQueAcontece: oQueAcontece, textoInvalido: textoInvalido, tipoDe: tipoDe, tipos: tipos, tituloFila: tituloFila, campos: campos, corpo: corpo, daFila: daFila, resposta: resposta, mudou: mudou, mensagem: mensagem, entregue: entregue };
  V.ligar('comercial', 'nota', api);
  return api;
}));
