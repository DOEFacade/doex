/* DOE · Telemóvel — o armazém (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «Armazém»): a lógica, sem DOM.
   UMD como operario.js (self.DoeMovelArmazem no browser, require em Node). A conta é SÓ de telemóvel; quem é do armazém, o que chega e o que
   sai decide-os o servidor (GET /movel/armazem, movelArmazem.js). Regras desta página:
   - recebe uma OC e dá um PT por saído, sempre com a foto da guia; não cria PT, não muda datas, não vê preços;
   - «hoje» só vale no dia em que foi lido;
   - «feito» só depois de o servidor aceitar: até lá diz-se «a registar». A fila é a da casca (tipo 'arm') e o envio o de trabalhos.js. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./trabalhos.js'), require('./operario.js'));
  else raiz.DoeMovelArmazem = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelTf, raiz.DoeMovelOperario);
}(typeof self !== 'undefined' ? self : this, function (D, T, O) {
  'use strict';
  if (!D || !T || !O) return null;
  var ROTA = '/movel/armazem', LS = 'doeMovel.armazem', LIMITE_COPIA = 400 * 1024, GUIAS = 4;
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function num(v) { return Number(v) > 0 ? Math.round(Number(v)) : 0; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function dia(v) { return RE_DIA.test(txt(v)) ? v : ''; }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

  // ── A leitura ──
  function ler(deps) { return D.pedir(deps, 'GET', ROTA); }
  /** O que fazer com uma leitura que falhou: a regra do operário, com o código desta rota. */
  function falha(r) {
    if (r && r.code === 'SEM_ARMAZEM') return { tipo: 'recusa', code: r.code, texto: '' };
    var f = O.falha(r); if (f.tipo === 'erro' && !(r && r.message)) f.texto = 'Não consegui ler o que chega e o que sai.';
    return f;
  }
  function obra(o) { var b = obj(o); return b && (txt(b.codigo) || txt(b.nome)) ? { codigo: txt(b.codigo), nome: txt(b.nome) } : null; }
  function oc(x) { return obj(x) && txt(x.id) ? { id: x.id, codigo: txt(x.codigo), fornecedor: txt(x.fornecedor), material: txt(x.material), obra: obra(x.obra), op: txt(x.op), prevista: dia(x.prevista), parcial: x.parcial === true } : null; }
  function pt(x) {
    return obj(x) && txt(x.id) ? { id: x.id, numero: txt(x.numero), obra: obra(x.obra), destino: x.destino === 'osc' ? 'osc' : 'obra', dia: dia(x.dia), hora: txt(x.hora), nVolumes: num(x.nVolumes), tipoVolumes: txt(x.tipoVolumes), chave: txt(x.chave), saiuAs: txt(x.saiuAs),
      volumes: lista(x.volumes).filter(function (v) { return obj(v) && txt(v.texto); }).map(function (v) { return { texto: v.texto, sub: txt(v.sub) }; }) } : null;
  }
  function limpar(l, f) { return lista(l).map(f).filter(Boolean); }
  /** A cópia de uma leitura: só o que a página usa. null se a forma não se conhece. */
  function fundir(r) {
    if (!obj(r) || !txt(r.hoje) || !obj(r.chegar) || !obj(r.enviar)) return null;
    var c = r.chegar, e = r.enviar, nc = obj(r.nChegar) || {}, ne = obj(r.nEnviar) || {};
    return { hoje: r.hoje, lidoEm: txt(r.lidoEm), comandos: r.comandos === true, porInstalar: r.porInstalar === true,
      chegar: { hoje: limpar(c.hoje, oc), amanha: limpar(c.amanha, oc), semana: limpar(c.semana, oc), outras: limpar(c.outras, oc) }, nChegar: { hoje: num(nc.hoje), amanha: num(nc.amanha), semana: num(nc.semana), outras: num(nc.outras), atrasadas: num(nc.atrasadas) },
      enviar: { hoje: limpar(e.hoje, pt), amanha: limpar(e.amanha, pt) }, nEnviar: { hoje: num(ne.hoje), amanha: num(ne.amanha) }, saidos: limpar(r.saidos, pt), ptAntigos: num(r.ptAntigos),
      pedidos: lista(r.pedidos).filter(function (p) { return obj(p) && txt(p.id); }).map(function (p) { return { id: p.id, ref: txt(p.ref), material: txt(p.material), qtd: Number(p.qtd) || 0, un: txt(p.un), obra: obra(p.obra), pedidoEm: dia(p.pedidoEm), de: Number(p.de) || 0, resp: ['HA', 'PARTE', 'NAO'].indexOf(p.resp) >= 0 ? p.resp : '', respQtd: Number(p.respQtd) || 0 }; }), nPedidos: num(r.nPedidos), responde: r.responde === true,
      ops: limpar(r.ops, O.limparOp).filter(function (o) { return o.obra; }), semObra: num(r.semObra), truncado: r.truncado === true, registar: r.registar === true };
  }
  function paraGuardar(contaId, data) { var t = JSON.stringify({ contaId: String(contaId), data: data }); return t.length <= LIMITE_COPIA ? t : ''; }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) ? fundir(o.data) : null;
  }

  // ── O que ainda não chegou ao servidor (a fila) ──
  /** O registo por enviar (ou parado) desta conta sobre uma OC ou um PT, ou null. */
  function pendente(fila, contaId, registo) { return lista(fila).filter(function (q) { return q && q.tipo === 'arm' && q.contaId === String(contaId) && q.campos && q.campos.registo === registo; }).slice(-1)[0] || null; }
  /** Já se tocou no botão e vai a caminho (um parado não aconteceu). */
  function aCaminho(fila, contaId, registo) { var q = pendente(fila, contaId, registo); return !!q && q.estado !== 'parado'; }
  function achar(d, accao, id) {
    if (!d) return null;
    var l = accao === 'receber' ? d.chegar.hoje.concat(d.chegar.amanha, d.chegar.semana, d.chegar.outras) : d.enviar.hoje.concat(d.enviar.amanha);
    return l.filter(function (x) { return x.id === id; })[0] || null;
  }

  // ── As palavras ──
  function tituloOc(x) { return [x.codigo, x.fornecedor].filter(Boolean).join(' · '); }
  function numeroPt(x) { return /^\d/.test(x.numero) ? 'PT ' + x.numero : x.numero; }
  function nomeObra(o) { return o ? o.nome || o.codigo : ''; }
  function tituloPt(x) { return [numeroPt(x), nomeObra(x.obra) || (x.destino === 'osc' ? 'subcontratado' : 'sem obra')].join(' · '); }
  function quando(d, hoje) { return !d ? 'sem data' : d === hoje ? 'hoje' : D.difDias(hoje, d) === 1 ? 'amanhã' : D.textoDiaCurto(d); }
  /** «4 volumes», ou «2 linhas» quando o PT não diz os volumes; '' quando não diz o que leva. */
  function textoVolumes(x) { return !x.nVolumes ? '' : x.tipoVolumes === 'linhas' ? pl(x.nVolumes, 'linha', 'linhas') : pl(x.nVolumes, 'volume', 'volumes'); }
  function subOc(x, hoje) { return [x.material, x.prevista === hoje ? '' : x.prevista ? 'prevista ' + quando(x.prevista, hoje) : 'sem data', x.parcial ? 'já veio parte' : ''].filter(Boolean).join(' · ') || 'Sem descrição'; }
  function subPt(x, hoje) {
    if (x.saiuAs) return [textoVolumes(x), 'saiu às ' + x.saiuAs].filter(Boolean).join(' · ');
    return [textoVolumes(x) || 'sem volumes no PT', x.dia && x.dia < hoje ? 'devia ter saído a ' + D.textoDiaMes(x.dia) : x.hora].filter(Boolean).join(' · ');
  }
  function textoQtd(q) { return String(Math.round(Number(q) * 1000) / 1000).replace('.', ','); }
  function linhaPedido(p, hoje) { return { titulo: [p.ref, p.material].filter(Boolean).join(' · ') || 'Material', sub: [p.qtd ? textoQtd(p.qtd) + ' ' + (p.un || 'un') : '', nomeObra(p.obra), p.pedidoEm ? 'pedido ' + (p.pedidoEm === hoje ? 'hoje' : 'a ' + D.textoDiaMes(p.pedidoEm)) : '', textoResposta(p)].filter(Boolean).join(' · ') }; }
  // ── A resposta ao material a reservar ──
  /** O que está escolhido para um pedido: o que a pessoa tocou, ou a resposta já dada. */
  function escolha(p, sel) { var s = sel && sel[p.id]; if (s && s.de === p.de) return s; return p.resp ? { r: p.resp, qtd: p.resp === 'PARTE' ? textoQtd(p.respQtd) : '' } : null; }
  /** «1.000» é mil (a vírgula é que separa as casas). */
  function lerQtd(t) { var s = String(t || '').replace(/\s/g, ''); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, ''); return Number(s.replace(',', '.')); }
  function porResponder(d) { return d && d.responde ? d.pedidos.filter(function (p) { return !p.resp && p.de > 0; }).length : 0; }
  /** As respostas por enviar. { lista, incompletas }: «Há só…» sem uma quantidade entre zero e o pedido não segue. */
  function respostas(pedidos, sel) {
    var l = [], mal = 0;
    lista(pedidos).forEach(function (p) {
      var s = sel && sel[p.id]; if (!s || !s.r || !(p.de > 0) || s.de !== p.de) return;
      var q = s.r === 'HA' ? p.de : s.r === 'NAO' ? 0 : lerQtd(s.qtd);
      if (s.r === 'PARTE' && !(q > 0 && q < p.de)) { mal++; return; }
      if (p.resp === s.r && (s.r !== 'PARTE' || p.respQtd === q)) return;
      l.push({ id: p.id, r: s.r, qtd: q, de: p.de });
    });
    return { lista: l.slice(0, 60), incompletas: mal };
  }
  function responder(deps, l) { return D.pedir(deps, 'POST', ROTA, { accao: 'responder', respostas: l }); }
  function textoResposta(p) { return p.resp === 'HA' ? 'respondido: há tudo' : p.resp === 'NAO' ? 'respondido: não há' : p.resp === 'PARTE' ? 'respondido: há só ' + textoQtd(p.respQtd) : ''; }

  /** O topo: a próxima ação. x: { d (os dados de HOJE ou null), chegam, saem (por tratar), parados, atrasadas }. { antes, em, depois }. */
  function topo(x) {
    if (x.parados) return { em: pl(x.parados, 'registo', 'registos'), depois: (x.parados === 1 ? ' não entrou' : ' não entraram') + ': toca em «Por enviar»' };
    if (!x.d) return null;
    if (x.chegam) return { antes: x.chegam === 1 ? 'Chega ' : 'Chegam ', em: x.chegam + ' OC', depois: ' hoje: confere-' + (x.chegam === 1 ? 'a' : 'as') };
    if (x.saem) return { antes: x.saem === 1 ? 'Sai ' : 'Saem ', em: x.saem + ' PT', depois: ' hoje: confere os volumes' };
    if (x.atrasadas) return { antes: x.atrasadas === 1 ? 'Está ' : 'Estão ', em: x.atrasadas + ' OC', depois: (x.atrasadas === 1 ? ' atrasada' : ' atrasadas') + ' por receber' };
    if (x.responder) return { antes: 'Há ', em: pl(x.responder, 'material', 'materiais'), depois: ' por responder' };
    if (x.antigos) return { antes: 'Há ', em: x.antigos + ' PT', depois: ' por sair há mais de uma semana' };
    return x.certo === false ? null : { antes: 'Nada para fazer agora' };   // sem ler nesta abertura não se promete (fica a saudação)
  }
  function semAcentos(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  /** «Chegou alguma? Procura-a»: qualquer OC por receber, pelo número, o fornecedor, o material, a obra ou a OP. */
  function procurar(d, q) {
    var ps = semAcentos(q).split(/\s+/).filter(Boolean); if (!d || !ps.length) return [];
    return d.chegar.hoje.concat(d.chegar.amanha, d.chegar.semana, d.chegar.outras).filter(function (x) { var h = semAcentos([x.codigo, x.fornecedor, x.material, x.op, x.obra ? x.obra.codigo + ' ' + x.obra.nome : ''].join(' ')); return ps.every(function (p) { return h.indexOf(p) >= 0; }); });
  }

  // ── O formulário (um por OC ou PT; em memória) ──
  function formNovo(accao, x) { return { accao: accao, id: x.id, x: x, fotos: [], aPreparar: 0, erroFoto: '', parcial: null, conf: {}, chave: chaveVolumes(x), tentou: false }; }
  function chaveVolumes(x) { return JSON.stringify([x.chave || '', x.nVolumes || 0, x.volumes || []]); }
  /** A leitura nova trouxe outra lista de volumes: conferem-se outra vez. */
  function actualizar(f, x) { var k = chaveVolumes(x); if (k !== f.chave) { f.conf = {}; f.chave = k; } f.x = x; return f; }
  function conferidos(f) { return (f.x.volumes || []).filter(function (_, i) { return f.conf[i]; }).length; }
  /** O que falta para o botão: '' (nada), ou a frase inteira da barra. */
  function falta(f) {
    if (f.accao === 'receber') {
      if (f.aPreparar) return 'A preparar a foto…';
      if (f.parcial === null) return f.fotos.length ? 'Diz se veio tudo ou se falta parte' : 'Diz o que veio e tira a foto da guia';
      return f.fotos.length ? '' : 'Tira a foto da guia para receber';
    }
    var n = (f.x.volumes || []).length - conferidos(f), l = [];
    if (n) l.push('conferir ' + (f.x.tipoVolumes === 'linhas' ? pl(n, 'linha', 'linhas') : pl(n, 'volume', 'volumes')));
    if (!f.fotos.length) l.push('tirar a foto da guia');
    if (f.aPreparar) return 'A preparar a foto…';
    return l.length ? 'Falta ' + l.join(' e ') : '';
  }
  /** O que acontece a seguir (por cima do botão, com tudo pronto). */
  function aSeguir(f) {
    if (f.accao === 'receber') return f.parcial ? 'Avisa as Compras; a OC continua por receber' : 'Vai avisar as Compras que chegou';
    return f.x.obra ? 'Vai avisar o gestor de projeto e o Diretor de Obra de ' + nomeObra(f.x.obra) : 'Este PT não diz a obra: não há a quem avisar';
  }

  // ── O registo na fila ──
  function item(f, o) {
    var agora = o.agora || new Date(), campos = { registo: f.id };
    if (f.accao === 'receber') campos.parcial = f.parcial === true; else { campos.volumes = f.x.nVolumes; campos.chave = f.x.chave || ''; }
    return { id: 'q-' + o.novoId(), tipo: 'arm', estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''), registoId: 'arm-' + String(o.novoId()).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 50), obraId: '',
      accao: f.accao, campos: campos, pedidoId: T.novoPedidoId(o.novoId), titulo: f.accao === 'receber' ? tituloOc(f.x) : tituloPt(f.x), resumo: nomeObra(f.x.obra),
      fotos: f.fotos.slice(0, GUIAS).map(function (x, i) { return { n: i + 1, nPedido: i + 1, sha256: x.sha256, tipo: x.tipo, tamanho: x.tamanho, estado: 'por-declarar', blob: x.blob }; }),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false, resposta: null, erro: '', avisos: [] };
  }
  function corpo(q) {
    return Object.assign({ accao: q.accao, pedidoId: q.pedidoId, id: q.registoId, feitoEm: q.criadoEm, fotos: q.fotos.map(function (f) { return { n: f.nPedido, sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho }; }) }, q.campos);
  }
  function aplicar(q, data) {
    var por = {}; lista(data && data.fotos).forEach(function (f) { por[String(f.nPedido)] = f; });
    q.resposta = { codigo: txt(data && data.codigo), avisados: lista(data && data.avisados).filter(txt), hora: txt(data && data.hora), jaEstava: !!(data && data.jaEstava === true) };
    q.fotos.forEach(function (f) {
      var s = por[String(f.nPedido)]; if (!s) return;
      f.n = Number(s.n);
      if (s.estado === 'por-enviar') { f.estado = f.blob ? 'por-enviar' : 'servidor'; f.uploadUrl = s.uploadUrl || ''; }
      else if (s.estado === 'removida') { f.estado = 'removida'; delete f.blob; }
      else { f.estado = 'confirmada'; f.uploadUrl = ''; delete f.blob; }
    });
  }
  function mensagem(e) {
    var c = (e && e.code) || '', m = (e && e.message) || '';
    if (c === 'ARMAZEM_POR_INSTALAR') return { accao: 'repetir', longo: true, texto: 'O armazém ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'TOKEN_DE_AMBITO') return { accao: 'repetir', longo: true, recuada: true, texto: 'O armazém está a ser atualizado no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'DIA_FECHADO') return { accao: 'parar', fechado: true, texto: 'A foto da guia chegou tarde demais ao servidor. O registo ficou feito, sem ela: entrega a guia às Compras ou ao gestor de projeto.' };
    if (['NAO_POR_RECEBER', 'NAO_POR_SAIR', 'VOLUMES_MUDARAM', 'NAO_ENCONTRADO', 'SEM_ARMAZEM', 'CONTA_EXTERNA', 'SEM_PERFIL', 'PAPEL_SEM_ESCRITA', 'FALTA_GUIA', 'VALIDATION_ERROR', 'ID_EM_USO', 'ID_INVALIDO'].indexOf(c) >= 0) return { accao: 'parar', texto: m || 'O servidor não aceitou este registo.' };
    return D.mensagemDiario(e);
  }
  var CFG = { rota: ROTA, entidade: 'ENT', corpo: corpo, aplicar: aplicar, mensagem: mensagem, novoIdRegisto: function (n) { return 'arm-' + n(); } };
  function processar(q, deps) { return T.processarComando(q, deps, CFG); }
  function tituloItem(q) { return (q.accao === 'receber' ? 'Receber' : 'Saída') + ' · ' + q.titulo; }
  function resumoItem(q) { var k = q.campos || {}; return [q.accao === 'receber' ? (k.parcial ? 'falta parte' : 'veio tudo') : k.volumes ? 'tudo conferido' : '', pl(lista(q.fotos).length, 'foto da guia', 'fotos da guia')].filter(Boolean).join(' · '); }
  /** O aviso logo a seguir ao toque: ainda não está feito. */
  function aRegistar(q) { return (q.accao === 'receber' ? 'A registar a chegada · ' : 'A registar a saída · ') + q.titulo; }
  /** Depois de o servidor aceitar, com quem ficou mesmo avisado. */
  function feito(q) {
    if (q.resposta && q.resposta.jaEstava) {   // outra pessoa registou primeiro: o servidor guardou só a guia
      var g = lista(q.fotos).some(function (f) { return f.estado === 'confirmada'; });
      return (q.accao === 'receber' ? 'Já estava recebida · ' : 'Já tinha saído · ') + q.titulo + ' · não se registou outra vez' + (g ? '; a foto da guia ficou guardada' : '') + (q.campos.parcial ? '. Se falta parte, diz às Compras' : '');
    }
    var a = (q.resposta && q.resposta.avisados) || [], quem = a.length ? a.join(' e ') + (a.length > 1 || a[0] === 'Compras' ? ' avisados' : ' avisado') : 'ninguém para avisar no DOE';
    return (q.accao === 'receber' ? (q.campos.parcial ? 'Recebida em parte · ' : 'Recebida · ') : 'Saiu · ') + q.titulo + ' · ' + quem.replace('Compras avisados', 'Compras avisadas');
  }

  return { ROTA: ROTA, LS: LS, GUIAS: GUIAS, ler: ler, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, pendente: pendente, aCaminho: aCaminho, achar: achar, tituloOc: tituloOc, tituloPt: tituloPt, nomeObra: nomeObra, quando: quando,
    textoVolumes: textoVolumes, subOc: subOc, subPt: subPt, linhaPedido: linhaPedido, escolha: escolha, respostas: respostas, responder: responder, textoQtd: textoQtd, porResponder: porResponder, topo: topo, procurar: procurar, formNovo: formNovo, actualizar: actualizar, conferidos: conferidos, falta: falta, aSeguir: aSeguir, item: item, corpo: corpo, aplicar: aplicar, mensagem: mensagem,
    processar: processar, tituloItem: tituloItem, resumoItem: resumoItem, aRegistar: aRegistar, feito: feito, pl: pl };
}));
