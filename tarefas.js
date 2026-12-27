/* DOE · Telemóvel — o separador «Tarefas» (S6, 11 dez 2026): a lógica, sem DOM. UMD como ausencias.js (self.DoeMovelTar no
   browser, require em Node), testada em Node e contra o servidor real (movel-tarefas-real.test.js).
   O servidor (doe-backend/supabase/functions/api/tarefasMovel.js; contrato docs/analises/Movel-Tarefas-Contrato.md) dá a
   lista já escolhida e as regras (`pode`, `diasAtraso` em dias ÚTEIS); aqui só se agrupa pelo dia do telemóvel, se diz o
   atraso por palavras e se levam os comandos pela fila. Regras desta página:
   - o número de dias de atraso é o do servidor; com a lista de OUTRO dia (o dia do telemóvel já não é o `hoje` da resposta)
     ou com 0 dias úteis, a linha diz «venceu <dia>», nunca «0 dias» (decisão do Pedro, 10 dez 2026; o Hoje do computador);
   - só há botões onde o servidor deu o `pode` (sem o SQL, `pode` vem a falso e não há botões que falhem);
   - um comando leva o que a pessoa viu (`wfVisto`, `estadoVisto`, `prazoVisto`, `fimVisto`) e um pedidoId próprio, que se
     repete igual em cada tentativa (a rede que cai a meio não duplica nada); 409 MUDOU traz a ficha de agora. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./material.js'));
  else raiz.DoeMovelTar = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelPm);
}(typeof self !== 'undefined' ? self : this, function (D, M) {
  'use strict';
  var ROTA = '/movel/tarefas', FUNC = 'tarefas', LS = 'doeMovel.tarefas', LIMITE_COPIA = 600 * 1024;
  var LIMITES = { nota: 500 };
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  var MARCACAO = /<[A-Za-z!/?]/;   // MARCACAO_NOTA do servidor (regrasTarefas.js): a nota não pode ter marcação
  var CONTROLO = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;   // CONTROLO do servidor (tarefasMovel.js › notaLivre)
  var EM_BREVE = 'Tarefas chega em breve. Por agora vês as tuas tarefas no computador.';
  var A_PREPARAR = 'As Tarefas ainda estão a ser preparadas no servidor. Fica no telemóvel; tento mais tarde.';
  /** REPLAN_REASON_CFG do computador (registo-horas.js), pela ordem do protótipo. */
  var MOTIVOS = [['IMPROVEMENT', 'Melhoria / otimização (recuperar prazo)'], ['SUPPLIER_DELAY', 'Atraso de fornecedor'], ['CLIENT_CHANGE', 'Alteração pedida pelo cliente'], ['INTERNAL', 'Ajuste interno de planeamento'], ['OTHER', 'Outro']];
  var RECUSA = {
    SEM_TAREFAS: 'As Tarefas são só para quem tem conta na aplicação do computador.',
    CONTA_EXTERNA: 'Esta conta é externa: as Tarefas são só para quem trabalha na DOE.',
    SEM_PERFIL: 'A tua conta não está ligada a nenhuma pessoa activa no DOE. Pede à administração.',
    PAPEL_SEM_ESCRITA: 'O teu papel (só leitura) não tem as Tarefas.',
  };
  var CODIGOS_RECUSA = Object.keys(RECUSA);
  /** As recusas e os conflitos de um comando (os textos do servidor ganham; estes são a reserva). */
  var MENSAGENS = {
    NAO_ENCONTRADO: 'Isto já não existe (ou não é teu).',
    NAO_E_TUA: 'Esta fase não é tua (não és o responsável nem estás atribuído).',
    ATRIBUIDA_A_OUTRO: 'Esta fase está atribuída a outra pessoa: só ela (ou a Administração) a dá por feita.',
    TRANSICAO_INVALIDA: 'Já não se pode fazer isto neste estado.',
    EM_REVISAO: 'A fase já está à espera de revisão.',
    MUDOU: 'Isto mudou entretanto (no computador ou noutro telemóvel). Revê e envia outra vez.',
    GESTOR: 'Gravas as datas directamente no computador: não precisas de propor.',
    GP_DA_OBRA: 'És o gestor de projeto desta obra: gravas as datas directamente no computador.',
    SEM_SECTOR: 'A tua ficha não tem departamento: pede à Administração que o preencha.',
    FORA_DO_SECTOR: 'Só quem é do sector desta fase propõe datas para ela.',
    PROPOSTA_PENDENTE: 'Já tens uma proposta de datas à espera de decisão para esta fase.',
    ID_EM_USO: 'Este pedido já tinha sido usado noutro. Apaga-o e faz outra vez.',
    ID_ALHEIO: 'Isso é de outra pessoa.',
    ID_INVALIDO: 'Erro interno da página (identificador). Avisa o escritório.',
    TEXTO_PERIGOSO: 'A nota não pode ter marcação (um «<» colado a uma letra, «/», «!» ou «?»). Escreve só texto.',
  };
  var PARAR = ['NAO_ENCONTRADO', 'NAO_E_TUA', 'ATRIBUIDA_A_OUTRO', 'TRANSICAO_INVALIDA', 'MUDOU', 'GESTOR', 'GP_DA_OBRA', 'SEM_SECTOR', 'FORA_DO_SECTOR',
    'PROPOSTA_PENDENTE', 'ID_EM_USO', 'ID_ALHEIO', 'ID_INVALIDO', 'TEXTO_PERIGOSO', 'VALIDATION_ERROR', 'SEM_TAREFAS', 'CONTA_EXTERNA', 'SEM_PERFIL', 'PAPEL_SEM_ESCRITA'];
  var TAREFA_ROTULO = { TODO: 'Por fazer', IN_PROGRESS: 'Em curso', DELEGATED: 'Delegado', WAITING_VALIDATION: 'À espera validação', DONE: 'Concluído', BLOCKED: 'Bloqueado', CANCELLED: 'Cancelada' };
  var TRAVA_O_QUE = { BLOCKED: 'Bloqueada', WAITING_CLIENT: 'À espera do cliente', WAITING_PURCHASE: 'À espera de compra', CONDITIONAL: 'Condicional' };
  var TRAVA_LINHA = { BLOCKED: 'Bloqueada', WAITING_CLIENT: 'Aguarda cliente', WAITING_PURCHASE: 'Aguarda compra', CONDITIONAL: 'Condicional' };

  function lista(v) { return Array.isArray(v) ? v : []; }
  function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : null; }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function uuid(novoId) { return String(novoId ? novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ''); }
  function novoPedidoId(novoId) { return ('ped-' + uuid(novoId)).slice(0, 64); }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  /** O dia (Lisboa = o do telemóvel) de um carimbo ISO; null se não se lê. */
  function diaDe(iso) { var d = new Date(iso); if (!iso || isNaN(d.getTime())) return null; return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  // ── Quem tem Tarefas ──
  function disponivel(funcs) { return lista(funcs).indexOf(FUNC) >= 0; }

  // ── A leitura ──
  /** GET /movel/tarefas, com a versão e o dia da cópia (o servidor responde `semMudancas` se nenhum dos dois mudou). */
  function lerTarefas(deps, versao, hoje) {
    var q = [];
    if (versao != null && /^\d{1,12}$/.test(String(versao))) q.push('versao=' + encodeURIComponent(versao));
    if (dia(hoje)) q.push('hoje=' + encodeURIComponent(hoje));
    return D.pedir(deps, 'GET', ROTA + (q.length ? '?' + q.join('&') : ''));
  }
  /** O que fazer com uma leitura que falhou (a regra do Pessoal, pessoal.js › falha). → { tipo, texto, code, retryAfter, revogado, tirar } */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: r.online === false ? 'Sem rede.' : 'Não consegui falar com o servidor (rede fraca).' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'embreve', texto: EM_BREVE, code: c };
    if (CODIGOS_RECUSA.indexOf(c) >= 0) return { tipo: 'recusa', texto: r.message || RECUSA[c], code: c, tirar: c !== 'SEM_PERFIL' };
    if (c === 'DEMASIADOS_PEDIDOS' || r.status === 429) return { tipo: 'repetir', code: c || 'DEMASIADOS_PEDIDOS', retryAfter: num(r.retryAfter) || 60, texto: 'Demasiados pedidos seguidos. Volto a ler daqui a ' + D.textoEspera(num(r.retryAfter) || 60) + '.' };
    if (c === 'DB_INDISPONIVEL' || r.status >= 500 || r.status === 0) return { tipo: 'repetir', code: c, retryAfter: num(r.retryAfter), texto: 'O servidor está ocupado. Volto a ler daqui a pouco.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, code: c, revogado: !!m.revogado };
    return { tipo: 'erro', code: c, texto: r.message || 'Não consegui ler as tuas tarefas.' };
  }
  /** A cópia nova depois de uma leitura: `semMudancas` guarda os itens que já havia (com o lidoEm novo). null se não serve. */
  function fundir(antes, resposta) {
    if (!resposta || typeof resposta !== 'object') return antes || null;
    if (resposta.semMudancas) return antes ? Object.assign(copia(antes), { lidoEm: resposta.lidoEm || antes.lidoEm, hoje: resposta.hoje || antes.hoje }) : null;
    return { lidoEm: resposta.lidoEm || '', hoje: dia(resposta.hoje) || '', versao: Number.isInteger(resposta.versao) ? resposta.versao : null, comandos: resposta.comandos === true,
      itens: lista(resposta.itens).filter(function (x) { return x && (x.tipo === 'fase' || x.tipo === 'tarefa') && typeof x.id === 'string'; }), truncado: num(resposta.truncado) };
  }
  /** O texto a guardar ({ contaId, data, lidoEm }); passando do tecto, sem os movimentos (e sem a versão: um «sem
      mudanças» deixava o detalhe sem eles; a leitura seguinte vem inteira); se nem assim couber, não se guarda (null). */
  function paraGuardar(contaId, data, lidoEm, limite) {
    var max = limite || LIMITE_COPIA, d = copia(data);
    var t = JSON.stringify({ contaId: String(contaId), data: d, lidoEm: lidoEm });
    if (t.length <= max) return { texto: t };
    lista(d.itens).forEach(function (x) { x.movimentos = []; });
    d.versao = null;
    t = JSON.stringify({ contaId: String(contaId), data: d, lidoEm: lidoEm });
    return t.length <= max ? { texto: t, cortada: true } : null;
  }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) && o.data && Array.isArray(o.data.itens) ? { data: o.data, lidoEm: o.lidoEm } : null;
  }
  /** Um item que veio de um comando (200, ou o 409 MUDOU) entra na cópia no lugar do que lá estava; a versão deixa de valer
      (a leitura seguinte vem inteira). Sem `item`, nada muda. tirarId: o item que já não existe sai. */
  function aplicarItem(d, item, tirarId) {
    if (!d) return d;
    var l = lista(d.itens).slice();
    if (tirarId) l = l.filter(function (x) { return x.id !== tirarId; });
    if (item && typeof item.id === 'string') { var i = -1; l.forEach(function (x, k) { if (x.id === item.id) i = k; }); if (i >= 0) l[i] = copia(item); else l.push(copia(item)); }
    d.itens = l; d.versao = null;
    return d;
  }

  // ── Os grupos (no telemóvel, pelo dia do telemóvel; contrato, secção 2) ──
  function domingo(hoje) { var w = D.diaDaSemana(hoje); return D.somarDias(hoje, w === 0 ? 0 : 7 - w); }
  /** O dia que conta: o fim previsto da fase, o prazo da tarefa. */
  function dataDe(x) { return x.tipo === 'fase' ? dia(x.datas && x.datas.fim) : dia(x.prazo); }
  function emRevisao(x) { return x.tipo === 'fase' ? !!(x.estado && x.estado.wf === 'IN_REVIEW') : x.estado === 'WAITING_VALIDATION'; }
  function concluida(x) { return x.tipo === 'tarefa' && x.estado === 'DONE'; }
  /** atr | sem | dep | sp | rev | feita */
  function grupoDe(x, hoje) {
    if (concluida(x)) return 'feita';
    if (emRevisao(x)) return 'rev';
    var f = dataDe(x);
    if (!f) return 'sp';
    if (f < hoje) return 'atr';
    return f <= domingo(hoje) ? 'sem' : 'dep';
  }
  var PESO = { atr: 0, sem: 1, dep: 2, sp: 3, rev: 4, feita: 5 };
  function ordem(a, b) { var fa = dataDe(a) || '9999', fb = dataDe(b) || '9999'; return fa < fb ? -1 : (fa > fb ? 1 : (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0))); }
  /** As concluídas que contam como «hoje»: a concluída hoje (pelo carimbo, ou pelo comando por enviar). */
  function concluidaHoje(x, hoje) { var d = diaDe(x.concluidaEm); return !d || d === hoje; }
  /** { atr, sem, dep, sp, rev, feita } (listas ordenadas pela data). */
  function grupos(itens, hoje) {
    var g = { atr: [], sem: [], dep: [], sp: [], rev: [], feita: [] };
    lista(itens).forEach(function (x) { var k = grupoDe(x, hoje); if (k === 'feita' && !concluidaHoje(x, hoje)) return; g[k].push(x); });
    Object.keys(g).forEach(function (k) { g[k].sort(ordem); });
    return g;
  }
  /** «Por obra»: [{ obra, itens }], a obra com atraso primeiro (o grupo mais urgente de cada uma); as concluídas ficam de fora. */
  function porObra(itens, hoje) {
    var m = {}, ordemObras = [];
    lista(itens).forEach(function (x) {
      var k = grupoDe(x, hoje); if (k === 'feita') return;
      var id = (x.obra && x.obra.id) || '';
      if (!m[id]) { m[id] = { obra: x.obra || null, itens: [] }; ordemObras.push(id); }
      m[id].itens.push(x);
    });
    var min = function (o) { return Math.min.apply(null, o.itens.map(function (x) { return PESO[grupoDe(x, hoje)]; })); };
    return ordemObras.map(function (id) { var o = m[id]; o.itens.sort(function (a, b) { return (PESO[grupoDe(a, hoje)] - PESO[grupoDe(b, hoje)]) || ordem(a, b); }); return o; })
      .sort(function (a, b) { return (min(a) - min(b)) || String((a.obra && a.obra.nome) || '~').localeCompare(String((b.obra && b.obra.nome) || '~')); });
  }

  // ── O atraso por palavras (decisão do Pedro, 10 dez 2026) ──
  /** { n, texto } de um item atrasado. n: os dias úteis do servidor, ou null quando não se mostram (lista de outro dia, ou 0).
      hojeTel: o dia do telemóvel; hojeLista: o `hoje` da resposta guardada. */
  function atraso(x, hojeTel, hojeLista) {
    var f = dataDe(x); if (!f || f >= hojeTel) return null;
    var n = num(x.diasAtraso);
    if (hojeTel !== hojeLista || !n) return { n: null, texto: 'venceu ' + D.textoDiaCurto(f), curto: 'venceu', dia: D.textoDiaCurto(f) };
    return { n: n, texto: pl(n, 'dia útil', 'dias úteis') + ' de atraso', curto: n + (n === 1 ? ' d útil' : ' d úteis'), dia: 'de atraso' };
  }

  // ── As palavras do estado ──
  /** A palavra do estado da fase (a pílula do detalhe) e a cor: { t, cls }. */
  function estadoFase(x) {
    var e = x.estado || {}, ef = e.efectivo, wf = e.wf;
    if (wf === 'IN_REVIEW') return { t: 'Dada por feita', cls: 'ama' };
    if (wf === 'REJECTED') return { t: 'Devolvida', cls: 'neg' };
    if (ef === 'BLOCKED') return { t: 'Bloqueada', cls: 'neg' };
    if (ef === 'WAITING_CLIENT') return { t: 'Aguarda cliente', cls: 'ama' };
    if (ef === 'WAITING_PURCHASE') return { t: 'Aguarda compra', cls: 'ama' };
    if (ef === 'CONDITIONAL') return { t: 'Condicional', cls: 'ama' };
    if (ef === 'COMPLETED') return { t: 'Concluída', cls: 'pos' };
    if (ef === 'IN_EXECUTION' || wf === 'ACTIVE') return { t: 'Em curso', cls: '' };
    return { t: 'Por iniciar', cls: '' };
  }
  function estadoTarefa(x) {
    var s = x.estado, t = x.estadoRotulo || TAREFA_ROTULO[s] || 'Por fazer';
    return { t: s === 'DONE' ? 'Concluída' : (s === 'WAITING_VALIDATION' ? 'À espera de validação' : t), cls: s === 'DONE' ? 'pos' : (s === 'WAITING_VALIDATION' ? 'ama' : (s === 'BLOCKED' ? 'neg' : '')) };
  }
  /** A palavra que vai na linha, depois do que é e de onde (só o que pede atenção; '' no resto). */
  function palavraLinha(x) {
    if (x.tipo === 'tarefa') return x.estado === 'WAITING_VALIDATION' ? 'À espera de validação' : (x.estado === 'DONE' ? 'Concluída' : (x.estado === 'BLOCKED' ? 'Bloqueada' : ''));
    var wf = x.estado && x.estado.wf, tv = x.trava;
    if (wf === 'IN_REVIEW') return 'Dada por feita';
    if (tv && tv.tipo === 'devolvida') return 'Devolvida';
    if (tv && tv.tipo === 'estado') return TRAVA_LINHA[tv.estado] || 'Bloqueada';
    if (tv && tv.tipo === 'dependencia') return 'Depende de outra';
    if (x.proposta && !x.proposta.desactualizada) return 'Data proposta';
    return '';
  }
  /** O selo da linha: { cls, ic }. Um só ponto de cor: vermelho atrasada ou bloqueada; âmbar trava, proposta ou revisão. */
  function seloDe(x, g) {
    if (x.tipo === 'tarefa') return null;
    var ef = x.estado && x.estado.efectivo, rev = g === 'rev';
    var neg = g === 'atr' || ef === 'BLOCKED' || (x.estado && x.estado.wf === 'REJECTED');
    var ama = !!x.trava || !!(x.proposta && !x.proposta.desactualizada) || rev;
    return { cls: neg ? 'neg' : (ama ? 'ama' : ''), ic: rev ? 'relogio' : (neg && ef === 'BLOCKED' ? 'alerta' : 'obra') };
  }
  /** «O que a trava»: [[rótulo, valor]] (só as linhas com valor). */
  function trava(x, ano) {
    var t = x.trava; if (!t) return null;
    var q = function (d) { return d ? D.textoDiaCurto(d) : ''; };
    if (t.tipo === 'estado') {
      var oq = (TRAVA_O_QUE[t.estado] || 'Bloqueada') + (t.estado === 'BLOCKED' && t.quemAge ? ': ' + t.quemAge : '');
      var porq = [t.motivo ? '«' + t.motivo + '»' : '', t.previsto ? 'Previsto: ' + q(t.previsto) + '.' : ''].filter(Boolean).join(' ');
      var seg = t.estado === 'WAITING_CLIENT' ? (t.quemCobra ? t.quemCobra + ' cobra a resposta' : 'Cobrar a resposta ao cliente') : '';
      return { titulo: TRAVA_O_QUE[t.estado] || 'Bloqueada', linhas: [['O quê', oq], ['Porquê', porq], ['Quem age', t.quemAge || ''], ['A seguir', seg]].filter(function (p) { return p[1]; }) };
    }
    if (t.tipo === 'devolvida') {
      var dv = diaDe(t.em), quem = [t.por || '', dv ? D.textoDiaCurto(dv) : ''].filter(Boolean).join(', ');
      return { titulo: 'Devolvida por quem reviu', linhas: [['O quê', 'Devolvida por quem reviu'], ['Porquê', (t.nota ? '«' + t.nota + '»' : 'Sem motivo escrito.') + (quem ? ' ' + quem + '.' : '')], ['Quem age', 'Tu'], ['A seguir', 'Corrige e volta a dar por feita']] };
    }
    if (t.tipo === 'dependencia') {
      var ds = lista(t.deps), d0 = ds[0] || {};
      var porqd = ds.map(function (d) { return (d.codigo || '') + (d.titulo ? ' «' + d.titulo + '»' : ''); }).join('; ') + (ds.length === 1 ? ' ainda não está concluída.' : ' ainda não estão concluídas.');
      return { titulo: 'Depende de outra localização', linhas: [['O quê', 'Depende de outra localização'], ['Porquê', porqd], ['Quem age', d0.responsavel ? d0.responsavel + (d0.codigo ? ' · responsável de ' + d0.codigo : '') : ''], ['A seguir', d0.codigo ? 'Concluir a ' + d0.codigo : '']].filter(function (p) { return p[1]; }) };
    }
    return null;
  }

  // ── Os comandos (a fila única da casca, tipo 'tar') ──
  var ACCOES_FASE = ['dar-por-feita', 'propor-data'], ACCOES = ['dar-por-feita', 'propor-data', 'concluir', 'reabrir', 'pedir-validacao', 'mudar-prazo'];
  /** o: { accao, item (o que a pessoa viu), nota, fim, motivo, prazo, contaId, contaNome, novoId, agora, adiarMs } */
  function itemComando(o) {
    var x = o.item, agora = o.agora || new Date(), campos = {};
    if (o.accao === 'dar-por-feita') campos = { nota: String(o.nota || '').trim(), wfVisto: (x.estado && x.estado.wf) || 'PENDING' };
    else if (o.accao === 'propor-data') campos = { fim: o.fim, fimVisto: dia(x.datas && x.datas.fim), motivo: o.motivo || null, nota: String(o.nota || '').trim() };
    else if (o.accao === 'mudar-prazo') campos = { prazo: dia(o.prazo), prazoVisto: dia(x.prazo) };
    else campos = { estadoVisto: x.estado || 'TODO' };
    return { id: 'q-' + uuid(o.novoId), tipo: 'tar', estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      accao: o.accao, registoId: x.id, itemTipo: x.tipo, issueId: x.issueId || null, pt: x.pt || null, taskId: x.tipo === 'tarefa' ? x.id : null,
      titulo: String(x.titulo || ''), fase: x.fase || '', obraNome: (x.obra && x.obra.nome) || '', campos: campos, pedidoId: novoPedidoId(o.novoId),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false,
      resposta: null, item: null, erro: '', code: '', details: null, avisos: [] };
  }
  /** O corpo do POST /movel/tarefas: { accao, pedidoId, issueId+pt | taskId, …o que se viu }. */
  function corpoComando(q) {
    var c = { accao: q.accao, pedidoId: q.pedidoId };
    if (ACCOES_FASE.indexOf(q.accao) >= 0) { c.issueId = q.issueId; c.pt = q.pt; } else c.taskId = q.taskId;
    Object.keys(q.campos || {}).forEach(function (k) { c[k] = copia(q.campos[k]); });
    if (q.accao === 'propor-data' && !c.motivo) delete c.motivo;
    return c;
  }
  var TITULO_ACCAO = { 'dar-por-feita': 'Dar por feita', 'propor-data': 'Proposta de data', concluir: 'Concluir', reabrir: 'Reabrir', 'pedir-validacao': 'Pedir validação', 'mudar-prazo': 'Mudar o prazo' };
  function tituloItem(q) { return TITULO_ACCAO[q.accao] || 'Tarefa'; }
  function resumoItem(q) {
    var c = q.campos || {}, extra = q.accao === 'propor-data' && c.fim ? ' · fim ' + D.textoDiaCurto(c.fim) : (q.accao === 'mudar-prazo' ? ' · ' + (c.prazo ? D.textoDiaCurto(c.prazo) : 'sem prazo') : '');
    return (q.fase ? q.fase + ' · ' : '') + q.titulo + extra;
  }
  /** O que a pessoa vê com os comandos por enviar por cima (um comando por enviar vê-se logo; um parado marca a linha). */
  function comPendentes(d, fila, contaId) {
    if (!d) return d;
    var v = copia(d), por = {};
    lista(fila).filter(function (q) { return q && q.tipo === 'tar' && q.contaId === contaId && q.estado !== 'entregue'; })
      .sort(function (a, b) { return String(a.criadoEm).localeCompare(String(b.criadoEm)); })
      .forEach(function (q) { (por[q.registoId] = por[q.registoId] || []).push(q); });
    v.itens = lista(v.itens).map(function (x) {
      var qs = por[x.id]; if (!qs) return x;
      qs.forEach(function (q) {
        if (q.estado === 'parado') { x.comErro = true; x.filaId = q.id; return; }
        x.porEnviar = true; x.filaId = q.id;
        var c = q.campos || {};
        if (q.accao === 'dar-por-feita') { x.estado = Object.assign({}, x.estado, { wf: 'IN_REVIEW' }); x.revisao = { nota: c.nota || '', por: q.contaNome || null, em: q.criadoEm, quemReve: (x.gpDaObra && x.gpDaObra.nome) || null }; x.pode = Object.assign({}, x.pode, { darPorFeita: false, proporData: false }); }
        else if (q.accao === 'propor-data') { x.proposta = { id: '', fim: c.fim, motivo: c.motivo || null, nota: c.nota || '', em: q.criadoEm, desactualizada: false }; x.pode = Object.assign({}, x.pode, { proporData: false }); }
        else if (q.accao === 'concluir') { x.estado = 'DONE'; x.estadoRotulo = TAREFA_ROTULO.DONE; x.concluidaEm = q.criadoEm; x.pode = { concluir: false, reabrir: true, mudarPrazo: true, pedirValidacao: false }; }
        else if (q.accao === 'reabrir') { x.estado = 'TODO'; x.estadoRotulo = TAREFA_ROTULO.TODO; x.concluidaEm = null; x.pode = { concluir: true, reabrir: false, mudarPrazo: true, pedirValidacao: true }; }
        else if (q.accao === 'pedir-validacao') { x.estado = 'WAITING_VALIDATION'; x.estadoRotulo = TAREFA_ROTULO.WAITING_VALIDATION; x.pode = Object.assign({}, x.pode, { pedirValidacao: false }); }
        else if (q.accao === 'mudar-prazo') { x.prazo = c.prazo || null; x.diasAtraso = 0; }
      });
      return x;
    });
    return v;
  }
  /** O que o servidor disse a um comando. → { accao: 'parar'|'repetir'|'login', texto, code, details, longo, recuada, retryAfter, rede, mudou } */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0, m = (e && e.message) || '', dt = (e && e.details) || {};
    if (e && e.rede) return D.mensagemDiario(e);
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (c === 'TAREFAS_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'LIMITE_DIARIO') return { accao: 'repetir', longo: true, code: c, texto: 'Chegaste ao limite de ' + (dt.max || 100) + ' alterações de tarefas por dia. Fica no telemóvel; segue amanhã.' };
    if (c === 'VALIDATION_ERROR' && dt.motivo === 'antes-do-inicio') return { accao: 'parar', code: c, details: copia(dt), texto: dia(dt.inicio) ? textoAntesDoInicio(dt.inicio) : (m || textoAntesDoInicio()) };   // a frase da página (o dia como no resto do ecrã: «1 dez»; o servidor diz «01/12»)
    if (c === 'VALIDATION_ERROR' && dt.motivo === 'igual') return { accao: 'parar', code: c, details: copia(dt), texto: m || 'O novo fim é igual ao actual.' };
    if (PARAR.indexOf(c) >= 0) return { accao: 'parar', code: c, details: copia(dt), texto: m || MENSAGENS[c] || RECUSA[c] || 'Não foi aceite.', mudou: c === 'MUDOU' };
    var x = D.mensagemDiario(e);
    if (x.accao === 'login' || x.accao === 'repetir') return x;
    if (s >= 500 || s === 429) return { accao: 'repetir', texto: 'O servidor está ocupado. Fica no telemóvel; tento outra vez.', retryAfter: (e && e.retryAfter) || 0 };
    return { accao: 'parar', code: c, details: copia(dt), texto: m || 'Não foi aceite.' };
  }
  function textoAntesDoInicio(inicio) { return 'O fim não pode ser antes do início previsto' + (dia(inicio) ? ' (' + D.textoDiaMes(inicio) + ')' : '') + '.'; }
  /** Leva um comando ao servidor (chamado pelo drenar da casca, item a item). Repetir é seguro: o mesmo pedidoId.
      → { estado: 'entregue'|'pendente'|'parar'|'login'|'alheio', mensagem, item, code, rede, retryAfter, longo, revogado } */
  async function processar(item, deps) {
    if (deps.contaId && item.contaId && item.contaId !== deps.contaId()) return { estado: 'alheio', mensagem: 'Isto é de ' + (item.contaNome || 'outra conta') + '; só essa conta o pode enviar.' };
    if (deps.online && deps.online() === false) return { estado: 'pendente', rede: true, mensagem: D.mensagemDiario({ rede: true, online: false }).texto };
    item.tentou = true; await deps.guardar(item);   // uma falha de rede depois de sair não prova que não chegou: repete-se com o MESMO pedidoId
    var x = await D.pedir(deps, 'POST', ROTA, corpoComando(item));
    if (x.ok) {
      var dt = x.data || {};
      item.resposta = { repetido: !!dt.repetido, jaEstava: !!dt.jaEstava }; item.item = dt.item || null;
      item.avisos = [];   // os avisos do servidor são só campos ignorados: nada que a pessoa precise de saber
      item.estado = 'entregue'; item.erro = ''; item.code = ''; item.details = null;
      await deps.guardar(item);
      return { estado: 'entregue', item: item.item, jaEstava: !!dt.jaEstava };
    }
    var m = mensagem(x);
    if (m.accao === 'parar') { item.estado = 'parado'; item.erro = m.texto; item.code = m.code || ''; item.details = m.details || null; await deps.guardar(item); return { estado: 'parar', mensagem: m.texto, code: m.code, item: m.details && m.details.item ? m.details.item : null }; }
    if (m.accao === 'login') { await deps.guardar(item); return { estado: 'login', mensagem: m.texto, revogado: !!m.revogado }; }
    item.erro = m.rede ? '' : (m.texto || ''); await deps.guardar(item);
    return { estado: 'pendente', mensagem: m.texto, rede: !!m.rede, retryAfter: m.retryAfter || 0, longo: !!m.longo, recuada: !!m.recuada };
  }

  // ── Os campos das folhas ──
  /** A nota: '' (serve) ou o porquê. O que o servidor recusaria (notaLivre, tarefasMovel.js), pela mesma ordem: os
      caracteres de controlo, o tamanho, a marcação e os padrões perigosos (os de material.js, iguais aos do servidor). */
  function notaInvalida(t) {
    var s = String(t || '').replace(/\r\n?/g, '\n').trim();
    if (CONTROLO.test(s)) return 'A nota tem caracteres que não são texto. Apaga-a e escreve outra vez.';
    if (s.length > LIMITES.nota) return 'A nota tem no máximo ' + LIMITES.nota + ' caracteres.';
    if (MARCACAO.test(s)) return MENSAGENS.TEXTO_PERIGOSO;
    return M.avisoPerigoso('A nota', s) || '';
  }
  /** O novo fim proposto: '' (serve) ou o porquê (decisão do Pedro, 10 dez 2026: o fim antes do início recusa-se com a razão à vista). */
  function fimInvalido(fim, x) {
    if (!dia(fim)) return 'Escolhe o novo fim.';
    var ini = dia(x.datas && x.datas.inicio), atual = dia(x.datas && x.datas.fim);
    if (ini && fim < ini) return textoAntesDoInicio(ini);
    if (atual && fim === atual) return 'É o fim que já está previsto.';
    return '';
  }
  // ── As datas sugeridas: só dias úteis (fins de semana e os feriados de feriados.js, `fer`, de fora). «Outro dia» aceita
  // qualquer data. Os dias de fecho da empresa o telemóvel não os tem.
  function proximoUtil(hoje, fer) { var s = D.somarDias(hoje, 1); for (var i = 0; i < 30 && !D.diaUtil(s, fer); i++) s = D.somarDias(s, 1); return s; }
  /** A semana n (0 = a de hoje, de segunda a domingo): o primeiro e o último dia útil DEPOIS de hoje (null se não há). */
  function semanaUtil(hoje, n, fer) {
    var seg = D.somarDias(domingo(hoje), 7 * n - 6), r = { primeiro: null, ultimo: null };
    for (var i = 0; i < 7; i++) { var d = D.somarDias(seg, i); if (d > hoje && D.diaUtil(d, fer)) { r.primeiro = r.primeiro || d; r.ultimo = d; } }
    return r;
  }
  function semRepetidos(l) { return l.filter(function (d, i) { return d && l.indexOf(d) === i; }).sort(); }
  /** Os fins sugeridos (os do protótipo): o fim desta semana, o começo e o fim da que vem, o fim da outra (ao sábado e ao
      domingo, já sem «esta semana», mais um); nem antes do início nem iguais ao fim de agora. */
  function sugestoesFim(x, hoje, fer) {
    var l = [semanaUtil(hoje, 0, fer).ultimo, semanaUtil(hoje, 1, fer).primeiro, semanaUtil(hoje, 1, fer).ultimo, semanaUtil(hoje, 2, fer).ultimo];
    if (D.fimDeSemana(hoje)) l.push(semanaUtil(hoje, 3, fer).ultimo);
    return semRepetidos(l).filter(function (d) { return !fimInvalido(d, x); });
  }
  /** Os prazos sugeridos para uma tarefa: o próximo dia útil, o fim desta semana, o começo e o fim da que vem. */
  function sugestoesPrazo(hoje, atual, fer) {
    var l = [proximoUtil(hoje, fer), semanaUtil(hoje, 0, fer).ultimo, semanaUtil(hoje, 1, fer).primeiro, semanaUtil(hoje, 1, fer).ultimo];
    if (D.fimDeSemana(hoje)) l.push(semanaUtil(hoje, 2, fer).ultimo);
    return semRepetidos(l).filter(function (d) { return d !== atual; });
  }
  /** A dica por baixo de um prazo sugerido ('' quando só o dia já diz tudo). */
  function dicaPrazo(d, hoje, fer) {
    var s0 = semanaUtil(hoje, 0, fer), s1 = semanaUtil(hoje, 1, fer), sexta = D.diaDaSemana(d) === 5;
    if (d === D.somarDias(hoje, 1)) return 'Amanhã';
    if (d === s0.ultimo) return sexta ? 'Fim desta semana' : 'Último dia útil desta semana';
    if (d === s1.ultimo) return sexta ? 'Fim da semana que vem' : 'Último dia útil da semana que vem';
    if (d === s1.primeiro) return D.diaDaSemana(d) === 1 ? 'Segunda que vem' : 'Começo da semana que vem';
    return d === proximoUtil(hoje, fer) ? 'Próximo dia útil' : '';
  }
  function rotuloMotivo(k) { for (var i = 0; i < MOTIVOS.length; i++) if (MOTIVOS[i][0] === k) return MOTIVOS[i][1]; return ''; }

  return {
    ROTA: ROTA, FUNC: FUNC, LS: LS, LIMITES: LIMITES, MOTIVOS: MOTIVOS, RECUSA: RECUSA, MENSAGENS: MENSAGENS, EM_BREVE: EM_BREVE,
    disponivel: disponivel, lerTarefas: lerTarefas, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, aplicarItem: aplicarItem,
    domingo: domingo, dataDe: dataDe, grupoDe: grupoDe, grupos: grupos, porObra: porObra, atraso: atraso, diaDe: diaDe,
    estadoFase: estadoFase, estadoTarefa: estadoTarefa, palavraLinha: palavraLinha, seloDe: seloDe, trava: trava,
    itemComando: itemComando, corpoComando: corpoComando, tituloItem: tituloItem, resumoItem: resumoItem, comPendentes: comPendentes, mensagem: mensagem, processar: processar,
    notaInvalida: notaInvalida, fimInvalido: fimInvalido, sugestoesFim: sugestoesFim, sugestoesPrazo: sugestoesPrazo, dicaPrazo: dicaPrazo, rotuloMotivo: rotuloMotivo, textoAntesDoInicio: textoAntesDoInicio,
  };
}));
