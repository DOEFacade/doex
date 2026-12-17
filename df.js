/* DOE · Telemóvel — o Diretor de Fabrico e o Responsável de Produção, entrega 1 (17 dez 2026, protótipo aprovado pelo Pedro:
   movel-perfis/prototipo.html, perfil «6 · Diretor de Fabrico»): a lógica, sem DOM. UMD como validar.js (self.DoeMovelDf no
   browser, require em Node), testada em Node (movel-df-logica.test.js) e contra o servidor real (movel-df-dom.test.js).
   O servidor (doe-backend/supabase/functions/api/fabricoDiretor.js) diz quem vê (PROD_DIR e PROD_RESP; a página não tem lista
   de papéis) e manda as OPs abertas já com as regras do computador: «aberta», «atrasada» (_fabOpDevia), «quanto feito» (a soma
   de quantidadeFeita), o último registo e o aviso de mais de 1 dia útil sem registo. Aqui só se escreve cada coisa numa linha.
   Regras desta página:
   - só leitura nesta entrega: nenhum comando, nenhuma fila (os botões do protótipo que mudam o plano são a entrega 2);
   - o número do herói é a CONTAGEM de OPs no prazo das abertas, não uma «% do plano de hoje»: os registos do dia chegam ao fim
     do dia (o chefe regista o dia), e uma percentagem a meio do dia diria que a fábrica está parada sem estar;
   - «No ritmo» só com alguma OP no prazo, nada fora do previsto (bloqueadas ou atrasadas) e nenhuma Em Produção sem
     registo; senão «Com N alertas», «Com registos em falta» ou, sem nenhuma OP com prazo, «Sem prazos para comparar»
     (revisão de 17 dez 2026: antes dizia «No ritmo» com zero OPs no prazo e com OPs sem registo);
   - as palavras dos estados são as do computador (OP_STATUS_OPTIONS: Planeado, Em Produção, Bloqueado);
   - os dias de atraso são CORRIDOS, como o Mapa de OPs do computador («passou há N dia(s)»): «atrasa N dias», «há N dias»
     (revisão de 17 dez 2026; antes eram dias úteis e não batiam). Os dias sem registo continuam ÚTEIS, contados até ontem;
   - uma OP sem prazo (sem fim previsto; numa Planeada, também sem início previsto) não é «no prazo»: diz «sem fim
     previsto», «sem início previsto» ou, faltando as duas, «sem datas», e fica fora do número do herói;
   - nenhum estado só por cor: a linha a âmbar diz «N dias úteis sem registo», a vermelha diz porquê (atrasa, bloqueada). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'));
  else raiz.DoeMovelDf = fabrica(raiz.DoeMovelDiario);
}(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  var ROTA = '/movel/fabrico/diretor', LS = 'doeMovel.diretorFabrico', LIMITE_COPIA = 400 * 1024;
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var EM_BREVE = 'O monitor da fábrica no telemóvel chega em breve. Por agora, no computador.';
  var RECUSA = {
    SEM_PAPEL_FABRICO: 'Este monitor é do Diretor de Fabrico e do Responsável de Produção.',
    CONTA_EXTERNA: 'Esta conta é externa.',
    SEM_PERFIL: 'A tua conta não está ligada a nenhuma pessoa activa no DOE. Pede à administração.',
  };
  var CODIGOS_RECUSA = Object.keys(RECUSA);
  /** OP_STATUS_OPTIONS (core/05-precedencias.js), as palavras do computador. */
  var ESTADO = { PLANNED: 'Planeado', IN_EXECUTION: 'Em Produção', BLOCKED: 'Bloqueado' };

  function lista(v) { return Array.isArray(v) ? v : []; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : ''; }
  function dois(n) { return (n < 10 ? '0' : '') + n; }
  function diaLocalDe(t) { var d = new Date(t); return d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()); }
  function horaDe(t) { var d = new Date(t); return dois(d.getHours()) + ':' + dois(d.getMinutes()); }
  /** «16 dez». */
  function diaMes(d) { if (!dia(d)) return ''; var p = d.split('-'); return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1]; }
  /** 7.5 → «7,5»; 40 → «40». */
  function n(v) { var r = Math.round(Number(v) * 100) / 100; return String(r).replace('.', ','); }
  function plural(k, um, muitos) { return k + ' ' + (k === 1 ? um : muitos); }

  // ── A leitura ──
  function lerDiretor(deps) { return D.pedir(deps, 'GET', ROTA); }
  /** O que fazer com uma leitura que falhou (a regra do «Por validar» e do chefe). A recusa (outro papel) tira o monitor desta
      conta sem barulho: «sem o perfil, nada muda». */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: r.online === false ? 'Sem rede.' : 'Não consegui falar com o servidor (rede fraca).' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'embreve', texto: EM_BREVE, code: c };
    if (CODIGOS_RECUSA.indexOf(c) >= 0) return { tipo: 'recusa', texto: r.message || RECUSA[c], code: c };
    if (c === 'DEMASIADOS_PEDIDOS' || r.status === 429) { var s = (r.retryAfter > 0 ? r.retryAfter : 60); return { tipo: 'repetir', code: c || 'DEMASIADOS_PEDIDOS', retryAfter: s, texto: 'Demasiados pedidos seguidos. Volto a ler daqui a ' + D.textoEspera(s) + '.' }; }
    if (c === 'DB_INDISPONIVEL' || r.status >= 500 || r.status === 0) return { tipo: 'repetir', code: c, retryAfter: r.retryAfter || 0, texto: 'O servidor está ocupado. Volto a ler daqui a pouco.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, code: c, revogado: !!m.revogado };
    return { tipo: 'erro', code: c, texto: r.message || 'Não consegui ler a fábrica.' };
  }
  /** A cópia de uma leitura: só o que a página usa. null se a forma não se conhece. */
  function fundir(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.ops) || !r.resumo || typeof r.resumo !== 'object') return null;
    return { lidoEm: String(r.lidoEm || ''), hoje: dia(r.hoje), truncado: r.truncado === true, resumo: r.resumo,
      ops: r.ops.filter(function (o) { return o && typeof o.id === 'string' && o.id; }) };
  }
  function paraGuardar(contaId, data, limite) {
    var t = JSON.stringify({ contaId: String(contaId), data: data });
    return t.length <= (limite || LIMITE_COPIA) ? { texto: t } : null;
  }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) && o.data && Array.isArray(o.data.ops) && o.data.resumo ? { data: o.data } : null;
  }
  function achar(d, id) { return d ? lista(d.ops).filter(function (o) { return o.id === id; })[0] || null : null; }

  // ── As palavras ──
  /** «atualizado às 14:05» (hoje) ou «atualizado a 14 dez às 18:05». '' sem hora. */
  function atualizadoAs(iso, agora) {
    var t = Date.parse(iso || ''); if (isNaN(t)) return '';
    var a = agora ? agora.getTime() : Date.now();
    return 'atualizado ' + (diaLocalDe(t) === diaLocalDe(a) ? 'às ' + horaDe(t) : 'a ' + diaMes(diaLocalDe(t)) + ' às ' + horaDe(t));
  }
  /** Há quanto tempo: «há 40 min», «há 2 h», «ontem às 17:05», «a 14 dez». '' sem hora. */
  function haQuanto(iso, agora) {
    var t = Date.parse(iso || ''); if (isNaN(t)) return '';
    var a = agora ? agora.getTime() : Date.now(), m = Math.floor((a - t) / 60000);
    if (m < 1) return 'agora mesmo';
    if (m < 60) return 'há ' + m + ' min';
    if (diaLocalDe(t) === diaLocalDe(a)) return 'há ' + Math.floor(m / 60) + ' h';
    var ontem = new Date(a); ontem.setDate(ontem.getDate() - 1);
    if (diaLocalDe(t) === diaLocalDe(ontem.getTime())) return 'ontem às ' + horaDe(t);
    return 'a ' + diaMes(diaLocalDe(t));
  }
  function rotuloObra(o) { return o.obra ? (o.obra.codigo || o.obra.nome || '') : ''; }
  /** «OP 26-109 · Perfis ALC · ALC» */
  function titulo(o) { return [o.rotulo, o.material, rotuloObra(o)].filter(Boolean).join(' · '); }
  /** «42 m²», «9 un» */
  function qtd(v, o) { return v == null ? '' : n(v) + ' ' + (o.unidade || 'un'); }
  /** A percentagem feita (0 a 100), ou null quando não se sabe (sem quantidade da OP ou sem ninguém dizer quanto). */
  function pct(feito, o) { var q = Number(o.quantidade); if (feito == null || !(q > 0)) return null; return Math.max(0, Math.min(100, Math.round(Number(feito) / q * 100))); }
  /** A OP não tem prazo (opSemDatas do servidor): sem fim previsto ou, numa Planeada, sem início previsto. O servidor di-lo
      (`semDatas`); uma cópia de antes, pela mesma regra sobre as datas. */
  function semDatas(o) { return o.semDatas != null ? o.semDatas === true : (!dia(o.dataPrevFim) || (o.estado === 'PLANNED' && !dia(o.dataPrevInicio))); }
  /** O que falta para haver prazo: «sem datas» (as duas), «sem fim previsto» ou «sem início previsto». */
  function semPrazoTxt(o) { var i = !!dia(o.dataPrevInicio), f = !!dia(o.dataPrevFim); return !i && !f ? 'sem datas' : (!f ? 'sem fim previsto' : 'sem início previsto'); }
  /** O atraso em dias CORRIDOS (o `diasAtraso` do servidor, a _fbxDias do Mapa de OPs): «atrasa 3 dias». */
  function atrasoTxt(o) {
    if (o.devia && o.devia.expedir) return o.diasAtraso > 0 ? 'atrasa ' + plural(o.diasAtraso, 'dia', 'dias') : 'fim previsto passou';
    if (o.devia && o.devia.arrancar) return 'devia ter arrancado';
    return '';
  }
  /** Quão atual está: { texto, aviso } — «Último registo 16 dez · atualizado ontem às 17:05»; sem registos, diz-se. */
  function atualidade(o, agora) {
    var u = o.ultimo, s = o.semRegisto, aviso = !!(s && s.aviso), t;
    if (u) t = 'Último registo ' + diaMes(u.dia) + (u.em ? ' · atualizado ' + haQuanto(u.em, agora) : '');
    else t = o.estado === 'IN_EXECUTION' ? 'Ainda sem registos de produção' : 'Sem registos de produção';
    if (aviso) t += s && s.diasUteis != null ? ' · ' + plural(s.diasUteis, 'dia útil', 'dias úteis') + ' sem registo' : '';
    return { texto: t, aviso: aviso };
  }
  /** A cor de uma OP (um só ponto de cor por linha): bloqueada ou atrasada a vermelho; sem registo a âmbar; em produção a verde. */
  function cor(o) { if (o.estado === 'BLOCKED' || o.atrasada) return 'neg'; if (o.semRegisto && o.semRegisto.aviso) return 'ama'; return o.estado === 'IN_EXECUTION' ? 'pos' : 'neu'; }
  /** A palavra do estado, com o que pesa: «Em Produção · atrasa 1 dia» (dias corridos), «Bloqueado · Falta perfil 6060»,
      «Em Produção · sem fim previsto». */
  function estadoTxt(o) {
    var e = ESTADO[o.estado] || 'Aberta', a = atrasoTxt(o);
    if (o.estado === 'BLOCKED') return e + (o.bloqueio && o.bloqueio.motivo ? ' · ' + o.bloqueio.motivo : '');
    return e + (a ? ' · ' + a : (o.estado === 'IN_EXECUTION' || o.estado === 'PLANNED' ? (semDatas(o) ? ' · ' + semPrazoTxt(o) : ' · no prazo') : ''));
  }

  // ── O Hoje ──
  /** O herói: { titulo, n, t } — o número = OPs no prazo, das abertas. As sem prazo não estão no prazo (não o têm): ficam
      fora do número e dizem-se à parte («· 1 sem prazo»), como as Em Produção sem registo há mais de 1 dia útil («· 1 sem
      registo»). O título: «Com N alertas» (fora do previsto); «Com registos em falta» (sem alertas, mas com OPs sem
      registo); «Sem prazos para comparar» (nenhuma OP no prazo e nada fora do previsto); «No ritmo» só no resto. */
  function heroi(d) {
    if (!d) return { titulo: '', n: '–', t: 'OPs no prazo' };
    var r = d.resumo || {}, ab = Number(r.abertas) || 0, al = Number(r.foraDoPrevisto) || 0, np = Number(r.noPrazo) || 0, sd = Number(r.semDatas) || 0, sr = Number(r.semRegisto) || 0;
    if (!ab) return { titulo: 'Sem OPs abertas', n: '0', t: 'OPs abertas' };
    var tit = al ? 'Com ' + plural(al, 'alerta', 'alertas') : (sr ? 'Com registos em falta' : (np ? 'No ritmo' : 'Sem prazos para comparar'));
    return { titulo: tit, n: String(np), t: 'de ' + plural(ab, 'OP', 'OPs') + ' no prazo' + (sd ? ' · ' + sd + ' sem prazo' : '') + (sr ? ' · ' + sr + ' sem registo' : '') };
  }
  /** «Fora do previsto»: as bloqueadas e as atrasadas, pela ordem do servidor. [{ id, cor, titulo, sub }] */
  function foraDoPrevisto(d, agora) {
    return lista(d && d.ops).filter(function (o) { return o.estado === 'BLOCKED' || o.atrasada; }).map(function (o) {
      var ob = rotuloObra(o), t, sub;
      if (o.estado === 'BLOCKED') {
        var b = o.bloqueio || {};
        t = o.rotulo + ' bloqueada' + (b.em ? ' ' + haQuanto(b.em, agora) : '');
        sub = [b.motivo || 'sem motivo escrito', o.atrasada ? atrasoTxt(o) : '', ob].filter(Boolean).join(' · ');
      } else if (o.devia && o.devia.expedir) {
        t = o.rotulo + ' ' + atrasoTxt(o);
        sub = ['fim previsto ' + diaMes(o.dataPrevFim), o.falta != null ? 'faltam ' + qtd(o.falta, o) : '', ob].filter(Boolean).join(' · ');
      } else {
        t = o.rotulo + ' por arrancar';
        sub = ['início previsto ' + diaMes(o.dataPrevInicio), o.diasAtraso > 0 ? 'há ' + plural(o.diasAtraso, 'dia', 'dias') : '', ob].filter(Boolean).join(' · ');
      }
      return { id: o.id, cor: 'neg', titulo: t, sub: sub };
    });
  }
  /** «Agora na fábrica»: as OPs Em Produção, com a equipa, o último registo e o avanço. [{ id, cor, titulo, sub, pct }]
      A cor nunca fala sozinha: a vermelha começa por «atrasa N dias», a âmbar acaba em «N dias úteis sem registo». */
  function agoraNaFabrica(d, agora) {
    return lista(d && d.ops).filter(function (o) { return o.estado === 'IN_EXECUTION'; }).map(function (o) {
      var u = o.ultimo, a = atualidade(o, agora), sub = [];
      if (o.atrasada) sub.push(atrasoTxt(o));
      if (u && u.pessoas) sub.push(plural(u.pessoas, 'pessoa', 'pessoas') + ' no último dia registado');
      if (o.dataRealInicio) sub.push('em produção desde ' + diaMes(o.dataRealInicio));
      if (u && u.em) sub.push('atualizado ' + haQuanto(u.em, agora)); else if (!u) sub.push('sem registos');
      if (a.aviso && o.semRegisto && o.semRegisto.diasUteis != null) sub.push(plural(o.semRegisto.diasUteis, 'dia útil', 'dias úteis') + ' sem registo');
      return { id: o.id, cor: cor(o), titulo: (o.equipa ? o.equipa + ' · ' : '') + o.rotulo + (o.material ? ' · ' + o.material : ''), sub: sub.join(' · '), pct: pct(o.feito, o) };
    });
  }

  // ── A Fábrica (todas as abertas) e a ficha da OP ──
  /** Uma linha da lista da Fábrica. { id, cor, titulo, estado, sub }. A linha a âmbar diz porquê («N dias úteis sem registo»);
      a vermelha já o diz no estado («atrasa N dias», «Bloqueado · motivo»). */
  function linhaFabrica(o, agora) {
    var u = o.ultimo, sub = [], s = o.semRegisto;
    sub.push('Fim previsto ' + (o.dataPrevFim ? diaMes(o.dataPrevFim) : '—'));
    if (u && u.em) sub.push('atualizado ' + haQuanto(u.em, agora));
    else if (!u && o.estado === 'IN_EXECUTION') sub.push('sem registos');   // registos sem hora gravada (createdAt) não são «sem registos»
    if (s && s.aviso && s.diasUteis != null) sub.push(plural(s.diasUteis, 'dia útil', 'dias úteis') + ' sem registo');
    return { id: o.id, cor: cor(o), titulo: titulo(o), estado: estadoTxt(o), sub: sub.join(' · ') };
  }
  /** A ficha da OP, só para ler. { titulo, sub, estado: { texto, cor }, datas: [[rótulo, valor]], atual, avanco, setores, equipa } */
  function ficha(o, agora) {
    var a = atualidade(o, agora), datas = [];
    datas.push(['Fim planeado', o.dataPrevFim ? diaMes(o.dataPrevFim) : '—']);
    datas.push(['Início previsto', o.dataPrevInicio ? diaMes(o.dataPrevInicio) : '—']);
    datas.push(['Início real', o.dataRealInicio ? diaMes(o.dataRealInicio) : '—']);
    if (o.dataRealFim) datas.push(['Fim real', diaMes(o.dataRealFim)]);
    var ps = pct(o.feito, o);
    var avanco = o.quantidade == null ? 'Sem quantidade na OP' : (o.feito == null ? 'Ninguém disse quanto foi feito · ' + qtd(o.quantidade, o) + ' na OP'
      : qtd(o.feito, o) + ' de ' + qtd(o.quantidade, o) + (ps != null ? ' · ' + ps + ' %' : ''));
    var setores = lista(o.setores).map(function (s) {
      return { nome: s.nome, texto: (s.feito == null ? 'sem quantidade' : qtd(s.feito, o)) + (s.horas ? ' · ' + n(s.horas) + ' h' : ''), pct: pct(s.feito, o) };
    });
    var eq = [];
    if (o.equipa) eq.push(o.equipa);
    if (o.ultimo && o.ultimo.pessoas) eq.push(plural(o.ultimo.pessoas, 'pessoa', 'pessoas') + ' no último dia registado');
    var falta = o.falta != null ? qtd(o.falta, o) + ' de ' + qtd(o.quantidade, o) : (o.quantidade != null ? 'Por saber (ninguém disse quanto foi feito)' : '—');
    return { titulo: [o.rotulo, o.material].filter(Boolean).join(' · '), sub: o.obra ? [o.obra.codigo, o.obra.nome].filter(Boolean).join(' · ') : 'Sem obra',
      estado: { texto: estadoTxt(o), cor: cor(o) }, bloqueio: o.estado === 'BLOCKED' && o.bloqueio ? [o.bloqueio.motivo || 'sem motivo escrito', o.bloqueio.porNome, o.bloqueio.em ? haQuanto(o.bloqueio.em, agora) : ''].filter(Boolean).join(' · ') : '',
      datas: datas, atual: a, avanco: avanco, pct: ps, setores: setores, equipa: eq.join(' · ') || 'Sem equipa na OP', falta: falta };
  }

  return {
    ROTA: ROTA, LS: LS, LIMITE_COPIA: LIMITE_COPIA, RECUSA: RECUSA, EM_BREVE: EM_BREVE, ESTADO: ESTADO,
    lerDiretor: lerDiretor, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, achar: achar,
    atualizadoAs: atualizadoAs, haQuanto: haQuanto, diaMes: diaMes, titulo: titulo, pct: pct, cor: cor, estadoTxt: estadoTxt, atualidade: atualidade, semDatas: semDatas, semPrazoTxt: semPrazoTxt,
    heroi: heroi, foraDoPrevisto: foraDoPrevisto, agoraNaFabrica: agoraNaFabrica, linhaFabrica: linhaFabrica, ficha: ficha,
  };
}));
