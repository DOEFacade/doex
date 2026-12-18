/* DOE · Telemóvel — o Diretor de Fabrico e o Responsável de Produção, entrega 1 (17 dez 2026, protótipo aprovado pelo Pedro:
   movel-perfis/prototipo.html, perfil «6 · Diretor de Fabrico»): a lógica, sem DOM. UMD como validar.js (self.DoeMovelDf no
   browser, require em Node), testada em Node (movel-df-logica.test.js) e contra o servidor real (movel-df-dom.test.js).
   O servidor (doe-backend/supabase/functions/api/fabricoDiretor.js) diz quem vê (PROD_DIR e PROD_RESP; a página não tem lista
   de papéis) e manda as OPs abertas já com as regras do computador: «aberta», «atrasada» (_fabOpDevia), «quanto feito» (a soma
   de quantidadeFeita), o último registo e o aviso de mais de 1 dia útil sem registo. Aqui só se escreve cada coisa numa linha.
   Regras desta página:
   - só leitura na entrega 1 (os botões do protótipo que mudam o plano são a entrega 2: a fatia 1 está no fim deste cabeçalho);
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
   - nenhum estado só por cor: a linha a âmbar diz «N dias úteis sem registo», a vermelha diz porquê (atrasa, bloqueada).
   Entrega 2, fatia 1 (17 dez 2026): «Paragem» (bloquear e retomar uma OP) e «Mudar equipa», com as regras do computador
   (_opAplicarEstado e updateOpField, op-ordens-producao.js) repetidas no servidor (fabricoOp.js e a SQL doe_op_aplicar):
   - só com `comandos` na leitura (a SQL de 17 dez instalada e a conta não é só de leitura); sem eles, só leitura como antes;
   - cada comando leva a `assinatura` da OP que a pessoa viu: se a OP mudou entretanto (no computador ou noutro telemóvel),
     o servidor recusa (OP_MUDOU) e a página relê, para a pessoa decidir sobre o que é agora;
   - bloquear pede sempre o motivo; retomar volta ao estado de onde se bloqueou (`retomaPara`, do servidor) e pede o motivo
     quando volta a Em Produção (o telemóvel não vê o material; o computador pedia-o só com material em falta); uma OP
     bloqueada já concluída retoma-se no computador; nenhum comando leva a OP a Concluída nem a cancela;
   - a fila é a única da casca (tipo 'dfo', por conta, com Desfazer e um pedidoId igual em cada tentativa).
   Entrega 2, fatia 2 (18 dez 2026): «Ajustar fim», o fim PROVISÓRIO da OP aberta (`dataRealFim`; decisão do Pedro: grava logo, com
   motivo obrigatório e rasto; a expedição prevista, `dataPrevFim`, fica no computador). Só com `comandoFim` na leitura (a SQL de
   18 dez instalada, por cima da de 17). As regras são as de _opDataRealLinhaErro (op-ordens-producao.js), repetidas no servidor
   (fabricoOp.js dataFimErro e a SQL) e aqui só para avisar antes de enviar: data que existe, de 2000 em diante, o fim pode ser
   futuro, nunca antes do início real (nem, sem ele, do início previsto), nem igual ao que já lá está; o servidor decide.
   Entrega 2, fatia 3 (18 dez 2026): «Registar por equipa». A leitura traz `comandoDir` (a SQL de 18 dez instalada) e
   `equipasRegisto` (as equipas ativas do Fabrico: id, nome, setor, chefe); a ação só aparece com as duas (`podeRegistar`). O
   formulário, a fila e o Desfazer são os do chefe (fabrico.js, fabrico-ecra.js, com a equipa); aqui só se diz se há ação.
   Entrega 2, fatia 4 (18 dez 2026): «Ajustar plano». Move UM bloco do plano de uma OP (uma linha do plano: posto × dia, com horas) para
   outro dia e/ou posto DO MESMO SETOR, com motivo obrigatório, e grava logo (as regras de plxMoverBloco, repetidas no servidor:
   fabricoOp.js e a SQL). Só com `comandoPlano` na leitura (a SQL do plano instalada). O plano lê-se a pedido, ao abrir a folha
   (GET /movel/fabrico/diretor?plano=<opId>: os blocos de hoje em diante, os postos de cada setor, os feriados nacionais e os fechos da empresa, a assinatura
   da OP e a do plano); o comando leva as duas assinaturas, e se o plano mudou entretanto (no computador ou noutro telemóvel) o
   servidor recusa (PLANO_MUDOU) e a página relê. Aqui só se avisa antes de enviar o que o servidor também recusa: fim de semana,
   feriado nacional, fecho da empresa (vêm na lista `feriados`), o mesmo posto e dia; a mesma fila `dfo`, o mesmo
   Desfazer. Se a OP já tem horas no destino, juntam-se; o motivo e o antes e depois ficam no registo da OP. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./material.js'));
  else raiz.DoeMovelDf = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelPm);
}(typeof self !== 'undefined' ? self : this, function (D, M) {
  'use strict';
  var ROTA = '/movel/fabrico/diretor', ROTA_OP = '/movel/fabrico/op', LS = 'doeMovel.diretorFabrico', LIMITE_COPIA = 400 * 1024;
  var LIMITES = { motivo: 300 };   // LIMITES_OP (fabricoOp.js)
  var ANO_MIN = 2000;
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
    return { lidoEm: String(r.lidoEm || ''), hoje: dia(r.hoje), truncado: r.truncado === true, resumo: r.resumo, comandos: r.comandos === true,
      comandoFim: r.comandoFim === true, comandoPlano: r.comandoPlano === true, comandoDir: r.comandoDir === true,
      equipasRegisto: lista(r.equipasRegisto).filter(function (e) { return e && typeof e.id === 'string' && e.id && typeof e.nome === 'string' && e.nome; })
        .map(function (e) { return { id: e.id, nome: e.nome, setor: typeof e.setor === 'string' ? e.setor : '', chefe: typeof e.chefe === 'string' ? e.chefe : '' }; }),
      equipas: lista(r.equipas).filter(function (e) { return e && typeof e.id === 'string' && e.id && typeof e.nome === 'string' && e.nome; }),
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
    if (o.dataRealFim) datas.push(['Fim provisório', diaMes(o.dataRealFim)]);   // as OPs desta lista estão abertas: o fim é uma previsão (a Concluída não vem do servidor)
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

  // ── Entrega 2, fatia 1: Paragem (bloquear, retomar) e Mudar equipa ──
  var POR_INSTALAR = 'Mudar a OP pelo telemóvel ainda não está instalado no servidor. Faz no computador.';
  var MENSAGENS = {   // MENSAGENS_OP (fabricoOp.js): o texto do servidor ganha; estas são para quando ele não diz nada
    OP_NAO_ENCONTRADA: 'Esta OP já não existe.',
    OP_FECHADA: 'Esta OP já não está aberta (concluída ou cancelada).',
    OP_MUDOU: 'A OP mudou desde que a leste (no computador ou noutro telemóvel). Vê como está agora e decide outra vez.',
    JA_BLOQUEADA: 'Esta OP já está bloqueada.',
    NAO_BLOQUEADA: 'Esta OP já não está bloqueada.',
    RETOMAR_NO_COMPUTADOR: 'Esta OP foi bloqueada já concluída: retoma-se no computador.',
    EQUIPA_INVALIDA: 'Essa equipa já não existe ou não está ativa no Fabrico.',
    MESMA_EQUIPA: 'A OP já está com essa equipa.',
    MESMO_FIM: 'O fim provisório da OP já é essa data.',
    FIM_INVALIDO: 'Esta data de fim não serve para esta OP: lê a OP outra vez.',
    ID_EM_USO: 'Este pedido já tinha sido usado noutro. Apaga-o e faz outra vez.',
    ID_ALHEIO: 'Isso é de outra pessoa.',
    TEXTO_PERIGOSO: 'O texto tem uma parte que não posso gravar. Tira-a.',
    PAPEL_SEM_ESCRITA: 'O teu papel (só leitura) não muda OPs.',
    PLANO_MUDOU: 'O plano desta OP mudou desde que o leste (no computador ou noutro telemóvel). Vê como está agora e decide outra vez.',
    BLOCO_INEXISTENTE: 'Esse bloco do plano já não existe.',
    SETOR_DIFERENTE: 'Só se move dentro do mesmo setor. Para outro setor, retira o bloco e planeia lá, no computador.',
    MESMO_LUGAR: 'O bloco já está nesse posto e nesse dia.',
    DIA_NAO_UTIL: 'Esse dia não é útil (fim-de-semana, feriado ou fecho da empresa).',
    PLANO_NO_COMPUTADOR: 'Esta OP foi bloqueada depois de concluída: o plano muda-se no computador.',
    ALVO_INVALIDO: 'Esse posto já não existe, não está ativo ou não é do mesmo setor.',
  };
  var PARAR = Object.keys(MENSAGENS).concat(['VALIDATION_ERROR', 'FORBIDDEN', 'SEM_PAPEL_FABRICO', 'CONTA_EXTERNA', 'SEM_PERFIL']);
  var ACOES = { bloquear: 'Paragem da OP', retomar: 'Retomar a OP', equipa: 'Mudar a equipa', fim: 'Ajustar o fim da OP', plano: 'Ajustar o plano da OP' };
  var DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], SEMANA_CURTA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  /** A leitura permite mandar (a SQL instalada, a conta não é só de leitura). */
  function comandos(d) { return !!(d && d.comandos === true); }
  /** A OP aceita uma Paragem (o «Bloquear» do computador: de Planeado ou Em Produção). */
  function podeBloquear(o) { return !!o && (o.estado === 'PLANNED' || o.estado === 'IN_EXECUTION'); }
  /** A OP retoma-se no telemóvel: bloqueada, e não a partir de Concluída (essa volta a Concluída: no computador). */
  function podeRetomar(o) { return !!o && o.estado === 'BLOCKED' && (o.retomaPara === 'PLANNED' || o.retomaPara === 'IN_EXECUTION'); }
  /** A OP aceita o «Ajustar fim»: aberta (Planeada, Em Produção ou Bloqueada, mas não a bloqueada que veio de Concluída: o fim é um facto) e a SQL de 18 dez instalada (`comandoFim`). */
  function podeFim(d, o) { return comandos(d) && d.comandoFim === true && !!o && (o.estado === 'PLANNED' || o.estado === 'IN_EXECUTION' || (o.estado === 'BLOCKED' && o.retomaPara !== 'COMPLETED')); }
  /** «Registar por equipa» existe nesta leitura: a SQL de 18 dez instalada (`comandoDir`) e pelo menos uma equipa do Fabrico ativa. */
  function podeRegistar(d) { return !!d && d.comandoDir === true && lista(d.equipasRegisto).length > 0; }
  /** «16 dez», e «3 jan 2027» quando não é o ano de `hoje` (AAAA-MM-DD). */
  function diaTxt(d, hoje) { var t = diaMes(d); return t && hoje && dia(hoje) && d.slice(0, 4) !== hoje.slice(0, 4) ? t + ' ' + d.slice(0, 4) : t; }
  /** AAAA-MM-DD que existe no calendário (não há 2026-02-31). */
  function diaExiste(v) { if (!dia(v)) return false; var p = v.split('-'), d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))); return d.getUTCFullYear() === Number(p[0]) && d.getUTCMonth() === Number(p[1]) - 1 && d.getUTCDate() === Number(p[2]); }
  /** O porquê de este fim provisório não servir a esta OP (a OP lida), ou '' se serve. `hoje` só para dizer o ano. */
  function fimInvalido(o, v, hoje) {
    if (!dia(v)) return 'Escolhe a data de fim.';
    if (!diaExiste(v) || Number(v.slice(0, 4)) < ANO_MIN) return 'Essa data não existe ou é anterior a 2000.';
    var ini = dia(o && o.dataRealInicio), prev = dia(o && o.dataPrevInicio);
    if (ini && v < ini) return 'O fim (' + diaTxt(v, hoje) + ') é anterior ao início real (' + diaTxt(ini, hoje) + ').';
    if (!ini && prev && v < prev) return 'O fim (' + diaTxt(v, hoje) + ') é anterior ao início previsto (' + diaTxt(prev, hoje) + '), e a OP ainda não tem início real.';
    if (o && dia(o.dataRealFim) === v) return 'O fim provisório da OP já é ' + diaTxt(v, hoje) + '.';
    return '';
  }
  /** O dia mais cedo que o selector aceita (o início real ou, sem ele, o previsto), ou ''. */
  function fimMinimo(o) { return dia(o && o.dataRealInicio) || dia(o && o.dataPrevInicio) || ''; }
  /** A OP aceita o «Ajustar plano»: aberta (Planeada, Em Produção ou Bloqueada, menos a bloqueada que veio de Concluída, como o fim) e a SQL do plano instalada (`comandoPlano`). */
  function podePlano(d, o) { return comandos(d) && d.comandoPlano === true && !!o && (o.estado === 'PLANNED' || o.estado === 'IN_EXECUTION' || (o.estado === 'BLOCKED' && o.retomaPara !== 'COMPLETED')); }
  /** A leitura do plano de UMA OP (GET /movel/fabrico/diretor?plano=<opId>): os blocos de hoje em diante, os postos de cada setor, os feriados. */
  function lerPlano(deps, opId) { return D.pedir(deps, 'GET', ROTA + '?plano=' + encodeURIComponent(String(opId || ''))); }
  /** Uma leitura do plano com a forma que a página usa. null se a forma não se conhece. */
  function fundirPlano(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.blocos) || !Array.isArray(r.destinos) || typeof r.assinatura !== 'string' || typeof r.planoAssinatura !== 'string') return null;
    return { opId: String(r.opId || ''), hoje: dia(r.hoje), comandoPlano: r.comandoPlano === true, assinatura: r.assinatura, planoAssinatura: r.planoAssinatura, truncado: r.truncado === true,
      feriados: lista(r.feriados).filter(dia),
      blocos: r.blocos.filter(function (b) { return b && typeof b.id === 'string' && b.id && dia(b.dia) && typeof b.alvoId === 'string' && typeof b.alvoTipo === 'string' && Number(b.horas) > 0; })
        .map(function (b) { return { id: b.id, dia: b.dia, alvoTipo: b.alvoTipo, alvoId: b.alvoId, alvoNome: typeof b.alvoNome === 'string' ? b.alvoNome : '', centroId: typeof b.centroId === 'string' ? b.centroId : '', setor: typeof b.setor === 'string' ? b.setor : '', horas: Number(b.horas), podeMover: b.podeMover === true }; }),
      destinos: r.destinos.filter(function (g) { return g && typeof g.centroId === 'string' && Array.isArray(g.alvos); })
        .map(function (g) { return { centroId: g.centroId, setor: typeof g.setor === 'string' ? g.setor : '', alvos: g.alvos.filter(function (a) { return a && typeof a.id === 'string' && a.id && (a.tipo === 'equipa' || a.tipo === 'maquina') && typeof a.nome === 'string'; }) }; }) };
  }
  /** O dia da semana de um AAAA-MM-DD (0 = domingo); aritmética em UTC, sem horário de verão. */
  function diaSemana(v) { var p = v.split('-'); return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))).getUTCDay(); }
  /** «qui 17 dez · Corte A · 6 h» — um bloco do plano para ler e escolher. */
  function blocoTxt(b, hoje) { return SEMANA_CURTA[diaSemana(b.dia)] + ' ' + diaTxt(b.dia, hoje) + ' · ' + (b.alvoNome || 'posto que já não existe') + ' · ' + n(b.horas) + ' h'; }
  /** Os postos onde se pode pôr o bloco: os do mesmo setor (os que o computador oferece). [] se não há. */
  function destinosDe(p, b) { var g = p && b ? lista(p.destinos).filter(function (x) { return x.centroId === b.centroId; })[0] : null; return g ? g.alvos : []; }
  function achaBloco(p, id) { return p ? lista(p.blocos).filter(function (b) { return b.id === id; })[0] || null : null; }
  /** O porquê de esta mudança do plano não servir (as recusas que o servidor também faz), ou '' se serve. `alvo`: { tipo, id }. */
  function planoInvalido(p, b, alvo, dia_, hoje) {
    if (!b) return 'Escolhe o bloco que mudas.';
    if (!alvo || !alvo.id) return 'Escolhe o posto.';
    if (!dia(dia_)) return 'Escolhe o dia.';
    if (!diaExiste(dia_) || Number(dia_.slice(0, 4)) < ANO_MIN) return 'Essa data não existe ou é anterior a 2000.';
    var w = diaSemana(dia_);
    if (w === 0 || w === 6) return 'Esse dia é ' + DIAS_SEMANA[w] + ': o plano é de segunda a sexta.';
    if (p && lista(p.feriados).indexOf(dia_) >= 0) return 'Esse dia é feriado ou de fecho da empresa.';
    if (alvo.id === b.alvoId && dia_ === b.dia) return 'O bloco já está nesse posto e nesse dia.';
    if (!destinosDe(p, b).some(function (a) { return a.id === alvo.id && a.tipo === alvo.tipo; })) return 'Esse posto não é do mesmo setor do bloco.';
    return '';
  }
  /** Retomar para Em Produção pede o motivo (o servidor não vê o material; decisão de 17 dez 2026). */
  function retomarPedeMotivo(o) { return !!o && o.retomaPara === 'IN_EXECUTION'; }
  /** Os comandos desta conta ainda não aceites para uma OP (a enviar, por enviar, parados). */
  function pendentesOp(fila, contaId, opId) { return lista(fila).filter(function (q) { return q && q.tipo === 'dfo' && q.contaId === contaId && q.estado !== 'entregue' && q.campos && q.campos.opId === opId; }); }
  /** O motivo: '' (serve) ou o porquê. `obrig`: vazio não serve. */
  function motivoInvalido(t, obrig, acao) {
    var s = String(t || '').replace(/\r\n?/g, '\n').trim();
    if (!s) return obrig ? (acao === 'retomar' ? 'Escreve porque retomas: a OP volta a Em Produção.' : (acao === 'fim' ? 'Escreve porque mudas o fim.' : (acao === 'plano' ? 'Escreve porque mudas o plano.' : 'Escreve o motivo da paragem.'))) : '';
    if (/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/.test(s)) return 'O motivo tem caracteres que não são texto.';
    if (s.length > LIMITES.motivo) return 'O motivo tem no máximo ' + LIMITES.motivo + ' caracteres.';
    return (M && M.avisoPerigoso ? M.avisoPerigoso('O motivo', s) : '') || '';
  }
  function uuid(novoId) { return String(novoId ? novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ''); }
  /** Um comando para a fila. o: { acao: 'bloquear'|'retomar'|'equipa', op (a OP lida, com a assinatura), motivo?, equipa?: {id, nome},
      contaId, contaNome, novoId, agora, adiarMs }; `acao: 'fim'` leva `dataFim` (AAAA-MM-DD). O pedidoId é o mesmo em todas as tentativas. */
  function itemComando(o) {
    var agora = o.agora || new Date(), op = o.op || {}, eq = o.equipa || {};
    var campos = { opId: String(op.id || ''), acao: o.acao, motivo: String(o.motivo || '').replace(/\r\n?/g, '\n').trim(), equipaId: o.acao === 'equipa' ? String(eq.id || '') : '',
      equipaNome: o.acao === 'equipa' ? String(eq.nome || '') : '', assinatura: String(op.assinatura || ''), rotulo: String(op.rotulo || 'OP'), de: String(op.estado || ''), equipaDe: String(op.equipa || ''),
      dataFim: o.acao === 'fim' ? String(o.dataFim || '') : '', fimDe: o.acao === 'fim' ? String(op.dataRealFim || '') : '' };
    if (o.acao === 'plano') {   // fatia 4: a assinatura da OP é a da leitura do plano (a que a pessoa viu na folha)
      var pl = o.plano || {}, bl = o.bloco || {}, al = o.alvo || {};
      campos.assinatura = String(pl.assinatura || ''); campos.planoAssinatura = String(pl.planoAssinatura || '');
      campos.blocoId = String(bl.id || ''); campos.alvoTipo = String(al.tipo || ''); campos.alvoId = String(al.id || ''); campos.alvoNome = String(al.nome || ''); campos.dia = String(o.dia || '');
      campos.blocoDia = String(bl.dia || ''); campos.blocoAlvoNome = String(bl.alvoNome || '');
    }
    var titulo = o.acao === 'bloquear' ? 'Bloquear ' + campos.rotulo : (o.acao === 'retomar' ? 'Retomar ' + campos.rotulo : (o.acao === 'fim' ? 'Fim da ' + campos.rotulo + ' · ' + (diaMes(campos.dataFim) || campos.dataFim)
      : (o.acao === 'plano' ? 'Plano da ' + campos.rotulo + ' · ' + (diaMes(campos.blocoDia) || campos.blocoDia) + ' para ' + (diaMes(campos.dia) || campos.dia) : campos.rotulo + ' · equipa ' + campos.equipaNome)));
    return { id: 'q-' + uuid(o.novoId), tipo: 'dfo', accao: o.acao, estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: 'op:' + campos.opId, titulo: titulo, campos: campos, pedidoId: ('dfo-' + uuid(o.novoId)).slice(0, 64), criadoEm: agora.toISOString(),
      adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false, resposta: null, erro: '', code: '', details: null };
  }
  function corpoComando(q) {
    var c = q.campos || {}, b = { pedidoId: q.pedidoId, opId: c.opId, acao: c.acao, assinatura: c.assinatura };
    if (c.motivo) b.motivo = c.motivo;
    if (c.acao === 'equipa') b.equipaId = c.equipaId;
    if (c.acao === 'fim') b.dataFim = c.dataFim;
    if (c.acao === 'plano') { b.blocoId = c.blocoId; b.alvoTipo = c.alvoTipo; b.alvoId = c.alvoId; b.dia = c.dia; b.planoAssinatura = c.planoAssinatura; }
    return b;
  }
  function tituloItem(q) { return ACOES[q && q.campos && q.campos.acao] || 'OP'; }
  /** O que ficou feito, depois de o servidor aceitar: «26-109 bloqueada», «26-109 retomada», «26-109 com a equipa Corte B». */
  function feitoTxt(q) {
    var c = (q && q.campos) || {};
    return c.acao === 'bloquear' ? c.rotulo + ' bloqueada' : (c.acao === 'retomar' ? c.rotulo + ' retomada' : (c.acao === 'fim' ? c.rotulo + ' com o fim a ' + (diaMes(c.dataFim) || c.dataFim)
      : (c.acao === 'plano' ? c.rotulo + ' com o bloco em ' + (c.alvoNome ? c.alvoNome + ' a ' : '') + (diaMes(c.dia) || c.dia) : c.rotulo + ' com a equipa ' + c.equipaNome)));
  }
  function resumoItem(q) { return q.titulo; }
  /** O que o servidor disse a um comando. → { accao: 'parar'|'repetir'|'login', texto, code, details, porInstalar } */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0, m = (e && e.message) || '', dt = (e && e.details) || {};
    if (e && e.rede) return D.mensagemDiario(e);
    // a Edge sem a rota (recuada) ou sem a SQL: não fica à espera, diz-se (o comando decidia-se sobre a OP de agora)
    if (c === 'OP_POR_INSTALAR' || c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'parar', porInstalar: true, code: 'OP_POR_INSTALAR', texto: POR_INSTALAR };
    if (PARAR.indexOf(c) >= 0) return { accao: 'parar', code: c, details: JSON.parse(JSON.stringify(dt)), texto: m || MENSAGENS[c] || RECUSA[c] || 'Não foi aceite.' };
    var x = D.mensagemDiario(e);
    if (x.accao === 'login' || x.accao === 'repetir') return x;
    if (s >= 500 || s === 429) return { accao: 'repetir', texto: 'O servidor está ocupado. Fica no telemóvel; tento outra vez.', retryAfter: (e && e.retryAfter) || 0 };
    return { accao: 'parar', code: c, details: JSON.parse(JSON.stringify(dt)), texto: m || 'Não foi aceite.' };
  }
  /** Leva um comando ao servidor (o drenar da casca). Repetir é seguro: o mesmo pedidoId.
      → { estado: 'entregue'|'pendente'|'parar'|'login'|'alheio', mensagem, resposta, code, rede, retryAfter, revogado } */
  async function processar(item, deps) {
    if (deps.contaId && item.contaId && item.contaId !== deps.contaId()) return { estado: 'alheio', mensagem: 'Isto é de ' + (item.contaNome || 'outra conta') + '; só essa conta o pode enviar.' };
    if (deps.online && deps.online() === false) return { estado: 'pendente', rede: true, mensagem: D.mensagemDiario({ rede: true, online: false }).texto };
    item.tentou = true; await deps.guardar(item);
    var x = await D.pedir(deps, 'POST', ROTA_OP, corpoComando(item));
    if (x.ok) {
      var dt = x.data || {};
      item.resposta = { repetido: !!dt.repetido, estado: String(dt.estado || ''), equipa: String(dt.equipa || '') };
      item.estado = 'entregue'; item.erro = ''; item.code = ''; item.details = null;
      await deps.guardar(item);
      return { estado: 'entregue', resposta: item.resposta };
    }
    var m = mensagem(x);
    if (m.accao === 'parar') { item.estado = 'parado'; item.erro = m.texto; item.code = m.code || ''; item.details = m.details || null; await deps.guardar(item); return { estado: 'parar', mensagem: m.texto, code: m.code }; }
    if (m.accao === 'login') { await deps.guardar(item); return { estado: 'login', mensagem: m.texto, revogado: !!m.revogado }; }
    item.erro = m.rede ? '' : (m.texto || ''); await deps.guardar(item);
    return { estado: 'pendente', mensagem: m.texto, rede: !!m.rede, retryAfter: m.retryAfter || 0 };
  }
  /** O que já aconteceu ao comando, numa frase (a faixa da ficha). { texto, cls }; o estado diz-se em palavras, nunca só pela cor. */
  function estadoComando(q, o) {
    o = o || {};
    if (q.estado === 'parado') return { cls: 'neg', texto: (q.code === 'OP_POR_INSTALAR' ? 'Por instalar · ' : 'Recusado · ') + q.titulo + ': ' + (q.erro || 'não entrou') };
    if (o.retido) return { cls: 'nav', texto: 'A enviar daqui a nada · ' + q.titulo + ' (podes desfazer no aviso)' };
    if (o.semRede) return { cls: 'ama', texto: 'Por enviar · ' + q.titulo + ' · segue quando houver rede' };
    if (o.semSessao) return { cls: 'ama', texto: 'Por enviar · ' + q.titulo + ' · entra outra vez para seguir' };
    return { cls: 'nav', texto: 'A enviar · ' + q.titulo + (q.erro ? ' · ' + q.erro : '') };
  }

  return {
    ROTA: ROTA, ROTA_OP: ROTA_OP, LIMITES: LIMITES, MENSAGENS: MENSAGENS, POR_INSTALAR: POR_INSTALAR,
    comandos: comandos, podeFim: podeFim, podePlano: podePlano, lerPlano: lerPlano, fundirPlano: fundirPlano, blocoTxt: blocoTxt, destinosDe: destinosDe, achaBloco: achaBloco, planoInvalido: planoInvalido, podeRegistar: podeRegistar, fimInvalido: fimInvalido, fimMinimo: fimMinimo, diaTxt: diaTxt, podeBloquear: podeBloquear, podeRetomar: podeRetomar, retomarPedeMotivo: retomarPedeMotivo, pendentesOp: pendentesOp, motivoInvalido: motivoInvalido,
    itemComando: itemComando, corpoComando: corpoComando, tituloItem: tituloItem, feitoTxt: feitoTxt, resumoItem: resumoItem, mensagem: mensagem, processar: processar, estadoComando: estadoComando,
    LS: LS, LIMITE_COPIA: LIMITE_COPIA, RECUSA: RECUSA, EM_BREVE: EM_BREVE, ESTADO: ESTADO,
    lerDiretor: lerDiretor, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, achar: achar,
    atualizadoAs: atualizadoAs, haQuanto: haQuanto, diaMes: diaMes, titulo: titulo, pct: pct, cor: cor, estadoTxt: estadoTxt, atualidade: atualidade, semDatas: semDatas, semPrazoTxt: semPrazoTxt,
    heroi: heroi, foraDoPrevisto: foraDoPrevisto, agoraNaFabrica: agoraNaFabrica, linhaFabrica: linhaFabrica, ficha: ficha,
  };
}));
