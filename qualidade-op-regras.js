/* GERADO por movel/gerar-qualidade.js a partir de js/src/modules/qualidade-op-regras.js. NÃO editar à mão. */
// ── Qualidade › os registos do fabrico por OP e produto: as regras (28 dez 2026) ──
// ÚNICA fonte: js/src/modules/qualidade-op-regras.js. O telemóvel e a Edge usam cópias geradas (node movel/gerar-qualidade.js); um teste
// falha se divergirem. Protótipo aprovado pelo Pedro a 28 dez 2026 (/mnt/project-files/qualidade/telemovel).
//
// A OP manda: o produto diz que impressos se pedem, o PIE em vigor da obra diz os pontos e a quantidade. O que está registado sai sempre
// da lista de acontecimentos (só de acréscimo): nada se apaga. Uma peça aprova-se para expedição quando tem conforme tudo o que o produto
// dela pede; se um registo dela mudar depois, a aprovação cai e aprova-se de novo.
//
// Um acontecimento: { id, em, op, d, r, m, k, val, nota, foto, col, nul, pecas, viu, rot, mal, fal, rev, pt, quem, nome }
//   d impresso (ou 'op': produto, listas e aprovação) · r o registo: '<op>/<peça ou material>', ou '<dia>#<posto>' numa folha do dia
//   m momento · k a linha dentro do momento ('u' quando só há uma) · val { campo: valor } · pt os pontos do PIE com que o registo começou.
// Sem DOM, sem DB, sem hora do sistema: tudo entra por criar().
var QOP = (function () {
  'use strict';
  // A definição de cada impresso: momentos, e em cada momento os campos. O telemóvel e o computador leem a mesma.
  // tipos: ponto (conforme, corrigir, N/A) · num (un, min, max) · txt · data (validade) · esc (ops) · foto · cod (a peça)
  // op: não obrigatório · her: repete o último · nna: sem N/A · px: ponto do produto, que fica mesmo com os pontos do PIE da obra
  var P=function(t){return{t:t,tp:'ponto'}},PX=function(t){return{t:t,tp:'ponto',px:true}},N=function(t,un,min,max){return{t:t,tp:'num',un:un,min:min,max:max}},X=function(t,o){return Object.assign({t:t,tp:'txt'},o||{})};
  var CQ='Controlo de qualidade',TODOS=['vec','bit','stk','por','jan','out'];
  var MODG=[['Perfis e reforços',['Limpeza dos perfis','Fita espaçadora de 1 mm sobre o aço','Aplicação de reforços'].map(P)],
   ['Cravação',['Limpar e desengordurar perfis','Silicone nas esquadrias','Aplicação de esquadros','Verificação das esquadrias','Massa bi-componente'].map(P)],
   ['Travessa intermédia',['Presença do perfil','Espuma e enchimento da câmara de silicone','Fixação da travessa'].map(P)],
   ['Amarrações e zona opaca',['Posição das peças de amarração','Anilha de borracha','Vedação da chapa galvanizada','Lã de rocha','Bucim'].map(P)]];
  var MODF=[['Acabamento',['Vedante no perímetro do módulo','Vulcanização de cantos','Perfis de ligação verticais e horizontais','Aspeto geral do módulo'].map(P)]];
  // por: um registo por material, por tipo de peça, por peça, por folha do dia ou por OP. prod: os produtos que o pedem. am: por amostra
  var DEFS0=[
  {id:'rec',cod:'FAB-IM-01',nome:'Receção de material',rev:0,por:'mat',prod:TODOS,um:'Um registo por material da OP',mom:[{id:'uni',t:'Receção',quem:CQ,qd:'Antes de cortar',g:[
    ['',[P('Referência e quantidade conforme a encomenda'),P('Dimensões'),P('Aspeto e cor, sem danos'),P('Certificado ou etiqueta do lote'),X('Lote ou guia',{op:true})]]]}]},
  {id:'cor',cod:'FAB-IM-02',nome:'Corte e mecanização',rev:0,por:'tipo',prod:TODOS,um:'Um registo por tipo de peça',mom:[{id:'uni',t:'Corte e mecanização',quem:CQ,qd:'Na primeira peça de cada tipo',g:[
    ['',[N('Desvio do comprimento','mm',-1,1),P('Furos e entalhes na posição do desenho'),P('Sem rebarbas nem riscos'),P('Referência marcada na peça')]]]}]},
  {id:'col',cod:'FAB-IM-07',nome:'Colagem VEC',rev:0,por:'folha',prod:['vec'],um:'Uma folha por dia e posto: o arranque vale para todas as OP coladas nele',
   mom:[
   {id:'arr',t:'Arranque do dia',quem:'Operador',qd:'Uma vez por dia',g:[
    ['Materiais',[X('Lote da base'),{t:'Validade da base',tp:'data'},X('Lote do catalisador'),{t:'Validade do catalisador',tp:'data'},X('Lote do primário')]],
    ['Condições',[N('Temperatura','°C',10,40),N('Humidade','%',30,80),X('Relação de mistura')]],
    ['Ensaios da mistura',[P('Borboleta sem riscas brancas'),N('Tempo de rotura','min',20,60)]]]},
   {id:'mod',t:'Módulos colados',quem:'Operador',qd:'Um registo por módulo',rep:true,um:'módulo',g:[
    ['',[{t:'Módulo',tp:'cod'},X('Lote do vidro',{her:true})]],
    ['Cordão',[N('Largura do cordão','mm',12,''),N('Espessura do cordão','mm',6,'')]],
    ['Verificar',[P('Limpeza e primário'),P('Sem bolhas nem falhas')]]]},
   {id:'bid',t:'Mudança de bidão ou paragem',quem:'Operador',qd:'Sempre que acontecer',rep:true,opc:true,um:'ensaio',g:[
    ['',[{t:'Motivo',tp:'esc',ops:['Mudança de bidão','Paragem']},X('Lote do bidão novo',{op:true})]],
    ['Ensaios da mistura',[P('Borboleta sem riscas brancas'),N('Tempo de rotura','min',20,60)]]]},
   {id:'ade',t:'Aderência e cura',quem:'Controlo de qualidade',qd:'Depois da cura, um ensaio por lote de módulos',rep:true,um:'ensaio',lib:true,g:[
    ['Ensaio de pelagem',[{t:'No perfil',tp:'ponto',nna:true},{t:'No vidro',tp:'ponto',nna:true},{t:'Fotografia dos provetes',tp:'foto'}]]]}]},
  {id:'por',cod:'FAB-IM-06',nome:'Controlo final de portas',rev:0,por:'peca',am:true,prod:['por'],um:'Uma folha por porta',
   mom:[{id:'uni',t:'Controlo final',quem:'Controlo de qualidade',qd:'Antes de expedir',g:[
    ['Perfis',[P('Referência e cor'),P('Limpeza dos perfis, sem riscos nem amolgadelas')]],
    ['Dimensões',[N('Desvio da largura','mm',-2,2),N('Desvio da altura','mm',-2,2),N('Diferença das diagonais','mm',0,3),P('Folgas entre a folha e o aro uniformes')]],
    ['Montagem',['Esquadros e esquadrias','Selagem das uniões','Reforços nos pontos de fixação das ferragens','Furos de drenagem abertos'].map(P)],
    ['Vidro ou painel',['Referência do vidro','Calços na posição do desenho','Vedantes ou bites aplicados e contínuos'].map(P)],
    ['Ferragens',['Dobradiças: tipo, número e aperto','Fechadura e testa alinhadas','Puxadores e barra antipânico, conforme o mapa de ferragens','Mola ou motor montado','Contacto elétrico ou cablagem'].map(P)],
    ['Estanquidade',['Vedantes contínuos, cantos fechados','Soleira e vedante inferior'].map(P)],
    ['Funcionamento',['Abre e fecha sem esforço nem roçar','Tranca e destranca em todos os pontos','Sentido de abertura conforme o desenho'].map(P)],
    ['Acabamento',['Aspeto geral','Etiqueta com a referência'].map(P)]]}]},
  {id:'fim',cod:'FAB-IM-04',nome:'Controlo final do módulo VEC',rev:0,por:'peca',prod:['vec'],um:'Uma folha por módulo',mom:[{id:'uni',t:'Controlo final',quem:CQ,qd:'Antes de expedir',g:MODG.concat([
    ['Vidros',['Referência do vidro','Folgas uniformes','Calços do vidro na posição do desenho'].map(P)],
    ['Vidro colado',['Cordão contínuo, sem bolhas nem falhas','Tempo de cura cumprido antes de mover o módulo','Retenção mecânica do vidro, se prevista'].map(PX)]],MODF)}]},
  {id:'bit',cod:'FAB-IM-03',nome:'Controlo final do módulo com bite',rev:0,por:'peca',prod:['bit'],um:'Uma folha por módulo',mom:[{id:'uni',t:'Controlo final',quem:CQ,qd:'Antes de expedir',g:MODG.concat([
    ['Vidros',['Referência do vidro','Folgas uniformes','Calços do vidro na posição do desenho','Bites e vedantes contínuos'].map(P)]],MODF)}]},
  {id:'stk',cod:'FAB-IM-05',nome:'Controlo final de stick',rev:0,por:'peca',am:true,prod:['stk'],um:'Uma folha por peça',mom:[{id:'uni',t:'Controlo final',quem:CQ,qd:'Antes de expedir',g:[
    ['',['Dimensões','Maquinagem','Vedantes do vidro','Cantoneiras','Nariz e vedante do nariz','Reforço','Peças de ligação','Aspeto geral'].map(P)]]}]},
  {id:'exp',cod:'FAB-IM-08',nome:'Expedição',rev:0,por:'op',prod:TODOS,sai:true,um:'Um registo por saída. Só saem peças aprovadas',mom:[{id:'uni',t:'Saídas',quem:'Armazém',qd:'Antes de carregar',rep:true,um:'saída',g:[
    ['',['Peças protegidas e sem danos','Quantidades conforme a lista de expedição','Etiquetas com o número da peça'].map(P)]]}]}
  ];

  // a ordem é a do fabrico; cada campo tem um identificador fixo: tirar ou trocar campos numa revisão não baralha o que já se escreveu
  DEFS0 = ['rec', 'cor', 'col', 'fim', 'bit', 'stk', 'por', 'exp'].map(function (k) { return copia(DEFS0.filter(function (d) { return d.id === k; })[0]); });   // copia: os grupos comuns a dois impressos não podem partilhar os campos, que levam cada um o seu identificador
  DEFS0.forEach(function (d) { d.mom.forEach(function (m) { var n = 0; m.g.forEach(function (g) { g[1].forEach(function (x) { x.id = m.id + (++n); }); }); }); });

  // O produto de cada OP: [nome, uma, várias], e o que a OP tem por omissão para receber e cortar.
  var PROD = { vec: ['Módulos VEC', 'módulo', 'módulos'], bit: ['Módulos com bite', 'módulo', 'módulos'], stk: ['Fachada stick', 'peça', 'peças'], por: ['Portas', 'porta', 'portas'], jan: ['Janelas', 'janela', 'janelas'], out: ['Outro produto', 'peça', 'peças'] };
  var MAT = { vec: ['Perfis', 'Vidros', 'Silicone'], por: ['Perfis', 'Vidros', 'Ferragens'] }, TIPO = { por: ['Aro', 'Folha'], jan: ['Aro', 'Folha'], out: [] };
  // O impresso do PIE (qualidade-pie-dados.js) que dá os pontos e a quantidade a cada um destes.
  var DO_PIE = { rec: 'RTM01', cor: 'CCM01', bit: 'CMOD06', fim: 'CMOD06' };
  var OPER = 'Operador', ARM = 'Armazém', QUEM = [OPER, CQ, ARM];
  var LIM = { pecas: 600, lista: 60, juntar: 300, ref: 60, texto: 120, nota: 500 };

  function copia(v) { return JSON.parse(JSON.stringify(v)); }
  function lst(v) { return Array.isArray(v) ? v : []; }
  function primeira(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
  function maiuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function pl(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function num(s) { s = String(s).trim(); return /^[-−]?\d+([.,]\d+)?$/.test(s) ? +s.replace(',', '.').replace('−', '-') : null; }
  function virg(n) { return String(n).replace('.', ','); }
  function tem(n) { return n !== '' && n != null; }
  function lim(x) { var a = tem(x.min), b = tem(x.max), u = x.un ? ' ' + x.un : ''; return a && b ? 'De ' + virg(x.min) + ' a ' + virg(x.max) + u : a ? 'Mínimo ' + virg(x.min) + u : b ? 'Máximo ' + virg(x.max) + u : ''; }
  /** Um valor fora do que o impresso aceita. */
  function fora(x, val, hoje) {
    if (val === '' || val == null) return false;
    if (x.tp === 'ponto') return val === 'x';
    if (x.tp === 'data') return val < hoje;
    if (x.tp === 'num') { var n = num(val); return n == null || (tem(x.min) && n < x.min) || (tem(x.max) && n > x.max); }
    return false;
  }
  function itens(m) { var l = []; m.g.forEach(function (g, i) { g[1].forEach(function (x) { l.push({ c: x.id, x: x, g: i }); }); }); return l; }
  /** O estado do que está escrito num momento: x fora do que se aceita, f por preencher, dig que não é número, pt quantos vistos há. */
  function conta(m, val, hoje) {
    var o = { x: [], f: [], dig: [], pt: 0 };
    itens(m).forEach(function (i) {
      var a = val[i.c], vz = a == null || a === '';
      if (i.x.tp === 'ponto') o.pt++;
      if (fora(i.x, a, hoje)) { if (i.x.tp === 'num' && num(a) == null) o.dig.push(i); else o.x.push(i); } else if (vz && !i.x.op) o.f.push(i);
    });
    return o;
  }
  function soNA(m, val) { var l = itens(m).filter(function (i) { return i.x.tp === 'ponto'; }); return l.length > 1 && l.every(function (i) { return val[i.c] === 'na'; }); }
  /** Um valor como se lê. */
  function mostra(x, a) { return a == null || a === '' ? 'vazio' : x.tp === 'ponto' ? { c: 'conforme', x: 'corrigir', na: 'N/A' }[a] : x.tp === 'foto' ? 'junta' : x.tp === 'data' ? a.split('-').reverse().join('/') : a + (x.un ? ' ' + x.un : ''); }
  /** O código de uma peça, como se compara: sem espaços e em maiúsculas. */
  function cod(t) { return String(t || '').replace(/\s+/g, '').toUpperCase(); }
  var RE_PECA = /^[A-Z0-9À-Ü][A-Z0-9À-Ü.\-_·\/()]{0,39}$/;
  /** «C.01-4559 a 4567, 4570» → { pecas, fora }. Os números seguidos expandem-se; o que não se percebe diz-se. */
  function lerPecas(texto) {
    var r = { pecas: [], fora: [] }, pre = '';
    function por(p) { if (r.pecas.indexOf(p) < 0) r.pecas.push(p); }
    String(texto || '').split(/[,;\n]+/).forEach(function (b) {
      b = b.trim(); if (!b) return;
      var s = b.split(/\s+a\s+|\s*–\s*/i).map(cod), a = /^(.*?)(\d+)$/.exec(s[0]), z = s[1] != null ? /^(.*?)(\d+)$/.exec(s[1]) : null;
      if (s.length > 2 || (s.length === 2 && (!a || !z))) return r.fora.push(b);
      if (!z) { if (a && !a[1] && pre) s[0] = pre + s[0]; if (!RE_PECA.test(s[0])) return r.fora.push(b); if (a && a[1]) pre = a[1]; return por(s[0]); }
      if (!a[1] && pre) a[1] = pre;
      if ((z[1] && z[1] !== a[1]) || +z[2] < +a[2] || +z[2] - +a[2] >= LIM.juntar || !RE_PECA.test(a[1] + a[2])) return r.fora.push(b);
      pre = a[1];
      for (var i = +a[2]; i <= +z[2]; i++) { var n = String(i); while (n.length < a[2].length) n = '0' + n; por(a[1] + n); }
    });
    return r;
  }
  /**
   * As peças de uma OP, tiradas dos produtos acabados do PHC (op.elementos) → { pecas, fora }. Com série são únicas; sem ela contam-se, somando
   * as linhas do mesmo tipo: «C.01», «C.01·2», «C.01·3» (a primeira não muda de nome se a quantidade crescer). fora: quantas não couberam ou
   * têm um código que não serve; diz-se sempre, para ninguém dar a OP por toda registada.
   */
  function lerElementos(els) {
    var o = [], n = {}, ja = {}, fora = 0;
    lst(els).forEach(function (e) {
      var t = cod(e && e.tipo), s = cod(e && e.serie), q = Math.max(1, Math.floor(Number(e && e.qtd)) || 1), i;
      if (!t && !s) return;
      if (s) return por(t ? t + '-' + s : s, 1);
      for (i = 1; i <= q; i++) { if (o.length >= LIM.pecas || !RE_PECA.test(t)) { fora += q - i + 1; return; } n[t] = (n[t] || 0) + 1; por(t + (n[t] > 1 ? '·' + n[t] : '')); }
    });
    function por(p) { if (ja['=' + p]) return; if (!RE_PECA.test(p) || o.length >= LIM.pecas) { fora++; return; } ja['=' + p] = true; o.push(p); }
    return { pecas: o, fora: fora };
  }
  function pecasDeElementos(els) { return lerElementos(els).pecas; }

  // ── O PIE da obra: troca os vistos do impresso pelos que o cliente validou; as medições e os pontos do produto ficam ──
  function doPie(pie, id) { return (pie && DO_PIE[id] && lst(pie.impressos).filter(function (i) { return i.k === DO_PIE[id]; })[0]) || null; }
  function comPontos(d, pt) {
    if (!pt || !pt.length) return d;
    d = copia(d);
    var m = d.mom[0], g = [], resto = [];
    pt.forEach(function (p) { var u = g[g.length - 1], nome = p.g || ''; if (!u || u[0] !== nome) { u = [nome, []]; g.push(u); } u[1].push({ id: 'p-' + p.id, t: p.t, tp: 'ponto' }); });
    m.g.forEach(function (x) { var l = x[1].filter(function (c) { return c.tp !== 'ponto' || c.px; }); if (l.length) resto.push([x[0], l]); });
    m.g = g.concat(resto);
    return d;
  }

  /** As revisões de todos os impressos: as de base (Rev. 0) e as guardadas (`extra`: [{ id, rev, … }]). */
  function revisoes(extra) { var l = DEFS0.map(copia); lst(extra).forEach(function (d) { if (d && d.id && d.mom && !l.some(function (x) { return x.id === d.id && x.rev === d.rev; })) l.push(copia(d)); }); return l; }
  /** Os impressos em vigor: a última revisão de cada um, pela ordem do fabrico, com os novos antes da expedição. */
  function emVigor(revs) {
    var ids = []; revs.forEach(function (d) { if (ids.indexOf(d.id) < 0) ids.push(d.id); });
    var l = ids.map(function (id) { return revs.filter(function (d) { return d.id === id; }).sort(function (a, b) { return b.rev - a.rev; })[0]; });
    return l.filter(function (d) { return !d.sai; }).concat(l.filter(function (d) { return d.sai; }));
  }
  /** Por ordem de quando aconteceu. Quem ainda não chegou ao servidor (sem seq) desempata por último. */
  function ordenar(evs) {
    return evs.map(function (e) { return Object.assign({}, e); }).sort(function (a, b) { return String(a.em) < String(b.em) ? -1 : String(a.em) > String(b.em) ? 1 : (a.seq || 1e15) - (b.seq || 1e15); }).map(function (e, i) { e.o = i + 1; return e; });
  }

  /**
   * X: { revs (revisoes()), evs, ops: [{ n, num, obra, prod, pecas, mat, tipo, pie }], hoje 'AAAA-MM-DD', quem, tudo }
   * `quem`: o que a pessoa é (Operador, Controlo de qualidade, Armazém). `tudo`: também regista o que é dos outros (não há ainda gente para cada papel).
   */
  function criar(X) {
    var REVS = X.revs, DEFS = emVigor(REVS), EV = ordenar(lst(X.evs)), OPX = '', IX = {}, JA = {}, quemE = X.quem, HOJE = X.hoje;
    EV.forEach(function (e) { var c = e.d + '|' + e.r; (IX[c] = IX[c] || []).push(e); });

    // ── O que está registado ──
    function evs(d, r, m, k) { return (IX[d + '|' + r] || []).filter(function (e) { return ((e.m !== 'mod' && e.m !== 'dec') || e.op === OPX) && (!m || e.m === m) && (k == null || e.k === k); }); }
    function ult(d, r, m, k) { var l = evs(d, r, m, k); return l[l.length - 1] || null; }
    function chaves(d, r, m) { var o = []; evs(d, r, m).forEach(function (e) { if (o.indexOf(e.k) < 0) o.push(e.k); }); return o.filter(function (k) { return !ult(d, r, m, k).nul; }); }
    function atual(id) { return DEFS.filter(function (d) { return d.id === id; })[0] || null; }
    function rev(id, n) { return REVS.filter(function (d) { return d.id === id && d.rev === n; })[0] || null; }
    /** A definição de um registo já começado é a da revisão, e dos pontos do PIE, com que começou. */
    function def(id, r) {
      var e = r != null && evs(id, r)[0], o = opx(), i = o && doPie(o.pie, id);
      if (e) return comPontos(rev(id, e.rev) || atual(id), e.pt);
      return comPontos(atual(id), i && i.pontos);
    }
    function estado(id, r) {
      var d = def(id, r), mal = [], falta = [];
      d.mom.forEach(function (m) { var ks = chaves(id, r, m.id); ks.forEach(function (k) { if (ult(id, r, m.id, k).mal) mal.push([m, k]); }); if (!ks.length && !m.opc) falta.push(m); });
      return { d: d, mal: mal, falta: falta, comecou: !!evs(id, r).length };
    }
    function meus(m) { return m.quem === quemE; }
    function pode(m) { return meus(m) || !!X.tudo; }

    // ── A OP ──
    function opx() { return X.ops.filter(function (x) { return x.n === OPX; })[0] || null; }
    /** A OP com o que se disse dela: o produto e as listas. */
    function op(n) {
      if (n != null && n !== OPX) return com(n, function (o) { return o; });
      var o = opx(); if (!o) return null;
      var e = evs('op', o.n, 'prod').pop(), prod = o.prod || (e ? e.val.p : '');   // o da OP no computador ganha sempre: é assim que se corrige um engano dito no telemóvel
      function dobra(k, base) { var l = base.slice(); evs('op', o.n, 'lis', k).forEach(function (z) { lst(z.val.mais).forEach(function (p) { if (l.indexOf(p) < 0) l.push(p); }); l = l.filter(function (p) { return lst(z.val.menos).indexOf(p) < 0; }); }); return l; }
      return Object.assign({}, o, { prod: prod || '', posto: !o.prod, pecas: dobra('peca', lst(o.pecas)), mat: dobra('mat', MAT[prod] || ['Perfis', 'Vidros']), tipo: dobra('tipo', TIPO[prod] || ['Montante', 'Travessa']), regra: o.pie ? 'PIE ' + o.pie.revisao : 'Modelo da DOE: a obra ainda não tem PIE em vigor' });
    }
    function com(n, f) { var a = OPX; OPX = n; try { return f(op()); } finally { OPX = a; } }
    function un(o, n) { return PROD[o.prod || 'out'][n === 1 ? 1 : 2]; }
    /** Os impressos que o produto da OP pede. Um PIE em vigor sem a receção ou sem o corte não os pede; o controlo final pede-se sempre. */
    function pedidos(o) { return o.prod ? DEFS.filter(function (d) { return d.prod.indexOf(o.prod) >= 0 && !(o.pie && DO_PIE[d.id] && d.por !== 'peca' && !doPie(o.pie, d.id)); }) : []; }
    function folha(o) { return pedidos(o).filter(function (d) { return d.por === 'folha'; })[0] || null; }
    /** O momento que se repete por peça, numa folha do dia, e o ensaio que o liberta. */
    function momM(d) { return d.mom.filter(function (x) { return x.rep && !x.opc && !x.lib; })[0]; }
    function momL(d) { return d.mom.filter(function (x) { return x.lib; })[0]; }
    function deHoje() { return HOJE + '#1'; }
    /** As folhas do dia desta OP, da mais recente para a mais antiga; a de hoje existe sempre. */
    function folhas(o, d) {
      var M = momM(d), l = [deHoje()];
      EV.forEach(function (e) { if (e.d === d.id && e.m === M.id && e.op === o.n && l.indexOf(e.r) < 0) l.push(e.r); });
      return l.sort().reverse();
    }
    function regs(o, d) { return d.por === 'folha' ? folhas(o, d) : (d.por === 'mat' ? o.mat : d.por === 'tipo' ? o.tipo : d.por === 'peca' ? o.pecas : ['1']).map(function (x) { return o.n + '/' + x; }); }
    function rl(r) { r = String(r); return r.slice(r.indexOf('/') + 1); }
    /** O nome de um registo, para se ler. */
    function rotR(d, r) { if (d.por === 'folha') { var p = r.split('#'), x = p[0].split('-'); return 'Posto ' + p[1] + ' · ' + (+x[2]) + ' ' + ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+x[1] - 1]; } return d.por === 'op' ? d.nome : rl(r); }
    /** De quantas em quantas peças: a do PIE da obra no controlo final dos módulos, senão a do impresso. */
    function passo(o, d) { var i = doPie(o.pie, d.id); return i ? Math.max(1, Math.round(100 / Math.min(100, Number(i.pc) || 100))) : d.am ? 10 : 1; }
    /** As peças da amostra: a 1.ª, uma em cada N e a última. */
    function amostra(o, d) { var n = passo(o, d); return o.pecas.filter(function (p, i, l) { return i % n === 0 || i === l.length - 1; }); }
    function porAmostra(o, d) { return d.por === 'peca' && passo(o, d) > 1; }
    /** Pede-se este registo? A peça é da amostra, e não está já aprovada sem ele: o que se passa a pedir depois é para as que estão por aprovar. */
    function daAmostra(o, d, r) { return d.por !== 'peca' || (amostra(o, d).indexOf(rl(r)) >= 0 && !(assentes(o)[rl(r)] && !evs(d.id, r).length)); }

    // ── A colagem ──
    /** A situação de cada módulo colado numa folha. O ensaio e a libertação valem para o último registo dele. */
    function situacao(d, r) {
      var L = momL(d), M = momM(d), o = { L: L, M: M, mau: [], semEns: [], cond: [], pronto: [], sarr: {}, colo: {}, pid: {} };
      if (!L || !M) return o;
      var prep = d.mom.filter(function (x) { return x !== L && x !== M; }), dec = evs(d.id, r, 'dec'),
        ens = chaves(d.id, r, L.id).filter(function (k) { return !ult(d.id, r, L.id, k).mal; }).map(function (k) { return evs(d.id, r, L.id, k)[0].o; });
      chaves(d.id, r, M.id).forEach(function (k) {
        var ev = evs(d.id, r, M.id, k), u = ev[ev.length - 1], col = ev.filter(function (e) { return e.col; }).pop() || ev[0],
          // como estava a preparação à hora em que se colou: não se emenda depois, só colando de novo
          mp = prep.some(function (p) { var ks = chaves(d.id, r, p.id).filter(function (q) { return evs(d.id, r, p.id, q)[0].o <= col.o; }); return (!ks.length && !p.opc) || ks.some(function (q) { return evs(d.id, r, p.id, q).filter(function (e) { return e.o <= col.o; }).pop().mal; }); }),
          // a preparação em uso quando se colou, como está hoje: se se descobre má depois, volta a decidir-se
          us = prep.reduce(function (l, p) { return l.concat(chaves(d.id, r, p.id).filter(function (q) { return evs(d.id, r, p.id, q)[0].o <= col.o; }).map(function (q) { return ult(d.id, r, p.id, q); })); }, []),
          pm = us.filter(function (e) { return e.mal; }), des = pm.reduce(function (m, e) { return Math.max(m, e.o); }, col.o),
          ok = dec.some(function (e) { return lst(e.pecas).indexOf(k) >= 0 && e.o >= des; });
        o.colo[k] = col.o; o.pid[k] = us.map(function (e) { return e.id; }); o.sarr[k] = !prep.every(function (p) { return p.opc || us.some(function (e) { return e.m === p.id; }); });
        if (u.mal) o.mau.push(k); else if ((mp || pm.length) && !ok) o.cond.push(k); else if (!ens.some(function (t) { return t >= col.o; })) o.semEns.push(k); else o.pronto.push(k);
      });
      return o;
    }
    /** A última colagem de cada peça da OP, em todas as folhas: { <peça>: { r, k, st, colo, sarr, ids, re, ensMal } }. */
    function colagens(o) {
      var d = folha(o), out = {}; if (!d) return out;
      folhas(o, d).forEach(function (r) {
        var s = situacao(d, r), eMal = chaves(d.id, r, s.L.id).some(function (k) { return ult(d.id, r, s.L.id, k).mal; });
        chaves(d.id, r, s.M.id).forEach(function (k) {
          var u = ult(d.id, r, s.M.id, k), a = out[u.rot], re = !!a || evs(d.id, r, s.M.id, k).some(function (e) { return e.col; });
          if (a && a.colo > s.colo[k]) { a.re = true; return; }
          out[u.rot] = { r: r, k: k, colo: s.colo[k], re: re, sarr: s.sarr[k], ensMal: eMal, ids: [u.id].concat(s.pid[k]), st: ['mau', 'cond', 'semEns', 'pronto'].filter(function (z) { return s[z].indexOf(k) >= 0; })[0] };
        });
      });
      return out;
    }
    /** O controlo final de um módulo que foi colado de novo depois dele: tem de se repetir. */
    function velho(o, d, r, C) { if (d.por !== 'peca') return false; var u = ult(d.id, r, d.mom[0].id), c = (C || colagens(o))[rl(r)]; return !!(u && c && c.re && c.colo > u.o); }

    // ── As saídas ──
    function defSai(o) { return pedidos(o).filter(function (x) { return x.sai; })[0] || null; }
    function saidas(o) { var d = defSai(o), r = o.n + '/1'; return d ? chaves(d.id, r, d.mom[0].id).reduce(function (a, k) { return a.concat(lst(ult(d.id, r, d.mom[0].id, k).pecas)); }, []) : []; }
    function podeSair(o) { var s = saidas(o); return aprov(o).ok.filter(function (p) { return s.indexOf(p) < 0; }); }

    // ── Como vai ──
    /** Como vai um impresso nesta OP: { feito, pede, mal, meio, t }. */
    function vai(o, d) {
      var n = o.pecas.length;
      if (d.por === 'folha') {
        var C = colagens(o), M = momM(d), f = o.pecas.filter(function (p) { return C[p] && C[p].st === 'pronto' && !C[p].ensMal; }).length, usadas = [deHoje()], mal = 0, com1 = Object.keys(C).length > 0;
        Object.keys(C).forEach(function (p) { if (C[p].st === 'mau') mal++; if (usadas.indexOf(C[p].r) < 0) usadas.push(C[p].r); });
        usadas.forEach(function (r) { mal += estado(d.id, r).mal.filter(function (z) { return z[0].id !== M.id; }).length; com1 = com1 || !!evs(d.id, r).length; });
        return { feito: f, pede: n, mal: mal, meio: com1, t: f + ' de ' + n + ' ' + un(o, n) + ' com cola e ensaio conformes' };
      }
      if (d.sai) { var sd = saidas(o).length; return { feito: sd, pede: n, mal: estado(d.id, o.n + '/1').mal.length, meio: sd, t: sd + ' de ' + pl(n, un(o, 1), un(o, 2)) + ' com saída' }; }
      var tl = regs(o, d), CC = d.por === 'peca' ? colagens(o) : {}, l = tl.map(function (r) { return estado(d.id, r); }),
        l2 = tl.filter(function (r) { return daAmostra(o, d, r); }).map(function (r) { return velho(o, d, r, CC) ? { mal: [], falta: [1], comecou: true } : estado(d.id, r); }),
        p = l2.length, fe = l2.filter(function (x) { return x.comecou && !x.mal.length && !x.falta.length; }).length,
        u = d.por === 'mat' ? ['material', 'materiais'] : d.por === 'tipo' ? ['tipo de peça', 'tipos de peça'] : d.por === 'peca' ? [un(o, 1), un(o, 2)] : ['registo', 'registos'];
      return { feito: fe, pede: p, mal: l.filter(function (x) { return x.mal.length; }).length, meio: fe, t: fe + ' de ' + pl(p, u[0], u[1]) + (porAmostra(o, d) ? ' (amostra)' : '') };
    }
    /** O que falta a quem usa este telemóvel, neste impresso. '' se nada. */
    function meuFalta(o, d) {
      var x = vai(o, d), M, L, C, z = null, n;
      if (d.sai && d.mom.some(meus) && !x.mal) return podeSair(o).length ? 'registar a saída' : '';
      if (d.por !== 'folha') return !d.mom.some(meus) ? '' : x.mal ? 'corrigir ' + primeira(d.nome) : x.feito < x.pede ? primeira(d.nome) : '';
      M = momM(d); L = momL(d); C = colagens(o);
      folhas(o, d).forEach(function (r) { estado(d.id, r).mal.forEach(function (y) { if (!z && meus(y[0]) && (y[0].id !== M.id || Object.keys(C).some(function (p) { return C[p].r === r && C[p].k === y[1]; }))) z = y[0]; }); });
      if (z) return 'corrigir ' + primeira(z.t);
      function algum(st) { return Object.keys(C).some(function (p) { return C[p].st === st; }); }
      if (meus(L)) return algum('cond') ? 'decidir módulos colados' : algum('semEns') ? 'ensaio de aderência' : '';
      if (!meus(M)) return '';
      n = o.pecas.filter(function (p) { return !C[p]; }).length;
      var f = estado(d.id, deHoje()).falta.filter(meus)[0];
      return n && f && f !== M ? primeira(f.t) : n ? 'colar ' + pl(n, un(o, 1), un(o, 2)) : '';
    }
    function meusDaOp(o) {
      var cq = quemE === CQ;
      if (!o.prod) return cq ? ['dizer o que se fabrica'] : [];
      if (!o.pecas.length) return cq ? ['dizer que peças são'] : [];
      var l = pedidos(o).map(function (d) { return meuFalta(o, d); }).filter(Boolean), a = cq ? aprov(o) : null;
      if (a && a.tirado.length) l.unshift('aprovado e alterado depois: não expedir');
      if (a && a.pronto.length) l.push('aprovar ' + pl(a.pronto.length, un(o, 1), un(o, 2)));
      return l;
    }
    /**
     * Aprovar para expedição: a peça está pronta quando tem conforme tudo o que o produto dela pede. `viu`: os registos em que se baseia.
     * Uma aprovação só cai se mudar um registo em que se baseou, se o produto da OP for outro, se o módulo for colado de novo ou se aparecer um por corrigir. O que se passe
     * a pedir depois (outra amostra, um impresso novo, um PIE novo) vale para as que estão por aprovar: não põe em causa o que já saiu.
     */
    function valem(viu) { return String(viu).split(',').filter(Boolean).every(function (s) { return EV.some(function (e) { return e.d !== 'op' && String(e.id).slice(-8) === s && (ult(e.d, e.r, e.m, e.k) || {}).id === e.id; }); }); }
    /** As peças cuja última aprovação ainda assenta nos mesmos registos e no mesmo produto (o que se fabrica pode corrigir-se na OP). */
    function assentes(o) {
      if (JA[o.n]) return JA[o.n];
      var C = colagens(o), l = {}, R = JA[o.n] = {};
      evs('op', o.n, 'apr').forEach(function (e) { lst(e.pecas).forEach(function (p) { l['=' + p] = e; }); });
      o.pecas.forEach(function (p) {
        var a = l['=' + p], c = C[p], v = a && a.prod === o.prod && a.viu ? a.viu[p] : null;
        if (typeof v === 'string' && valem(v) && (!c || v.split(',').indexOf(String(c.ids[0]).slice(-8)) >= 0)) R[p] = true;
      });
      return R;
    }
    function aprov(o) {
      var R = { ok: [], pronto: [], tirado: [], falta: {}, viu: {} }, ds = pedidos(o), fo = folha(o), C = colagens(o), ap = evs('op', o.n, 'apr'), pc = ds.filter(function (d) { return d.por === 'peca'; }), V = pc.map(function (d) { return vai(o, d); }), L = fo && momL(fo), As = assentes(o);
      o.pecas.forEach(function (p) {
        var f = [], g = false, st = [], c = C[p];
        if (fo) {
          if (!c) f.push('Por colar'); else if (c.st === 'mau') f.push('Colagem por corrigir'); else if (c.st === 'cond') f.push(c.sarr ? 'Colado sem o arranque registado' : 'Colado com a preparação por corrigir'); else if (c.st === 'semEns') f.push('Sem ensaio de aderência');
          if (c && c.ensMal) f.push('«' + L.t + '» por corrigir');
          g = !!c && (c.st === 'mau' || c.st === 'cond' || c.ensMal);
          if (c) st = st.concat(c.ids);
        }
        pc.forEach(function (d, i) {
          var r = o.n + '/' + p, u = ult(d.id, r, d.mom[0].id), na = daAmostra(o, d, r), x = V[i], am = porAmostra(o, d);
          if (u) st.push(u.id);
          g = g || !!(u && (u.mal || velho(o, d, r, C))) || !!(am && x.mal);
          if (u && u.mal) f.push(d.nome + ' por corrigir'); else if (u && velho(o, d, r, C)) f.push('Colado de novo: repetir o controlo final'); else if (am && x.mal) f.push('Há peças do lote por corrigir'); else if (na && !u) f.push('Falta: ' + primeira(d.nome)); else if (x.feito < x.pede && am) f.push('Falta acabar a amostra');
        });
        if (!pc.length) f.push('Sem controlo final definido');
        var a = ap.filter(function (e) { return lst(e.pecas).indexOf(p) >= 0; }).pop();
        st = st.map(function (i) { return String(i).slice(-8); }).join(); R.viu[p] = st;
        if (a && !g && As[p]) return R.ok.push(p);
        if (a) R.tirado.push(p);
        if (!f.length) R.pronto.push(p); else (R.falta[f[0]] = R.falta[f[0]] || []).push(p);
      });
      return R;
    }
    /** O que quem aprova deve saber e não impede: a receção e o corte por acabar, e as colagens aceites com motivo. */
    function avisosAprov(o, pecas) {
      var l = pedidos(o).filter(function (d) { return d.por === 'mat' || d.por === 'tipo'; }).map(function (d) { var x = vai(o, d); return x.mal ? d.nome + ' por corrigir' : x.feito < x.pede ? d.nome + ' por acabar' : ''; }).filter(Boolean), fo = folha(o), C = colagens(o);
      if (fo) folhas(o, fo).forEach(function (r) { evs(fo.id, r, 'dec').forEach(function (e) { var q = pecas.filter(function (p) { return C[p] && C[p].r === r && lst(e.pecas).indexOf(C[p].k) >= 0; }); if (q.length) l.push('Colagem aceite com motivo: ' + q.join(', ') + ', «' + e.nota + '»'); }); });
      return l;
    }
    /** Como se vê uma peça: [estado, cor, porquê]. */
    function sit(o, a, p) {
      if (a.ok.indexOf(p) >= 0) return ['Aprovado', 'pos', ''];
      if (a.tirado.indexOf(p) >= 0) return [saidas(o).indexOf(p) >= 0 ? 'Já saiu' : 'Não expedir', 'neg', 'Mudou depois de aprovado'];
      return a.pronto.indexOf(p) >= 0 ? ['Por aprovar', 'ama', ''] : ['A fazer', '', Object.keys(a.falta).filter(function (k) { return a.falta[k].indexOf(p) >= 0; })[0] || ''];
    }
    /** O que devia estar feito antes deste momento e não está. */
    function antes(d, r, m) { var a = d.mom[0], u; if (d.mom.length < 2 || m.id === a.id) return ''; u = ult(d.id, r, a.id, 'u'); return !u ? 'Falta o registo «' + a.t + '».' : u.mal ? '«' + a.t + '» tem pontos por corrigir.' : ''; }
    /** Num módulo colado, o controlo final vem depois da colagem. */
    function antesPeca(o, d, r) { if (d.por !== 'peca' || !folha(o)) return ''; var c = colagens(o)[rl(r)]; return c && c.st === 'pronto' && !c.ensMal ? '' : 'Este módulo ainda não tem a colagem conforme.'; }

    // ── Escrever ──
    /**
     * Um registo que se quer gravar → { ev } pronto a juntar, ou { erro }. É a MESMA conta no telemóvel e no servidor, e é a do servidor que vale.
     * q: { id, em, op, d, r, m, k, val, nota, foto (tem fotografia do que está mal), campos (os campos de fotografia que a trazem), col, nul, pecas, viu, rev, pie, tarde (uma saída que chegou muito depois) }
     */
    function montar(q) {
      if (!X.ops.some(function (o) { return o.n === q.op; })) return { erro: 'Esta OP já não está em fabrico.' };
      return com(q.op, function (o) { return q.d === 'op' ? montarOp(o, q) : montarReg(o, q); });
    }
    function feito(q, mais) { return { ev: Object.assign({ id: q.id, em: q.em, op: q.op, d: q.d, r: q.r, m: q.m, k: q.k, val: {}, nota: '', quem: quemE }, mais) }; }
    function montarOp(o, q) {
      if (quemE !== CQ) return { erro: 'Só o controlo de qualidade o pode fazer.' };
      if (q.r !== o.n) return { erro: 'O registo não é desta OP.' };
      var v = q.val || {};
      if (q.m === 'prod' && q.k === 'u') {
        if (typeof v.p !== 'string' || !Object.prototype.hasOwnProperty.call(PROD, v.p)) return { erro: 'Escolhe o que se fabrica.' };
        if (!o.posto) return { erro: 'O produto desta OP vem da OP no computador.' };
        if (EV.some(function (e) { return e.op === o.n && e.d !== 'op'; })) return { erro: 'Já há registos desta OP: o produto já não se muda.' };
        return feito(q, { val: { p: v.p } });
      }
      if (q.m === 'lis' && ['peca', 'mat', 'tipo'].indexOf(q.k) >= 0) {
        var mais = lst(v.mais).map(function (t) { return q.k === 'peca' ? cod(t) : String(t).replace(/\s+/g, ' ').trim(); }), menos = lst(v.menos).map(String), jl = o[q.k === 'peca' ? 'pecas' : q.k];
        mais = mais.filter(function (t, i) { return t && jl.indexOf(t) < 0 && mais.indexOf(t) === i; });
        if (mais.some(function (t) { return t.length > LIM.ref || (q.k === 'peca' && !RE_PECA.test(t)); })) return { erro: 'Há um nome que não serve.' };
        menos = menos.filter(function (t) { return jl.indexOf(t) >= 0; });
        if (menos.some(function (t) { return temRegisto(o, q.k, t); })) return { erro: 'Já tem registos: não se tira da lista.' };
        if (!mais.length && !menos.length) return { erro: 'Já lá está.' };
        if (mais.length > LIM.juntar || jl.length + mais.length > (q.k === 'peca' ? LIM.pecas : LIM.lista)) return { erro: 'São demasiadas de uma vez.' };
        return feito(q, { val: { mais: mais, menos: menos } });
      }
      if (q.m === 'apr' && q.k === 'u') {
        var a = aprov(o), l = lst(q.pecas), viu = {};
        if (!l.length) return { erro: 'Escolhe o que se aprova.' };
        if (l.some(function (p) { return a.pronto.indexOf(p) < 0 || !q.viu || q.viu[p] !== a.viu[p]; })) return { erro: 'Os registos mudaram entretanto. Vê outra vez antes de aprovar.', mudou: true };
        l.forEach(function (p) { viu[p] = a.viu[p]; });
        return feito(q, { pecas: l.slice(), viu: viu, prod: o.prod });
      }
      return { erro: 'Este registo não existe.' };
    }
    function temRegisto(o, k, t) {
      return EV.some(function (e) { return e.op === o.n && ((e.d !== 'op' && e.r === o.n + '/' + t && atual(e.d) && atual(e.d).por === k) || (k === 'peca' && (e.rot === t || (e.d !== 'op' || e.m === 'apr') && e.m !== 'dec' && lst(e.pecas).indexOf(t) >= 0))); });
    }
    function montarReg(o, q) {
      var comecou = evs(q.d, q.r)[0], a = atual(q.d), d, m, an, i = doPie(o.pie, q.d), pt = null;
      if (!a) return { erro: 'Este impresso não existe.' };
      if (!comecou) {
        if (!pedidos(o).some(function (x) { return x.id === q.d; })) return { erro: 'O produto desta OP não pede este impresso.' };
        if (q.rev != null && q.rev !== a.rev && !rev(q.d, q.rev)) return { erro: 'Esta revisão do impresso não existe.' };
        if (i && q.pie !== o.pie.id) return { erro: 'O PIE desta obra mudou entretanto. Abre o registo outra vez.', mudou: true };
        pt = i ? i.pontos : null;
        d = comPontos(q.rev != null ? rev(q.d, q.rev) : a, pt);
      } else d = def(q.d, q.r);
      if (d.por === 'folha') { if (!/^\d{4}-\d\d-\d\d#[1-9]$/.test(q.r) || q.r.slice(0, 10) > HOJE) return { erro: 'Esta folha do dia não existe.' }; } else if (!comecou && regs(o, d).indexOf(q.r) < 0) return { erro: rl(q.r) + ' não está nesta OP.' };
      var base = { rev: d.rev }; if (pt) base.pt = pt;
      if (q.m === 'dec') return montarDec(d, q, base);
      m = d.mom.filter(function (x) { return x.id === q.m; })[0];
      if (!m) return { erro: 'Este registo não existe.' };
      if (!pode(m)) return { erro: 'Regista: ' + m.quem + '.' };
      if (m.rep ? !/^k[A-Za-z0-9-]{1,40}$/.test(q.k) : q.k !== 'u') return { erro: 'Este registo não existe.' };
      an = ult(q.d, q.r, q.m, q.k);
      var l = itens(m), kc = l.filter(function (x) { return x.x.tp === 'cod'; })[0];
      if (q.nul) { if (!an || an.nul || !(d.sai || kc)) return { erro: 'Já não se pode anular.' }; return feito(q, Object.assign(base, { nul: true, rot: an.rot, val: an.val })); }
      if (an && an.nul) return { erro: 'Este registo foi anulado.' };
      var val = {}, mau = '', semF = false;
      l.forEach(function (x) {
        var v = (q.val || {})[x.c]; if (v == null || v === '') return; v = String(v).trim(); if (!v) return;
        if (x.x.tp === 'ponto' && ['c', 'x'].concat(x.x.nna ? [] : ['na']).indexOf(v) < 0) mau = x.x.t;
        if (x.x.tp === 'esc' && x.x.ops.indexOf(v) < 0) mau = x.x.t;
        if (x.x.tp === 'data' && !/^\d{4}-\d\d-\d\d$/.test(v)) mau = x.x.t;
        if (x.x.tp === 'foto' && v !== 'sim') mau = x.x.t;
        if (x.x.tp === 'foto' && lst(q.campos).indexOf(x.c) < 0 && !(an && an.val[x.c])) semF = true;
        if (x.x.tp === 'cod') { v = cod(v); if (!RE_PECA.test(v)) mau = x.x.t; }
        if (v.length > LIM.texto) mau = x.x.t;
        val[x.c] = v;
      });
      if (mau) return { erro: '«' + mau + '» não tem um valor que sirva.' };
      if (semF) return { erro: 'Junta uma fotografia.' };
      var c = conta(m, val, String(q.em).slice(0, 10)), nota = String(q.nota || '').trim(), mal = c.x.length;
      if (c.dig.length) return { erro: 'Escreve um número em «' + c.dig[0].x.t + '».' };
      if (soNA(m, val)) return { erro: 'Nenhum ponto foi verificado.' };
      if (nota.length > LIM.nota) return { erro: 'Nota: no máximo ' + LIM.nota + ' caracteres.' };
      if (mal && !nota) return { erro: 'Escreve o que está mal ou o que se fez.' };
      if (mal && !q.foto && c.x.some(function (x) { return x.x.tp === 'ponto'; }) && !(an && an.mal && an.foto)) return { erro: 'Junta uma fotografia.' };
      if (!mal && c.f.length) return { erro: 'Falta: ' + primeira(c.f[0].x.t) + '.' };
      if (kc && !val[kc.c]) return { erro: 'Falta a peça.' };
      var rot = kc ? val[kc.c] : '', es = l.filter(function (x) { return x.x.tp === 'esc'; })[0];
      if (kc && an && an.rot !== rot) return { erro: 'A peça de um registo não se troca: anula-o e faz outro.' };
      if (kc && !an && chaves(q.d, q.r, q.m).some(function (k) { return ult(q.d, q.r, q.m, k).rot === rot; })) return { erro: rot + ' já está registado. Abre-o na lista.' };
      if (!rot) rot = an ? an.rot : es ? val[es.c] : m.rep ? maiuscula(m.um || 'registo') + ' ' + (chaves(q.d, q.r, q.m).length + 1) : m.t;
      var ev = Object.assign(base, { val: val, nota: nota, rot: rot, mal: mal, fal: mal ? c.f.length : 0 });
      if (q.foto || (mal && an && an.mal && an.foto)) ev.foto = true;
      if (q.col && an && kc && momL(d)) ev.col = true;
      if (d.sai) {
        if (an) ev.pecas = an.pecas;
        else {
          var sd = saidas(o),
            // Vale a aprovação da hora em que saiu. Uma saída que só chega depois (`tarde`, dito pelo servidor: sem rede) já aconteceu: aceita-se a
            // peça que tenha tido aprovação antes, mesmo caída, e ela passa a «Já saiu», para se avisar quem recebe (28 dez 2026).
            antes1 = criar(Object.assign({}, X, { evs: EV.filter(function (e) { return String(e.em) <= String(q.em); }) })), jaAp = antes1.com(o.n, function (z) { return antes1.aprov(z).ok; });
          if (q.tarde) evs('op', o.n, 'apr').forEach(function (e) { if (String(e.em) <= String(q.em)) jaAp = jaAp.concat(lst(e.pecas)); });
          ev.pecas = lst(q.pecas).filter(function (p, n, t) { return t.indexOf(p) === n; });
          if (!ev.pecas.length) return { erro: 'Escolhe as peças que saem.' };
          if (ev.pecas.some(function (p) { return jaAp.indexOf(p) < 0; })) return { erro: 'Há peças que não estão aprovadas para expedição.' };
          if (ev.pecas.some(function (p) { return sd.indexOf(p) >= 0; })) return { erro: 'Há peças que já têm saída.' };
        }
      }
      return feito(q, ev);
    }
    function montarDec(d, q, base) {
      var L = momL(d), M = momM(d), s, l = lst(q.pecas), nota = String(q.nota || '').trim();
      if (!L || q.k !== 'u') return { erro: 'Este registo não existe.' };
      if (!pode(L)) return { erro: 'Regista: ' + L.quem + '.' };
      s = situacao(d, q.r);
      if (!nota || nota.length > LIM.nota) return { erro: 'Escreve porque se pode aceitar.' };
      if (!l.length || l.some(function (k) { return s.cond.indexOf(k) < 0; })) return { erro: 'A colagem mudou entretanto. Vê outra vez.', mudou: true };
      return feito(q, Object.assign(base, { nota: nota, pecas: l.slice(), rots: l.map(function (k) { return ult(d.id, q.r, M.id, k).rot; }) }));
    }

    // ── Ler ──
    /** Um acontecimento como se lê: { mt, res, mud, vals: [[campo, valor]] }. */
    function dito(e) {
      return com(e.op, function () {
        if (e.d === 'op') return e.m === 'prod' ? { nome: '', mt: 'Produto da OP', res: PROD[e.val.p][0], mud: '', vals: [] } : e.m === 'apr' ? { nome: '', mt: 'Aprovado para expedição', res: lst(e.pecas).join(', '), mud: '', vals: [] }
          : { nome: '', mt: { peca: 'Peças da OP', mat: 'Materiais da OP', tipo: 'Tipos de peça da OP' }[e.k], res: [lst(e.val.mais).length ? 'Juntou ' + e.val.mais.join(', ') : '', lst(e.val.menos).length ? 'Tirou ' + e.val.menos.join(', ') : ''].filter(Boolean).join('. '), mud: '', vals: [] };
        var d = def(e.d, e.r), m = d.mom.filter(function (x) { return x.id === e.m; })[0], sd = lst(e.pecas).join(', ');
        if (e.m === 'dec') return { nome: d.nome, mt: 'Módulos aceites', res: lst(e.rots).join(', '), mud: '', vals: [] };
        if (!m) return { nome: d.nome, mt: '', res: '', mud: '', vals: [] };
        if (e.nul) return { nome: d.nome, mt: m.t, res: d.sai ? 'Saída anulada' : 'Anulado: código errado', mud: '', vals: [] };
        var l = itens(m), an = evs(e.d, e.r, e.m, e.k).filter(function (x) { return x.o < e.o; }).pop(), nomes = e.mal ? conta(m, e.val, String(e.em).slice(0, 10)).x.map(function (i) { return i.x.t; }) : [];
        return { nome: d.nome, mt: m.t, vals: l.filter(function (i) { return e.val[i.c]; }).map(function (i) { return [i.x.t, mostra(i.x, e.val[i.c]), i.g, e.val[i.c]]; }),
          mud: an ? l.filter(function (i) { return (an.val[i.c] || '') !== (e.val[i.c] || ''); }).map(function (i) { return i.x.t + ': ' + mostra(i.x, an.val[i.c]) + ' → ' + mostra(i.x, e.val[i.c]); }).join('; ') : '',
          res: e.mal ? 'Por corrigir: ' + nomes.join(', ') + (d.sai ? '. Saíram: ' + sd : '') : d.sai ? 'Saíram: ' + sd : e.col ? 'Colado de novo' : an && an.mal ? 'Corrigido e verificado' : an ? 'Alterado' : 'Conforme' };
      });
    }
    /** O percurso de uma peça: os registos dela, os da colagem e as aprovações e saídas em que entrou. */
    function percursoPeca(o, p) { return EV.filter(function (e) { return e.op === o.n && ((e.d !== 'op' && e.r === o.n + '/' + p) || (e.rot === p && atual(e.d) && atual(e.d).por === 'folha') || lst(e.rots || (e.m === 'dec' ? [] : e.pecas)).indexOf(p) >= 0); }); }

    // As contas que recebem a OP fazem-se sempre dentro dela, seja qual for a que está à vista; em(n) diz a que está à vista.
    function daOp(f) { return function (o) { var a = OPX; OPX = o.n; try { return f.apply(null, arguments); } finally { OPX = a; } }; }
    return { X: X, DEFS: DEFS, EV: EV, em: function (n) { OPX = n || ''; }, evs: evs, ult: ult, chaves: chaves, atual: atual, def: def, estado: estado, meus: meus, pode: pode, op: op, com: com, un: un, pedidos: daOp(pedidos), folha: daOp(folha), folhas: daOp(folhas), deHoje: deHoje, momM: momM, momL: momL, regs: daOp(regs), rl: rl, rotR: rotR,
      amostra: daOp(amostra), porAmostra: daOp(porAmostra), passo: daOp(passo), daAmostra: daOp(daAmostra), situacao: situacao, colagens: daOp(colagens), velho: daOp(velho), defSai: daOp(defSai), saidas: daOp(saidas), podeSair: daOp(podeSair), vai: daOp(vai), meuFalta: daOp(meuFalta), meusDaOp: daOp(meusDaOp), aprov: daOp(aprov), avisosAprov: daOp(avisosAprov), sit: daOp(sit),
      antes: antes, antesPeca: daOp(antesPeca), montar: montar, temRegisto: temRegisto, dito: dito, percursoPeca: percursoPeca };
  }

  // ── A definição de um impresso, quando se altera no computador ──
  var TIPOS = ['ponto', 'num', 'txt', 'data', 'esc', 'foto', 'cod'];
  function txt(v, n) { return typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= n; }
  /** A definição limpa e completa ({ def }) ou o que está errado ({ erro }). `antes`: a revisão em vigor, ou null se é um impresso novo. */
  function validarDef(d, antes) {
    if (!d || typeof d !== 'object' || !txt(d.nome, 80)) return { erro: 'Falta o nome do impresso' };
    var ks = Object.keys(PROD), prod = ks.filter(function (k) { return lst(d.prod).indexOf(k) >= 0; }), mau = '', ids = {};
    if (!prod.length) return { erro: 'Escolhe os produtos que o pedem' };
    if (!antes && ['op', 'peca'].indexOf(d.por) < 0) return { erro: 'Escolhe quantos se fazem' };
    if (antes && ['mat', 'tipo', 'folha', 'peca', 'op'].indexOf(antes.por) < 0) return { erro: 'Este impresso está mal guardado' };
    var o = antes ? copia(antes) : { id: d.id, cod: d.cod, por: d.por, um: d.por === 'op' ? 'Um registo de cada vez' : 'Uma folha por peça', mom: [{ id: 'uni', t: 'Registo', rep: d.por === 'op', um: 'registo' }] };
    if (!antes) o.nome = d.nome.trim();
    delete o.revEm; delete o.revPor;   // de quem e de quando é a revisão anterior: vem na leitura, não é da definição
    o.prod = prod; o.rev = antes ? antes.rev + 1 : 0;
    o.mom = o.mom.map(function (m0) {
      var m = lst(d.mom).filter(function (x) { return x && x.id === m0.id; })[0], g;
      if (!m) { mau = mau || 'Falta um momento do impresso'; return m0; }
      if (!txt(m.qd, 120)) mau = mau || 'Falta dizer quando se regista';
      if (QUEM.indexOf(m.quem) < 0) mau = mau || 'Falta dizer quem regista';
      g = lst(m.g).filter(function (x) { return Array.isArray(x) && lst(x[1]).length; }).slice(0, 40).map(function (x) {
        if (x[0] && !txt(x[0], 80)) mau = mau || 'Um nome de grupo é comprido demais';
        return [String(x[0] || '').trim(), x[1].slice(0, 60).map(function (c) {
          var f = { id: String(c && c.id || ''), t: String(c && c.t || '').trim(), tp: c && c.tp };
          if (!f.t) mau = mau || 'Há um campo sem nome. Escreve o nome ou tira-o';
          if (f.t.length > 160) mau = mau || 'Há um campo com um nome comprido demais';
          if (!/^[a-z][A-Za-z0-9]{0,39}$/.test(f.id) || ids[f.id] || TIPOS.indexOf(f.tp) < 0) mau = mau || 'Há um campo que não serve. Tira-o e volta a juntá-lo';
          ids[f.id] = true;
          ['op', 'her', 'nna', 'px'].forEach(function (k) { if (c && c[k] === true) f[k] = true; });
          if (f.tp === 'esc') { f.ops = lst(c.ops).map(function (z) { return String(z).trim(); }).filter(function (z, i, l) { return z && z.length <= 60 && l.indexOf(z) === i; }).slice(0, 12); if (f.ops.length < 2) mau = mau || '«' + f.t + '» precisa de duas opções'; }
          if (f.tp === 'num') {
            f.un = String(c.un || '').trim().slice(0, 12);
            ['min', 'max'].forEach(function (k) { if (!tem(c[k])) { f[k] = ''; return; } var n = num(c[k]); if (n == null) mau = mau || 'Em «' + f.t + '», o limite tem de ser um número'; f[k] = n; });
            if (tem(f.min) && tem(f.max) && f.min > f.max) mau = mau || 'Em «' + f.t + '», o mínimo é maior do que o máximo';
          }
          return f;
        })];
      });
      if (!g.length) mau = mau || 'Junta pelo menos um campo';
      var cods = function (l) { return l.reduce(function (n, x) { return n + x[1].filter(function (c) { return c.tp === 'cod'; }).length; }, 0); };
      if (!mau && cods(g) !== (antes ? cods(m0.g) : 0)) mau = 'O código da peça não se tira nem se junta';
      return Object.assign({}, m0, { qd: String(m.qd || '').trim(), quem: m.quem, g: g });
    });
    return mau ? { erro: mau } : { def: o };
  }
  /** O próximo código livre da fábrica. */
  function proximoCod(defs) { var n = 0; defs.forEach(function (l) { var m = /^FAB-IM-(\d+)$/.exec(l.cod); if (m) n = Math.max(n, +m[1]); }); return 'FAB-IM-' + (n < 9 ? '0' : '') + (n + 1); }

  return { DEFS0: DEFS0, PROD: PROD, QUEM: QUEM, CQ: CQ, OPER: OPER, ARM: ARM, LIM: LIM, DO_PIE: DO_PIE, criar: criar, revisoes: revisoes, emVigor: emVigor, itens: itens, conta: conta, soNA: soNA, fora: fora, lim: lim, num: num, mostra: mostra, cod: cod, lerPecas: lerPecas, pecasDeElementos: pecasDeElementos, lerElementos: lerElementos,
    primeira: primeira, maiuscula: maiuscula, pl: pl, copia: copia, validarDef: validarDef, proximoCod: proximoCod, TIPOS: TIPOS };
}());
