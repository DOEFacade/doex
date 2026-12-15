/* DOE · Telemóvel — o Pessoal, fase 4 (14 dez 2026): as HORAS da própria pessoa, na tabela do servidor, e os ATRASOS (ver e
   justificar). Lógica pura (sem DOM), UMD como despesas.js (self.DoeMovelHoras no browser, require em Node), testada em Node
   contra o servidor REAL dos testes (test/frontend/movel-servidor-real.js com `horas`). Contrato: o código do servidor
   (doe-backend/supabase/functions/api/horasTabela.js, regrasHoras.js e pessoalMovel.js › movelPessoalAtrasos) e o desenho
   docs/analises/Movel-Horas-Tabela-Desenho.md (secção 2). Desenho do ecrã: docs/prototipos/telemovel-perfis/pessoal.js
   (pes-horas, pes-hora-nova, pes-hora-det, pes-hora-anular, pes-atrasos, pes-atraso-det).
   Regras que esta lógica cumpre:
   - as horas lêem-se a pedido, um mês de cada vez (GET /movel/pessoal/horas?mes=AAAA-MM), e só as da conta (o servidor nunca
     recebe uma pessoa); a cópia sem rede guarda-se numa chave PRÓPRIA (`doeMovel.horas`) com a conta dentro: outra conta no
     mesmo telemóvel nunca a lê (e a casca apaga-a ao Sair e quando entra outra conta);
   - antes da passagem (503 HORAS_POR_INSTALAR) e com uma Edge antiga (404, 403 TOKEN_DE_AMBITO) as horas «ainda não estão
     ligadas»: nunca zero horas nem uma lista vazia; uma conta só de leitura ou externa lê a razão do servidor;
   - as escritas são COMANDOS sobre UMA linha (`criar`, `corrigir`, `anular`, `copiar-dia`) com um `pedidoId` por intenção da
     pessoa (o MESMO em cada repetição: sem rede nunca nasce uma segunda linha); corrigir manda só os campos que mudaram e o
     valor que a pessoa viu em cada um (`antes`); vão na fila ÚNICA da casca (itens com tipo 'hor'), por conta;
   - os atrasos vêm na leitura do Pessoal (`atrasos`, null enquanto o SQL da F4 não estiver lá); a pessoa só os vê e
     justifica (POST /movel/pessoal/atrasos, itens 'atr'); sem foto do comprovativo (decisão do Pedro, 14 nov 2026);
   - os números escrevem-se com vírgula (7,5 h); as datas são texto AAAA-MM-DD (a aritmética é a de diario.js, em UTC). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./pessoal.js'));
  else raiz.DoeMovelHoras = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelPessoal);
}(typeof self !== 'undefined' ? self : this, function (D, P) {
  'use strict';
  var ROTA = '/movel/pessoal/horas', ROTA_ATR = '/movel/pessoal/atrasos', FUNC = 'horas', FUNC_ATR = 'atrasos';
  // os de regrasHoras.js (LIMITES_HORAS) e de pessoalMovel.js (justificacaoTexto)
  var LIMITES = { min: 0.25, max: 24, passo: 0.25, descricao: 500, motivo: 300, justificacao: 200 };
  var LS_HORAS = 'doeMovel.horas', LIMITE_COPIA = 256 * 1024, MESES_GUARDADOS = 3;
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/, RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
  var MOTIVOS_ANULAR = ['Registo repetido', 'Dia errado', 'Obra errada', 'Outro'];
  var MOTIVOS_ATRASO = ['Trânsito ou transportes', 'Assunto pessoal', 'Combinado com a chefia', 'Outro'];   // os de MOTIVOS_ATRASO (pessoalMovel.js)
  var INTERNO = 'Interno / Geral';
  var POR_INSTALAR = 'As horas ainda não estão ligadas no servidor. Por agora, regista-as no computador, como até aqui.';
  var ATR_POR_INSTALAR = 'Ver e justificar os atrasos pelo telemóvel ainda não está ligado no servidor. Por agora, fala com o RH.';
  function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function lista(v) { return Array.isArray(v) ? v : []; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : null; }
  function txt(v) { return String(v == null ? '' : v).trim(); }
  function num(v) { var n = Number(v); return Number.isFinite(n) ? n : 0; }
  function uuid(novoId) { return String(novoId ? novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ''); }
  function novoIdHora(novoId) { return ('hr-' + uuid(novoId)).slice(0, 64); }
  function novoPedidoId(novoId) { return ('ped-' + uuid(novoId)).slice(0, 64); }
  /** O servidor dá as horas a esta conta? (`horas` só depois da passagem: o marcador no estado) */
  function disponivel(funcs) { return lista(funcs).indexOf(FUNC) >= 0; }
  /** E justificar os atrasos? (`atrasos` com o SQL da F4) */
  function atrDisponivel(funcs) { return lista(funcs).indexOf(FUNC_ATR) >= 0; }

  // ── Números e datas ──
  function duas(n) { return Math.round(num(n) * 100) / 100; }
  /** 8 → «8 h» · 7.5 → «7,5 h» · 0.25 → «0,25 h». */
  function hTxt(n) { return String(duas(n)).replace('.', ',') + ' h'; }
  /** «7,5» · «7.5» · «7» · «7,5 h» → 7.5; o que não é um número de horas → NaN. */
  function lerHorasTexto(s) {
    var t = String(s == null ? '' : s).replace(/\s|h$/gi, '').replace(/h/gi, '');
    if (!/^\d{1,2}([.,]\d{1,2})?$/.test(t)) return NaN;
    return Number(t.replace(',', '.'));
  }
  /** Horas válidas para um valor NOVO (a regra do servidor, horasNovasValidas): de 0,25 a 24, em quartos de hora. */
  function horasValidas(v) { return typeof v === 'number' && Number.isFinite(v) && v >= LIMITES.min && v <= LIMITES.max && Number.isInteger(Math.round(v * 1000) / 1000 / LIMITES.passo); }
  /** O − e o + do campo: de quarto em quarto de hora, entre 0,25 e 24 (um valor fora do passo acerta para o quarto mais perto). */
  function passoHoras(texto, sinal) {
    var v = lerHorasTexto(texto); if (!Number.isFinite(v)) v = 0;
    var q = Math.round(v / LIMITES.passo) + (sinal > 0 ? 1 : -1);
    q = Math.max(1, Math.min(96, q));
    return String(q * LIMITES.passo).replace('.', ',');
  }
  function mesDe(d) { return String(d || '').slice(0, 7); }
  function mesOk(m) { return typeof m === 'string' && RE_MES.test(m); }
  function mesAnterior(m) { var a = Number(m.slice(0, 4)), n = Number(m.slice(5, 7)) - 1; if (n < 1) { n = 12; a--; } return a + '-' + ('0' + n).slice(-2); }
  /** «Dezembro» (o ano só quando não é o de `ano`). */
  function rotuloMes(m, ano) { if (!mesOk(m)) return ''; var r = P.MESES_L[Number(m.slice(5, 7)) - 1]; return r + (ano && m.slice(0, 4) !== String(ano) ? ' de ' + m.slice(0, 4) : ''); }
  function diaTxt(d) { return dia(d) ? D.textoDiaCurto(d) : 'sem data'; }
  /** A obra de uma linha, curta: «PHX» (do rótulo «PHX — Phoenix»), ou «Interno». */
  function obraCurta(h) { if (!h || !h.obraId) return 'Interno'; var r = String(h.obraRotulo || ''); var c = r.split(' — ')[0]; return c || r || 'Obra'; }

  // ── Rede ──
  function lerHoras(deps, mes) { return D.pedir(deps, 'GET', ROTA + (mesOk(mes) ? '?mes=' + mes : '')); }
  var RECUSAS = ['SEM_PESSOAL', 'CONTA_EXTERNA', 'SEM_PERFIL', 'PAPEL_SEM_ESCRITA'];
  /** Uma leitura que falhou. → { tipo, texto, code, retryAfter, revogado, antigo }
      tipo: 'rede' (fica a cópia), 'porInstalar' (antes da passagem, ou uma Edge antiga: `antigo`), 'recusa' (esta conta não
      tem horas: só de leitura, externa…), 'repetir' (429, servidor ocupado), 'login', 'erro'. */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: r.online === false ? 'Sem rede.' : 'Não consegui falar com o servidor (rede fraca).' };
    var c = r.code || '';
    if (c === 'HORAS_POR_INSTALAR') return { tipo: 'porInstalar', code: c, texto: POR_INSTALAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'porInstalar', antigo: true, code: c, texto: POR_INSTALAR };
    if (RECUSAS.indexOf(c) >= 0) return { tipo: 'recusa', code: c, texto: r.message || P.RECUSA[c] || P.RECUSA.SEM_PERFIL };
    if (c === 'DEMASIADOS_PEDIDOS' || r.status === 429) return { tipo: 'repetir', code: c || 'DEMASIADOS_PEDIDOS', retryAfter: num(r.retryAfter) || 60, texto: 'Demasiados pedidos seguidos. Volto a ler daqui a ' + D.textoEspera(num(r.retryAfter) || 60) + '.' };
    if (c === 'DB_INDISPONIVEL' || r.status >= 500 || r.status === 0) return { tipo: 'repetir', code: c, retryAfter: num(r.retryAfter), texto: 'O servidor está ocupado. Volto a ler as horas daqui a pouco.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, code: c, revogado: !!m.revogado };
    return { tipo: 'erro', code: c, texto: r.message || 'Não consegui ler as tuas horas.' };
  }

  // ── A cópia da conta (chave própria; os últimos meses lidos) ──
  /** { contaId, meses: { 'AAAA-MM': { data, lidoEm } } } → o texto a guardar, só os MESES_GUARDADOS mais recentes, ou null. */
  function paraGuardar(contaId, meses, limite) {
    var ks = Object.keys(meses || {}).filter(mesOk).sort().reverse().slice(0, MESES_GUARDADOS), o = {};
    ks.forEach(function (k) { o[k] = meses[k]; });
    var t = JSON.stringify({ contaId: String(contaId), meses: o });
    while (t.length > (limite || LIMITE_COPIA) && ks.length > 1) { delete o[ks.pop()]; t = JSON.stringify({ contaId: String(contaId), meses: o }); }
    return t.length > (limite || LIMITE_COPIA) ? null : t;
  }
  /** Os meses guardados, se forem desta conta; senão null (uma cópia de outra conta nunca se lê). */
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    if (!o || o.contaId !== String(contaId) || !o.meses || typeof o.meses !== 'object') return null;
    var m = {}; Object.keys(o.meses).forEach(function (k) { var x = o.meses[k]; if (mesOk(k) && x && x.data && Array.isArray(x.data.linhas)) m[k] = x; });
    return m;
  }

  // ── As linhas ──
  function activa(h) { return !!h && !h.anulada; }
  /** { total, normais, extra, n } das linhas activas (como totaisHoras do servidor). */
  function totais(l) {
    var a = lista(l).filter(activa), s = function (x) { return duas(x.reduce(function (t, h) { return t + num(h.horas); }, 0)); };
    return { total: s(a), normais: s(a.filter(function (h) { return h.tipo !== 'EXTRA'; })), extra: s(a.filter(function (h) { return h.tipo === 'EXTRA'; })), n: a.length };
  }
  /** As linhas por dia, do mais recente: [{ dia, itens, total }]. */
  function porDia(l) {
    var por = {}, ordem = [];
    lista(l).forEach(function (h) { var k = dia(h.dia) || ''; if (!por[k]) { por[k] = []; ordem.push(k); } por[k].push(h); });
    ordem.sort(function (a, b) { return b.localeCompare(a); });
    return ordem.map(function (k) { return { dia: k, itens: por[k], total: totais(por[k]).total }; });
  }
  /** As obras que a pessoa mais usou nas horas lidas (para os botões do formulário): [{ id, rotulo, curta }]. */
  function obrasRecentes(meses, n) {
    var cont = {}, rot = {};
    Object.keys(meses || {}).forEach(function (k) {
      var d = meses[k] && meses[k].data; if (!d) return;
      lista(d.linhas).concat(lista(d.ontem && d.ontem.linhas)).forEach(function (h) { if (h && h.obraId) { cont[h.obraId] = (cont[h.obraId] || 0) + 1; rot[h.obraId] = h.obraRotulo || h.obraId; } });
    });
    return Object.keys(cont).sort(function (a, b) { return cont[b] - cont[a] || a.localeCompare(b); }).slice(0, n || 3)
      .map(function (id) { return { id: id, rotulo: rot[id], curta: obraCurta({ obraId: id, obraRotulo: rot[id] }) }; });
  }
  /** O rótulo de uma obra pela leitura do Pessoal (`obras`) ou pelas horas lidas. */
  function rotuloObra(id, obras, meses) {
    if (!id) return INTERNO;
    var o = lista(obras).filter(function (x) { return x.id === id; })[0];
    if (o) return (o.codigo || '') + ' — ' + (o.nome || '');
    var r = obrasRecentes(meses, 50).filter(function (x) { return x.id === id; })[0];
    return r ? r.rotulo : id;
  }

  // ── O formulário (um rascunho em memória; ao corrigir, vem da linha) ──
  function formNovo(hoje) { return { accao: 'criar', id: '', versao: 0, dia: dia(hoje) || '', obraId: '', obraRotulo: INTERNO, descricao: '', horas: '8', tipo: 'NORMAL', base: null, folha: null }; }
  /** O que a pessoa leu numa linha, na forma do comando: { dia, obraId, descricao, horas, tipo }. */
  function baseDe(h) { h = h || {}; return { dia: h.dia || '', obraId: h.obraId || null, descricao: String(h.descricao || ''), horas: num(h.horas), tipo: h.tipo === 'EXTRA' ? 'EXTRA' : 'NORMAL' }; }
  function formDoRegisto(h) {
    var f = formNovo(h.dia);
    f.accao = 'corrigir'; f.id = h.id; f.versao = h.versao; f.obraId = h.obraId || ''; f.obraRotulo = h.obraId ? (h.obraRotulo || h.obraId) : INTERNO;
    f.descricao = h.descricao || ''; f.horas = String(duas(h.horas)).replace('.', ','); f.tipo = h.tipo === 'EXTRA' ? 'EXTRA' : 'NORMAL';
    f.base = baseDe(h); f.folha = h.folha || null;
    return f;
  }
  var CAMPOS = ['dia', 'obraId', 'descricao', 'horas', 'tipo'];
  function camposTodos(f) { return { dia: f.dia, obraId: f.obraId || null, descricao: txt(f.descricao), horas: lerHorasTexto(f.horas), tipo: f.tipo === 'EXTRA' ? 'EXTRA' : 'NORMAL' }; }
  function igual(k, a, b) { return k === 'horas' ? duas(a) === duas(b) : String(a == null ? '' : a) === String(b == null ? '' : b); }
  /** Os campos que mudaram em relação a `base`: [k]. */
  function mudados(f, base) { var t = camposTodos(f); return CAMPOS.filter(function (k) { return !igual(k, base[k], t[k]); }); }
  /** O que falta para gravar. → { campo, texto } ou null. Num corrigir, um valor antigo fora do passo só conta se mudou. */
  function faltaNoForm(f) {
    if (!dia(f.dia)) return { campo: 'dia', texto: 'Escolhe o dia.' };
    var h = lerHorasTexto(f.horas), mexeu = f.accao !== 'corrigir' || !f.base || !igual('horas', f.base.horas, h);
    if (mexeu) {
      if (!txt(f.horas)) return { campo: 'horas', texto: 'Escreve as horas.' };
      if (!Number.isFinite(h)) return { campo: 'horas', texto: 'Escreve as horas em número (ex.: 7,5).' };
      if (h > LIMITES.max) return { campo: 'horas', texto: 'No máximo 24 horas num registo.' };
      if (!horasValidas(h)) return { campo: 'horas', texto: 'As horas vão de 0,25 a 24, de quarto em quarto de hora (ex.: 7,25 ou 7,5).' };
    }
    if (txt(f.descricao).length > LIMITES.descricao) return { campo: 'descricao', texto: 'A descrição tem mais de ' + LIMITES.descricao + ' caracteres.' };
    return null;
  }
  /** Os campos do comando: ao criar, todos; ao corrigir, SÓ os que mudaram, com o valor visto em cada um (`antes`). */
  function camposDe(f) {
    var t = camposTodos(f);
    if (f.accao !== 'corrigir') return { campos: t, antes: null };
    var c = {}, a = {};
    mudados(f, f.base || {}).forEach(function (k) { c[k] = t[k]; a[k] = (f.base || {})[k]; });
    return { campos: c, antes: a };
  }
  function temMudancas(f) { return f.accao !== 'corrigir' || mudados(f, f.base || {}).length > 0; }

  // ── A fila (itens com tipo 'hor' e 'atr') ──
  /** Um comando das horas. o: { accao, registo (a linha de agora: corrigir e anular), form (criar e corrigir), motivo (anular),
      confirmouFolha, de e para + linhasOrigem (copiar-dia), contaId, contaNome, novoId, agora, adiarMs, id (criar) }. */
  function itemComando(o) {
    var agora = o.agora || new Date(), r = o.registo || null, f = o.form || null, accao = o.accao, cs = null, antes = null;
    if (accao === 'criar' || accao === 'corrigir') { var x = camposDe(f); cs = x.campos; antes = x.antes; }
    else if (accao === 'anular') cs = { motivo: txt(o.motivo) };
    else if (accao === 'copiar-dia') cs = { de: o.de, para: o.para };
    var registoId = accao === 'criar' ? (o.id || (f && f.id) || novoIdHora(o.novoId)) : (accao === 'copiar-dia' ? 'copiar:' + o.de + '>' + o.para : String((r && r.id) || (f && f.id) || ''));
    var q = { id: 'q-' + uuid(o.novoId), tipo: 'hor', estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: registoId, accao: accao, campos: cs, antes: antes, pedidoId: novoPedidoId(o.novoId),
      versao: accao === 'criar' || accao === 'copiar-dia' ? 0 : Number((r && r.versao) || (f && f.versao) || 0), confirmouFolha: !!o.confirmouFolha,
      base: accao === 'corrigir' ? (r ? baseDe(r) : (f && f.base) || null) : null, linhasOrigem: accao === 'copiar-dia' ? copia(lista(o.linhasOrigem)) : null,
      folha: (r && r.folha) || (f && f.folha) || null, obraRotulo: accao === 'copiar-dia' ? '' : String((f && (f.obraId ? f.obraRotulo : INTERNO)) || (r && r.obraRotulo) || ''),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false,
      resposta: null, registo: null, registos: null, erro: '', code: '', details: null, avisos: [], fotos: [] };
    q.resumo = resumoDe(q, r);
    return q;
  }
  /** Justificar um atraso. o: { registo (o atraso de agora), motivo, texto, comprovativo, contaId, contaNome, novoId, agora, adiarMs }. */
  function itemAtraso(o) {
    var agora = o.agora || new Date(), a = o.registo || {};
    return { id: 'q-' + uuid(o.novoId), tipo: 'atr', estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: String(a.id || ''), accao: 'justificar', campos: { motivo: String(o.motivo || ''), texto: txt(o.texto), comprovativo: !!o.comprovativo },
      pedidoId: novoPedidoId(o.novoId), versao: String(a.versao || ''), resumo: atrasoResumo(a),
      criadoEm: agora.toISOString(), adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false,
      resposta: null, registo: null, erro: '', code: '', details: null, avisos: [], fotos: [] };
  }
  function resumoDe(q, r) {
    var c = q.campos || {};
    if (q.accao === 'copiar-dia') { var l = lista(q.linhasOrigem).filter(activa), t = totais(l).total; return 'De ' + diaTxt(c.de) + ' para ' + diaTxt(c.para) + (l.length ? ' · ' + l.length + (l.length === 1 ? ' registo' : ' registos') + ', ' + hTxt(t) : ''); }
    var h = Object.assign({}, r || {}, q.accao === 'anular' ? {} : c), ob = !h.obraId ? 'Interno' : (q.obraRotulo ? obraCurta({ obraId: h.obraId, obraRotulo: q.obraRotulo }) : (r && r.obraId === h.obraId ? obraCurta(r) : 'Obra'));
    return [diaTxt(h.dia), ob + (num(h.horas) > 0 ? ' ' + hTxt(h.horas) : '')].join(' · ');
  }
  /** O corpo do POST /movel/pessoal/horas (a lista FECHADA de cada acção: CAMPOS_COMANDO_HORAS). */
  function corpoComando(q) {
    var c = q.campos || {};
    if (q.accao === 'copiar-dia') return { accao: q.accao, pedidoId: q.pedidoId, de: c.de, para: c.para };
    if (q.accao === 'criar') return { accao: q.accao, pedidoId: q.pedidoId, id: q.registoId, dia: c.dia, obraId: c.obraId || null, descricao: c.descricao || '', horas: c.horas, tipo: c.tipo };
    var b = { accao: q.accao, pedidoId: q.pedidoId, id: q.registoId, versao: q.versao };
    if (q.accao === 'corrigir') { b.campos = copia(c); b.antes = copia(q.antes || {}); } else b.motivo = c.motivo;
    if (q.confirmouFolha) b.confirmouFolha = true;
    return b;
  }
  function corpoAtraso(q) { var c = q.campos || {}; return { accao: 'justificar', pedidoId: q.pedidoId, id: q.registoId, versao: q.versao, motivo: c.motivo, texto: c.texto || '', comprovativo: !!c.comprovativo }; }
  /** Os itens da fila desta conta, das horas e dos atrasos, ainda por entregar. */
  function meus(fila, contaId) { return lista(fila).filter(function (q) { return q && (q.tipo === 'hor' || q.tipo === 'atr') && q.contaId === contaId && q.estado !== 'entregue'; }); }

  // ── A leitura com os comandos por enviar por cima (para se ver logo) ──
  function provisoria(q, c, id) {
    return { id: id, dia: c.dia, obraId: c.obraId || null, obraRotulo: c.obraRotulo || (c.obraId ? c.obraId : INTERNO), descricao: c.descricao || '', notas: '', horas: num(c.horas), tipo: c.tipo === 'EXTRA' ? 'EXTRA' : 'NORMAL',
      anulada: null, folha: null, via: 'movel', versao: 0, pode: [], porEnviar: q.estado !== 'parado', comErro: q.estado === 'parado' ? (q.erro || 'Não entrou') : '', filaId: q.id };
  }
  /** O mês `d` (a resposta da leitura) com os comandos desta conta por cima, por ordem. Os parados não mudam a linha: marcam-na.
      `rotulos(obraId)` dá o rótulo de uma obra nova. → uma cópia de d (ou um mês só com o que está por enviar, sem leitura). */
  function comPendentes(d, mes, fila, contaId, rotulos) {
    var ms = meus(fila, contaId).filter(function (q) { return q.tipo === 'hor'; });
    if (!ms.length) return d;
    var x = copia(d || { mes: mes, linhas: [], semLeitura: true }), porId = {};
    x.linhas = lista(x.linhas);
    var reindex = function () { porId = {}; x.linhas.forEach(function (h, j) { porId[h.id] = j; }); };
    reindex();
    var rot = function (id, q) { return id ? ((q && q.obraRotulo) || (rotulos ? rotulos(id) : id)) : INTERNO; };
    ms.slice().sort(function (a, b) { return String(a.criadoEm).localeCompare(String(b.criadoEm)); }).forEach(function (q) {
      var c = q.campos || {}, i = porId[q.registoId];
      if (q.accao === 'criar') {
        if (i != null) { if (q.estado === 'parado') { x.linhas[i].comErro = q.erro || 'Não entrou'; x.linhas[i].filaId = q.id; } return; }
        if (mesDe(c.dia) === mes) { x.linhas.push(provisoria(q, Object.assign({}, c, { obraRotulo: rot(c.obraId, q) }), q.registoId)); reindex(); }
        return;
      }
      if (q.accao === 'copiar-dia') {
        if (mesDe(c.para) !== mes) return;
        // Já saiu e a resposta não chegou: a leitura pode já trazer as cópias (ids `cd-`, dados pelo servidor). Não se somam outra vez.
        var jaCa = q.tentou ? x.linhas.filter(function (l) { return activa(l) && l.dia === c.para && String(l.id).indexOf('cd-') === 0; }) : [];
        lista(q.linhasOrigem).filter(activa).forEach(function (h, k) {
          for (var n = 0; n < jaCa.length; n++) { var l = jaCa[n]; if ((l.obraId || null) === (h.obraId || null) && num(l.horas) === num(h.horas) && l.tipo === h.tipo && (l.descricao || '') === (h.descricao || '')) { jaCa.splice(n, 1); return; } }
          x.linhas.push(provisoria(q, { dia: c.para, obraId: h.obraId, obraRotulo: h.obraRotulo, descricao: h.descricao, horas: h.horas, tipo: h.tipo }, q.id + '#' + k));
        });
        reindex(); return;
      }
      if (i == null) return;
      var h = x.linhas[i];
      if (q.estado === 'parado') { h.comErro = q.erro || 'Não entrou'; h.filaId = q.id; return; }
      if (q.accao === 'corrigir') { CAMPOS.forEach(function (k) { if (c[k] !== undefined) h[k] = c[k]; }); if (c.obraId !== undefined) h.obraRotulo = rot(c.obraId, q); }
      else if (q.accao === 'anular') h.anulada = { motivo: c.motivo || '', em: q.criadoEm };
      h.porEnviar = true; h.pode = []; h.filaId = q.id;
    });
    x.linhas = x.linhas.filter(function (h) { return mesDe(h.dia) === mes; });
    return x;
  }
  /** A linha que o servidor devolveu entra na cópia (no lugar da antiga, no mês dela; uma anulada sai, como na leitura do
      servidor, que ao telemóvel não dá as anuladas). Muda `meses` (os meses guardados). */
  function aplicarResposta(meses, h) {
    if (!meses || !h || !h.id) return meses;
    Object.keys(meses).forEach(function (k) {
      var d = meses[k] && meses[k].data; if (!d) return;
      d.linhas = lista(d.linhas).filter(function (x) { return x.id !== h.id; });
      if (d.ontem) d.ontem.linhas = lista(d.ontem.linhas).filter(function (x) { return x.id !== h.id; });
      if (activa(h) && mesDe(h.dia) === k) d.linhas.push(copia(h));
      if (activa(h) && d.ontem && d.ontem.dia === h.dia) d.ontem.linhas.push(copia(h));
      var t = totais(d.linhas); d.total = t.total; d.normais = t.normais; d.extra = t.extra;
      if (d.ontem) d.ontem.total = totais(d.ontem.linhas).total;
    });
    return meses;
  }
  /** Os atrasos da leitura do Pessoal com as justificações por enviar por cima. → uma cópia da lista (ou a mesma). */
  function atrasosComPendentes(l, fila, contaId) {
    var ms = meus(fila, contaId).filter(function (q) { return q.tipo === 'atr'; });
    if (!Array.isArray(l) || !ms.length) return l;
    var x = copia(l);
    ms.forEach(function (q) {
      var a = x.filter(function (y) { return y.id === q.registoId; })[0]; if (!a) return;
      if (q.estado === 'parado') { a.comErro = q.erro || 'Não entrou'; a.filaId = q.id; return; }
      a.justificacao = { motivo: q.campos.motivo, texto: q.campos.texto, comprovativo: !!q.campos.comprovativo, em: q.criadoEm }; a.porEnviar = true; a.pode = []; a.filaId = q.id;
    });
    return x;
  }
  /** O atraso devolvido entra na leitura do Pessoal (no lugar do antigo). Muda d. */
  function aplicarAtraso(d, a) {
    if (!d || !Array.isArray(d.atrasos) || !a || !a.id) return d;
    d.atrasos = d.atrasos.map(function (x) { return x.id === a.id ? copia(a) : x; });
    return d;
  }

  // ── Os atrasos (a leitura do Pessoal) ──
  function atrasoResumo(a) { return a && a.data ? diaTxt(a.data) + ' · ' + num(a.minutos) + ' min' : 'Atraso'; }
  /** { t, cls } da pílula de um atraso: «Com justificativo» (arquivo RH), «Justificado» (pela pessoa), «Por justificar». */
  function estadoAtraso(a) {
    if (a.comErro) return { t: 'Não entrou', cls: 'neg' };
    if (a.porEnviar) return { t: 'Por enviar', cls: 'ama' };
    if (a.comJustificativo) return { t: 'Com justificativo', cls: 'pos' };
    if (a.justificacao) return { t: 'Justificado', cls: 'pos' };
    return { t: 'Por justificar', cls: 'ama' };
  }
  /** { n, minutos, semJust } dos atrasos activos lidos. */
  function contaAtrasos(l) { var s = { n: 0, minutos: 0, semJust: 0 }; lista(l).forEach(function (a) { s.n++; s.minutos += num(a.minutos); if (!a.comJustificativo && !a.justificacao) s.semJust++; }); return s; }

  // ── Erros → o que fazer ──
  var MENSAGENS = {
    MUDOU: 'Esta linha mudou entretanto (no computador ou noutro telemóvel). Revê o que lá está agora e envia outra vez.',
    MUDOU_ANULAR: 'Esta linha mudou entretanto (no computador ou noutro telemóvel). Vê como está e confirma outra vez para a anular.',
    JA_NA_FOLHA: 'Esta linha já foi para uma folha de horas impressa no computador. A folha em papel não muda: confirma para gravar e, se já estava assinada, imprime outra no computador.',
    TRANSICAO_INVALIDA: 'Esta linha foi anulada entretanto (no computador ou noutro telemóvel): já não se muda. Se as horas contam, regista-as outra vez.',
    NAO_ENCONTRADO: 'Esta linha já não está nas tuas horas. Lê as horas outra vez.',
    ID_ALHEIO: 'Esta linha é de outra pessoa: não a podes mudar.',
    ID_EM_USO: 'Este pedido colidiu com outro já gravado. Toca em «Mudar» e envia outra vez.',
    ID_INVALIDO: 'Erro interno da página (identificador). Avisa o escritório.',
    VALIDATION_ERROR: 'Há um campo por corrigir.',
    TEXTO_PERIGOSO: 'A descrição tem uma parte que não posso gravar. Tira-a e envia outra vez.',
    SEM_PAPEL: 'Só um gestor restaura uma linha anulada, no computador.',
    SEM_PESSOAL: P.RECUSA.SEM_PESSOAL, CONTA_EXTERNA: P.RECUSA.CONTA_EXTERNA, SEM_PERFIL: P.RECUSA.SEM_PERFIL, PAPEL_SEM_ESCRITA: P.RECUSA.PAPEL_SEM_ESCRITA,
  };
  var MENSAGENS_ATR = {
    MUDOU: 'Este atraso mudou entretanto (o RH ou a chefia mexeram nele). Vê como está agora e envia outra vez.',
    TRANSICAO_INVALIDA: 'Este atraso foi anulado pelo RH ou pela chefia: já não se justifica.',
    COM_JUSTIFICATIVO: 'Este atraso já tem um justificativo no arquivo do RH: não precisa de mais nada.',
    NAO_ENCONTRADO: 'Este atraso já não está nos teus. Lê o Pessoal outra vez.',
    ID_EM_USO: 'Este pedido colidiu com outro já gravado. Toca em «Mudar» e envia outra vez.',
    ID_INVALIDO: 'Erro interno da página (identificador). Avisa o escritório.',
    VALIDATION_ERROR: 'Há um campo por corrigir.',
    TEXTO_PERIGOSO: 'O texto tem uma parte que não posso gravar. Tira-a e envia outra vez.',
    SEM_PESSOAL: P.RECUSA.SEM_PESSOAL, CONTA_EXTERNA: P.RECUSA.CONTA_EXTERNA, SEM_PERFIL: P.RECUSA.SEM_PERFIL, PAPEL_SEM_ESCRITA: P.RECUSA.PAPEL_SEM_ESCRITA,
  };
  // «Mudar» resolve (o formulário com a linha de agora, ou outra vez com a versão de agora); os outros só «Desistir».
  var MUDAVEIS = { MUDOU: true, VALIDATION_ERROR: true, TEXTO_PERIGOSO: true, JA_NA_FOLHA: true, ID_EM_USO: true };
  var A_PREPARAR = 'As horas ainda não estão ligadas no servidor. Fica no telemóvel; segue sozinho quando estiverem.';
  var A_PREPARAR_ATR = 'Justificar atrasos ainda não está ligado no servidor. Fica no telemóvel; segue sozinho quando estiver.';
  var CAMPO_TXT = { dia: 'o dia', obraId: 'a obra', descricao: 'a descrição', horas: 'as horas', tipo: 'normal ou extra', motivo: 'o motivo', texto: 'o texto', versao: 'a versão', campos: 'o que mudou', antes: 'o que tinhas visto' };
  /** → { accao: 'parar'|'repetir'|'login', texto, code, details, mudar, confirmarFolha, longo, retryAfter, rede, recuada } */
  function mensagem(e, atr) {
    var c = (e && e.code) || '', s = (e && e.status) || 0, m = (e && e.message) || '', dt = (e && e.details) || {}, M = atr ? MENSAGENS_ATR : MENSAGENS;
    if (e && e.rede) return D.mensagemDiario(e);
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: atr ? A_PREPARAR_ATR : A_PREPARAR };
    if (c === 'HORAS_POR_INSTALAR' || c === 'PESSOAL_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: atr ? A_PREPARAR_ATR : A_PREPARAR };
    if (c === 'LIMITE_DIARIO') return { accao: 'repetir', longo: true, code: c, texto: 'Chegaste ao limite de ' + (dt.max || (atr ? 20 : 80)) + (atr ? ' justificações' : ' alterações de horas') + ' por dia. Fica no telemóvel; segue amanhã.' };
    if (M[c]) {
      // o texto da página (quem age, em português claro); o do servidor só quando diz o campo (VALIDATION_ERROR)
      var t = M[c];
      if (c === 'MUDOU' && !atr && Array.isArray(dt.campos) && !dt.campos.length && dt.registo) t = MENSAGENS.MUDOU_ANULAR;
      if (c === 'MUDOU' && !atr && Array.isArray(dt.campos) && dt.campos.length) t = 'Mudou entretanto (no computador ou noutro telemóvel): ' + dt.campos.map(function (k) { return CAMPO_TXT[k] || k; }).join(', ') + '. Revê o que lá está agora e envia outra vez.';
      if (c === 'VALIDATION_ERROR') t = m || (dt.campo ? 'Há um campo por corrigir (' + (CAMPO_TXT[dt.campo] || dt.campo) + ').' : t);
      if (RECUSAS.indexOf(c) >= 0 && m) t = m;
      return { accao: 'parar', code: c, details: copia(dt), texto: t, mudar: !!MUDAVEIS[c], confirmarFolha: c === 'JA_NA_FOLHA' };
    }
    var x = D.mensagemDiario(e);
    if (x.accao === 'login' || x.accao === 'repetir') return x;
    if (s >= 500 || s === 429) return { accao: 'repetir', texto: 'O servidor está ocupado. Fica no telemóvel; tento outra vez.', retryAfter: (e && e.retryAfter) || 0 };
    return { accao: 'parar', code: c, details: copia(dt), texto: m || 'Não foi aceite.', mudar: false };
  }
  /** A linha do servidor é a que este criar mandou? */
  function mesmaLinha(c, r) {
    c = c || {};
    if (!r) return true;
    return r.dia === c.dia && String(r.obraId || '') === String(c.obraId || '') && String(r.descricao || '') === String(c.descricao || '') && duas(r.horas) === duas(c.horas) && String(r.tipo || 'NORMAL') === String(c.tipo || 'NORMAL');
  }
  function textoLinha(h) { return [diaTxt(h.dia), (h.obraId ? h.obraRotulo || 'Obra' : INTERNO), hTxt(h.horas)].join(' · '); }
  function textoJaEntrou(r) { return 'Este registo já tinha entrado antes (' + textoLinha(r) + '): ficou o que está no servidor. O que mudaste não foi aplicado; corrige a linha se for preciso.'; }
  /** Os avisos de uma resposta de um comando, em português (só o que a pessoa precisa de saber). r: a resposta (copiar-dia). */
  function textosAvisos(avisos, r) {
    r = r || {};
    var l = [], dp = r.dia && r.dia.depois;
    lista(avisos).forEach(function (a) {
      if (!a) return;
      if (a.motivo === 'sem-alteracoes') l.push('Nada mudou: a linha já estava assim.');
      else if (a.motivo === 'dia-ja-tinha-horas') l.push('O dia já tinha ' + hTxt(a.valor) + ' registadas' + (dp ? ': ficou com ' + hTxt(dp.total) : '') + '.');
      else if (a.motivo === 'dia-acima-24') l.push('O dia passa das 24 horas (' + hTxt(a.valor) + '): vê se não copiaste duas vezes e anula o que estiver a mais.');
      else if (a.motivo === 'dia-sem-horas') l.push('O dia de origem não tem horas registadas: não havia nada a copiar.');
      else if (a.motivo === 'horas-fora-do-passo') l.push('Uma linha tinha ' + hTxt(a.valor) + ' (fora dos quartos de hora): foi copiada assim; corrige-a se for preciso.');
    });
    var sl = lista(r.saltadas), conta = function (mot) { return sl.filter(function (x) { return x && x.motivo === mot; }).length; };
    var n;
    if ((n = conta('ja-copiada'))) l.push(n === 1 ? 'Uma linha já tinha sido copiada para esse dia: não se repetiu.' : n + ' linhas já tinham sido copiadas para esse dia: não se repetiram.');
    if ((n = conta('obra-removida'))) l.push((n === 1 ? 'Uma linha ficou' : n + ' linhas ficaram') + ' de fora: a obra já não existe. Regista-as à mão, com outra obra.');
    if ((n = conta('texto-invalido'))) l.push((n === 1 ? 'Uma linha ficou' : n + ' linhas ficaram') + ' de fora: a descrição tem uma parte que não posso gravar. Regista-as à mão.');
    if ((n = conta('limite'))) l.push((n === 1 ? 'Uma linha ficou' : n + ' linhas ficaram') + ' de fora: copio no máximo 20 de cada vez.');
    return l;
  }
  /** Os avisos da LEITURA (`avisos` de GET /movel/pessoal/horas), em português, a dizer quem age: [{ cls, titulo, texto }]. */
  function avisosLeitura(avisos) {
    return lista(avisos).filter(function (a) { return a && a.campo === 'linha'; }).map(function (a) {
      var de = a.dia ? 'A linha de ' + diaTxt(a.dia) : 'Uma linha sem data válida';
      if (a.motivo === 'por-levar') return { cls: 'ama', titulo: 'Ainda a caminho', texto: de + ', gravada no computador, ainda não chegou ao servidor das horas. Não a registes outra vez: aparece quando voltares a abrir as horas.' };
      if (a.motivo === 'irregular') return { cls: 'neg', titulo: 'Não entrou', texto: de + ' não passou para o servidor das horas' + (a.detalhe ? ' (' + a.detalhe + ')' : '') + '. Corrige-a no computador onde a escreveste; se lá já não a vires, avisa a Administração. Não a registes outra vez.' };
      if (a.motivo === 'conflito') return { cls: 'ama', titulo: 'Mudou nos dois lados', texto: de + ' foi mudada ao mesmo tempo num computador com a aplicação antiga: ficou o que está no servidor. Vê se está certa e corrige-a aqui se for preciso.' };
      return { cls: 'ama', titulo: 'Aviso', texto: String(a.texto || '') };
    }).filter(function (x) { return x.texto; });
  }

  /** Leva um comando ao servidor (chamado pelo drenar da casca, item a item). Repetir é seguro: o mesmo pedidoId.
      → { estado: 'entregue'|'pendente'|'parar'|'login'|'alheio', mensagem, rede, retryAfter, longo, revogado, registo } */
  async function processar(item, deps) {
    var atr = item.tipo === 'atr';
    if (deps.contaId && item.contaId && item.contaId !== deps.contaId()) return { estado: 'alheio', mensagem: 'Isto é de ' + (item.contaNome || 'outra conta') + '; só essa conta o pode enviar.' };
    if (deps.online && deps.online() === false) return { estado: 'pendente', rede: true, mensagem: D.mensagemDiario({ rede: true, online: false }).texto };
    // «tentou» fica: uma falha de rede DEPOIS de sair não prova que o pedido não chegou. Daí em diante só se repete com o MESMO
    // pedidoId (sem «Mudar» nem «Apagar»): o servidor devolve a resposta guardada e nunca nasce uma segunda linha.
    item.tentou = true; await deps.guardar(item);
    var x = await D.pedir(deps, 'POST', atr ? ROTA_ATR : ROTA, atr ? corpoAtraso(item) : corpoComando(item));
    // Um criar cujo id já está no servidor com outro conteúdo (a resposta do 1.º envio perdeu-se e a pessoa mudou-o depois):
    // 409 MUDOU com `details.registo`. Fica o do servidor.
    var jaLa = !atr && item.accao === 'criar' && !x.ok && x.status === 409 && x.code === 'MUDOU' && x.details && x.details.registo && x.details.registo.id === item.registoId ? x.details.registo : null;
    if (x.ok || jaLa) {
      var dt = jaLa ? { registo: jaLa, repetido: true, versao: jaLa.versao, avisos: [] } : (x.data || {});
      item.resposta = { versao: dt.versao || (dt.registo && dt.registo.versao) || 0, repetido: !!dt.repetido };
      item.registo = dt.registo || null; item.registos = Array.isArray(dt.registos) ? dt.registos : null;
      item.avisos = atr ? (lista(dt.avisos).some(function (a) { return a && a.motivo === 'sem-alteracoes'; }) ? ['Nada mudou: a justificação já estava assim.'] : []) : textosAvisos(dt.avisos, dt);
      item.jaEntrou = !atr && item.accao === 'criar' && !!dt.repetido && !!item.registo && !mesmaLinha(item.campos, item.registo);
      if (item.jaEntrou) item.avisos.unshift(textoJaEntrou(item.registo));
      if (item.accao === 'copiar-dia') item.copiadas = { n: lista(dt.registos).length, total: totais(dt.registos).total };
      item.estado = 'entregue'; item.erro = ''; item.code = ''; item.details = null;
      await deps.guardar(item);
      return { estado: 'entregue', registo: item.registo, avisos: item.avisos, jaEntrou: item.jaEntrou };
    }
    var m = mensagem(x, atr);
    if (m.accao === 'parar') {
      item.estado = 'parado'; item.erro = m.texto; item.code = m.code || ''; item.details = m.details || null; item.mudar = !!m.mudar; item.confirmarFolha = !!m.confirmarFolha;
      await deps.guardar(item); return { estado: 'parar', mensagem: m.texto, code: m.code };
    }
    if (m.accao === 'login') { await deps.guardar(item); return { estado: 'login', mensagem: m.texto, revogado: !!m.revogado }; }
    item.erro = m.rede ? '' : (m.texto || ''); await deps.guardar(item);
    return { estado: 'pendente', mensagem: m.texto, rede: !!m.rede, retryAfter: m.retryAfter || 0, longo: !!m.longo, recuada: !!m.recuada };
  }
  /** Um comando que parou e a pessoa quer enviar outra vez («Mudar», a confirmação da folha, «Tentar outra vez» de um anular que
      mudou): um pedidoId NOVO (é outra intenção) e a versão de agora. Um que já saiu sem resposta não se reenvia: null.
      o: { versao, campos, antes, base, confirmouFolha, motivo, registo, novoId, agora, adiarMs } */
  function reenviar(q, o) {
    o = o || {};
    if (q.tentou && q.estado !== 'parado') return null;
    q.estado = 'a-enviar'; q.erro = ''; q.code = ''; q.details = null; q.mudar = false; q.confirmarFolha = false; q.tentou = false; q.resposta = null; q.registo = null; q.registos = null;
    q.pedidoId = novoPedidoId(o.novoId);
    if (o.campos) q.campos = o.campos;
    if (o.antes !== undefined) q.antes = o.antes;
    if (o.base !== undefined) q.base = o.base;
    if (o.versao !== undefined) q.versao = q.tipo === 'atr' ? String(o.versao || '') : Number(o.versao || 0);
    if (o.confirmouFolha) q.confirmouFolha = true;
    if (o.motivo !== undefined && q.accao === 'anular') q.campos = { motivo: txt(o.motivo) };
    if (o.campos || o.registo) q.resumo = q.tipo === 'atr' ? q.resumo : resumoDe(q, o.registo || null);
    q.criadoEm = (o.agora || new Date()).toISOString(); q.adiadoAte = o.adiarMs ? new Date((o.agora || new Date()).getTime() + o.adiarMs).toISOString() : '';
    return q;
  }

  // ── O que a fila diz (o «Por enviar» e o cartão do Pessoal) ──
  var TITULOS = { criar: 'Horas', corrigir: 'Corrigir · horas', anular: 'Anular · horas', 'copiar-dia': 'Como ontem · horas', justificar: 'Justificar · atraso' };
  function tituloItem(q) { return TITULOS[q && q.accao] || 'Horas'; }
  function resumoItem(q) { return (q && q.resumo) || ''; }

  return {
    ROTA: ROTA, ROTA_ATR: ROTA_ATR, FUNC: FUNC, FUNC_ATR: FUNC_ATR, LIMITES: LIMITES, LS_HORAS: LS_HORAS, MOTIVOS_ANULAR: MOTIVOS_ANULAR, MOTIVOS_ATRASO: MOTIVOS_ATRASO,
    INTERNO: INTERNO, POR_INSTALAR: POR_INSTALAR, ATR_POR_INSTALAR: ATR_POR_INSTALAR, MENSAGENS: MENSAGENS, MENSAGENS_ATR: MENSAGENS_ATR,
    disponivel: disponivel, atrDisponivel: atrDisponivel, hTxt: hTxt, lerHorasTexto: lerHorasTexto, horasValidas: horasValidas, passoHoras: passoHoras,
    mesDe: mesDe, mesOk: mesOk, mesAnterior: mesAnterior, rotuloMes: rotuloMes, diaTxt: diaTxt, obraCurta: obraCurta,
    lerHoras: lerHoras, falha: falha, paraGuardar: paraGuardar, deGuardado: deGuardado,
    activa: activa, totais: totais, porDia: porDia, obrasRecentes: obrasRecentes, rotuloObra: rotuloObra,
    formNovo: formNovo, formDoRegisto: formDoRegisto, baseDe: baseDe, faltaNoForm: faltaNoForm, camposDe: camposDe, mudados: mudados, temMudancas: temMudancas,
    itemComando: itemComando, itemAtraso: itemAtraso, corpoComando: corpoComando, corpoAtraso: corpoAtraso, meus: meus,
    comPendentes: comPendentes, aplicarResposta: aplicarResposta, atrasosComPendentes: atrasosComPendentes, aplicarAtraso: aplicarAtraso,
    estadoAtraso: estadoAtraso, contaAtrasos: contaAtrasos, atrasoResumo: atrasoResumo,
    mensagem: mensagem, mesmaLinha: mesmaLinha, textosAvisos: textosAvisos, avisosLeitura: avisosLeitura, processar: processar, reenviar: reenviar,
    tituloItem: tituloItem, resumoItem: resumoItem,
  };
}));
