/* DOE · Telemóvel — «Por validar» (Diretor de Produção, entrega 1, 15 dez 2026): a lógica, sem DOM. UMD como tarefas.js
   (self.DoeMovelVal no browser, require em Node), testada em Node e contra o servidor real (movel-validar-real.test.js).
   O servidor (doe-backend/supabase/functions/api/movelValidar.js) diz o que espera por ESTA conta (GET /movel/validar:
   os mapas comparativos e as férias, já com as regras de quem decide e a redacção do RH) e decide (POST /movel/mapa/decidir,
   POST /movel/ausencias/decidir). Aqui só se escreve cada coisa numa linha, se levam as decisões pela fila e se diz o que
   mudou quando o servidor responde 409. Regras desta página:
   - nenhuma regra de quem decide: a lista é a do servidor;
   - o prazo de cada fornecedor é o `prazoEntregaDias` tal como vem; o «melhor prazo» do Resumo do PC (mapaFocoPrazo, no
     computador) NÃO se reimplementa aqui (dívida registada: quando passar a uma função pura no servidor, vem na resposta);
   - «o mais barato» e a ordem dos fornecedores vêm do servidor (`maisBarato` e a ordem de `fornecedores`, pela regra do
     nivelado do computador: maisBaratoMapa e ordemFornecedoresMapa, guardMapas.js); aqui nada se compara. Um fornecedor
     que não cotou todas as peças traz `completo: false` («proposta incompleta» na folha);
   - «valida até ao fim» (ate3) só quando o servidor diz que esta conta aprova o nível 3 (`ate3Possivel`); sem esse campo
     (um servidor antigo), decide-se só o nível à vista;
   - o Hoje «N por validar» de uma conta sem obras só quando há alguma coisa à espera ou a conta aprova o nível 3
     (`aprovaNivel3`, relevante());
   - um comando leva o que a pessoa viu (o nível e a versão do mapa; o estado, o passo e as datas da ausência) e um
     pedidoId próprio, igual em cada tentativa;
   - (entrega 2, 15 dez 2026) os Críticos são o retrato que o servidor manda em `criticos` a quem aprova o nível 3: o que é
     crítico, os motivos e a cor vêm do computador (a regra da Reunião de Produção); aqui só se agrupa por obra e se diz a hora. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./material.js'));
  else raiz.DoeMovelVal = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelPm);
}(typeof self !== 'undefined' ? self : this, function (D, M) {
  'use strict';
  var ROTA = '/movel/validar', ROTA_MAPA = '/movel/mapa/decidir', ROTA_AUS = '/movel/ausencias/decidir', FUNC = 'validar', LS = 'doeMovel.validar', LIMITE_COPIA = 300 * 1024;
  // Os Críticos (entrega 2) guardam-se numa chave própria, com o seu tecto: um retrato grande (até 200 linhas de 6 motivos)
  // passava os 300 KB da cópia do «Por validar» e apagava a cópia offline dos mapas e das férias (revisão de 15 dez 2026).
  var LS_CRIT = 'doeMovel.validarCriticos', LIMITE_CRIT = 200 * 1024;
  var LIMITES = { comentario: 1000, nota: 500 };   // LIMITES_VALIDAR.comentario (movelValidar.js) e LIMITES_DECISAO.nota (ausenciasDecisao.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  var CONTROLO = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var EM_BREVE = 'Validar pelo telemóvel chega em breve. Por agora, no computador.';
  var A_PREPARAR = 'A validação pelo telemóvel ainda está a ser preparada no servidor. Fica no telemóvel; tento mais tarde.';
  var RECUSA = {
    SEM_VALIDAR: 'As validações são só para quem tem conta na aplicação do computador.',
    CONTA_EXTERNA: 'Esta conta é externa: as validações são só para quem trabalha na DOE.',
    SEM_PERFIL: 'A tua conta não está ligada a nenhuma pessoa activa no DOE. Pede à administração.',
    PAPEL_SEM_ESCRITA: 'O teu papel (só leitura) não valida.',
  };
  var CODIGOS_RECUSA = Object.keys(RECUSA);
  /** As recusas e os conflitos de um comando (os textos do servidor ganham; estes são a reserva). */
  var MENSAGENS = {
    MUDOU: 'Isto mudou entretanto. Revê e decide outra vez.',
    MESMA_PESSOA: 'Já decidiste outro nível deste mapa: a mesma pessoa não aprova dois níveis.',
    SEM_PERMISSAO: 'Já não és tu quem decide isto.',
    RECUSADA: 'O servidor não aceitou esta decisão.',
    NAO_ENCONTRADO: 'Isto já não existe.',
    SEM_DECISAO: 'Já não está à espera de decisão.',
    ACIMA_DO_SALDO: 'Fica acima do saldo de férias.',
    ID_EM_USO: 'Este pedido já tinha sido usado noutro. Apaga-o e faz outra vez.',
    ID_ALHEIO: 'Isso é de outra pessoa.',
    ID_INVALIDO: 'Erro interno da página (identificador). Avisa o escritório.',
    TEXTO_PERIGOSO: 'O texto tem uma parte que não posso gravar. Tira-a.',
    TRANSICAO_INVALIDA: 'Já não se pode decidir isto.',
  };
  // ── O perfil do RH (22 dez 2026, rh.js): os ausentes, as férias paradas e o comando «Avisar a chefia» ──
  // A lógica vive em rh.js, que se liga aqui (ligarRh); sem esse ficheiro, o campo `rh` da leitura ignora-se e nada muda.
  // O perfil das Compras (22 dez 2026, compras.js) liga-se da mesma maneira: cada perfil traz um campo da leitura (`rh`, `compras`,
  // `comercial`) e um comando da fila (`avisar`, `data`, `nota`), com as mesmas funções (fundir, paraGuardar, campos, corpo, resposta, mudou, mensagem, entregue).
  // As propostas de datas (24 dez 2026, propostas-datas.js; campo e comando `datas`) ligam-se igual e têm linhas no «Por validar» (`itens`).
  var PERFIS = {}, COMANDOS = {};
  function ligar(campo, accao, x) { if (campo) PERFIS[campo] = x; COMANDOS[accao] = x; }   // sem `campo`: só o comando (as reuniões do Comercial, reunioes.js)
  function ligarRh(x) { ligar('rh', 'avisar', x); }
  /** O perfil a que um comando da fila pertence, ou null (um mapa ou uma ausência). */
  function doPerfil(q) { return (q && Object.prototype.hasOwnProperty.call(COMANDOS, q.accao) && COMANDOS[q.accao]) || null; }
  var PARAR = ['CHEFIA_SEM_APP', 'SEM_RH', 'SEM_COMPRAS', 'SEM_COMERCIAL', 'DATA_INVALIDA', 'MUDOU', 'MESMA_PESSOA', 'SEM_PERMISSAO', 'RECUSADA', 'NAO_ENCONTRADO', 'SEM_DECISAO', 'ACIMA_DO_SALDO', 'ID_EM_USO', 'ID_ALHEIO', 'ID_INVALIDO',
    'TEXTO_PERIGOSO', 'TRANSICAO_INVALIDA', 'VALIDATION_ERROR', 'FORBIDDEN', 'SEM_PESSOAL', 'SEM_VALIDAR', 'CONTA_EXTERNA', 'SEM_PERFIL', 'PAPEL_SEM_ESCRITA'];
  /** As palavras das decisões de um mapa (MAPA_APROV_ESTADOS do computador; ROTULOS_ESTADO_DECISAO do servidor). */
  var ESTADO_MAPA = { APROVADO: 'Validado', APROVADO_OBS: 'Validado com observações', REJEITADO: 'Devolvido' };

  function lista(v) { return Array.isArray(v) ? v : []; }
  function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : null; }
  function uuid(novoId) { return String(novoId ? novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ''); }
  function novoPedidoId(novoId) { return ('val-' + uuid(novoId)).slice(0, 64); }
  function num(v) { if (v == null || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; }

  // ── Quem tem «Por validar» ──
  function disponivel(funcs) { return lista(funcs).indexOf(FUNC) >= 0; }

  // ── A leitura ──
  function lerValidar(deps) { return D.pedir(deps, 'GET', ROTA); }
  /** O que fazer com uma leitura que falhou (a regra das Tarefas). → { tipo, texto, code, retryAfter, revogado, tirar } */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: r.online === false ? 'Sem rede.' : 'Não consegui falar com o servidor (rede fraca).' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'embreve', texto: EM_BREVE, code: c };
    if (CODIGOS_RECUSA.indexOf(c) >= 0) return { tipo: 'recusa', texto: r.message || RECUSA[c], code: c, tirar: c !== 'SEM_PERFIL' };
    if (c === 'DEMASIADOS_PEDIDOS' || r.status === 429) { var s = (r.retryAfter > 0 ? r.retryAfter : 60); return { tipo: 'repetir', code: c || 'DEMASIADOS_PEDIDOS', retryAfter: s, texto: 'Demasiados pedidos seguidos. Volto a ler daqui a ' + D.textoEspera(s) + '.' }; }
    if (c === 'DB_INDISPONIVEL' || r.status >= 500 || r.status === 0) return { tipo: 'repetir', code: c, retryAfter: r.retryAfter || 0, texto: 'O servidor está ocupado. Volto a ler daqui a pouco.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, code: c, revogado: !!m.revogado };
    return { tipo: 'erro', code: c, texto: r.message || 'Não consegui ler o que tens por validar.' };
  }
  /** A cópia de uma leitura: só o que a página usa. `criticos` (entrega 2): só vem a quem aprova o nível 3; undefined = o
      servidor não o mandou (outra conta, ou a Edge de antes), null = sem retrato do computador. */
  function fundir(resposta) {
    if (!resposta || typeof resposta !== 'object') return null;
    var o = { lidoEm: String(resposta.lidoEm || ''), comandos: resposta.comandos === true, truncado: resposta.truncado === true, aprovaNivel3: resposta.aprovaNivel3 === true,
      registar: fundirRegistar(resposta.registar),
      mapas: lista(resposta.mapas).filter(function (m) { return m && typeof m.mapaId === 'string' && typeof m.versaoId === 'string'; }),
      ferias: lista(resposta.ferias).filter(function (f) { return f && typeof f.id === 'string'; }) };
    if (Object.prototype.hasOwnProperty.call(resposta, 'criticos')) o.criticos = fundirCriticos(resposta.criticos);
    if (resposta.avisos && typeof resposta.avisos.chave === 'string' && /^[A-Za-z0-9_-]{87}$/.test(resposta.avisos.chave)) o.avisos = { chave: resposta.avisos.chave };   // os avisos no telemóvel (avisos.js)
    Object.keys(PERFIS).forEach(function (k) { var p = PERFIS[k].fundir(resposta[k]); if (p) o[k] = p; });   // só vem a quem é do RH, ou das Compras
    if (o.datas && o.datas.total > o.datas.lista.length) o.truncado = true;
    return o;
  }

  // ── O que a conta tem no «+» (23 dez 2026): { sempre: [...], obras: { id: [...] } }, decidido no servidor (movelFatia2.js,
  // registosDaPessoa). null = não se sabe (a Edge de antes): a página fica como estava, com tudo. ──
  function fundirRegistar(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.sempre)) return null;
    var o = { sempre: r.sempre.map(String), obras: {} };
    if (r.obras && typeof r.obras === 'object') Object.keys(r.obras).forEach(function (k) { if (Array.isArray(r.obras[k])) o.obras[k] = r.obras[k].map(String); });
    return o;
  }
  /** Pode registar `k` nesta obra (sem obra: em alguma)? */
  function podeRegistar(p, k, ob) {
    if (!p || p.sempre.indexOf(k) >= 0) return true;
    return (ob ? [ob] : Object.keys(p.obras)).some(function (id) { return Object.prototype.hasOwnProperty.call(p.obras, id) && p.obras[id].indexOf(k) >= 0; });
  }

  // ── Os Críticos (entrega 2, 15 dez 2026): o «Retrato do computador» ──
  // A app do computador calcula-os com a regra da Reunião de Produção (js/src/modules/movel-retrato-criticos.js) e o servidor
  // guarda-os (movelRetrato.js). Aqui não se decide o que é crítico nem a cor: só se agrupa, se conta e se diz a hora.
  var RE_COR = /^(neg|ama)$/;
  /** O retrato como a página o usa, ou null (sem retrato, ou uma forma que não se conhece). */
  function fundirCriticos(c) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.lista) || !Array.isArray(c.obras)) return null;
    var ls = c.lista.filter(function (x) { return x && typeof x.issueId === 'string' && typeof x.obraId === 'string' && Array.isArray(x.motivos) && x.motivos.length; })
      .map(function (x) { return { obraId: x.obraId, obraCodigo: String(x.obraCodigo || ''), issueId: x.issueId, doeCode: String(x.doeCode || ''), titulo: String(x.titulo || ''),
        produto: String(x.produto || ''), motivos: x.motivos.map(String), maisMotivos: Number(x.maisMotivos) > 0 ? Number(x.maisMotivos) : 0, cor: RE_COR.test(x.cor) ? x.cor : 'ama' }; });
    var obras = c.obras.filter(function (o) { return o && typeof o.id === 'string'; })
      .map(function (o) { return { id: o.id, codigo: String(o.codigo || ''), nome: String(o.nome || ''), lido: o.lido !== false, criticos: Number(o.criticos) || 0, vermelhos: Number(o.vermelhos) || 0 }; });
    return { geradoEm: typeof c.geradoEm === 'string' ? c.geradoEm : '', porNome: typeof c.porNome === 'string' ? c.porNome : '', lista: ls, obras: obras,
      total: Number(c.total) >= ls.length ? Number(c.total) : ls.length, truncado: c.truncado === true };
  }
  function dois(n) { return (n < 10 ? '0' : '') + n; }
  function diaLocalDe(t) { var d = new Date(t); return d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()); }
  /** «atualizado às 14:05» (hoje) ou «atualizado a 14 dez às 18:05»; `velho` passou mais de 1 dia (a página pinta-o a âmbar).
      → { texto, velho } ou null (sem hora). */
  function idadeRetrato(geradoEm, agora) {
    var t = Date.parse(geradoEm || ''); if (isNaN(t)) return null;
    var a = agora ? agora.getTime() : Date.now(), d = new Date(t), hora = dois(d.getHours()) + ':' + dois(d.getMinutes());
    var mesmoDia = diaLocalDe(t) === diaLocalDe(a);
    return { texto: 'atualizado ' + (mesmoDia ? 'às ' + hora : 'a ' + diaMes(diaLocalDe(t)) + ' às ' + hora), velho: a - t > 24 * 3600 * 1000 };
  }
  /** Uma linha de crítico: «ALC-014 · Ancoragens» e o primeiro motivo, com «+N» quando há mais. */
  function tituloCritico(x) { return [x.doeCode, x.titulo].filter(Boolean).join(' · ') || 'Localização'; }
  function nMotivos(x) { return x.motivos.length + (x.maisMotivos || 0); }
  /** O vermelho lê-se também sem cor: a palavra «Atrasada» à frente (o vermelho da reunião é «atrasadas», RP_NUMEROS neg). */
  function subCritico(x) { var n = nMotivos(x); return (x.cor === 'neg' ? 'Atrasada · ' : '') + x.motivos[0] + (n > 1 ? ' · +' + (n - 1) : ''); }
  /** Os críticos agrupados por obra, pela ordem das obras do retrato (o vermelho primeiro dentro de cada uma, como vem).
      `obraId` (opcional): só essa. → [{ obra: { id, codigo, nome }, itens }] */
  function criticosPorObra(c, obraId) {
    if (!c) return [];
    var por = {}, ordem = [];
    c.lista.forEach(function (x) { if (obraId && x.obraId !== obraId) return; if (!por[x.obraId]) { por[x.obraId] = []; ordem.push(x.obraId); } por[x.obraId].push(x); });
    var ix = {}; c.obras.forEach(function (o, i) { ix[o.id] = i; });
    ordem.sort(function (a, b) { return (ix[a] == null ? 1e9 : ix[a]) - (ix[b] == null ? 1e9 : ix[b]); });
    return ordem.map(function (id) {
      var o = c.obras.filter(function (y) { return y.id === id; })[0], x0 = por[id][0];
      return { obra: { id: id, codigo: o ? o.codigo : x0.obraCodigo, nome: o ? o.nome : '' }, itens: por[id] };
    });
  }
  /** Quantos dos críticos estão atrasados (o vermelho), contando os que não couberam na lista. */
  function nAtrasados(c) { return c.obras.reduce(function (n, o) { return n + o.vermelhos; }, 0) || c.lista.filter(function (x) { return x.cor === 'neg'; }).length; }
  /** A linha de estado de uma obra nas Obras do Diretor de Produção, pelo retrato. → { texto, cor } ou null (a obra não está nele). */
  function estadoObra(c, obraId) {
    var o = c ? c.obras.filter(function (y) { return y.id === obraId; })[0] : null;
    if (!o) return null;
    if (!o.lido) return { texto: 'Sem leitura no retrato', cor: '' };
    if (!o.criticos) return { texto: 'Sem críticos', cor: 'pos' };
    // o vermelho também em palavras: «3 críticos · 1 atrasada» (o vermelho da reunião é «atrasadas»)
    return { texto: o.criticos + (o.criticos === 1 ? ' crítico' : ' críticos') + (o.vermelhos ? ' · ' + o.vermelhos + (o.vermelhos === 1 ? ' atrasada' : ' atrasadas') : ''),
      cor: o.vermelhos ? 'neg' : 'ama' };
  }
  /** Passa cada campo de um perfil pela função `fn` dele; sem o ficheiro do perfil, o campo não fica. */
  function porPerfil(d, fn) { ['rh', 'compras', 'comercial', 'datas', 'diarios'].forEach(function (k) { if (!d[k]) return; var x = PERFIS[k] ? PERFIS[k][fn](d[k]) : null; if (x) d[k] = x; else delete d[k]; }); }
  /** A cópia do «Por validar» SEM os Críticos (vão para paraGuardarCriticos, noutra chave) e, do RH, sem quem está ausente
      (rh.js, paraGuardar: o tipo de uma ausência é dado de saúde e não fica escrito no telemóvel). */
  function paraGuardar(contaId, data, lidoEm, limite) {
    var d = data;
    if (data && typeof data === 'object' && (Object.prototype.hasOwnProperty.call(data, 'criticos') || data.rh || data.compras || data.comercial || data.datas || data.diarios)) {
      d = Object.assign({}, data); delete d.criticos;
      porPerfil(d, 'paraGuardar');
    }
    var t = JSON.stringify({ contaId: String(contaId), data: d, lidoEm: lidoEm });
    return t.length <= (limite || LIMITE_COPIA) ? { texto: t } : null;
  }
  /** A cópia dos Críticos, na sua chave e com o seu tecto: quando não cabe, cortam-se linhas pelo fim (o âmbar primeiro, como vem)
      e marca-se `truncado` («Há mais no computador»). `c`: o retrato (fundirCriticos) ou null (sem retrato). → { texto } ou null. */
  function paraGuardarCriticos(contaId, c, limite) {
    var max = limite || LIMITE_CRIT, cc = c ? Object.assign({}, c) : null;
    var t = JSON.stringify({ contaId: String(contaId), criticos: cc });
    while (t.length > max && cc && cc.lista.length) {
      cc.lista = cc.lista.slice(0, Math.floor(cc.lista.length * 0.8)); cc.truncado = true;
      t = JSON.stringify({ contaId: String(contaId), criticos: cc });
    }
    return t.length <= max ? { texto: t } : null;
  }
  /** → { criticos } (o retrato ou null) ou null (outra conta, ou uma forma que não se conhece). */
  function deGuardadoCriticos(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    if (!o || o.contaId !== String(contaId) || !Object.prototype.hasOwnProperty.call(o, 'criticos')) return null;
    return { criticos: o.criticos === null ? null : fundirCriticos(o.criticos) };
  }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    if (!(o && o.contaId === String(contaId) && o.data && Array.isArray(o.data.mapas) && Array.isArray(o.data.ferias))) return null;
    porPerfil(o.data, 'fundir');
    return { data: o.data, lidoEm: o.lidoEm };
  }
  /** Tira da cópia o que já foi decidido (a chave da linha: 'm-<versão>' ou 'f-<ausência>'). */
  function tirar(d, k) {
    if (!d) return d;
    d.mapas = lista(d.mapas).filter(function (m) { return 'm-' + m.versaoId !== k; });
    d.ferias = lista(d.ferias).filter(function (f) { return 'f-' + f.id !== k; });
    if (d.datas) d.datas.lista = lista(d.datas.lista).filter(function (x) { return 'd-' + x.id !== k; });
    return d;
  }

  // ── As palavras ──
  /** «18 420 €» (sem cêntimos a partir de 1000 ou num valor redondo); «12,50 €». */
  function eur(v) {
    var n = num(v); if (n == null) return '';
    var r = Math.round(n * 100) / 100, inteiro = Math.abs(r) >= 1000 || r === Math.round(r);
    var s = Math.abs(inteiro ? Math.round(r) : r).toFixed(inteiro ? 0 : 2).split('.');
    return (r < 0 ? '−' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (s[1] ? ',' + s[1] : '') + ' €';
  }
  function diaMes(d) { var p = d.split('-'); return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1]; }
  /** «3 a 9 jan» · «28 dez a 3 jan» · «3 jan» (o brief do Pedro). */
  function intervalo(a, b) {
    if (!dia(a)) return '';
    if (!dia(b) || a === b) return diaMes(a);
    if (a.slice(0, 7) === b.slice(0, 7)) return Number(a.slice(8, 10)) + ' a ' + diaMes(b);
    return diaMes(a) + ' a ' + diaMes(b);
  }
  function nivelTxt(n) { return n + '.º nível'; }
  /** O adjudicado é o mais barato? Diz-o o servidor (`maisBarato`, pelo total nivelado, como o computador compara):
      'sim' | 'nao' | null (o servidor não sabe: parcial, menos de dois comparáveis, a ordem depende de peças não cotadas). */
  function maisBarato(m) { var b = m && m.maisBarato; return b === true ? 'sim' : (b === false ? 'nao' : null); }
  /** O Hoje «N por validar» de uma conta sem obras vale a pena? Só com alguma coisa à espera ou a aprovar o nível 3. */
  function relevante(d) { return !!d && (contagem(d) > 0 || d.aprovaNivel3 === true); }
  /** Quem aprova o nível 3 a decidir um nível abaixo valida até ao fim (decisão do Pedro, 15 dez 2026) — só com o servidor
      a dizê-lo (`ate3Possivel`); sem ele, só o nível à vista. */
  function ate3De(m) { return !!m && m.ate3Possivel === true && Number(m.nivelPendente) < 3; }
  function tituloMapa(m) { return [m.pcCodigo || m.numero || 'Mapa', m.fornecimento, m.obra && m.obra.codigo].filter(Boolean).join(' · '); }
  function subMapa(m) {
    var adj = m.adjudicacao || {}, b = maisBarato(m);
    var quem = adj.modo === 'PARCIAL' ? 'dividido por ' + lista(adj.porFornecedor).length : (adj.fornecedorNome || 'sem adjudicação');
    return [eur(adj.valor) || '', quem, Number(m.nivelPendente) < 3 ? nivelTxt(m.nivelPendente) : '', b === 'sim' ? 'o mais barato' : (b === 'nao' ? 'não é o mais barato' : '')].filter(Boolean).join(' · ');
  }
  /** O passo do RH é a confirmação final (a chefia já aprovou): o verbo é «Confirmar» (protótipo aprovado a 22 dez 2026). */
  function passoRH(f) { return !!f && f.etapa === 'RH'; }
  function tituloFerias(f) { return (f.rotulo || 'Ausência') + ' · ' + intervalo(f.inicio, f.fim); }
  function subFerias(f) {
    var n = Number(f.dias) || 0;
    return [f.nome || '', n + (n === 1 ? ' dia' : ' dias'), f.acimaDoSaldo ? 'acima do saldo' : '', passoRH(f) ? 'passo RH' : ''].filter(Boolean).join(' · ');
  }
  /** As linhas de «Por validar»: as férias primeiro (pela data de início), depois os mapas (o mais antigo primeiro), pela
      ordem do servidor. [{ k, tipo: 'ferias'|'mapa', id, titulo, sub, alerta, x }] */
  /** A linha curta do Hoje (23 dez 2026): o que é, o código (ou as datas) e o valor (ou os dias); o resto vê-se ao abrir. */
  function curtoFerias(f) { var n = Number(f.dias) || 0; return { t: [f.rotulo || 'Ausência', f.nome].filter(Boolean).join(' · '), s: intervalo(f.inicio, f.fim), v: n + (n === 1 ? ' dia' : ' dias') }; }
  function curtoMapa(m) { var c = m.pcCodigo || m.numero || ''; return { t: m.fornecimento || c || 'Mapa', s: m.fornecimento ? c : (m.obra && m.obra.codigo) || '', v: eur((m.adjudicacao || {}).valor) || '' }; }
  function itens(d) {
    if (!d) return [];
    var f = lista(d.ferias).map(function (x) { return { k: 'f-' + x.id, tipo: 'ferias', id: x.id, titulo: tituloFerias(x), sub: subFerias(x), curto: curtoFerias(x), alerta: !!x.acimaDoSaldo, x: x, comErro: !!x.comErro, filaId: x.filaId || '', paradoCode: x.paradoCode || '', paradoDetalhe: x.paradoDetalhe || null }; });
    var m = lista(d.mapas).map(function (x) { return { k: 'm-' + x.versaoId, tipo: 'mapa', id: x.versaoId, titulo: tituloMapa(x), sub: subMapa(x), curto: curtoMapa(x), alerta: false, x: x, comErro: !!x.comErro, filaId: x.filaId || '', paradoCode: x.paradoCode || '', paradoDetalhe: x.paradoDetalhe || null }; });
    var ds = d.datas && PERFIS.datas ? PERFIS.datas.itens(d.datas).map(function (y) { var x = y.x; return Object.assign(y, { k: 'd-' + x.id, tipo: 'datas', comErro: !!x.comErro, filaId: x.filaId || '', paradoCode: x.paradoCode || '', paradoDetalhe: null }); }) : [];
    // os pedidos para abrir o diário (27 dez 2026, diario-abrir.js) primeiro: há gente em obra à espera
    var dab = d.diarios && PERFIS.diarios ? PERFIS.diarios.itens(d.diarios).map(function (y) { var x = y.x; return Object.assign(y, { k: 'o-' + x.id, tipo: 'diarios', comErro: !!x.comErro, filaId: x.filaId || '', paradoCode: x.paradoCode || '', paradoDetalhe: null }); }) : [];
    return dab.concat(f, m, ds);
  }

  // ── Os comandos (a fila única da casca, tipo 'val') ──
  /** o: { tipo: 'mapa', item (o mapa visto), estado, comentario, ate3 } ou { tipo: 'ferias', item (a ausência vista),
      accao: 'aprovar'|'rejeitar', nota, acimaDoSaldoVisto }; + contaId, contaNome, novoId, agora, adiarMs. */
  function itemComando(o) {
    var x = o.item, agora = o.agora || new Date(), campos, k, titulo;
    var pf = doPerfil({ accao: o.tipo });
    if (pf) { k = (pf.PREFIXO || 'a-') + x.id; titulo = pf.titulo ? pf.titulo(x) : tituloFerias(x); campos = pf.campos(x, o); }
    else if (o.tipo === 'mapa') {
      k = 'm-' + x.versaoId; titulo = tituloMapa(x);
      campos = { mapaId: x.mapaId, versaoId: x.versaoId, nivelVisto: x.nivelPendente, versaoN: x.versaoN, estado: o.estado, comentario: String(o.comentario || '').trim(), ate3: o.estado !== 'REJEITADO' && o.ate3 === true };
    } else {
      k = 'f-' + x.id; titulo = tituloFerias(x);
      var v = x.visto || {};
      campos = { accao: o.accao, id: x.id, visto: { status: v.status || 'PENDING', etapa: v.etapa || x.etapa, inicio: v.inicio || x.inicio, fim: v.fim || x.fim },
        nota: o.accao === 'rejeitar' ? String(o.nota || '').trim() : '', acimaDoSaldoVisto: o.acimaDoSaldoVisto === true };
    }
    return { id: 'q-' + uuid(o.novoId), tipo: 'val', accao: o.tipo, estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: k, titulo: titulo, nome: o.tipo === 'mapa' ? '' : String(x.nome || ''), campos: campos, pedidoId: novoPedidoId(o.novoId),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false,
      resposta: null, erro: '', code: '', details: null };
  }
  function corpoComando(q) {
    var c = q.campos || {};
    var pf = doPerfil(q); if (pf) return pf.corpo(q);
    if (q.accao === 'mapa') {
      var b = { pedidoId: q.pedidoId, mapaId: c.mapaId, versaoId: c.versaoId, nivelVisto: c.nivelVisto, estado: c.estado, ate3: c.ate3 === true };
      if (c.comentario) b.comentario = c.comentario;
      return b;
    }
    var a = { accao: c.accao, pedidoId: q.pedidoId, id: c.id, visto: copia(c.visto) };
    if (c.accao === 'rejeitar' && c.nota) a.nota = c.nota;
    if (c.acimaDoSaldoVisto) a.acimaDoSaldoVisto = true;
    return a;
  }
  function rota(q) { var pf = doPerfil(q); return pf ? pf.ROTA : q.accao === 'mapa' ? ROTA_MAPA : ROTA_AUS; }
  function tituloItem(q) {
    var c = q.campos || {};
    var pf = doPerfil(q); if (pf) return pf.tituloFila ? pf.tituloFila(q) : pf.TITULO;
    if (q.accao === 'mapa') return ESTADO_MAPA[c.estado] || 'Mapa';
    return c.accao === 'rejeitar' ? 'Recusar' : (passoRH(c.visto) ? 'Confirmar' : 'Aprovar');
  }
  function resumoItem(q) { return q.titulo + (q.nome ? ' · ' + q.nome : ''); }
  /** O que a pessoa vê com os comandos por cima: o decidido (por enviar) sai da lista; o parado marca a linha. */
  function comPendentes(d, fila, contaId) {
    if (!d) return d;
    var v = copia(d), saiu = {}, parado = {};
    lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.contaId === contaId && q.estado !== 'entregue'; })
      .forEach(function (q) { if (q.estado === 'parado') parado[q.registoId] = q; else saiu[q.registoId] = true; });
    var marca = function (k, x) { var p = parado[k]; if (p && !saiu[k]) { x.comErro = true; x.filaId = p.id; x.paradoCode = p.code || ''; x.paradoDetalhe = copia(p.details) || null; } return x; };
    v.mapas = lista(v.mapas).filter(function (m) { return !saiu['m-' + m.versaoId]; }).map(function (m) { return marca('m-' + m.versaoId, m); });
    v.ferias = lista(v.ferias).filter(function (f) { return !saiu['f-' + f.id]; }).map(function (f) { return marca('f-' + f.id, f); });
    if (v.datas) v.datas.lista = lista(v.datas.lista).filter(function (x) { return !saiu['d-' + x.id]; }).map(function (x) { return marca('d-' + x.id, x); });
    if (v.diarios) v.diarios.lista = lista(v.diarios.lista).filter(function (x) { return !saiu['o-' + x.id]; }).map(function (x) { return marca('o-' + x.id, x); });
    return v;
  }
  function contagem(d) { return d ? lista(d.mapas).length + lista(d.ferias).length + (d.datas ? lista(d.datas.lista).length : 0) + (d.diarios ? lista(d.diarios.lista).length : 0) : null; }

  // ── O que mudou (o 409) ──
  /** A frase do que mudou num mapa, pelo `actual` do servidor ({ fase, versaoId, versaoN, nivelPendente }) e o que se viu. */
  function mudouMapa(actual, visto) {
    var a = actual || {}, v = visto || {};
    if (a.fase === 'APROVADA') return 'Já está aprovado.';
    if (a.fase === 'REJEITADA') return 'Já foi devolvido.';
    if (a.fase === 'REABERTA') return 'Foi reaberto no computador.';
    if (a.fase === 'RASCUNHO') return 'Saiu da aprovação.';
    if (a.versaoId && v.versaoId && a.versaoId !== v.versaoId) return 'Há uma versão nova' + (a.versaoN ? ' (V' + a.versaoN + ')' : '') + '.';
    if (a.nivelPendente && v.nivelVisto && a.nivelPendente !== v.nivelVisto) return (a.nivelPendente > v.nivelVisto ? 'Já passou ao ' : 'Voltou ao ') + nivelTxt(a.nivelPendente) + '.';
    return MENSAGENS.MUDOU;
  }
  /** A frase do que mudou numa ausência, pelo `actual` ({ status, etapa, inicio, fim }) e o que se viu. */
  function mudouFerias(actual, visto) {
    var a = actual || {}, v = visto || {};
    if (a.status === 'APPROVED') return 'Já foi aprovado.';
    if (a.status === 'REJECTED') return 'Já foi recusado.';
    if (a.status === 'CANCELLED') return 'Foi cancelado.';
    if (a.status && a.status !== 'PENDING') return 'Já não está à espera de decisão.';
    if ((a.inicio && a.inicio !== v.inicio) || (a.fim && a.fim !== v.fim)) return 'As datas mudaram: ' + intervalo(a.inicio, a.fim) + '.';
    if (a.etapa === 'RH' && v.etapa === 'DEPT') return 'A chefia já aprovou; falta o RH.';
    return MENSAGENS.MUDOU;
  }
  function textoMudou(q, details) {
    var dt = details || {}, c = q.campos || {};
    var pf = doPerfil(q); if (pf) return pf.mudou(dt.actual, c);
    return q.accao === 'mapa' ? mudouMapa(dt.actual, c) : mudouFerias(dt.actual, c.visto);
  }
  /** O que o servidor disse a um comando. → { accao: 'parar'|'repetir'|'login', texto, code, details, longo, recuada, retryAfter, rede, mudou } */
  function mensagem(e, q) {
    var pf = doPerfil(q), x0 = pf ? pf.mensagem(e) : null; if (x0) return x0;   // o que é só do comando de um perfil
    var c = (e && e.code) || '', s = (e && e.status) || 0, m = (e && e.message) || '', dt = (e && e.details) || {};
    if (e && e.rede) return D.mensagemDiario(e);
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (c === 'VALIDAR_POR_INSTALAR' || c === 'DECISAO_POR_INSTALAR' || c === 'PESSOAL_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'MUDOU') return { accao: 'parar', code: c, details: copia(dt), texto: q ? textoMudou(q, dt) : (m || MENSAGENS.MUDOU), mudou: true };
    if (c === 'ACIMA_DO_SALDO') return { accao: 'parar', code: c, details: copia(dt), texto: MENSAGENS.ACIMA_DO_SALDO.replace(/\.$/, '') + (dt.texto ? ' (' + dt.texto + ')' : '') + '.' };
    if (PARAR.indexOf(c) >= 0) return { accao: 'parar', code: c, details: copia(dt), texto: m || MENSAGENS[c] || RECUSA[c] || 'Não foi aceite.' };
    var x = D.mensagemDiario(e);
    if (x.accao === 'login' || x.accao === 'repetir') return x;
    if (s >= 500 || s === 429) return { accao: 'repetir', texto: 'O servidor está ocupado. Fica no telemóvel; tento outra vez.', retryAfter: (e && e.retryAfter) || 0 };
    return { accao: 'parar', code: c, details: copia(dt), texto: m || 'Não foi aceite.' };
  }
  /** Leva um comando ao servidor (chamado pelo drenar da casca). Repetir é seguro: o mesmo pedidoId.
      → { estado: 'entregue'|'pendente'|'parar'|'login'|'alheio', mensagem, resposta, code, rede, retryAfter, longo, revogado } */
  async function processar(item, deps) {
    if (deps.contaId && item.contaId && item.contaId !== deps.contaId()) return { estado: 'alheio', mensagem: 'Isto é de ' + (item.contaNome || 'outra conta') + '; só essa conta o pode enviar.' };
    if (deps.online && deps.online() === false) return { estado: 'pendente', rede: true, mensagem: D.mensagemDiario({ rede: true, online: false }).texto };
    item.tentou = true; await deps.guardar(item);
    var x = await D.pedir(deps, 'POST', rota(item), corpoComando(item));
    if (x.ok) {
      var dt = x.data || {};
      item.resposta = { repetido: !!dt.repetido, fase: dt.fase || null, nivelPendente: dt.nivelPendente || null, decididos: lista(dt.decididos).length,
        porFazer: lista(dt.porFazerNoComputador).map(function (p) { return String((p && p.texto) || ''); }).filter(Boolean), status: dt.status || null, etapa: dt.etapa || null };
      var pf = doPerfil(item); if (pf) item.resposta = pf.resposta(dt);
      item.estado = 'entregue'; item.erro = ''; item.code = ''; item.details = null;
      await deps.guardar(item);
      return { estado: 'entregue', resposta: item.resposta };
    }
    var m = mensagem(x, item);
    if (m.accao === 'parar') { item.estado = 'parado'; item.erro = m.texto; item.code = m.code || ''; item.details = m.details || null; await deps.guardar(item); return { estado: 'parar', mensagem: m.texto, code: m.code, mudou: !!m.mudou }; }
    if (m.accao === 'login') { await deps.guardar(item); return { estado: 'login', mensagem: m.texto, revogado: !!m.revogado }; }
    item.erro = m.rede ? '' : (m.texto || ''); await deps.guardar(item);
    return { estado: 'pendente', mensagem: m.texto, rede: !!m.rede, retryAfter: m.retryAfter || 0, longo: !!m.longo, recuada: !!m.recuada };
  }
  /** A frase depois de entregue: o que ficou feito e, se o servidor o disser, o que falta fazer no computador. */
  function textoEntregue(q) {
    var r = q.resposta || {}, c = q.campos || {}, t;
    var pf = doPerfil(q); if (pf) return pf.entregue(q);
    if (q.accao === 'mapa') {
      if (c.estado === 'REJEITADO') t = 'Devolvido';
      else if (r.fase === 'APROVADA') t = r.decididos > 1 ? 'Validado até ao fim' : 'Validado: aprovado nos três níveis';
      else t = 'Validado' + (r.nivelPendente ? ': segue para o ' + nivelTxt(r.nivelPendente) : '');
    } else t = c.accao === 'rejeitar' ? 'Recusado' : (r.status === 'APPROVED' ? (passoRH(c.visto) ? 'Confirmado' : 'Aprovado') : 'Aprovado: falta o RH');
    return t + ' · ' + q.titulo + (r.porFazer && r.porFazer.length ? '. ' + r.porFazer.join(' ') : '');
  }

  // ── Os campos das folhas ──
  /** O comentário ou o motivo: '' (serve) ou o porquê (o que o servidor recusaria: controlo, tamanho, padrões perigosos). */
  function textoInvalido(t, max, rotulo) {
    var s = String(t || '').replace(/\r\n?/g, '\n').trim();
    if (CONTROLO.test(s)) return (rotulo || 'O texto') + ' tem caracteres que não são texto. Apaga-o e escreve outra vez.';
    if (s.length > max) return (rotulo || 'O texto') + ' tem no máximo ' + max + ' caracteres.';
    return M.avisoPerigoso(rotulo || 'O texto', s) || '';
  }

  /** O prazo de um fornecedor numa linha: «Prazo 15 dias úteis · chega a tempo» / «… · atrasa 3 dias»; sem a data de
      necessidade do PC, só o prazo (a regra é a mapaFocoPrazo do computador, calculada no servidor: `prazo`). */
  function prazoTxt(f) {
    if (!f || f.prazoEntregaDias == null) return '';
    var n = Number(f.prazoEntregaDias), t = 'Prazo ' + n + (n === 1 ? ' dia' : ' dias') + (f.prazoUteis === true ? (n === 1 ? ' útil' : ' úteis') : '');
    var p = f.prazo;
    if (p && p.estado === 'cumpre') t += ' · chega a tempo';
    else if (p && p.estado === 'falha') t += ' · atrasa ' + (-p.folga) + (p.folga === -1 ? ' dia' : ' dias');
    return t;
  }
  /** De onde vem o preço, só quando não veio de um documento arquivado: os mesmos textos do computador (MOP_FONTE_TXT,
      mapa-origem-preco.js). → { texto, falta } ou null (veio de um PDF, versão de antes da regra, ou servidor antigo). */
  var FONTE_PRECO = { MAO: 'Preço escrito à mão', MISTA: 'Proposta em PDF, com preços alterados à mão', SEMDOC: 'Proposta lida, mas não arquivada' };
  function origemTxt(f) {
    var o = f && f.origemPreco;
    if (!o || !Object.prototype.hasOwnProperty.call(FONTE_PRECO, o.fonte)) return null;
    if (!o.texto) return { texto: FONTE_PRECO[o.fonte] + ', falta dizer de onde vem', falta: true };
    return { texto: FONTE_PRECO[o.fonte] + ': ' + o.texto + (o.nome ? ' · ' + o.nome : ''), falta: false };
  }
  /** A proposta face ao custo seco (o objetivo): «dentro · −3 %» ou «+5 % · +920 €»; sem seco ou sem proposta, null.
      Empate abaixo de meio cêntimo (MLT_IGUAL do computador). */
  function faceSeco(m) {
    var obj = m && m.valorObjetivo, val = m && m.adjudicacao ? m.adjudicacao.valor : null;
    if (obj == null || val == null || !(Number(obj) > 0)) return null;
    var d = Number(val) - Number(obj), pct = d / Number(obj) * 100;
    var pctTxt = (pct > 0 ? '+' : pct < 0 ? '−' : '') + Math.abs(pct).toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' %';
    if (d > 0.005) return { acima: true, pct: pct, texto: pctTxt + ' · +' + eur(d) + ' acima' };
    return { acima: false, pct: pct, texto: 'dentro' + (d < -0.005 ? ' · ' + pctTxt : '') };
  }

  return {
    ligar: ligar, ligarRh: ligarRh, passoRH: passoRH,
    ROTA: ROTA, ROTA_MAPA: ROTA_MAPA, ROTA_AUS: ROTA_AUS, FUNC: FUNC, LS: LS, LS_CRIT: LS_CRIT, LIMITE_COPIA: LIMITE_COPIA, LIMITE_CRIT: LIMITE_CRIT, LIMITES: LIMITES, RECUSA: RECUSA, MENSAGENS: MENSAGENS, EM_BREVE: EM_BREVE, ESTADO_MAPA: ESTADO_MAPA,
    disponivel: disponivel, lerValidar: lerValidar, falha: falha, fundir: fundir, fundirRegistar: fundirRegistar, podeRegistar: podeRegistar, paraGuardar: paraGuardar, deGuardado: deGuardado, paraGuardarCriticos: paraGuardarCriticos, deGuardadoCriticos: deGuardadoCriticos, tirar: tirar,
    fundirCriticos: fundirCriticos, idadeRetrato: idadeRetrato, tituloCritico: tituloCritico, subCritico: subCritico, nMotivos: nMotivos, criticosPorObra: criticosPorObra, estadoObra: estadoObra, nAtrasados: nAtrasados,
    eur: eur, prazoTxt: prazoTxt, origemTxt: origemTxt, faceSeco: faceSeco, intervalo: intervalo, maisBarato: maisBarato, ate3De: ate3De, tituloMapa: tituloMapa, subMapa: subMapa, tituloFerias: tituloFerias, subFerias: subFerias, itens: itens, nivelTxt: nivelTxt,
    itemComando: itemComando, corpoComando: corpoComando, rota: rota, tituloItem: tituloItem, resumoItem: resumoItem, comPendentes: comPendentes, contagem: contagem, relevante: relevante,
    mudouMapa: mudouMapa, mudouFerias: mudouFerias, textoMudou: textoMudou, mensagem: mensagem, processar: processar, textoEntregue: textoEntregue, textoInvalido: textoInvalido,
  };
}));
