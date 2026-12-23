/* DOE · Telemóvel — o Hoje da fatia 2a (12 nov 2026): lógica pura (sem DOM), UMD como diario.js (self.DoeMovelHoje no
   browser, require em Node), para ser testada sem browser e contra o servidor real.
   Uma só leitura, GET /movel/hoje?obra=<id>|todas (contrato: docs/analises/Movel-Fatia2-Contrato.md, rota 1), e as contas
   do mosaico dos protótipos validados pelo Pedro: DOEX-Telemovel-App-Prototipo.html (o Hoje em Mosaico) e
   DOEX-Telemovel-Hoje-Todas-as-Obras-Prototipo.html (variante D de 11 nov: Geral · Obras, que SAIU a 25 nov 2026); desde
   25 nov 2026, o «Hoje 2026-11» (DOEX-Telemovel-Hoje-D-Prototipo.html: um só ecrã, a pilha de cartões, «As minhas obras»); desde 7 dez 2026 o Hoje da
   direcção B (casca.js: o herói com um número, «Precisa de ti», «Nesta obra»; «As minhas obras» saiu a 23 dez 2026).
   Regras que esta lógica cumpre:
   - um bloco que o servidor manda a null (funcionalidade fora de «Edge ∩ SQL») nunca mostra números: não aparece;
   - «diário por fazer» numa obra = dia útil, a obra sem registos hoje (serie7[6].registos, a regra do contrato) e sem o
     meu (aceite ou por enviar neste telemóvel). É a MESMA função para o herói, o ponto do Diário, a palavra da obra, o
     número do Geral e a folha «Diário por fazer»: um número e o que o toque abre cobrem a mesma população;
   - a palavra de uma obra é só o mais grave: o `problema` do servidor, depois o diário por fazer, depois os bloqueios;
   - um dia que a cópia não traz (lida noutro dia) não se afirma: fica «sem dados», nunca «sem diário»;
   - o que se lê guarda-se na cache da conta (diario.js cacheDaConta, chave `painel`): sai ao Sair e com o token revogado. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'));
  else raiz.DoeMovelHoje = fabrica(raiz.DoeMovelDiario);
}(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  var ROTA = '/movel/hoje?obra=';
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function num(v) { return Number(v) || 0; }
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

  // ── Rede ──
  function lerHoje(deps, obra) { return D.pedir(deps, 'GET', ROTA + encodeURIComponent(obra)); }
  /** O servidor não tem o Hoje da 2a: o SQL por aplicar (503), a Edge antiga (o portão do âmbito recusa a rota que não
      conhece: 403 TOKEN_DE_AMBITO) ou a rota inexistente. A página volta à leitura da fatia 1 (/movel/diario/hoje),
      sem pedir o login. Qualquer 403 conta como «sem acesso a esta parte» (a conta externa, recusada nas rotas da fatia 2
      desde a revisão do servidor de 12 nov 2026; um papel que não lê): os blocos ficam «Em breve» e o diário e a
      ocorrência continuam. Um 403 que valha também para o diário (TOKEN_DE_AMBITO de um token que não é do telemóvel,
      SEM_PERFIL) repete-se na leitura da fatia 1, que diz então o que fazer. Um 404 OBRA_INVALIDA também volta: a
      leitura da fatia 1 não depende da obra. */
  function semHoje(r) {
    if (!r || r.ok || r.rede) return false;
    if (r.status === 403) return true;
    return r.code === 'MOVEL_FATIA2_POR_INSTALAR' || r.code === 'ROUTE_NOT_FOUND' || r.code === 'NOT_FOUND' || r.code === 'OBRA_INVALIDA';
  }
  /** Quem tem uma só obra lê-a pelo id; quem tem várias lê «todas» (as minhas: GP, DO ou encarregado). */
  function chaveDe(obrasPermitidas) { var l = obrasPermitidas || []; return l.length === 1 ? String(l[0].id) : 'todas'; }

  // ── Cópia por conta ──
  /** Guarda a leitura na cache da conta (cache.painel[chave]) e acerta o «hoje» que o diário usa (dia, fecha às,
      contrato e os meus registos de hoje), como diario.js guardarHoje. */
  function guardar(cache, chave, data, agora) {
    var lidoEm = (agora || new Date()).toISOString(), obras = Array.isArray(data.obras) ? data.obras : [];
    if (!cache.painel || typeof cache.painel !== 'object') cache.painel = {};
    cache.painel[String(chave)] = { data: copia(data), lidoEm: lidoEm };
    var ant = cache.hoje && cache.hoje.dia === data.dia ? (cache.hoje.meus || []) : [], ids = obras.map(function (o) { return o.id; });
    var meus = ant.filter(function (m) { return ids.indexOf(m.obraId) < 0; });
    obras.forEach(function (o) { var m = o.diario && o.diario.meu; if (m && m.id) meus.push({ id: m.id, obraId: o.id, versao: m.versao, totalHomens: num(m.totalHomens) }); });
    cache.hoje = { dia: data.dia, fechaEm: data.fechaEm, obraSugerida: (cache.hoje && cache.hoje.obraSugerida) || null, meus: meus,
      contrato: Number.isInteger(data.contrato) ? data.contrato : 0, funcionalidades: Array.isArray(data.funcionalidades) ? data.funcionalidades.slice() : [] };
    cache.lidoEm = lidoEm;
    return cache;
  }
  function copiaDe(cache, chave) { var p = cache && cache.painel && cache.painel[String(chave)]; return p && p.data ? p : null; }
  /** Uma obra na cópia: a da leitura dela ou a de «todas», a mais recente. { o, lidoEm } ou null. */
  function obraNaCopia(cache, id) {
    var cands = [];
    [String(id), 'todas'].forEach(function (k) { var p = copiaDe(cache, k); if (!p) return; var o = (p.data.obras || []).filter(function (x) { return x.id === id; })[0]; if (o) cands.push({ o: o, lidoEm: p.lidoEm, dia: p.data.dia }); });
    cands.sort(function (a, b) { return String(b.lidoEm).localeCompare(String(a.lidoEm)); });
    return cands[0] || null;
  }

  // ── Os 7 dias de uma obra (os do servidor; um dia que a cópia não traz fica por conhecer) ──
  function serie(serie7, hoje, feriados) {
    var por = {}, fer = feriados || {};
    (Array.isArray(serie7) ? serie7 : []).forEach(function (x) { if (x && RE_DIA.test(String(x.dia || ''))) por[x.dia] = x; });
    return D.seteDias(hoje).map(function (d) {
      var x = por[d], reg = x ? num(x.registos) : 0, tem = reg > 0;
      return { dia: d, doe: tem ? num(x.doe) : 0, sub: tem ? num(x.sub) : 0, total: tem ? num(x.total) : 0, tem: tem, registos: reg, meu: null,
        conhecido: !!x, fds: D.fimDeSemana(d), feriado: fer[d] || '', hoje: d === hoje, pend: 0, antes: false };
    });
  }
  /** O último dia antes de hoje com diário na série: { dia, total, doe } ou null. */
  function ultimoDia(s) { for (var k = s.length - 2; k >= 0; k--) if (s[k].tem) return { dia: s[k].dia, total: s[k].total, doe: s[k].doe }; return null; }

  /** O modelo de uma obra. ctx: { hoje, feriados, meu: {doe, sub} | null (o meu de hoje aceite, neste telemóvel),
      pend: homens do meu de hoje que está na fila (0 = nenhum), fechado: o diário da obra está fechado (18 nov 2026: nunca
      «por fazer»; a obra continua no Hoje pelos trabalhos e pelos bloqueios), naoFaz: a pessoa não tem o diário nesta
      obra (23 dez 2026): também nunca «por fazer» }. */
  function modeloObra(o, ctx) {
    var s = serie(o && o.diario && o.diario.serie7, ctx.hoje, ctx.feriados), h = s[6];
    if (!h.tem && ctx.meu) Object.assign(h, { tem: true, doe: num(ctx.meu.doe), sub: num(ctx.meu.sub), total: num(ctx.meu.doe) + num(ctx.meu.sub), registos: 1, conhecido: true, meu: { totalHomens: num(ctx.meu.doe) + num(ctx.meu.sub) } });   // o meu entrou depois da leitura: é dele
    var pend = h.tem ? 0 : num(ctx.pend);
    if (pend) h.pend = pend;
    var util = D.diaUtil(ctx.hoje, ctx.feriados), fech = !!ctx.fechado || !!(o && o.diario && o.diario.aberto === false);   // 18 nov 2026: diario.aberto (GET /movel/hoje); ausente = aberto
    return { id: String(o.id), codigo: String(o.codigo || ''), nome: String(o.nome || ''), serie: s, util: util, tem: h.tem, homensHoje: h.tem ? h.total : null,
      pend: pend, fechado: fech, porFazer: !fech && !ctx.naoFaz && util && !h.tem && !pend, trabalhos: o.trabalhos || null, cliente: o.cliente || null, material: o.material || null, saidas: Array.isArray(o.saidas) ? o.saidas : null,
      problema: o.problema === 'semResposta' || o.problema === 'atrasados' ? o.problema : null };
  }
  /** Uma palavra com cor: só o mais grave. rank 0 pede atenção primeiro (é a ordem da página Obras). */
  function palavra(m) {
    var t = m.trabalhos, c = m.cliente;
    if (m.problema === 'semResposta' && c && num(c.semResposta)) return { t: num(c.semResposta) + ' sem resposta', cls: 'neg-t', rank: 0 };   // («do cliente» diz-o o rótulo para o leitor de ecrã; a 360 px cortava-se)
    if (m.problema === 'atrasados' && t && num(t.atrasados)) return { t: pl(num(t.atrasados), 'atrasado', 'atrasados'), cls: 'neg-t', rank: 0 };
    if (m.porFazer) return { t: 'diário por fazer', cls: 'ama-t', rank: 1 };
    if (m.pend) return { t: 'diário por enviar', cls: 'ama-t', rank: 1 };
    if (c && num(c.ativos)) return { t: pl(num(c.ativos), 'bloqueio do cliente', 'bloqueios do cliente'), cls: 'ama-t', rank: 2 };
    if (!t && !c) return m.tem ? { t: 'diário feito', cls: 'pos-t', rank: 3 } : { t: m.fechado ? 'diário fechado' : 'sem diário hoje', cls: 'neu-t', rank: 3 };   // sem as outras funcionalidades não se diz «em dia»
    return { t: 'em dia', cls: 'pos-t', rank: 3 };
  }
  /** Pelo que pede atenção (estável: dentro do mesmo grau, a ordem do servidor, por código). */
  function ordenar(ms) { return ms.map(function (m, i) { return { m: m, i: i, r: palavra(m).rank }; }).sort(function (a, b) { return a.r - b.r || a.i - b.i; }).map(function (x) { return x.m; }); }
  function porFazer(ms) { return ms.filter(function (m) { return m.porFazer; }); }

  // ── A folha dos números dos trabalhos (sem os ecrãs dos trabalhos; a pilha de cartões do Hoje saiu a 7 dez 2026) ──
  /** As linhas somam os em falta: atrasados + bloqueados + por fazer + por planear = abertos. */
  function linhasTrabalhos(t) {
    if (!t) return null;
    var bl = num(t.bloqueados), sub = [];
    if (num(t.porConfirmar)) sub.push(num(t.porConfirmar) + ' por confirmar');
    if (num(t.bloqueadosCliente)) sub.push(num(t.bloqueadosCliente) + ' pelo cliente');
    return { total: num(t.abertos), feitosSemana: num(t.feitosSemana), linhas: [
      { k: 'atrasados', rot: 'Atrasados', n: num(t.atrasados), cls: num(t.atrasados) ? 'neg-t' : '' },
      { k: 'bloqueados', rot: 'Bloqueados', n: bl, cls: bl ? 'ama-t' : '', sub: sub.join(' · ') },
      { k: 'porFazer', rot: 'Por fazer', n: num(t.porFazer) },
      { k: 'porPlanear', rot: 'Por planear (sem dia)', n: num(t.porPlanear) }] };
  }

  // ── «Precisa de ti» (fatia 2 do Hoje 2026-11; decisões do Pedro de 25 nov 2026; protótipo DOEX-Telemovel-Hoje-Fatia2-Prototipo.html) ──
  // Os tipos, pela ordem em que aparecem dentro da cor (vermelho, âmbar, verde). `ic`: o ícone da linha; `abre`: a lista que o
  // toque abre (trabalhos, cliente, material): sem ela nesta página, a linha não aparece; `null`: a linha não se toca.
  var TIPOS_TI = [
    { tipo: 'cli-sem-resposta', cor: 'neg', abre: 'cliente', ic: 'obra' },
    { tipo: 'trab-atrasados', cor: 'neg', abre: 'trabalhos', ic: 'falta' },
    { tipo: 'mat-atrasados', cor: 'neg', abre: 'material', ic: 'caixa' },
    { tipo: 'mat-recusado', cor: 'neg', abre: 'material', ic: 'caixa' },   // 22 dez 2026: até ao «Visto» (ou 7 dias)
    { tipo: 'mat-decidir', cor: 'ama', abre: 'material', ic: 'caixa' },
    { tipo: 'cli-confirmar', cor: 'ama', abre: 'cliente', ic: 'obra' },
    { tipo: 'cli-enviar', cor: 'ama', abre: 'cliente', ic: 'obra' },
    { tipo: 'trab-bloqueados', cor: 'ama', abre: 'trabalhos', ic: 'falta' },
    { tipo: 'mat-chega', cor: 'pos', abre: 'material', ic: 'camiao' },
    { tipo: 'arm-saiu', cor: 'pos', abre: null, ic: 'camiao' },   // 22 dez 2026: o PT que o armazém deu por saído; só informa (não há ecrã do PT no telemóvel)
  ];
  var RANK_COR = { neg: 0, ama: 1, pos: 2 };
  /** O dia mais antigo dos pontos do cliente que passam no filtro (ou null). */
  function pontoMaisAntigo(c, f) {
    var l = (Array.isArray(c.pontos) ? c.pontos : []).filter(function (p) { return p && RE_DIA.test(String(p.dia || '')) && f(p); }).map(function (p) { return p.dia; }).sort();
    return l[0] || null;
  }
  function primeiroNome(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  /** «6», «1,5»: a quantidade à portuguesa (a mesma regra de material.js textoQtd). */
  function textoQtd(q) { var n = Number(q); if (!isFinite(n)) return ''; return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  /** «Precisa de ti»: UMA LINHA POR OBRA E POR TIPO, feita só com os contadores que o GET /movel/hoje já devolve (sem
      servidor novo). ms: os modelos das obras (modeloObra), pela ordem do servidor. opc: {
        hoje: AAAA-MM-DD;
        encarregado: a conta só de telemóvel (nunca confirma, nunca envia ao cliente: sem linhas de bloqueios do cliente;
          doe_bc_decidir e doe_movel_ctx_de; confirmado pelo Pedro a 2 dez 2026);
        abre: { trabalhos, cliente, material }: a página tem a lista que o toque abre (sem ela, a linha não aparece);
        bc(obraId): o que ESTA conta pode nos bloqueios dessa obra, pelo podePlanear e o podeEnviar que o servidor deu:
          { confirmar, enviar, certo } (certo: lido hoje, depois do último login, com o servidor de agora; sem rede fica a
          última leitura, sem certeza), { lendo: true } (a leitura está a caminho) ou null (não se sabe). Desde 27 nov 2026 só
          o Diretor de Obra da obra e a gestão enviam ao cliente; «sem resposta» é de quem envia (decisão do Pedro, 2 dez
          2026), «por confirmar» de quem planeia. Sem saber, a linha não aparece (falha fechada). Só se chama com algo sem
          resposta, por confirmar ou por enviar;
        fora: [{ tipo, obraId, n }]: o que outro lugar já mostra (não se repete); só tira a linha quando esse lugar cobre o
          total dela (n ausente = cobre). Desde 7 dez 2026 o Hoje passa sempre [] (a faixa de acção saiu);
        pendentes: [{ tipo, accao, registoId, obraId, estado }]: os comandos desta conta ainda por enviar (no Desfazer ou na
          fila) e os já entregues que a leitura do Hoje ainda não reflecte (estado 'entregue'): o pedido já decidido ou
          recebido neste telemóvel sai, e os bloqueios já confirmados descontam-se, até o servidor responder com os números
          novos. Um comando PARADO (recusado, em conflito) não aconteceu: nunca desconta (revisão de 3 dez 2026); um
          bloqueio com dois comandos de confirmar desconta-se uma vez;
        fresco: a cópia do Hoje é de hoje e a página tem rede e sessão (false: as linhas mostram-se, mas «Nada à tua
          espera» nunca se diz; ausente = fresco, para quem chama sem rede, como os testes de lógica);
        qtdUn(chega): o texto da quantidade (o de material.js); sem ele, o número e a unidade }.
      Devolve [{ k, tipo, cor, ic, abre, obraId, codigo, nome, titulo, sub, curto, valor, estado, dia, pedidoId }], ordenada
      (`curto`: o pormenor dentro da obra, há quantos dias ou quantos faltam; `mais`: quantos ficam por dizer no título; `sub` ouve-se no leitor de ecrã):
      vermelho, âmbar, verde; dentro da cor, pela ordem dos tipos (a do Pedro); dentro do tipo, o mais antigo primeiro
      (quando há data: o bloqueio mais antigo, o «preciso até» mais cedo) e depois a ordem do servidor. O diário por fazer
      nunca entra: está no herói. A lista traz ainda (não enumeráveis): `certo` (a página sabe tudo: só então se
      pode dizer «Nada à tua espera»), `lendo` (há permissões a caminho) e `porSaber` (quantas linhas ainda podem entrar). */
  function precisaDeTi(ms, opc) {
    var o = opc || {}, ab = o.abre || {}, hoje = o.hoje, fora = o.fora || [], l = [];
    var pend = (o.pendentes || []).filter(function (q) { return q && q.estado !== 'parado'; });   // o parado não aconteceu (revisão de 3 dez 2026)
    var certo = !!(ab.trabalhos && ab.cliente && ab.material) && o.fresco !== false, lendo = false, porSaber = 0;
    var idade = function (d) { if (!d || !hoje) return ''; var n = Math.max(0, D.difDias(d, hoje)); return n === 0 ? 'de hoje' : 'há ' + pl(n, 'dia', 'dias'); };
    // entrega 2 (9 dez 2026): uma Entrega por enviar (ou entregue há pouco) recebe as linhas dos pedidos dela (`pmIds`): conta como «recebi»
    var pendSobre = function (id, accoes) { return !!id && pend.some(function (q) { return q && ((q.tipo === 'pm' && q.registoId === id && accoes.indexOf(q.accao) >= 0) || (q.tipo === 'ent' && q.accao === 'criar' && accoes.indexOf('recebi') >= 0 && Array.isArray(q.pmIds) && q.pmIds.indexOf(id) >= 0)); }); };
    (ms || []).forEach(function (m, iObra) {
      if (!m) return;
      var t = m.trabalhos, c = m.cliente, mat = m.material, bcPode, bcLido = false;
      var pode = function () { if (!bcLido) { bcLido = true; bcPode = typeof o.bc === 'function' ? o.bc(m.id) : null; } return bcPode; };
      var junta = function (tipo, x, n) {
        if (fora.some(function (f) { return f && f.tipo === tipo && String(f.obraId) === String(m.id) && (f.n == null || n == null || num(f.n) >= n); })) return;
        var d = TIPOS_TI.filter(function (y) { return y.tipo === tipo; })[0];
        l.push(Object.assign({ k: 'ti-' + m.id + '-' + tipo, tipo: tipo, cor: d.cor, ic: d.ic, abre: d.abre, obraId: String(m.id), codigo: String(m.codigo || ''), nome: String(m.nome || ''),
          dia: null, pedidoId: null, _o: iObra, _t: TIPOS_TI.indexOf(d) }, x));
      };
      if (ab.cliente && c && !o.encarregado) {
        var sr = num(c.semResposta), form = num(c.porFormalizar);
        var confIds = {};
        pend.forEach(function (q) { if (q.tipo === 'bc' && q.accao === 'confirmar' && String(q.obraId) === String(m.id) && q.registoId) confIds[q.registoId] = true; });
        var conf = Math.max(0, num(c.porConfirmar) - Object.keys(confIds).length);
        if (sr || conf || form) {
          var p = pode();
          if (!p || p.lendo || !p.certo) { certo = false; if (p && p.lendo) { lendo = true; porSaber += (sr ? 1 : 0) + (conf ? 1 : 0) + (form ? 1 : 0); } }
          var sabe = !!p && !p.lendo;
          if (sr && sabe && p.enviar) {
            var dSr = pontoMaisAntigo(c, function (x) { return x.semResposta === true; }) || (RE_DIA.test(String(c.maisAntigo || '')) ? c.maisAntigo : null);
            var nd = dSr && hoje ? Math.max(0, D.difDias(dSr, hoje)) : null;
            junta('cli-sem-resposta', { titulo: sr === 1 ? 'Bloqueio sem resposta' : sr + ' bloqueios sem resposta', sub: 'cliente' + (dSr ? ' · ' + idade(dSr) : ''), curto: idade(dSr),
              valor: nd != null ? nd + ' d' : String(sr), estado: 'sem resposta', dia: dSr }, sr);
          }
          if (conf && sabe && p.confirmar) {
            var dC = pontoMaisAntigo(c, function (x) { return x.estado === 'POR_CONFIRMAR'; });
            junta('cli-confirmar', { titulo: pl(conf, 'bloqueio por confirmar', 'bloqueios por confirmar'), sub: 'Bloqueios do cliente' + (dC ? ' · ' + idade(dC) : ''), curto: idade(dC), valor: String(conf), estado: 'por confirmar', dia: dC }, conf);
          }
          if (form && sabe && p.enviar) {
            var dF = pontoMaisAntigo(c, function (x) { return x.estado === 'POR_FORMALIZAR'; });
            junta('cli-enviar', { titulo: pl(form, 'bloqueio por enviar ao cliente', 'bloqueios por enviar ao cliente'), sub: 'Bloqueios do cliente' + (dF ? ' · ' + idade(dF) : ''), curto: idade(dF), valor: String(form), estado: 'por enviar', dia: dF }, form);
          }
        }
      }
      if (ab.trabalhos && t) {
        var atr = num(t.atrasados), bl = num(t.bloqueados), blc = num(t.bloqueadosCliente), porAcabar = num(t.abertos) ? 'de ' + num(t.abertos) + ' por acabar' : '';
        if (atr) junta('trab-atrasados', { titulo: pl(atr, 'trabalho atrasado', 'trabalhos atrasados'), sub: 'Trabalhos em falta', curto: porAcabar, valor: String(atr), estado: atr === 1 ? 'atrasado' : 'atrasados' }, atr);
        if (bl) junta('trab-bloqueados', { titulo: pl(bl, 'trabalho bloqueado', 'trabalhos bloqueados'), sub: blc ? (blc === bl ? 'pelo cliente' : blc + ' pelo cliente') : 'Trabalhos em falta', curto: porAcabar, valor: String(bl), estado: bl === 1 ? 'bloqueado' : 'bloqueados' }, bl);
      }
      if (ab.material && mat) {
        var ma = num(mat.atrasados), dc = mat.decidir, ch = mat.chega, rc = mat.recusado;
        if (ma) junta('mat-atrasados', { titulo: pl(ma, 'material atrasado', 'materiais atrasados'), sub: 'Pedidos de material', curto: num(mat.porReceber) ? 'de ' + num(mat.porReceber) + ' por receber' : '', valor: String(ma), estado: ma === 1 ? 'atrasado' : 'atrasados' }, ma);
        if (rc && num(rc.n) > 0 && !pendSobre(rc.pedidoId, ['visto', 'reabrir'])) {
          var nr = num(rc.n);
          junta('mat-recusado', { titulo: nr === 1 ? 'Material recusado' : nr + ' materiais recusados', sub: [rc.texto, rc.motivo].filter(Boolean).join(' · ') + (nr > 1 ? ' · e mais ' + (nr - 1) : '') || 'Pedidos de material', curto: rc.texto || '',
            valor: String(nr), estado: 'recusado', pedidoId: rc.pedidoId || null }, nr);
        }
        if (dc && num(dc.n) > 0 && !pendSobre(dc.pedidoId, ['aceitar', 'recusar'])) {
          var at = RE_DIA.test(String(dc.precisoAte || '')) ? dc.precisoAte : null, quem = primeiroNome(dc.autorNome), passou = !!(at && hoje && at < hoje);
          junta('mat-decidir', { titulo: num(dc.n) === 1 ? 'Material por decidir' : num(dc.n) + ' materiais por decidir',
            sub: [quem ? 'de ' + quem : '', at ? (passou ? 'precisava até ' : 'até ') + (at === hoje ? 'hoje' : D.textoDiaCurto(at)) : ''].filter(Boolean).join(' · ') || 'Pedidos de material',
            curto: at ? (passou ? 'precisava até ' : 'até ') + (at === hoje ? 'hoje' : D.textoDiaCurto(at)) : '',
            valor: String(num(dc.n)), estado: passou ? 'atrasado' : 'por decidir', cor: passou ? 'neg' : 'ama', dia: at, pedidoId: dc.pedidoId || null }, num(dc.n));   // «preciso até» já passado: atrasado, a vermelho (revisão de 2 dez 2026)
        }
        if (ch && num(ch.n) > 0 && !pendSobre(ch.pedidoId, ['recebi', 'problema'])) {
          var q = typeof o.qtdUn === 'function' ? o.qtdUn(ch) : (textoQtd(ch.quantidade) + ' ' + (ch.unidade || 'un')), mais = num(ch.n) - 1;
          junta('mat-chega', { titulo: ch.texto ? 'Chega hoje: ' + ch.texto : (num(ch.n) === 1 ? 'Chega hoje' : num(ch.n) + ' materiais chegam hoje'),
            sub: [ch.texto ? q : '', mais > 0 ? 'e mais ' + pl(mais, 'material', 'materiais') : ''].filter(Boolean).join(' · ') || 'Pedidos de material', curto: ch.texto ? q : '', mais: ch.texto && mais > 0 ? 'e mais ' + pl(mais, 'material', 'materiais') : '', valor: 'Hoje', estado: 'a caminho', pedidoId: ch.pedidoId || null }, num(ch.n));
        }
      }
      // o que o armazém deu por saído (22 dez 2026) e ainda não chegou. O dia é o da descarga escrita no PT; sem ela não se promete nenhum
      if (m.saidas && m.saidas.length) {
        var sd = m.saidas.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { return (a.x.chega === hoje ? 0 : 1) - (b.x.chega === hoje ? 0 : 1) || a.i - b.i; }).map(function (y) { return y.x; });
        var s1 = sd[0], nv = num(s1.volumes), ch1 = RE_DIA.test(String(s1.chega || '')) ? s1.chega : null, vem = !!ch1 && ch1 >= hoje;
        var saiuA = [s1.dia === hoje ? 'hoje' : 'a ' + D.textoDiaMes(s1.dia), s1.saiuAs ? 'às ' + s1.saiuAs : ''].filter(Boolean).join(' ');
        var rot = !vem ? 'Saiu da fábrica: ' : ch1 === hoje ? 'Chega hoje: ' : D.difDias(hoje, ch1) === 1 ? 'Chega amanhã: ' : 'Chega a ' + D.textoDiaMes(ch1) + ': ';
        junta('arm-saiu', { titulo: sd.length > 1 ? sd.length + ' transportes a caminho' : rot + String(s1.numero || 'transporte'),
          sub: sd.length > 1 ? sd.slice(0, 3).map(function (x) { return x.numero + (x.chega === hoje ? ' (chega hoje)' : ''); }).join(' · ')
            : [nv ? pl(nv, 'volume', 'volumes') : '', (vem ? 'saiu da fábrica ' : '') + saiuA, ch1 && !vem ? 'devia ter chegado a ' + D.textoDiaMes(ch1) : ''].filter(Boolean).join(' · '),
          valor: vem ? (ch1 === hoje ? 'Hoje' : D.textoDiaMes(ch1)) : '', estado: 'a caminho' }, sd.length);
      }
    });
    l.sort(function (a, b) {
      return RANK_COR[a.cor] - RANK_COR[b.cor] || a._t - b._t
        || (a.dia && b.dia ? String(a.dia).localeCompare(String(b.dia)) : (a.dia ? -1 : (b.dia ? 1 : 0))) || a._o - b._o;
    });
    var r = l.map(function (x) { delete x._o; delete x._t; return x; });
    Object.defineProperty(r, 'certo', { value: certo }); Object.defineProperty(r, 'lendo', { value: lendo }); Object.defineProperty(r, 'porSaber', { value: porSaber });
    return r;
  }
  /** As linhas de «Precisa de ti» por obra (a folha «Ver tudo»): [{ obraId, codigo, nome, linhas }], pela ordem em que a
      primeira linha de cada obra aparece. */
  function precisaPorObra(ls) {
    var g = [], por = {};
    (ls || []).forEach(function (x) { if (!por[x.obraId]) { por[x.obraId] = { obraId: x.obraId, codigo: x.codigo, nome: x.nome, linhas: [] }; g.push(por[x.obraId]); } por[x.obraId].linhas.push(x); });
    return g;
  }

  /** A frase de uma obra na folha «Diário por fazer»: o último dia com diário (da obra) nos 7 dias. */
  function ultimoTexto(m) {
    var u = ultimoDia(m.serie);
    if (!u) return 'sem diário nos últimos 7 dias';
    return (D.difDias(u.dia, m.serie[6].dia) === 1 ? 'ontem' : 'a ' + D.textoDiaMes(u.dia)) + ' ' + D.txtHomens(u.total);
  }

  return {
    ROTA: ROTA, lerHoje: lerHoje, semHoje: semHoje, chaveDe: chaveDe, guardar: guardar, copiaDe: copiaDe, obraNaCopia: obraNaCopia,
    serie: serie, ultimoDia: ultimoDia, modeloObra: modeloObra, palavra: palavra, ordenar: ordenar, porFazer: porFazer,
    linhasTrabalhos: linhasTrabalhos, ultimoTexto: ultimoTexto,
    precisaDeTi: precisaDeTi, precisaPorObra: precisaPorObra, TIPOS_TI: TIPOS_TI,
  };
}));
