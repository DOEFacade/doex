/* DOE · Telemóvel — Pedidos de material (fatia 2b, entrega 1, 24 nov 2026): lógica pura (sem DOM), UMD como trabalhos.js
   (self.DoeMovelPm no browser, require em Node), testada em Node e contra o servidor real. Contrato: docs/analises/
   Movel-Material-Desenho.md («Entrega 1 construída»). Desenho: docs/prototipos/DOEX-Movel-Material-Prototipo.html (validado).
   Regras que cumpre (as dos trabalhos em falta):
   - as escritas são COMANDOS (`accao`) com o id do pedido e um `pedidoId` gerados aqui, na fila única da conta (itens com
     tipo 'pm'); sem rede ficam «por enviar» e seguem sozinhos, com o MESMO pedidoId (idempotência); o motor é o dos
     trabalhos (DoeMovelTf.processarComando), sem fotos (a divisão em entrega 1, sem fotos, e entrega 2, a Entrega com a
     foto da guia que o Pedro quis em P4, foi acordada com o Pedro em 24 nov);
   - o texto perigoso recusa-se AQUI, antes de entrar na fila (revisão, 14): os mesmos padrões do servidor
     (ocorrenciaEntrada.js › PADROES_PERIGOSOS, paridade em movel-material-dom.test.js); o servidor volta a recusá-lo;
   - a página NÃO tem regra de permissões própria: os botões de cada pedido e de cada linha são os do `pode` do servidor;
   - o estado é POR LINHA (Pedido · Aceite · A caminho · Recebido, ou Recusado, ou Cancelado: a que não vem, cancelada pela
     GP, com motivo; revisão de 24 nov, só a GP desde 25 nov); «A caminho» mostra de onde vem (origemTexto, 25 nov); «Atrasado» deriva-se pela regra do
     servidor (atrasada, a mesma de regrasMaterial.js, conferida pela tabela partilhada); «Há um problema» é uma frase;
   - 409 TRANSICAO_INVALIDA: o pedido relê-se e diz-se em linguagem de obra o que mudou;
   - o que se lê guarda-se na cache da conta (cache.pm): sai ao Sair e com o token revogado. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./trabalhos.js'));
  else raiz.DoeMovelPm = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelTf);
}(typeof self !== 'undefined' ? self : this, function (D, T) {
  'use strict';
  var LIMITES = { linhas: 20, texto: 120, quantidadeMax: 999999, nota: 300, motivo: 300, sugestoes: 6 };
  // A lista fechada do protótipo de 14 nov (o servidor, regrasMaterial.js › UNIDADES): m2 lê-se m².
  var UNIDADES = ['un', 'm', 'm2', 'kg', 'cx', 'rolo', 'saco'];
  var UNIDADE_ROTULO = { un: 'un', m: 'm', m2: 'm²', kg: 'kg', cx: 'cx', rolo: 'rolo', saco: 'saco' };
  var PROBLEMAS = [['MENOS', 'Chegou menos'], ['DANIFICADO', 'Veio danificado'], ['ERRADO', 'Veio errado']];
  var MOTIVOS_RECUSA = ['Há no armazém da obra', 'Já foi pedido', 'Fala comigo'];
  var MOTIVOS_CANCELA = ['O fornecedor já não tem', 'Já não é preciso', 'Vai noutro pedido'];
  // Os padrões do servidor (ocorrenciaEntrada.js › PADROES_PERIGOSOS = js/src/core/01c-texto-seguro.js): iguais, com teste.
  var PADROES_PERIGOSOS = [
    { re: /<\s*script\b/i, o: 'etiqueta <script>' },
    { re: /<\s*iframe\b/i, o: 'etiqueta <iframe>' },
    { re: /<\s*object\b|<\s*embed\b/i, o: 'etiqueta <object>/<embed>' },
    { re: /<\s*svg\b/i, o: 'etiqueta <svg>' },
    { re: /<[a-z!\/](?:"[^"]*"|'[^']*'|[^>"'])*(?:[\s\/"']|"[^"]*"|'[^']*')on\w+\s*=/i, o: 'atributo de evento (onerror, onload, onclick…)' },
    { re: /javascript\s*:/i, o: 'endereço javascript:' },
    { re: /data\s*:\s*text\/html/i, o: 'endereço data:text/html' },
  ];
  /** O que o servidor recusaria neste texto (a descrição), ou null. «L < 2000mm» passa. */
  function textoPerigoso(v) {
    if (typeof v !== 'string' || v.length < 4) return null;
    for (var i = 0; i < PADROES_PERIGOSOS.length; i++) if (PADROES_PERIGOSOS[i].re.test(v)) return PADROES_PERIGOSOS[i].o;
    return null;
  }
  /** A frase do aviso: «O motivo tem uma parte que não posso gravar (etiqueta <script>). Tira-a.» */
  function avisoPerigoso(rotulo, v) { var o = textoPerigoso(v); return o ? rotulo + ' tem uma parte que não posso gravar (' + o + '). Tira-a.' : null; }
  var POR_RECEBER = ['PEDIDO', 'ACEITE', 'A_CAMINHO'];
  var PASSO = { PEDIDO: 0, ACEITE: 1, A_CAMINHO: 2, RECEBIDO: 3 };
  function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function uuid(novoId) { return String(novoId ? novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ''); }
  function novoIdPm(novoId) { return ('pm-' + uuid(novoId)).slice(0, 64); }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function primeiro(nome) { var p = String(nome || '').trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1].charAt(0) + '.' : (p[0] || ''); }

  /** «6», «1,5», «200»: a quantidade à portuguesa (o servidor manda um número). */
  function textoQtd(q) { var n = Number(q); if (!isFinite(n)) return ''; return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function unidade(u) { return UNIDADE_ROTULO[u] || u || 'un'; }
  function qtdUn(l) { return textoQtd(l.quantidade) + ' ' + unidade(l.unidade); }
  /** O que a pessoa escreveu na quantidade («6», «1,5», «2.25») → número com até 2 casas, ou null. */
  function lerQtd(s) {
    var t = String(s == null ? '' : s).trim().replace(',', '.');
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
    var n = Number(t); return n > 0 && n <= LIMITES.quantidadeMax ? n : null;
  }

  // ── O estado de uma linha (a regra do servidor: doe_pm_atrasada) ──
  /** Atrasada: por receber com a chegada antes de hoje, ou com o «preciso até» do pedido antes de hoje. */
  function atrasadaLinha(l, precisoAte, hoje) {
    var e = l && l.estado;
    if (POR_RECEBER.indexOf(e) < 0) return false;
    if (e === 'A_CAMINHO' && l.chega && l.chega < hoje) return true;
    return !!(precisoAte && precisoAte < hoje);
  }
  /** A palavra, a cor e o facto da linha (o protótipo): «Pedido · à espera da GP», «Aceite · Ana P., 10:20», «A caminho ·
      chega hoje», «Atrasado · chegava seg 23 nov», «Recebido · por Rui S.», «Recusado · Há no armazém da obra». passo: a
      régua de 4 pontos (0 a 3; −1 sem régua); tom: a cor dos pontos. */
  function palavra(l, p, hoje) {
    var pa = (p && p.precisoAte) || null, prob = l.problema ? 'nota da obra: ' + (l.problema.nota || nomeProblema(l.problema.tipo).toLowerCase()) : '';
    if (l.estado === 'ANULADO') return { p: 'Tirado', c: 'neu-t', f: 'por quem pediu', passo: -1, tom: '' };
    if (l.estado === 'RECUSADO') return { p: 'Recusado', c: 'neg-t', f: (l.motivo || '') + (l.decidido && l.decidido.nome ? ' · ' + primeiro(l.decidido.nome) : ''), passo: -1, tom: 'neg' };
    if (l.estado === 'CANCELADO') { var ca = l.cancelado || {}; return { p: 'Cancelado', c: 'neu-t', f: (ca.motivo || l.motivo || 'não vem') + (ca.nome ? ' · ' + primeiro(ca.nome) : ''), passo: -1, tom: '' }; }
    if (l.estado === 'RECEBIDO') return { p: 'Recebido', c: 'pos-t', f: (l.recebido && l.recebido.nome ? 'por ' + primeiro(l.recebido.nome) : '') + (l.recebido && l.recebido.em ? ' · ' + quando(l.recebido.em, hoje) : '') + (textoGuiaLinha(l) ? ' · ' + textoGuiaLinha(l) : ''), passo: 3, tom: 'pos' };
    if (prob && fotosAtivas(l).length) prob += ' · ' + pl(fotosAtivas(l).length, 'foto', 'fotos');   // entrega 2: o problema com as fotos da linha
    var passo = PASSO[l.estado] || 0;
    if (atrasadaLinha(l, pa, hoje)) {
      var f = l.estado === 'A_CAMINHO' && l.chega && l.chega < hoje ? 'chegava ' + D.textoDiaMes(l.chega) : 'precisava até ' + D.textoDiaMes(pa);
      if (l.estado === 'A_CAMINHO' && origemTexto(l)) f += ' · ' + origemTexto(l);
      return { p: 'Atrasado', c: 'neg-t', f: prob ? f + ' · ' + prob : f, passo: passo, tom: 'neg' };
    }
    if (l.estado === 'A_CAMINHO') return { p: 'A caminho', c: 'ama-t', f: prob || ((l.chega ? (l.chega === hoje ? 'chega hoje' : 'chega ' + D.textoDiaCurto(l.chega)) : 'sem data prevista') + (origemTexto(l) ? ' · ' + origemTexto(l) : '')), passo: 2, tom: 'ama' };
    if (l.estado === 'ACEITE') return { p: 'Aceite', c: 'nav-t', f: prob || (l.decidido && l.decidido.nome ? primeiro(l.decidido.nome) + (l.decidido.em ? ', ' + quando(l.decidido.em, hoje) : '') : 'aceite'), passo: 1, tom: '' };
    return { p: 'Pedido', c: 'neu-t', f: 'à espera da Gestão de Projeto' + ((l.pode || []).indexOf('linha-editar') >= 0 ? ' · podes corrigir' : ''), passo: 0, tom: '' };
  }
  /** De onde vem uma linha «A caminho» (25 nov 2026, decisão do Pedro; o GP escolhe-a no computador): «Encomenda n.º OCV 26/120 ·
      Vidraria Central» ou «Do stock». Só o n.º e o fornecedor (P13), nunca valores. '' sem origem (marcada antes de 25 nov). */
  function origemTexto(l) {
    var o = l && l.origem;
    if (!o || typeof o !== 'object') return '';
    if (o.tipo === 'STOCK') return 'Do stock';
    if (o.tipo !== 'OC') return '';
    var num = typeof o.num === 'string' ? o.num.trim() : '', forn = typeof o.fornecedor === 'string' ? o.fornecedor.trim() : '';
    return (num ? 'Encomenda n.º ' + num : 'Encomenda das Compras') + (forn ? ' · ' + forn : '');
  }
  /** Entrega 2 (9 dez 2026): com que guia chegou uma linha recebida («com a guia Vidralux», «com a guia n.º GR 118», «com a
      guia»). '' sem Entrega (recebida sem guia, ou antes da entrega 2). */
  function textoGuiaLinha(l) {
    var e = l && l.recebido && l.recebido.ent; if (!e || !e.id) return '';
    var f = typeof e.fornecedor === 'string' ? e.fornecedor.trim() : '', g = typeof e.guia === 'string' ? e.guia.trim() : '';
    return 'com a guia' + (f ? ' ' + f : (g ? ' n.º ' + g : ''));
  }
  /** As fotos do problema de uma linha que ainda contam (as tiradas já não vêm do servidor). */
  function fotosAtivas(l) { return ((l && l.fotos) || []).filter(function (f) { return f && f.estado !== 'removida'; }); }
  function quando(iso, hoje) { var d = T.diaDe(iso); if (!d) return ''; return d === hoje ? D.horaDe(iso) : D.textoDiaMes(d); }
  function nomeProblema(t) { var x = PROBLEMAS.filter(function (p) { return p[0] === t; })[0]; return x ? x[1] : 'Há um problema'; }
  /** O pedido está aberto enquanto houver uma linha por receber (a regra do servidor, `aberto`). */
  function aberto(p) { return (p.linhas || []).some(function (l) { return POR_RECEBER.indexOf(l.estado) >= 0; }); }
  /** Os números da lista com os nomes do bloco Material do Hoje (a mesma população): por decidir, aceites, a caminho, chega
      hoje, atrasados, por receber, recebidos (todos os da lista). */
  function contas(pedidos, hoje) {
    var s = { porDecidir: 0, aceites: 0, aCaminho: 0, chegaHoje: 0, atrasados: 0, porReceber: 0, recebidos: 0, abertos: 0, fechados: 0 };
    (pedidos || []).forEach(function (p) {
      if (naVista(p)) s.abertos++; else s.fechados++;
      (p.linhas || []).forEach(function (l) {
        if (l.estado === 'PEDIDO') s.porDecidir++;
        if (l.estado === 'ACEITE') s.aceites++;
        if (l.estado === 'A_CAMINHO') { s.aCaminho++; if (l.chega === hoje) s.chegaHoje++; }
        if (atrasadaLinha(l, p.precisoAte, hoje)) s.atrasados++;
        if (POR_RECEBER.indexOf(l.estado) >= 0) s.porReceber++;
        if (l.estado === 'RECEBIDO') s.recebidos++;
      });
    });
    return s;
  }
  /** Os pedidos de um filtro: «abertos» (alguma linha por receber) ou «fechados»; os abertos com atrasos primeiro, depois os
      mais antigos; os fechados, os mais recentes primeiro. */
  /** 22 dez 2026: um pedido com um material recusado por ver fica em «Abertos» até ao «Visto» (`porVer`, do servidor). */
  function temPorVer(p) { return ((p && p.linhas) || []).some(function (l) { return l.porVer; }); }
  function naVista(p) { return aberto(p) || temPorVer(p); }
  function filtrar(pedidos, filtro, hoje) {
    var f = filtro === 'fechados' ? 'fechados' : 'abertos';
    var l = (pedidos || []).filter(function (p) { return (f === 'abertos') === naVista(p); });
    l.sort(function (a, b) {
      if (f === 'fechados') return String(b.alteradoEm || b.criadoEm || '').localeCompare(String(a.alteradoEm || a.criadoEm || ''));
      var va = temPorVer(a) ? 0 : 1, vb = temPorVer(b) ? 0 : 1; if (va !== vb) return va - vb;   // o recusado por ver primeiro
      var ra = (a.linhas || []).some(function (x) { return atrasadaLinha(x, a.precisoAte, hoje); }) ? 0 : 1, rb = (b.linhas || []).some(function (x) { return atrasadaLinha(x, b.precisoAte, hoje); }) ? 0 : 1;
      return ra - rb || String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''));
    });
    return l;
  }
  /** «Hoje, 09:58 · a Ana P.»: o cabeçalho de um pedido. paraQuem: {nome} da leitura (o decisor). */
  function cabecalho(p, hoje, paraQuem) {
    var d = p.dia || T.diaDe(p.criadoEm), h = p.criadoEm ? D.horaDe(p.criadoEm) : '';
    var quandoTxt = d === hoje ? 'Hoje' + (h ? ', ' + h : '') : D.textoDiaCurto(d);
    var quem = p.autor && !p.autor.eu ? 'de ' + primeiro(p.autor.nome) : (paraQuem && paraQuem.nome ? 'a ' + primeiro(paraQuem.nome) : '');
    return { t: quandoTxt + (quem ? ' · ' + quem : ''), ate: p.precisoAte ? 'preciso até ' + (p.precisoAte === hoje ? 'hoje' : (D.difDias(hoje, p.precisoAte) === 1 ? 'amanhã' : D.textoDiaCurto(p.precisoAte))) : '' };
  }
  /** «Vai para Ana Pereira, GP da ALC» (sem decisor: à gestão). */
  function textoParaQuem(pq, codigo) {
    if (!pq) return 'Sem gestor de projeto nesta obra: o pedido vai à gestão';
    return 'Vai para ' + pq.nome + ', ' + (pq.papel === 'GP' ? 'gestor de projeto' : 'chefia da Gestão de Projeto') + (codigo ? ' da ' + codigo : '');
  }

  // ── O formulário (em memória; sem fotos) ──
  function linhaNova(un) { return { texto: '', qtd: '1', unidade: UNIDADES.indexOf(un) >= 0 ? un : 'un' }; }
  function formNovo(o) { return { obraId: (o && o.obraId) || '', linhas: [linhaNova()], precisoOp: '', precisoAte: null, nota: '', tentou: false }; }
  /** «Pedir outra vez» (22 dez 2026): o formulário já com o material recusado, para corrigir antes de enviar; ao enviar, a linha
      recusada fica vista (`visto`). O «preciso até» só passa se ainda não passou. */
  function formOutraVez(p, l, hoje) {
    var f = formNovo({ obraId: p.obraId });
    f.linhas = [{ texto: l.texto || '', qtd: textoQtd(l.quantidade) || '1', unidade: UNIDADES.indexOf(l.unidade) >= 0 ? l.unidade : 'un' }];
    if (p.precisoAte && p.precisoAte >= hoje) { f.precisoOp = 'escolher'; f.precisoAte = p.precisoAte; }
    f.visto = { id: p.id, n: l.n };
    return f;
  }
  /** «Hoje · Amanhã · Esta semana (sexta; ao fim de semana, a sexta seguinte) · Escolher». */
  function opcoesPreciso(hoje) {
    var w = D.diaDaSemana(hoje), sex = (5 - w + 7) % 7;
    return [['hoje', 'Hoje', hoje], ['amanha', 'Amanhã', D.somarDias(hoje, 1)], ['semana', 'Esta semana', D.somarDias(hoje, sex)], ['escolher', 'Escolher', null]];
  }
  /** A primeira coisa que falta (o que o botão diz), ou null. */
  function faltaForm(f, obraValida) {
    if (!f || !f.obraId || obraValida === false) return { campo: 'obra', texto: 'Falta escolher a obra' };
    var cheias = (f.linhas || []).filter(function (l) { return String(l.texto || '').trim(); });
    if (!cheias.length) return { campo: 'texto', texto: 'Falta escrever o material' };
    for (var i = 0; i < (f.linhas || []).length; i++) {
      var l = f.linhas[i]; if (!String(l.texto || '').trim()) continue;
      if (String(l.texto).trim().length > LIMITES.texto) return { campo: 'texto', i: i, texto: 'O nome do material tem mais de ' + LIMITES.texto + ' caracteres' };
      var pg = avisoPerigoso('O material ' + (i + 1), String(l.texto)); if (pg) return { campo: 'texto', i: i, texto: pg };
      if (lerQtd(l.qtd) === null) return { campo: 'qtd', i: i, texto: 'A quantidade de «' + String(l.texto).trim().slice(0, 24) + '» não é um número' };
    }
    if (cheias.length > LIMITES.linhas) return { campo: 'texto', texto: 'No máximo ' + LIMITES.linhas + ' materiais por pedido' };
    if (f.precisoOp === 'escolher' && !(f.precisoAte && T.RE_DIA.test(f.precisoAte))) return { campo: 'preciso', texto: 'Falta escolher o dia' };
    if (String(f.nota || '').trim().length > LIMITES.nota) return { campo: 'nota', texto: 'A nota tem mais de ' + LIMITES.nota + ' caracteres' };
    var pn = avisoPerigoso('A nota', String(f.nota || '')); if (pn) return { campo: 'nota', texto: pn };
    return null;
  }
  function camposCriar(f) {
    var c = { linhas: (f.linhas || []).filter(function (l) { return String(l.texto || '').trim(); }).map(function (l) { return { texto: String(l.texto).trim().replace(/\s+/g, ' ').slice(0, LIMITES.texto), quantidade: lerQtd(l.qtd), unidade: UNIDADES.indexOf(l.unidade) >= 0 ? l.unidade : 'un' }; }) };
    if (f.precisoAte) c.precisoAte = f.precisoAte;
    var n = String(f.nota || '').trim(); if (n) c.nota = n.slice(0, LIMITES.nota);
    return c;
  }
  /** Os chips «Pedidos antes nesta obra» (o servidor), sem os que já estão no formulário. */
  function sugestoes(lista, f) {
    var ja = {}; ((f && f.linhas) || []).forEach(function (l) { ja[String(l.texto || '').trim().toLowerCase()] = 1; });
    return (lista || []).filter(function (s) { return s && s.texto && !ja[s.texto.toLowerCase()]; }).slice(0, LIMITES.sugestoes);
  }
  /** Uma sugestão entra na primeira linha vazia (senão numa nova): quantidade 1 e a unidade de quando foi pedida. */
  function juntarSugestao(f, s) {
    var vazia = (f.linhas || []).filter(function (l) { return !String(l.texto || '').trim(); })[0];
    if (vazia) { vazia.texto = s.texto; vazia.unidade = UNIDADES.indexOf(s.unidade) >= 0 ? s.unidade : vazia.unidade; vazia.qtd = vazia.qtd || '1'; }
    else if (f.linhas.length < LIMITES.linhas) f.linhas.push({ texto: s.texto, qtd: '1', unidade: UNIDADES.indexOf(s.unidade) >= 0 ? s.unidade : 'un' });
    return f;
  }
  /** O stepper − / + (de 1 em 1; nunca abaixo de 1 com o −). */
  function passoQtd(qtd, d) { var n = lerQtd(qtd); if (n === null) n = 0; n = Math.round((n + d) * 100) / 100; if (n < 1) n = d < 0 ? 1 : n; return textoQtd(Math.min(LIMITES.quantidadeMax, n)); }

  // ── A cache da conta (cache.pm[obra] = { data, lidoEm }) ──
  var OBRAS_NA_CACHE = 4;
  function aparar(mapa, max) {
    var ks = Object.keys(mapa).sort(function (a, b) { return String((mapa[b] || {}).lidoEm || '').localeCompare(String((mapa[a] || {}).lidoEm || '')); });
    ks.slice(max).forEach(function (k) { delete mapa[k]; });
  }
  function guardarLista(cache, obra, data, agora) {
    if (!cache.pm || typeof cache.pm !== 'object') cache.pm = {};
    cache.pm[String(obra)] = { data: copia(data), lidoEm: (agora || new Date()).toISOString() };
    aparar(cache.pm, OBRAS_NA_CACHE);
    return cache;
  }
  function listaDe(cache, obra) { var x = cache && cache.pm && cache.pm[String(obra)]; return x && x.data ? x : null; }
  /** Um pedido que o servidor devolveu (num comando) entra na cópia, no lugar do antigo (ou à frente, se é novo). */
  function porRegisto(cache, registo) {
    if (!registo || !registo.obraId) return cache;
    var x = listaDe(cache, registo.obraId); if (!x) return cache;
    var l = x.data.pedidos || [], i = -1;
    l.forEach(function (p, j) { if (p.id === registo.id) i = j; });
    if (i >= 0) l[i] = copia(registo); else { l.unshift(copia(registo)); x.data.total = (Number(x.data.total) || 0) + 1; }
    x.data.pedidos = l;
    return cache;
  }

  // ── Os comandos (a fila única: itens com tipo 'pm') ──
  var CAMPOS = { criar: ['linhas', 'precisoAte', 'nota'], editar: ['precisoAte', 'nota'], 'linha-juntar': ['linhas'], 'linha-editar': ['n', 'texto', 'quantidade', 'unidade'],
    'linha-tirar': ['n'], 'linha-repor': ['n'], anular: [], aceitar: ['linhas'], recusar: ['linhas', 'motivo'], cancelar: ['linhas', 'motivo'], reabrir: ['n'], recebi: ['linhas'],
    problema: ['n', 'tipo', 'nota'], 'desfazer-rececao': ['n'], 'foto-tirar': ['n'], visto: ['n'] };
  /** Entrega 2: as fotos de um comando, numeradas por ordem (o `n` LOCAL; o servidor devolve o seu em `nPedido` → `n`). */
  function fotosDoItem(lista, max, papel) {
    return (lista || []).slice(0, max).map(function (f, i) { var g = { n: i + 1, nPedido: i + 1, sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho, estado: 'por-declarar' }; if (papel || f.papel) g.papel = papel || f.papel; if (f.blob) g.blob = f.blob; return g; });
  }
  /** Um item da fila. o: { accao, pm (o pedido, ou {id, obraId} no criar), campos, contaId, contaNome, novoId, agora, adiarMs, resumo,
      fotos? (entrega 2: só no `problema`, até 2, [{blob, sha256, tipo, tamanho}]) }. */
  function itemComando(o) {
    var agora = o.agora || new Date(), p = o.pm || {}, campos = {};
    (CAMPOS[o.accao] || []).forEach(function (k) { if (o.campos && Object.prototype.hasOwnProperty.call(o.campos, k) && o.campos[k] !== undefined) campos[k] = o.campos[k]; });
    return { id: 'q-' + uuid(o.novoId), tipo: 'pm', estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: String(p.id || ''), obraId: String(p.obraId || o.obraId || ''), accao: o.accao, campos: campos, pedidoId: T.novoPedidoId(o.novoId),
      versao: Number(p.versao) || 0, fotos: o.accao === 'problema' ? fotosDoItem(o.fotos, LIMITES_ENT.fotosLinha, 'problema') : [], resumo: String(o.resumo || resumoPedido(p) || '').slice(0, 80),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false, resposta: null, erro: '', avisos: [] };
  }
  function resumoPedido(p) { var ls = (p && p.linhas) || []; if (!ls.length) return ''; return ls[0].texto + (ls.length > 1 ? ' e mais ' + (ls.length - 1) : ''); }
  /** O corpo do POST /movel/pm (a lista fechada do contrato). */
  function corpoComando(item) {
    var c = { accao: item.accao, pedidoId: item.pedidoId, id: item.registoId };
    if (item.accao === 'criar') c.obraId = item.obraId;
    Object.keys(item.campos || {}).forEach(function (k) { c[k] = item.campos[k]; });
    if ((item.accao === 'editar' || item.accao === 'linha-editar') && item.versao) c.versao = item.versao;
    // entrega 2: as fotos da linha com problema (só do telemóvel; o servidor dá o `n` no pedido)
    var fs = (item.fotos || []).filter(function (f) { return f.estado !== 'removida'; }).map(function (f) { return { n: f.nPedido != null ? f.nPedido : f.n, sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho }; });
    if (item.accao === 'problema' && fs.length) c.fotos = fs;
    return c;
  }
  /** O pedido como fica com um comando por enviar (para se ver logo; a resposta do servidor substitui-o). */
  function aplicarLocal(p0, item, hoje, eu) {
    var p = copia(p0) || {}, c = item.campos || {}, agora = new Date().toISOString(), nome = (eu && eu.nome) || '';
    var ls = function (ns) { return (p.linhas || []).filter(function (l) { return (ns || []).indexOf(l.n) >= 0; }); };
    var um = function (n) { return (p.linhas || []).filter(function (l) { return l.n === n; }); };
    if (item.accao !== 'visto') p.historico = (p.historico || []).concat([{ accao: item.accao, em: agora, nome: nome }]);
    if (item.accao === 'visto') um(c.n).forEach(function (l) { l.porVer = false; });
    else if (item.accao === 'aceitar') ls(c.linhas).forEach(function (l) { if (l.estado === 'PEDIDO') { l.estado = 'ACEITE'; l.decidido = { nome: nome, em: agora }; } });
    else if (item.accao === 'recusar') ls(c.linhas).forEach(function (l) { if (l.estado === 'PEDIDO') { l.estado = 'RECUSADO'; l.motivo = c.motivo; l.decidido = { nome: nome, em: agora }; } });
    else if (item.accao === 'recebi') ls(c.linhas).forEach(function (l) { if (l.estado === 'ACEITE' || l.estado === 'A_CAMINHO') { l.estado = 'RECEBIDO'; l.recebido = { nome: nome, em: agora, eu: true }; } });
    else if (item.accao === 'cancelar') ls(c.linhas).forEach(function (l) { if (l.estado === 'ACEITE' || l.estado === 'A_CAMINHO') { l.estado = 'CANCELADO'; l.motivo = c.motivo; l.cancelado = { nome: nome, em: agora, motivo: c.motivo }; } });
    else if (item.accao === 'reabrir') um(c.n).forEach(function (l) {
      if (l.estado === 'CANCELADO') { l.estado = 'ACEITE'; l.cancelado = null; l.motivo = null; l.chega = null; l.caminho = null; }   // volta a Aceite, sem data
      else { l.estado = 'PEDIDO'; l.decidido = null; l.motivo = null; l.porVer = false; }
    });
    else if (item.accao === 'problema') um(c.n).forEach(function (l) { l.problema = { tipo: c.tipo, nota: c.nota || null, nome: nome, em: agora }; if ((item.fotos || []).length) l.fotos = (l.fotos || []).concat(item.fotos.filter(function (f) { return f.estado !== 'removida'; }).map(function (f) { return { n: -(f.nPedido || f.n), papel: 'problema', estado: 'por-enviar', pode: [], local: true, _blob: f.blob || null }; })); });
    else if (item.accao === 'foto-tirar') (p.linhas || []).forEach(function (l) { if (l.fotos) l.fotos = l.fotos.filter(function (f) { return f.n !== c.n; }); });   // entrega 2: a foto sai logo da vista
    else if (item.accao === 'desfazer-rececao') um(c.n).forEach(function (l) { l.estado = l.caminho ? 'A_CAMINHO' : 'ACEITE'; l.recebido = null; });
    else if (item.accao === 'linha-tirar') um(c.n).forEach(function (l) { l.estado = 'ANULADO'; l.anuladoEm = agora; });
    else if (item.accao === 'linha-repor') um(c.n).forEach(function (l) { l.estado = 'PEDIDO'; l.anuladoEm = null; });
    else if (item.accao === 'anular') (p.linhas || []).forEach(function (l) { if (l.estado === 'PEDIDO') { l.estado = 'ANULADO'; l.anuladoEm = agora; } });
    else if (item.accao === 'linha-editar') um(c.n).forEach(function (l) { if (c.texto) l.texto = c.texto; if (c.quantidade) l.quantidade = c.quantidade; if (c.unidade) l.unidade = c.unidade; });
    else if (item.accao === 'linha-juntar') { var mx = 0; (p.linhas || []).forEach(function (l) { mx = Math.max(mx, l.n); }); (c.linhas || []).forEach(function (x) { mx++; p.linhas.push({ n: mx, texto: x.texto, quantidade: x.quantidade, unidade: x.unidade, estado: 'PEDIDO', pode: [] }); }); }
    else if (item.accao === 'editar') { if (Object.prototype.hasOwnProperty.call(c, 'precisoAte')) p.precisoAte = c.precisoAte; if (Object.prototype.hasOwnProperty.call(c, 'nota')) p.nota = c.nota; }
    (p.linhas || []).forEach(function (l) { l.pode = []; l.atrasada = atrasadaLinha(l, p.precisoAte, hoje); });
    p.aberto = aberto(p); p.porEnviar = true; p.pode = [];   // até o servidor responder, nada mais se faz nele
    return p;
  }
  /** O pedido que nasce no telemóvel (o criar por enviar). */
  function registoProvisorio(item, eu, hoje) {
    var c = item.campos || {}, agora = item.criadoEm;
    var p = { id: item.registoId, obraId: item.obraId, autor: { nome: (eu && eu.nome) || '', eu: true }, dia: hoje, criadoEm: agora, precisoAte: c.precisoAte || null, nota: c.nota || null,
      linhas: (c.linhas || []).map(function (x, i) { return { n: i + 1, texto: x.texto, quantidade: x.quantidade, unidade: x.unidade, estado: 'PEDIDO', pode: [] }; }),
      versao: 0, alteradoEm: agora, pode: [], historico: [{ accao: 'criar', em: agora, nome: (eu && eu.nome) || '' }], porEnviar: true };
    p.aberto = aberto(p);
    return p;
  }
  /** Um comando recusado de vez marca o pedido «não entrou»; um conflito (a pessoa já viu o que mudou) não. */
  function paradoNaoEntrou(q) { return q.estado === 'parado' && q.motivo !== 'conflito'; }
  /** A lista que se mostra: a cópia do servidor com os comandos por enviar por cima (por ordem). */
  function comPendentes(lista, fila, obra, hoje, eu) {
    var l = (lista || []).map(copia), porId = {};
    var idx = function () { porId = {}; l.forEach(function (p, i) { porId[p.id] = i; }); }; idx();
    (fila || []).filter(function (q) { return (q.tipo === 'pm' || (q.tipo === 'ent' && q.accao === 'criar')) && q.obraId === obra && q.estado !== 'entregue'; }).sort(function (a, b) { return String(a.criadoEm).localeCompare(String(b.criadoEm)); }).forEach(function (q) {
      // entrega 2: a Entrega por enviar recebe as linhas dela (para se ver logo); a resposta do servidor (os pedidos) substitui-a
      if (q.tipo === 'ent') { if (!q.resposta && q.estado !== 'parado') receberPorEntrega(l, porId, q, eu); return; }
      if (q.accao === 'criar') { if (porId[q.registoId] == null) { var r = registoProvisorio(q, eu, hoje); if (paradoNaoEntrou(q)) r.comErro = q.erro || 'Não entrou'; l.unshift(r); idx(); } return; }
      var i = porId[q.registoId]; if (i == null) return;
      if (q.resposta && q.estado !== 'parado') return;   // entrega 2: o servidor já aceitou (as fotos ainda seguem): a cópia já é a dele
      if (q.estado === 'parado') { if (paradoNaoEntrou(q)) l[i].comErro = q.erro || 'Não entrou'; return; }
      l[i] = aplicarLocal(l[i], q, hoje, eu);
    });
    return l;
  }

  /** As linhas que uma Entrega por enviar recebe ficam «Recebido · por enviar», com a guia (fornecedor e n.º). */
  function receberPorEntrega(l, porId, q, eu) {
    var c = q.campos || {}, agora = q.criadoEm, nome = (eu && eu.nome) || '';
    (c.receber || []).forEach(function (x) {
      var i = porId[x.pmId]; if (i == null) return;
      var p = l[i];
      (p.linhas || []).forEach(function (ln) {
        if (ln.n !== x.n || (ln.estado !== 'ACEITE' && ln.estado !== 'A_CAMINHO')) return;
        ln.estado = 'RECEBIDO'; ln.recebido = { nome: nome, em: agora, eu: true, ent: { id: q.registoId, guia: c.guia || null, fornecedor: c.fornecedor || null } };
      });
      (p.linhas || []).forEach(function (ln) { ln.pode = []; });
      p.aberto = aberto(p); p.porEnviar = true; p.pode = [];
    });
  }
  /** Entrega 2: cada foto local fica com o seu estado (o `n` do servidor; por-enviar com o uploadUrl). O motor dos trabalhos. */
  function aplicarFotos(item, data) {
    var porN = {};
    (data.fotos || []).forEach(function (f) { porN[String(f.nPedido)] = f; });
    (item.fotos || []).forEach(function (f) {
      var s = porN[String(f.nPedido != null ? f.nPedido : f.n)]; if (!s) return;
      f.n = Number(s.n);
      if (s.estado === 'por-enviar') { f.estado = f.blob ? 'por-enviar' : 'servidor'; f.uploadUrl = s.uploadUrl || ''; }
      else if (s.estado === 'por-arquivar' || s.estado === 'arquivada') { f.estado = 'confirmada'; f.uploadUrl = ''; delete f.blob; }
      else if (s.estado === 'removida') { f.estado = 'removida'; f.uploadUrl = ''; delete f.blob; }
      else { f.estado = 'desconhecido'; f.uploadUrl = ''; }
    });
  }

  // ── A resposta do servidor e os erros ──
  function aplicarResposta(item, data) {
    aplicarFotos(item, data);
    item.resposta = { versao: Number(data.versao) || 0, repetido: !!data.repetido, mudadas: data.mudadas || [], naoMudadas: data.naoMudadas || [], substituiu: data.substituiu || null };
    item.registo = data.registo || null;
    item.avisos = [];
    (data.avisos || []).forEach(function (a) {
      if (a && a.motivo === 'sem-decisor') item.avisos.push('Esta obra não tem gestor de projeto nem chefia da Gestão de Projeto: o pedido vai à gestão.');
      if (a && a.campo === 'problema' && a.motivo === 'substituiu') item.avisos.push('Já havia um problema' + (a.valor ? ' dito por ' + primeiro(a.valor) : '') + ' nesta linha: ficou o teu.');   // entrega 2
    });
    var nao = data.naoMudadas || [], ja = nao.filter(function (x) { return x && x.motivo === 'ja'; }), nm = nao.length - ja.length;
    if (nm && (data.mudadas || []).length) item.avisos.push(pl(nm, 'material já tinha mudado', 'materiais já tinham mudado') + ' e ficaram como estavam.');
    // revisão (14): outra pessoa já tinha feito o mesmo (dois encarregados carregam «Recebi»): ok, e diz-se quem
    if (ja.length && !(data.mudadas || []).length) item.avisos.push(textoJa(ja, data.registo));
    if (data.substituiu && (item.accao === 'editar' || item.accao === 'linha-editar')) item.avisos.push(T.textoSubstituiu(data.substituiu, 'pedido'));
    return item;
  }
  /** Os erros em linguagem de obra (o que o motor dos trabalhos faz a seguir: parar, repetir, conflito). */
  function mensagemPm(e) {
    var c = (e && e.code) || '', d = (e && e.details) || {};
    if (c === 'TRANSICAO_INVALIDA') return { accao: 'conflito', estado: d.estado || '', versao: d.versao, texto: 'Isto já mudou noutro telemóvel ou no computador.' };
    if (c === 'SEM_PAPEL') return { accao: 'parar', texto: (e && e.message) || 'Não podes fazer isto neste pedido.' };
    if (c === 'DIA_FECHADO') return { accao: 'parar', fechado: true, texto: 'Já passaram os 7 dias em que quem pediu corrige e desfaz. Agora, só o gestor de projeto.' };
    if (c === 'TOKEN_DE_AMBITO') return { accao: 'repetir', longo: true, recuada: true, texto: 'Os pedidos de material estão a ser atualizados no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'MATERIAL_POR_INSTALAR') return { accao: 'repetir', longo: true, texto: 'Os pedidos de material ainda estão a ser preparados no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'CONTA_EXTERNA') return { accao: 'parar', externa: true, texto: 'Os pedidos de material são só das contas da DOE.' };
    if (c === 'NAO_EXISTE') return { accao: 'parar', texto: 'Este pedido já não existe nesta obra.' };
    // entrega 2: as fotos da linha com problema
    if (c === 'ENTREGAS_POR_INSTALAR') return { accao: 'repetir', longo: true, texto: 'As fotos do material ainda estão a ser preparadas no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'FOTOS_DEMAIS' || c === 'FOTO_ARQUIVADA') return { accao: 'parar', texto: (e && e.message) || 'O servidor não aceitou esta foto.' };
    if (c === 'LIMITE_DIARIO' || c === 'LINHAS_DEMAIS' || c === 'TEXTO_PERIGOSO' || c === 'VALIDATION_ERROR' || c === 'OBRA_INVALIDA') return { accao: 'parar', texto: (e && e.message) || 'O servidor não aceitou este pedido.' };
    return D.mensagemDiario(e);
  }
  var CFG_PM = { rota: '/movel/pm', entidade: 'MAT', corpo: corpoComando, aplicar: aplicarResposta, mensagem: mensagemPm, novoIdRegisto: novoIdPm };
  function processarPm(item, deps) { return T.processarComando(item, deps, CFG_PM); }
  function lerLista(deps, obra) { return D.pedir(deps, 'GET', '/movel/pm?obra=' + encodeURIComponent(obra)); }

  // ── O histórico e a fila, em linguagem de obra ──
  var ACCAO = { criar: 'Pedido', editar: 'Pedido mudado', 'linha-juntar': 'Material acrescentado', 'linha-editar': 'Material corrigido', 'linha-tirar': 'Material tirado',
    'linha-repor': 'Material reposto', anular: 'Pedido anulado', aceitar: 'Aceite', recusar: 'Recusado', reabrir: 'Reaberto', 'a-caminho': 'A caminho', cancelar: 'Cancelado',
    recebi: 'Recebido', problema: 'Há um problema', 'desfazer-rececao': 'Receção desfeita', 'foto-tirar': 'Foto tirada', 'foto-tirada': 'Foto tirada', 'foto-confirmada': 'Foto enviada',
    'foto-arquivada': 'Foto arquivada', 'foto-retirada': 'Foto retirada', visto: 'Visto' };
  function nomeAccao(a) { return ACCAO[a] || a; }
  var FRASE = { aceitar: 'já foi aceite', recusar: 'já foi recusado', 'a-caminho': 'já está a caminho', cancelar: 'já foi cancelado', recebi: 'já foi recebido', anular: 'já foi anulado', 'linha-tirar': 'já foi tirado', reabrir: 'já foi reaberto' };
  var JA_ESTADO = { ACEITE: 'aceite', RECUSADO: 'recusado', RECEBIDO: 'recebido', CANCELADO: 'cancelado', ANULADO: 'tirado' };
  /** «Já estava recebido por Bruno C.» / «Já estavam 2 recebidos»: o que outra pessoa já tinha feito (motivo «ja»). */
  function textoJa(ja, registo) {
    var e = JA_ESTADO[ja[0] && ja[0].estado] || 'feito', l = ((registo && registo.linhas) || []).filter(function (x) { return x.n === (ja[0] && ja[0].n); })[0];
    var quem = l && l.estado === 'RECEBIDO' && l.recebido && l.recebido.nome ? l.recebido.nome : (l && l.estado === 'CANCELADO' && l.cancelado ? l.cancelado.nome : (l && l.decidido ? l.decidido.nome : ''));
    if (ja.length > 1) return 'Já estavam ' + ja.length + ' ' + e.replace(/o$/, 'os') + ': não mudei nada.';
    return 'Já estava ' + e + (quem ? ' por ' + primeiro(quem) : '') + ': não mudei nada.';
  }
  /** «Já foi aceite por Ana Pereira.»: o que mudou a linha e quem (o histórico do servidor). */
  function textoConflito(registo) {
    var hs = (registo && registo.historico) || [], h = null;
    for (var i = hs.length - 1; i >= 0 && !h; i--) if (hs[i] && FRASE[hs[i].accao]) h = hs[i];
    if (!h) return 'Já mudou entretanto.';
    var f = FRASE[h.accao];
    return f.charAt(0).toUpperCase() + f.slice(1) + (h.nome ? ' por ' + h.nome : '') + '.';
  }
  function resumoItem(q) {
    var c = q.campos || {}, r = q.resumo || '';
    if (q.accao === 'criar') { var ls = c.linhas || []; return ls.length ? ls[0].texto + ' · ' + textoQtd(ls[0].quantidade) + ' ' + unidade(ls[0].unidade) + (ls.length > 1 ? ' e mais ' + (ls.length - 1) : '') : r; }
    if (q.accao === 'recusar') return r + ' · recusado: ' + (c.motivo || '');
    if (q.accao === 'cancelar') return r + ' · cancelado: ' + (c.motivo || '');
    if (q.accao === 'problema') return r + ' · ' + nomeProblema(c.tipo).toLowerCase() + (c.nota ? ': ' + c.nota : '') + ((q.fotos || []).length ? ' · ' + pl(q.fotos.length, 'foto', 'fotos') : '');
    return r + ' · ' + nomeAccao(q.accao).toLowerCase();
  }
  function tituloItem(q) { return q.accao === 'criar' ? 'Pedido de material' : 'Material · ' + nomeAccao(q.accao).toLowerCase(); }
  function disponivel(funcs) { return Array.isArray(funcs) && funcs.indexOf('material') >= 0; }

  // ══ Entrega 2 (9 dez 2026): a Entrega em obra com a foto da guia (contrato: docs/analises/Movel-Material-Desenho.md, 12.14 e
  //    12.15; desenho: docs/prototipos/DOEX-Movel-Material-Entrega2-Prototipo.html, validado na direcção B). Uma Entrega é uma
  //    guia: nasce SÓ pelo «Recebi» de um pedido (decisão a), com 1 a 4 páginas fotografadas, e recebe as linhas escolhidas na
  //    mesma gravação. Os comandos vão na fila única (itens com tipo 'ent'), pelo motor dos trabalhos, com as fotos por enviar
  //    (uploadUrl, retomáveis) e o mesmo pedidoId. A página não decide permissões: «Juntar página» e o ✕ vêm do `pode`. ══
  var LIMITES_ENT = { guias: 4, problemas: 2, fornecedor: 80, guia: 40, nota: 300, fotosLinha: 2, sugestoes: 4 };
  var FRASES_ENT = [['FALTA', 'Falta material'], ['DANIFICADO', 'Material danificado'], ['ERRADO', 'Material errado'], ['QTD_GUIA', 'Quantidade diferente da guia']];
  // as cores do computador e do protótipo (revisão de 9 dez 2026, P3): Registada e Com nota neutras, Com problema âmbar
  var ESTADO_ENT = { REGISTADA: ['Registada', ''], COM_NOTA: ['Com nota', ''], COM_PROBLEMA: ['Com problema', 'ama'] };
  function novoIdEnt(novoId) { return ('ent-' + uuid(novoId)).slice(0, 64); }
  /** A página só oferece a guia quando o servidor serve as entregas (Edge ∩ SQL): `entregas` nas funcionalidades. */
  function entregasDisponivel(funcs) { return disponivel(funcs) && funcs.indexOf('entregas') >= 0; }
  /** A Entrega sem pedido (10 dez 2026) só aparece quando o servidor a serve: `entregas-livres` (Edge ∩ SQL), por cima das entregas. */
  function entregasLivresDisponivel(funcs) { return entregasDisponivel(funcs) && funcs.indexOf('entregas-livres') >= 0; }
  function nomeFraseEnt(f) { var x = FRASES_ENT.filter(function (p) { return p[0] === f; })[0]; return x ? x[1] : f; }
  /** O estado de uma Entrega (o do servidor; a regra dele, doe_ent: sem «ok» é com problema, com nota é com nota). */
  function estadoEnt(e) { if (e && ESTADO_ENT[e.estado]) return e.estado; return e && e.ok === false ? 'COM_PROBLEMA' : (e && e.nota ? 'COM_NOTA' : 'REGISTADA'); }
  function palavraEnt(e) { if (e && e.porEnviar) return { p: e.comErro ? 'Não entrou' : 'Por enviar', c: e.comErro ? 'neg' : 'ama' }; var x = ESTADO_ENT[estadoEnt(e)]; return { p: x[0], c: x[1] }; }
  /** O nome da guia: o fornecedor, senão o n.º, senão «Entrega». Descritivo primeiro. */
  function tituloEnt(e) { var f = String((e && e.fornecedor) || '').trim(), g = String((e && e.guia) || '').trim(); return f || (g ? 'Guia n.º ' + g : 'Entrega'); }
  function paginasDe(e) { return ((e && e.fotos) || []).filter(function (f) { return f.papel === 'guia' && f.estado !== 'removida'; }); }
  function problemasDe(e) { return ((e && e.fotos) || []).filter(function (f) { return f.papel === 'problema' && f.estado !== 'removida'; }); }
  /** «2 de 2 páginas enviadas»: as páginas que já chegaram ao servidor. */
  function envioEnt(e) { var ps = paginasDe(e), k = ps.filter(function (f) { return f.estado !== 'por-enviar'; }).length; return { k: k, t: ps.length, texto: k + ' de ' + pl(ps.length, 'página enviada', 'páginas enviadas') }; }
  /** O que a Entrega recebeu, como se lê: «Parafuso inox M8 × 60 · 200 un». */
  function textoRecebeu(x) { return (x.texto || 'Material') + (x.quantidade != null ? ' · ' + textoQtd(x.quantidade) + ' ' + unidade(x.unidade) : ''); }
  var NAO_RECEBIDO = { ja: 'já estava recebido', estado: 'já tinha mudado', papel: 'não o podias receber', janela: 'já não se podia receber', 'nao-existe': 'já não existe' };
  /** «Recebe 1 material: Parafuso inox M8 × 60 · 200 un» / «Recebe 3 materiais: X e mais 2». */
  function subGuia(ls, vazio) {
    var n = (ls || []).length; if (!n) return '';
    if (vazio && n === 1) return textoRecebeu(ls[0]) + ' fica recebido com ela';
    return 'Recebe ' + pl(n, 'material', 'materiais') + ': ' + textoRecebeu(ls[0]) + (n > 1 ? ' e mais ' + (n - 1) : '');
  }

  /** Os transportes por chegar à obra que a guia pode dizer (22 dez 2026): [{id, numero, nome, prevista}] do servidor. Sem o SQL, []. */
  function transportesDe(cache, obra) {
    var x = entregasDe(cache, obra);
    return ((x && x.data.transportes) || []).filter(function (t) { return t && t.id; });
  }
  function textoTransporte(t) { return [t.numero || 'Transporte sem número', t.nome].filter(Boolean).join(' · '); }

  // ── A folha da guia (em memória; as fotos são as de A.comprimir: {blob, sha256, tipo, tamanho}) ──
  /** o: { obraId, linhas: [{pmId, n, texto, quantidade, unidade}], livre? (a Entrega sem pedido: só a guia, sem linhas) } */
  function formGuia(o) {
    return { obraId: (o && o.obraId) || '', livre: !!(o && o.livre), receber: ((o && o.linhas) || []).map(function (l) { return { pmId: l.pmId, n: l.n, texto: l.texto, quantidade: l.quantidade, unidade: l.unidade }; }),
      paginas: [], problemas: [], ok: true, frases: [], fornecedor: '', guia: '', ptId: '', nota: '', mais: false, aPreparar: 0, erroFoto: '' };
  }
  /** Os chips de fornecedor: os da encomenda de cada linha (origem OC) e os que esta obra já escreveu (o servidor, até 4). */
  function sugestoesFornecedor(linhas, doServidor, f) {
    var v = {}, l = [], atual = String((f && f.fornecedor) || '').trim().toLowerCase();
    (linhas || []).forEach(function (x) { var o = x && x.origem; if (o && o.tipo === 'OC' && typeof o.fornecedor === 'string' && o.fornecedor.trim()) l.push(o.fornecedor.trim()); });
    (doServidor || []).forEach(function (s) { if (typeof s === 'string' && s.trim()) l.push(s.trim()); });
    return l.filter(function (s) { var k = s.toLowerCase(); if (v[k] || k === atual) return false; v[k] = 1; return true; }).map(function (s) { return s.slice(0, LIMITES_ENT.fornecedor); }).slice(0, LIMITES_ENT.sugestoes);
  }
  /** A primeira coisa que falta para registar (o que o botão diz), ou null. */
  function faltaGuia(f) {
    if (!f) return { campo: 'paginas', texto: 'Registar entrega · falta a foto da guia' };
    if (f.aPreparar) return { campo: 'paginas', texto: 'A preparar a foto…', espera: true };
    if (!(f.paginas || []).length) return { campo: 'paginas', texto: 'Registar entrega · falta a foto da guia' };
    if (!f.livre && !(f.receber || []).length) return { campo: 'receber', texto: 'Escolhe o que chegou' };
    if (f.ok === false && !(f.frases || []).length) return { campo: 'frases', texto: 'Diz qual é o problema' };
    var tx = [['fornecedor', 'O fornecedor', LIMITES_ENT.fornecedor], ['guia', 'O n.º da guia', LIMITES_ENT.guia], ['nota', 'A nota', LIMITES_ENT.nota]];
    for (var i = 0; i < tx.length; i++) {
      var v = String(f[tx[i][0]] || '').trim();
      if (tx[i][0] === 'nota' && f.ok !== false) continue;
      if (v.length > tx[i][2]) return { campo: tx[i][0], texto: tx[i][1] + ' tem mais de ' + tx[i][2] + ' caracteres' };
      var pg = avisoPerigoso(tx[i][1], v); if (pg) return { campo: tx[i][0], texto: pg };
    }
    return null;
  }
  /** Os campos do `criar` (a lista fechada do contrato; as fotos vão no item). */
  function camposEnt(f) {
    var c = { obraId: f.obraId, ok: f.ok !== false };
    if ((f.receber || []).length) c.receber = f.receber.map(function (x) { return { pmId: x.pmId, n: x.n }; });   // sem pedido: não vai
    if (!c.ok) { c.frases = FRASES_ENT.map(function (p) { return p[0]; }).filter(function (k) { return (f.frases || []).indexOf(k) >= 0; }); var nt = String(f.nota || '').replace(/\s+/g, ' ').trim(); if (nt) c.nota = nt.slice(0, LIMITES_ENT.nota); }
    var fo = String(f.fornecedor || '').replace(/\s+/g, ' ').trim(), g = String(f.guia || '').replace(/\s+/g, ' ').trim();
    if (fo) c.fornecedor = fo.slice(0, LIMITES_ENT.fornecedor);
    if (g) c.guia = g.slice(0, LIMITES_ENT.guia);
    if (f.ptId) c.ptId = f.ptId;
    return c;
  }
  /** As fotos do `criar`: as páginas (papel guia) e, com «Há um problema», as do problema; numeradas por ordem. */
  function fotosGuia(f) { return (f.paginas || []).slice(0, LIMITES_ENT.guias).map(function (x) { return Object.assign({}, x, { papel: 'guia' }); }).concat(f.ok === false ? (f.problemas || []).slice(0, LIMITES_ENT.problemas).map(function (x) { return Object.assign({}, x, { papel: 'problema' }); }) : []); }

  // ── Os comandos (a fila única: itens com tipo 'ent') ──
  var CAMPOS_ENT = { criar: ['obraId', 'ok', 'frases', 'fornecedor', 'guia', 'nota', 'ptId', 'receber'], 'foto-juntar': [], 'foto-tirar': ['n'] };
  /** Um item da fila. o: { accao, ent (a Entrega, ou {id, obraId} no criar), campos, fotos ([{blob, sha256, tipo, tamanho, papel?}]),
      recebeu (só para se ler na página: [{pmId, n, texto, quantidade, unidade}]), contaId, contaNome, novoId, agora, adiarMs, resumo }. */
  function itemEnt(o) {
    var agora = o.agora || new Date(), e = o.ent || {}, campos = {};
    (CAMPOS_ENT[o.accao] || []).forEach(function (k) { if (o.campos && Object.prototype.hasOwnProperty.call(o.campos, k) && o.campos[k] !== undefined) campos[k] = o.campos[k]; });
    var fotos = o.accao === 'criar' ? fotosDoItem(o.fotos, LIMITES_ENT.guias + LIMITES_ENT.problemas) : (o.accao === 'foto-juntar' ? fotosDoItem(o.fotos, LIMITES_ENT.guias, 'guia') : []);
    var rec = (o.recebeu || []).map(function (x) { return { pmId: x.pmId, n: x.n, texto: x.texto || '', quantidade: x.quantidade != null ? x.quantidade : null, unidade: x.unidade || null }; });
    var pmIds = []; (campos.receber || []).forEach(function (x) { if (pmIds.indexOf(x.pmId) < 0) pmIds.push(x.pmId); });
    return { id: 'q-' + uuid(o.novoId), tipo: 'ent', estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: String(e.id || ''), obraId: String(e.obraId || o.obraId || campos.obraId || ''), accao: o.accao, campos: campos, pedidoId: T.novoPedidoId(o.novoId),
      versao: Number(e.versao) || 0, fotos: fotos, recebeu: rec, pmIds: pmIds, resumo: String(o.resumo || tituloEnt(e.id ? e : campos) || '').slice(0, 80),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false, resposta: null, erro: '', avisos: [] };
  }
  /** O corpo do POST /movel/ent (a lista fechada do contrato). */
  function corpoEnt(item) {
    var c = { accao: item.accao, pedidoId: item.pedidoId, id: item.registoId }, k = item.campos || {};
    var fs = (item.fotos || []).filter(function (f) { return f.estado !== 'removida'; });
    if (item.accao === 'criar') {
      c.obraId = item.obraId; c.ok = k.ok !== false;
      ['frases', 'fornecedor', 'guia', 'nota', 'ptId'].forEach(function (x) { if (k[x] !== undefined && k[x] !== null && k[x] !== '') c[x] = k[x]; });
      if ((k.receber || []).length) c.receber = k.receber;   // a Entrega sem pedido não leva «receber» (10 dez 2026)
      c.fotos = fs.map(function (f) { return { n: f.nPedido != null ? f.nPedido : f.n, papel: f.papel || 'guia', sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho }; });
    } else if (item.accao === 'foto-juntar') {
      c.fotos = fs.map(function (f) { return { n: f.nPedido != null ? f.nPedido : f.n, sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho }; });
    } else if (item.accao === 'foto-tirar') c.n = k.n;
    return c;
  }
  /** «1 material não ficou recebido: já estava recebido.» / «A guia ficou registada, mas nenhum material ficou recebido: …». */
  function textoNaoRecebidos(nao, mudadas) {
    if (!(nao || []).length) return '';
    var porque = NAO_RECEBIDO[nao[0].motivo] || 'já tinha mudado', iguais = nao.every(function (x) { return x.motivo === nao[0].motivo; });
    if (!(mudadas || []).length) return 'A guia ficou registada, mas nenhum material ficou recebido: ' + (iguais ? porque : 'já tinham mudado') + '.';
    return pl(nao.length, 'material não ficou recebido', 'materiais não ficaram recebidos') + ': ' + (iguais ? (nao.length === 1 ? porque : porque.replace(/^já estava recebido$/, 'já estavam recebidos').replace(/^já tinha mudado$/, 'já tinham mudado')) : 'já tinham mudado') + '.';
  }
  function aplicarRespostaEnt(item, data) {
    aplicarFotos(item, data);
    item.resposta = { versao: Number(data.versao) || 0, repetido: !!data.repetido, mudadas: data.mudadas || [], naoMudadas: data.naoMudadas || [], removidas: data.removidas || [] };
    item.registo = data.registo || null; item.pedidos = data.pedidos || [];
    item.avisos = [];
    if (item.accao === 'criar') { var t = textoNaoRecebidos(data.naoMudadas, data.mudadas); if (t) item.avisos.push(t);
      if ((data.avisos || []).some(function (a) { return a && a.campo === 'ptId'; })) item.avisos.push('A guia ficou registada, mas sem o transporte escolhido: já não está por chegar a esta obra.'); }
    return item;
  }
  /** Os erros em linguagem de obra (o motor dos trabalhos faz a seguir: parar, repetir). */
  function mensagemEnt(e, item) {
    var c = (e && e.code) || '', m = (e && e.message) || '';
    if (c === 'ULTIMA_PAGINA' || c === 'NADA_A_RECEBER' || c === 'FOTOS_DEMAIS' || c === 'SEM_PAPEL' || c === 'FOTO_ARQUIVADA') return { accao: 'parar', texto: m || 'O servidor não aceitou isto nesta entrega.' };
    if (c === 'DIA_FECHADO') return { accao: 'parar', fechado: true, texto: m || 'Já passaram os 7 dias em que quem registou a entrega lhe junta páginas.' };
    if (c === 'ID_EM_USO') return item && item.accao === 'criar' ? { accao: 'novo-id', texto: 'Identificador repetido; gero outro.' } : { accao: 'parar', texto: m || 'Recarrega e tenta outra vez.' };
    // 10 dez 2026: a Edge de 7 dez (recuo) recusa o criar SEM linhas com 400 VALIDATION_ERROR «receber»: fica e tenta mais tarde
    if (c === 'VALIDATION_ERROR' && item && item.accao === 'criar' && !((item.campos || {}).receber || []).length && e.details && e.details.campo === 'receber')
      return { accao: 'repetir', longo: true, texto: 'As entregas sem pedido ainda estão a ser preparadas no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'ENTREGAS_POR_INSTALAR') return { accao: 'repetir', longo: true, texto: 'As entregas ainda estão a ser preparadas no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'TOKEN_DE_AMBITO') return { accao: 'repetir', longo: true, recuada: true, texto: 'As entregas estão a ser atualizadas no servidor. Fica no telemóvel; tento mais tarde.' };
    if (c === 'CONTA_EXTERNA') return { accao: 'parar', externa: true, texto: 'As entregas são só das contas da DOE.' };
    if (c === 'NAO_EXISTE') return { accao: 'parar', texto: 'Esta entrega já não existe nesta obra.' };
    if (c === 'LIMITE_DIARIO' || c === 'TEXTO_PERIGOSO' || c === 'VALIDATION_ERROR' || c === 'OBRA_INVALIDA' || c === 'PAPEL_SEM_ESCRITA') return { accao: 'parar', texto: m || 'O servidor não aceitou esta entrega.' };
    return D.mensagemDiario(e);
  }
  var CFG_ENT = { rota: '/movel/ent', entidade: 'ENT', corpo: corpoEnt, aplicar: aplicarRespostaEnt, mensagem: mensagemEnt, novoIdRegisto: novoIdEnt };
  function processarEnt(item, deps) { return T.processarComando(item, deps, CFG_ENT); }
  function lerEntregas(deps, obra) { return D.pedir(deps, 'GET', '/movel/ent?obra=' + encodeURIComponent(obra)); }
  /** A imagem de uma foto MAT (o problema de uma linha) ou ENT (a guia, o problema da entrega): o URL assinado de 60 s. */
  function urlFotoEnt(deps, entidade, id, n) { return D.pedir(deps, 'GET', '/movel/fotos/url?entidade=' + encodeURIComponent(entidade) + '&id=' + encodeURIComponent(id) + '&n=' + encodeURIComponent(n)); }

  // ── A cache da conta (cache.ent[obra] = { data, lidoEm }) ──
  function guardarEntregas(cache, obra, data, agora) {
    if (!cache.ent || typeof cache.ent !== 'object') cache.ent = {};
    cache.ent[String(obra)] = { data: copia(data), lidoEm: (agora || new Date()).toISOString() };
    aparar(cache.ent, OBRAS_NA_CACHE);
    return cache;
  }
  function entregasDe(cache, obra) { var x = cache && cache.ent && cache.ent[String(obra)]; return x && x.data ? x : null; }
  /** Uma Entrega que o servidor devolveu (num comando) entra na cópia, no lugar da antiga (ou à frente, se é nova). */
  function entPorRegisto(cache, registo) {
    if (!registo || !registo.obraId) return cache;
    var x = entregasDe(cache, registo.obraId);
    if (!x) { guardarEntregas(cache, registo.obraId, { entregas: [], total: 0, sugestoes: { fornecedores: [] }, podeRegistar: true }); x = entregasDe(cache, registo.obraId); x.lidoEm = ''; }
    var l = x.data.entregas || [], i = -1;
    l.forEach(function (e, j) { if (e.id === registo.id) i = j; });
    if (i >= 0) l[i] = copia(registo); else { l.unshift(copia(registo)); x.data.total = (Number(x.data.total) || 0) + 1; }
    x.data.entregas = l;
    return cache;
  }

  /** As fotos de um comando que chegaram (confirmadas) deixam de estar «por enviar» na cópia: a Entrega (ENT) ou as linhas do
      pedido (MAT). A cópia veio da resposta do comando, antes de os bytes seguirem; sem isto dizia «0 de 1 página enviada». */
  function fotosChegaram(cache, q) {
    var ok = {}; (q.fotos || []).forEach(function (f) { if (f.estado === 'confirmada') ok[f.n] = true; });
    if (!Object.keys(ok).length) return cache;
    var marca = function (fs) { (fs || []).forEach(function (f) { if (ok[f.n] && f.estado === 'por-enviar') f.estado = 'por-arquivar'; }); };
    if (q.tipo === 'ent') { var xe = entregasDe(cache, q.obraId); ((xe && xe.data.entregas) || []).forEach(function (e) { if (e.id === q.registoId) marca(e.fotos); }); }
    else { var xp = listaDe(cache, q.obraId); ((xp && xp.data.pedidos) || []).forEach(function (p) { if (p.id === q.registoId) (p.linhas || []).forEach(function (l) { marca(l.fotos); }); }); }
    return cache;
  }

  // ── A lista que se mostra: a cópia do servidor com os comandos por enviar por cima ──
  /** A Entrega que nasce no telemóvel (o `criar` por enviar): o que a pessoa registou, sem acções até ao servidor responder. */
  function entProvisoria(item, eu, hoje) {
    var c = item.campos || {}, agora = item.criadoEm;
    var e = { id: item.registoId, obraId: item.obraId, autor: { nome: (eu && eu.nome) || '', eu: true }, dia: T.diaDe(agora) || hoje, criadoEm: agora,
      fornecedor: c.fornecedor || null, guia: c.guia || null, ok: c.ok !== false, frases: c.frases || [], nota: c.nota || null,
      fotos: (item.fotos || []).filter(function (f) { return f.estado !== 'removida'; }).map(function (f) { return { n: f.n, papel: f.papel || 'guia', estado: f.estado === 'confirmada' ? 'por-arquivar' : 'por-enviar', pode: [], ver: true, _blob: f.blob || null }; }),
      recebeu: (item.recebeu || []).map(function (x) { return { pmId: x.pmId, n: x.n, texto: x.texto, quantidade: x.quantidade, unidade: x.unidade, resultado: null }; }),
      versao: 0, alteradoEm: agora, pode: [], historico: [{ accao: 'criar', em: agora, nome: (eu && eu.nome) || '' }], porEnviar: true };
    e.estado = estadoEnt(e); e.paginas = paginasDe(e).length;
    return e;
  }
  /** As fotos de um comando que já chegaram ao servidor mostram-se como chegadas, e as deste telemóvel levam os bytes (_blob). */
  function fotosLocais(e, q) {
    (q.fotos || []).forEach(function (f) {
      if (!q.resposta) return;
      (e.fotos || []).forEach(function (s) { if (s.n !== f.n) return; if (f.blob) s._blob = f.blob; if (f.estado === 'confirmada' && s.estado === 'por-enviar') s.estado = 'por-arquivar'; });
    });
  }
  function comPendentesEnt(lista, fila, obra, hoje, eu) {
    var l = (lista || []).map(copia), porId = {};
    var idx = function () { porId = {}; l.forEach(function (e, i) { porId[e.id] = i; }); }; idx();
    (fila || []).filter(function (q) { return q.tipo === 'ent' && q.obraId === obra && q.estado !== 'entregue'; }).sort(function (a, b) { return String(a.criadoEm).localeCompare(String(b.criadoEm)); }).forEach(function (q) {
      var i = porId[q.registoId];
      if (q.accao === 'criar') {
        if (i == null) { var r = entProvisoria(q, eu, hoje); if (q.estado === 'parado') r.comErro = q.erro || 'Não entrou'; l.unshift(r); idx(); return; }
        fotosLocais(l[i], q); return;
      }
      if (i == null) return;
      var e = l[i];
      if (q.estado === 'parado') return;
      if (q.resposta) { fotosLocais(e, q); return; }
      if (q.accao === 'foto-tirar') { e.fotos = (e.fotos || []).filter(function (f) { return f.n !== (q.campos || {}).n; }); }
      else if (q.accao === 'foto-juntar') {
        var mx = 0; (e.fotos || []).forEach(function (f) { mx = Math.max(mx, Number(f.n) || 0); });
        e.fotos = (e.fotos || []).concat((q.fotos || []).map(function (f, j) { return { n: mx + j + 1, papel: 'guia', estado: 'por-enviar', pode: [], ver: true, _blob: f.blob || null, local: true }; }));
      }
      e.paginas = paginasDe(e).length; e.porEnviar = true; e.pode = []; (e.fotos || []).forEach(function (f) { f.pode = []; });
    });
    return l;
  }
  function resumoEnt(q) {
    var c = q.campos || {}, fs = (q.fotos || []).filter(function (f) { return f.estado !== 'removida'; }), g = fs.filter(function (f) { return (f.papel || 'guia') === 'guia'; }).length;
    if (q.accao === 'foto-juntar') return q.resumo + ' · ' + pl(g, 'página junta', 'páginas juntas');
    if (q.accao === 'foto-tirar') return q.resumo + ' · página tirada';
    var n = (c.receber || []).length, env = q.resposta && fs.length ? ' · ' + fs.filter(function (f) { return f.estado === 'confirmada' || f.estado === 'servidor'; }).length + ' de ' + pl(fs.length, 'foto enviada', 'fotos enviadas') : '';
    return (q.criadoEm ? D.horaDe(q.criadoEm) + ' · ' : '') + pl(g, 'página', 'páginas') + (n ? ' · recebe ' + pl(n, 'material', 'materiais') : ' · sem pedido') + (c.ok === false ? ' · com problema' : '') + env;
  }
  function tituloEnt2(q) { var c = q.campos || {}; return q.accao === 'criar' ? 'Entrega' + (c.fornecedor ? ' · ' + c.fornecedor : '') : (q.accao === 'foto-juntar' ? 'Página da guia' : 'Página tirada da guia'); }

  return {
    LIMITES: LIMITES, UNIDADES: UNIDADES, UNIDADE_ROTULO: UNIDADE_ROTULO, PROBLEMAS: PROBLEMAS, MOTIVOS_RECUSA: MOTIVOS_RECUSA, MOTIVOS_CANCELA: MOTIVOS_CANCELA, POR_RECEBER: POR_RECEBER,
    PADROES_PERIGOSOS: PADROES_PERIGOSOS, textoPerigoso: textoPerigoso, avisoPerigoso: avisoPerigoso, textoJa: textoJa,
    novoIdPm: novoIdPm, primeiro: primeiro, textoQtd: textoQtd, unidade: unidade, qtdUn: qtdUn, lerQtd: lerQtd, atrasadaLinha: atrasadaLinha, palavra: palavra, origemTexto: origemTexto,
    nomeProblema: nomeProblema, aberto: aberto, contas: contas, filtrar: filtrar, cabecalho: cabecalho, textoParaQuem: textoParaQuem,
    linhaNova: linhaNova, formNovo: formNovo, formOutraVez: formOutraVez, temPorVer: temPorVer, opcoesPreciso: opcoesPreciso, faltaForm: faltaForm, camposCriar: camposCriar, sugestoes: sugestoes, juntarSugestao: juntarSugestao, passoQtd: passoQtd,
    guardarLista: guardarLista, listaDe: listaDe, porRegisto: porRegisto, OBRAS_NA_CACHE: OBRAS_NA_CACHE,
    itemComando: itemComando, corpoComando: corpoComando, aplicarLocal: aplicarLocal, registoProvisorio: registoProvisorio, comPendentes: comPendentes, paradoNaoEntrou: paradoNaoEntrou,
    aplicarResposta: aplicarResposta, mensagemPm: mensagemPm, processarPm: processarPm, lerLista: lerLista, CFG_PM: CFG_PM,
    nomeAccao: nomeAccao, textoConflito: textoConflito, resumoItem: resumoItem, tituloItem: tituloItem, disponivel: disponivel,
    textoGuiaLinha: textoGuiaLinha, fotosAtivas: fotosAtivas, aplicarFotos: aplicarFotos,
    // entrega 2 (9 dez 2026): a Entrega em obra com a foto da guia
    LIMITES_ENT: LIMITES_ENT, FRASES_ENT: FRASES_ENT, ESTADO_ENT: ESTADO_ENT, NAO_RECEBIDO: NAO_RECEBIDO, novoIdEnt: novoIdEnt, entregasDisponivel: entregasDisponivel, entregasLivresDisponivel: entregasLivresDisponivel, nomeFraseEnt: nomeFraseEnt,
    estadoEnt: estadoEnt, palavraEnt: palavraEnt, tituloEnt: tituloEnt, paginasDe: paginasDe, problemasDe: problemasDe, envioEnt: envioEnt, textoRecebeu: textoRecebeu, subGuia: subGuia,
    formGuia: formGuia, transportesDe: transportesDe, textoTransporte: textoTransporte, sugestoesFornecedor: sugestoesFornecedor, faltaGuia: faltaGuia, camposEnt: camposEnt, fotosGuia: fotosGuia,
    itemEnt: itemEnt, corpoEnt: corpoEnt, textoNaoRecebidos: textoNaoRecebidos, aplicarRespostaEnt: aplicarRespostaEnt, mensagemEnt: mensagemEnt, CFG_ENT: CFG_ENT, processarEnt: processarEnt,
    lerEntregas: lerEntregas, urlFotoEnt: urlFotoEnt, guardarEntregas: guardarEntregas, entregasDe: entregasDe, entPorRegisto: entPorRegisto, fotosChegaram: fotosChegaram,
    entProvisoria: entProvisoria, comPendentesEnt: comPendentesEnt, resumoEnt: resumoEnt, tituloItemEnt: tituloEnt2,
  };
}));
