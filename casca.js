/* DOE · Telemóvel — a casca da app (1.ª fatia, 12 nov 2026): barra de baixo, o Hoje (mosaico), o Diário de obra,
   «Diário · 7 dias», «Por enviar», as Obras e a Conta. Desde 24 nov 2026 (decisão do Pedro, protótipo
   docs/prototipos/DOEX-Movel-Pessoal-Conta-Fundidos-Prototipo.html) a barra é Hoje · Tarefas · + · Obras · Pessoal: a
   Conta fundiu-se no Pessoal (o nome no topo, «A minha conta» no fim) e as Obras são a lista das minhas obras (tocar abre o
   Hoje dessa obra). Sem Pessoal (a conta só de telemóvel: Hoje · + · Obras · Conta; a externa: Hoje · Tarefas · + · Obras ·
   Conta) o último destino continua a ser a Conta, agora um ecrã. Desenho do Hoje: protótipo validado pelo Pedro,
   docs/prototipos/DOEX-Telemovel-App-Prototipo.html. A lógica do diário está em diario.js (testada em Node); a da
   ocorrência continua em logica.js/app.js, igual por dentro: a casca só a abre.
   Regras: tudo o que vem do servidor entra por textContent; os ícones são dados (icones.js); a cache das leituras é da
   conta que a leu e apaga-se ao Sair, ao desligar, com o token revogado e quando entra outra conta.
   Os diários (a fila e os rascunhos) vivem numa base PRÓPRIA (IndexedDB «doeMovelDiario»), à parte da das ocorrências
   («doeMovel»): uma página antiga, que não conhece o diário, nunca os vê nem os apaga (recuo seguro, LEIA-ME).
   Correcções da revisão (12 nov 2026): o formulário nunca envia uma lista que não leu (A1); a fila segue ao reabrir (A2);
   sessão caducada ao guardar (A3); uma foto sem ficheiro neste telemóvel não prende a fila (A4); rascunho do diário (M1);
   o histórico só marca o que o servidor aceitou (M2); os 7 dias da obra pelo servidor e os feriados (M3); o que nunca saiu
   do telemóvel substitui-se (M4); envios de outra conta sem texto e o token revogado limpa as leituras (M5); desligar
   sem Desfazer (M6); Corrigir da ocorrência volta ao formulário (M7); o formulário redesenha-se por zonas (M8).
   Carrega ANTES de app.js; o app.js chama DoeMovelCasca.ligar(ponte) no arranque. Nada aqui mexe no DOM antes disso. */
(function () {
  'use strict';
  var D = self.DoeMovelDiario, M = self.DoeMovel, H = self.DoeMovelHoje || null;   // H: o Hoje da fatia 2a (hoje.js); sem ele, o Hoje da fatia 1
  var A = null;                                   // a ponte para app.js
  var TE = null;                                  // os ecrãs dos trabalhos em falta (trabalhos-ecra.js, fatia 2a); sem eles, o bloco Trabalhos abre os números
  var BE = null;                                  // os ecrãs dos bloqueios do cliente (bloqueios-ecra.js, fatia 2a, parte 3)
  var ME = null;                                  // os ecrãs dos pedidos de material (material-ecra.js, fatia 2b, entrega 1, 24 nov 2026); sem eles, o bloco Material fica «Em breve»
  var PE = null;                                  // os ecrãs do Pessoal, só para ler (pessoal-ecra.js, Pessoal F1, 16 nov 2026); sem eles, o separador fica «Em breve»
  var FA = null;                                  // o chefe de equipa do Fabrico (fabrico-ecra.js, 16 dez 2026): sem ele, sem `fabrico` no servidor, ou sem chefiar uma equipa, nada muda
  var DF = null;                                  // o Diretor de Fabrico e o Responsável de Produção (df-ecra.js, entrega 1, 17 dez 2026): sem ele, sem a rota no servidor, ou sem o papel, nada muda
  var VA = null;                                  // «Por validar» (validar-ecra.js, Diretor de Produção, entrega 1, 15 dez 2026): sem ele, ou sem `validar` no servidor, nada aparece
  var RH = null;                                  // o perfil do RH (rh-ecra.js, 22 dez 2026): vive da leitura do VA (o campo `rh`); sem ele, ou a quem não é do RH, nada muda
  var CMP = null;                                 // o perfil das Compras (compras-ecra.js, 22 dez 2026): vive da leitura do VA (o campo `compras`), como o RH
  var COM = null;                                 // o perfil do Comercial (comercial-ecra.js, 22 dez 2026): vive da leitura do VA (o campo `comercial`), como o RH e as Compras
  var OP = null;                                  // o operário de fábrica (operario-ecra.js, 22 dez 2026): a sua leitura, GET /movel/operario; a quem não é da fábrica nada muda
  var AR = null;                                  // o armazém (armazem-ecra.js, 22 dez 2026): conta só de telemóvel; a sua leitura, GET /movel/armazem
  var TA = null;                                  // o separador Tarefas (tarefas-ecra.js, S6, 11 dez 2026); sem ele, ou sem `tarefas` no servidor, fica «Em breve»
  var LS_CACHE = 'doeMovel.cache', LS_OBRA_HOJE = 'doeMovel.obraHoje', LS_PESSOAL = 'doeMovel.pessoal', LS_HORAS = 'doeMovel.horas', LS_TAREFAS = 'doeMovel.tarefas', DB_NOME = 'doeMovelDiario', STORE = 'fila';
  var ESPERAS_LER = self.DOE_MOVEL_ESPERAS_LER || [5000, 30000, 120000];   // (os testes encurtam-nas)
  var MS_RELER = 30 * 1000, MS_LOCS = 12 * 3600 * 1000, ESPERAS = [2000, 10000, 60000], MS_RASCUNHO = 300;
  var ROTULO = { 'v-hoje': 'Hoje', 'v-fila': 'Por enviar', 'v-diario7': 'Diário · 7 dias', 'v-diario': 'Diário', 'v-registo': 'Ocorrência', 'v-envio': 'Ocorrência', 'v-dia-envio': 'Diário', 'v-obras': 'Obras', 'v-conta': 'Conta', 'v-obra-ler': 'Obra' };
  var TITULO = { 'v-diario': 'Diário de obra', 'v-dia-envio': 'Diário de obra', 'v-diario7': 'Diário · 7 dias', 'v-fila': 'Por enviar', 'v-obras': 'Obras', 'v-conta': 'Conta', 'v-obra-ler': 'Obra' };
  var DESTINOS = ['v-hoje', 'v-tarefas', 'v-obras', 'v-pessoal', 'v-conta', 'v-fabrica', 'v-ausencias', 'v-chegar', 'v-propostas', 'v-contactos', 'v-receber', 'v-enviar'];   // os ecrãs com a barra de destinos e sem cabeçalho
  var c = { cache: null, fila: [], rascunhos: {}, vista: '', pilha: [], form: null, envio: null, lendo: false, lidoMs: 0, aviso: '', timer: null, emCurso: false, tentativas: 0, obraHoje: '', entrou: false, apagar: {}, rotaInicial: '', store: null, memoria: false, antes: '',
    semHojeMv: false, hx: { obra: '', y: 0 },   // fatia 2a: o servidor sem o Hoje novo (nesta abertura); Hoje 2026-11: a obra aberta (várias obras) e onde estava o Hoje de todas
    funcsHoje: null, recusaHoje: '' };   // Pessoal, F1: as funcionalidades do GET /movel/hoje lido NESTA abertura (o servidor decide o Pessoal por conta; sem elas, as do login)
  var $ = function (id) { return document.getElementById(id); };
  function feriados() { return self.DOE_MOVEL_FERIADOS || {}; }

  // ── DOM (sempre textContent) ──
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function bt(cls, txt) { var b = el('button', cls, txt); b.type = 'button'; return b; }
  function ic(n, cls) { return A.icone(n, cls); }
  function junta(pai) { for (var i = 1; i < arguments.length; i++) { var x = arguments[i]; if (x == null || x === false) continue; pai.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); } return pai; }
  function limpar(e) { while (e && e.firstChild) e.removeChild(e.firstChild); return e; }
  function semMov() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }

  // ── Sessão, conta, funcionalidades ──
  function sessao() { return A.sessao() || null; }
  function contaId() { var s = sessao(); return (s && s.contaId) || ''; }
  function obras() { var s = sessao(); return (s && Array.isArray(s.obras)) ? s.obras : []; }
  function obraDe(id) { return obras().filter(function (o) { return o.id === id; })[0] || null; }
  /** As funcionalidades desta conta (25 nov 2026, defeito real: uma sessão aberta antes de o servidor servir `material` nunca
      o via até sair e entrar). Quem decide é o servidor, por conta: vale a lista do Hoje lido NESTA abertura; sem ela (sem
      rede, antes da 1.ª leitura), a da última cópia do Hoje desta conta; sem cópia, a do login. Uma funcionalidade retirada
      no servidor desaparece da mesma forma. Contas sem o Hoje novo (externas, servidor antigo) ficam com a do login. */
  function funcsLogin() { var s = sessao(); return s && Array.isArray(s.funcionalidades) ? s.funcionalidades : ['ocorrencia']; }
  function funcs() {
    if (c.funcsHoje) return c.funcsHoje;
    if (c.semHojeMv) return funcsLogin();
    var cc = contaId() ? cache() : null, h = cc && cc.hoje; return h && Array.isArray(h.funcionalidades) && h.funcionalidades.length ? h.funcionalidades : funcsLogin();
  }
  function tem(f) { return funcs().indexOf(f) >= 0; }
  function online() { return navigator.onLine !== false; }
  function primeiroNome(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }

  // ── A base dos diários (IndexedDB própria; memória como reserva) ──
  function armazemMemoria() { var m = new Map(); return { memoria: true, listar: function () { return Promise.resolve(Array.from(m.values())); }, guardar: function (r) { m.set(r.id, r); return Promise.resolve(); }, apagar: function (id) { m.delete(id); return Promise.resolve(); } }; }
  function abrirStore() {
    return new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') return resolve(armazemMemoria());
      var req; try { req = indexedDB.open(DB_NOME, 1); } catch (e) { return resolve(armazemMemoria()); }
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
      req.onerror = req.onblocked = function () { resolve(armazemMemoria()); };
      req.onsuccess = function () {
        var db = req.result;
        var tx = function (modo, fn) { return new Promise(function (res, rej) { try { var t = db.transaction(STORE, modo), q = fn(t.objectStore(STORE)); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { rej(t.error); }; } catch (e) { rej(e); } }); };
        resolve({ memoria: false, listar: function () { return tx('readonly', function (s) { return s.getAll(); }); }, guardar: function (r) { return tx('readwrite', function (s) { return s.put(r); }); }, apagar: function (id) { return tx('readwrite', function (s) { return s.delete(id); }); } });
      };
    });
  }
  function paraDisco(r) {   // sem as miniaturas (endereços temporários da página)
    var x = Object.assign({}, r);
    if (x.fotos) x.fotos = x.fotos.map(function (f) { var g = Object.assign({}, f); delete g.prev; return g; });
    if (x.form) { x.form = Object.assign({}, x.form); x.form.fotos = (x.form.fotos || []).map(function (f) { var g = Object.assign({}, f); delete g.prev; return g; }); }
    return x;
  }
  async function guardarItem(r) {
    if (!c.store) c.store = armazemMemoria();
    try { await c.store.guardar(paraDisco(r)); }
    catch (e) { if (!c.store.memoria) { var velho = c.store; c.store = armazemMemoria(); c.memoria = true; try { (await velho.listar()).forEach(function (x) { c.store.guardar(x); }); } catch (e2) { /* nada */ } } await c.store.guardar(r); }
  }
  function apagarItem(id) { if (c.store) c.store.apagar(id).catch(function () { /* já não está */ }); }
  function semArmazem() { return A.semArmazem() || c.memoria; }

  // ── Cache por conta (localStorage; nunca de outra conta) ──
  function lsLer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsGravar(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsApagar(k) { try { localStorage.removeItem(k); } catch (e) { /* sem armazenamento */ } }
  function cache() {
    var id = contaId();
    if (!c.cache || c.cache.contaId !== id) {
      var lido = null; try { lido = JSON.parse(lsLer(LS_CACHE) || 'null'); } catch (e) { lido = null; }
      c.cache = D.cacheDaConta(lido, id);
      if (lido && lido.contaId !== id) { lsApagar(LS_CACHE); lsApagar(LS_PESSOAL); lsApagar(LS_HORAS); }   // a de outra conta sai do telemóvel (também a cópia do Pessoal e a das horas, F4)
    }
    return c.cache;
  }
  function gravarCache() { if (c.cache && c.cache.contaId) lsGravar(LS_CACHE, JSON.stringify(c.cache)); }
  function apagarCache() { c.cache = null; lsApagar(LS_CACHE); lsApagar(LS_OBRA_HOJE); lsApagar(LS_PESSOAL); lsApagar(LS_HORAS); lsApagar(LS_TAREFAS); if (PE) PE.aoSair(); if (TA) TA.aoSair(); if (VA) { VA.aoSair(); VA.apagarCopia(); } if (RH) RH.aoSair(); if (CMP) CMP.aoSair(); if (COM) COM.aoSair(); if (FA) { FA.aoSair(); FA.apagarCopia(); } if (DF) { DF.aoSair(); DF.apagarCopia(); } if (OP) { OP.aoSair(); OP.apagarCopia(); } if (AR) { AR.aoSair(); AR.apagarCopia(); } c.obraHoje = ''; c.form = null; c.envio = null; c.lidoMs = 0; }

  // ── O dia (o do servidor) e a obra do Hoje ──
  function hojeDia() {
    var d = D.diaAtual(cache().hoje, Date.now());
    if (d) return d;
    var x = new Date(), dia = x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
    return { dia: dia, fechaEm: '', estimado: true };
  }
  function obraHoje() {
    var l = obras(), ok = function (id) { return id && l.some(function (o) { return o.id === id; }); };
    if (ok(c.obraHoje)) return c.obraHoje;
    var ch = cache(), cands = [lsLer(LS_OBRA_HOJE), minhaUnica(), ch.hoje && ch.hoje.obraSugerida, lsLer('doeMovel.obra')];
    for (var i = 0; i < cands.length; i++) if (ok(cands[i])) { c.obraHoje = cands[i]; return c.obraHoje; }
    c.obraHoje = l.length ? l[0].id : '';
    return c.obraHoje;
  }

  // ── Rede (para diario.js) ──
  function deps() {
    var conta = contaId();
    return {
      fetch: function (u, o) { return self.fetch(u, o); }, base: A.api(), token: A.token, online: online,
      agora: function () { return new Date(); }, contaId: contaId, novoId: function () { return M.novoId(); },
      guardar: guardarItem,
      contrato: function () { var ch = cache(); if (!c.leuNestaAbertura) return 0; return ch.hoje && typeof ch.hoje.contrato === 'number' ? ch.hoje.contrato : 0; },   // 3.ª revisão: só o de uma leitura bem-sucedida NESTA abertura (um recuo da Edge não reabre a perda de dados); ausente = 0
      versaoMinha: function (id, v) { var ch = cache(); return !!(ch.versoesMinhas && ch.versoesMinhas[id + '|' + v]); },
      versaoAtual: function (id) { var ch = cache(); return ch.contaId === conta && ch.versoes[id] != null ? ch.versoes[id] : null; },
      aoGravado: function (item, data) {   // só o que o servidor ACEITOU entra no histórico e na cópia do registo (M2, A1)
        if (contaId() !== conta) return;
        var ch = cache(), k = D.chaveDia(item.obraId, item.dia);
        ch.ids[k] = data.id; ch.versoes[data.id] = data.versao;
        ch.registos[k] = D.registoDaResposta(item, data, ch.registos[k]);
        if (item.resposta && item.resposta.reler) ch.reler[item.obraId] = true;
        D.registarHistorico(ch, { obraId: item.obraId, dia: item.dia, equipas: item.equipas, texto: ch.registos[k].texto, fotos: item.fotos.length, versao: data.versao, alteradoEm: new Date().toISOString() }, hojeDia().dia);
        if (ch.hoje && ch.hoje.dia === item.dia) {
          ch.hoje.meus = (ch.hoje.meus || []).filter(function (m) { return m.obraId !== item.obraId; });
          ch.hoje.meus.push({ id: data.id, obraId: item.obraId, versao: data.versao, totalHomens: D.totalHomens(item.equipas), alteradoEm: new Date().toISOString() });
        }
        if (ch.obras[item.obraId]) ch.obras[item.obraId].lidoEm = '';   // relê-se ao abrir (com rede); sem rede vale a cópia
        if (ch.dias[item.obraId] && ch.dias[item.obraId].data) D.diasComMeu(ch.dias[item.obraId].data, item.dia, { id: data.id, versao: data.versao, totalHomens: D.totalHomens(item.equipas) }, item.equipas);   // a releitura acerta o total da obra
        gravarCache();
      },
    };
  }
  /** Um erro que pede o login: com o token revogado sai de vez (a sessão e as leituras); senão pede só o login. A fila fica. */
  function talvezLogin(m) {
    if (!m || m.accao !== 'login') return false;
    if (m.revogado) { apagarCache(); A.sairCom(m.texto); } else A.pedirLogin(m.texto);
    return true;
  }

  // ── Leituras (rotas 2, 3, dias e 4): ao abrir o Hoje e ao voltar ao separador ──
  async function ler(forcar) {
    if (FA && FA.ativo()) FA.ler(!!forcar);   // o chefe de equipa do Fabrico: GET /movel/fabrico ao lado (403 SEM_EQUIPA a quem não chefia: fica fora)
    if (DF && DF.ativo() && !c.externa) DF.ler(!!forcar);   // o Diretor de Fabrico: GET /movel/fabrico/diretor ao lado (403 SEM_PAPEL_FABRICO a quem não é PROD_DIR nem PROD_RESP: fica fora)
    if (OP && OP.ativo()) OP.ler(!!forcar);   // o operário de fábrica (só contas de telemóvel): GET /movel/operario ao lado (403 SEM_FABRICA: fica fora)
    if (AR && AR.ativo()) AR.ler(!!forcar);   // o armazém: GET /movel/armazem ao lado (403 SEM_ARMAZEM: fica fora)
    if (VA && VA.ativo()) VA.ler(!!forcar);   // «Por validar»: a sua leitura (GET /movel/validar) corre ao lado, com a mesma ocasião
    if (!sessao() || !A.sessaoValida() || !tem('diario') || c.lendo) return;
    if (!forcar && Date.now() - c.lidoMs < MS_RELER) { drenar(false); return; }   // lido há pouco: a fila pode seguir
    if (!online()) { redesenhar(); return; }
    var conta = contaId(), dp = deps();
    if (c.leituraOk === false) c.leituraOk = undefined;   // uma leitura nova começa: a falha anterior deixa de valer (um `true` fica: nada pisca)
    c.lendo = true; redesenhar();
    try {
      // Fatia 2a: o Hoje numa só leitura (GET /movel/hoje). Sem ela no servidor (SQL por aplicar, Edge antiga, 403 da
      // conta), volta à leitura da fatia 1 nesta abertura, sem pedir o login.
      var usouHoje = false;
      if (temHojeMv()) {
        var chave = H.chaveDe(obras()), t0 = Date.now(), rh = await H.lerHoje(dp, chave);
        if (contaId() !== conta) return;
        if (rh.ok) {
          H.guardar(cache(), chave, rh.data); podarEntregues(rh.data, t0); usouHoje = true; funcsDoHoje(rh.data);
          var fora = chave === 'todas' && modoHoje() === 'uma' ? obraHoje() : '';   // a obra escolhida fora das minhas: lê-se ela
          if (fora && !(rh.data.obras || []).some(function (o) { return o.id === fora; })) {
            var tf0 = Date.now(), rf = await H.lerHoje(dp, fora);
            if (contaId() !== conta) return;
            if (rf.ok) { H.guardar(cache(), fora, rf.data); podarEntregues(rf.data, tf0); } else if (talvezLogin(D.mensagemDiario(rf))) return;
          }
        } else if (H.semHoje(rh)) { marcarSemHoje(rh); }   // a externa não tem esta fatia: nem «Em breve»
        else { falhaLeitura(rh); return; }
      }
      if (!usouHoje) {
        var r2 = await D.lerHoje(dp);
        if (contaId() !== conta) return;
        if (!r2.ok) { falhaLeitura(r2); return; }
        D.guardarHoje(cache(), r2.data);
      }
      c.aviso = ''; c.falhasLer = 0; c.leuNestaAbertura = true; c.leituraOk = true;   // «Precisa de ti»: a última leitura desta abertura correu bem (linhasTi, fresco)
      var ob = obraHoje();
      if (ob) {   // para o formulário abrir sem rede (o registo de hoje, «como ontem», as sugestões, as Localizações)
        var r3 = await D.lerObra(dp, ob);
        if (contaId() !== conta) return;
        if (r3.ok) D.guardarObra(cache(), ob, r3.data); else if (talvezLogin(D.mensagemDiario(r3))) return;
        if (!usouHoje) await lerDiasDe(ob, dp, conta);   // com o Hoje novo os 7 dias vêm na leitura; o ecrã «Diário · 7 dias» lê os 14 ao abrir
        var lc = cache().locs[ob];
        if (!lc || Date.now() - Date.parse(lc.lidoEm || 0) > MS_LOCS) {
          var r4 = await D.lerLocalizacoes(dp, ob);
          if (contaId() === conta && r4.ok) cache().locs[ob] = { produtos: r4.data.produtos || [], lidoEm: new Date().toISOString() };
        }
      }
      c.lidoMs = Date.now();
      gravarCache();
      if (minhaFila().some(function (q) { return q.estado === 'a-enviar'; })) setTimeout(function () { drenar(false); }, 0);   // depois da leitura (que diz o contrato do servidor), a fila segue
    } finally { c.lendo = false; redesenhar(); if (c.relerDepois) { c.relerDepois = false; setTimeout(function () { ler(true); }, 0); } }
  }
  /** Uma leitura do Hoje que falhou: o login (token revogado: sai de vez), o aviso do servidor por preparar, e com rede
      volta a tentar (5 s, 30 s, 2 min; 3.ª revisão). */
  function falhaLeitura(r) {
    c.leituraOk = false;   // revisão de 3 dez 2026 (A): rede declarada mas a leitura falhou (sinal fraco): «Precisa de ti» sem certeza
    var m = D.mensagemDiario(r); if (talvezLogin(m)) return;
    c.aviso = r.code === 'DIARIO_POR_INSTALAR' || r.code === 'MOVEL_POR_INSTALAR' ? m.texto : '';
    if (online() && m.accao === 'repetir') { var ms = ESPERAS_LER[Math.min(c.falhasLer || 0, ESPERAS_LER.length - 1)]; c.falhasLer = (c.falhasLer || 0) + 1; clearTimeout(c.timerLer); c.timerLer = setTimeout(function () { ler(true); }, Math.max(ms, (m.retryAfter || 0) * 1000)); }
  }
  /** O servidor não tem o Hoje novo para esta conta (nesta abertura). Se passou a dizer que é externa, a barra perde o
      Pessoal logo (quemVe), sem esperar pelo ecrã seguinte. */
  /** Pessoal, F1: as funcionalidades do Hoje lido agora decidem o separador (uma conta marcada só de telemóvel ou externa
      depois de entrar perde-o sem ter de entrar outra vez). Muda a barra só se o Pessoal mudou. */
  function funcsDoHoje(data) {
    if (!data || !Array.isArray(data.funcionalidades)) return;
    var antes = pessoalAtivo() + '|' + quemVe().pessoal, fAntes = funcs().join(','); c.funcsHoje = data.funcionalidades.slice(); c.recusaHoje = self.DoeMovelPessoal ? self.DoeMovelPessoal.recusaDe(data) : '';
    if (pessoalAtivo() + '|' + quemVe().pessoal !== antes) { desenharNav(); contaParaPessoal(); }
    else if (funcs().join(',') !== fAntes) desenharNav();   // uma funcionalidade nova ou retirada: a barra e (no fim da leitura) o Hoje e o «+» seguem-na
  }
  function funcsPessoal() { return c.funcsHoje || funcsLogin(); }   // o Pessoal fica como estava: o Hoje desta abertura, senão o login
  /** Revisão de f673e387 (C2): o servidor da F1 diz `pessoalRecusa` a uma conta que nunca terá o Pessoal (VIEWER, ADMIN sem
      pessoa, pessoa inactiva…): o do Hoje lido nesta abertura, senão o do login. Ausente = tem, ou é uma Edge de antes. */
  function pessoalRecusa() { var s = sessao(); return c.funcsHoje ? c.recusaHoje : ((s && s.pessoalRecusa) || ''); }
  /** O separador Pessoal abre (e não «Em breve»): a conta vê-o (quemVe), o servidor dá-lho e não disse «não» nesta abertura. */
  function pessoalAtivo() { return !!PE && quemVe().pessoal && PE.ativo(); }
  /** O separador Tarefas abre (e não «Em breve»): a conta vê-o (quemVe: interna com app, sem VIEWER; decisão do Pedro, 10 dez
      2026), o servidor dá `tarefas` (Edge + SQL) e não disse «não» nesta abertura. */
  function tarefasAtivo() { return !!TA && quemVe().tarefas && TA.ativo(); }
  function marcarSemHoje(r) { var antes = c.externa; c.semHojeMv = true; c.externa = r.code === 'CONTA_EXTERNA'; if (c.externa !== antes) desenharNav(); }
  /** A obra escolhida no Hoje (fora das minhas): só a leitura dela. */
  async function lerPainelObra(ob) {
    if (!temHojeMv() || !online() || !A.sessaoValida()) return;
    var conta = contaId(), t0 = Date.now(), r = await H.lerHoje(deps(), ob);
    if (contaId() !== conta) return;
    if (r.ok) { H.guardar(cache(), ob, r.data); podarEntregues(r.data, t0); gravarCache(); funcsDoHoje(r.data); } else if (H.semHoje(r)) { marcarSemHoje(r); } else if (talvezLogin(D.mensagemDiario(r))) return;
    redesenhar();
  }
  async function lerDiasDe(ob, dp, conta) {
    var r = await D.lerDias(dp || deps(), ob);
    if (contaId() !== (conta || contaId())) return false;
    if (r.ok) { cache().dias[ob] = { data: r.data, lidoEm: new Date().toISOString() }; gravarCache(); return true; }
    return false;   // rota ainda por publicar (404) ou sem rede: fica a cópia, se houver
  }
  /** Antes de abrir o formulário: o registo desta obra lido agora (sempre que há rede). */
  async function lerObraAgora(ob) {
    if (!A.sessaoValida() || !online()) return false;
    var conta = contaId(), r3 = await D.lerObra(deps(), ob);
    if (contaId() !== conta) return false;
    if (r3.ok) { D.guardarObra(cache(), ob, r3.data); gravarCache(); return true; }
    var m = D.mensagemDiario(r3);
    if (talvezLogin(m)) return false;
    if (r3.code === 'OBRA_INVALIDA') toast(m.texto);
    return false;
  }
  /** O meu registo de um dia passado (até 14 dias), com o `pode` do servidor (13 nov 2026). → data | null (sem rede, falhou). */
  async function lerDiaAgora(ob, dia) {
    if (!A.sessaoValida() || !online()) return null;
    var conta = contaId(), r = await D.lerObra(deps(), ob, dia);
    if (contaId() !== conta) return null;
    if (r.ok) { D.guardarDiaLido(cache(), ob, r.data); gravarCache(); return r.data; }
    talvezLogin(D.mensagemDiario(r));
    return null;
  }
  async function lerLocsAgora(ob) {
    if (!A.sessaoValida() || !online()) return;
    var conta = contaId(), r4 = await D.lerLocalizacoes(deps(), ob);
    if (contaId() === conta && r4.ok) { cache().locs[ob] = { produtos: r4.data.produtos || [], lidoEm: new Date().toISOString() }; gravarCache(); }
  }

  // ── Navegação: uma pilha de ecrãs, com o «voltar» do telemóvel (history) ──
  function ehCasca(v) { return v === 'v-hoje' || v === 'v-obras' || v === 'v-conta' || v === 'v-obra-ler' || v === 'v-diario' || v === 'v-dia-envio' || v === 'v-diario7' || v === 'v-fila' || !!(TE && TE.VISTAS.indexOf(v) >= 0) || !!(BE && BE.VISTAS.indexOf(v) >= 0) || !!(ME && ME.VISTAS.indexOf(v) >= 0) || !!(PE && PE.VISTAS.indexOf(v) >= 0) || !!(TA && TA.VISTAS.indexOf(v) >= 0) || !!(DF && DF.VISTAS.indexOf(v) >= 0) || !!(RH && RH.VISTAS.indexOf(v) >= 0) || !!(CMP && CMP.VISTAS.indexOf(v) >= 0) || !!(COM && COM.VISTAS.indexOf(v) >= 0) || !!(AR && AR.VISTAS.indexOf(v) >= 0); }
  /** Um ecrã de formulário ou de «Registado» só volta (voltar, entrar outra vez) se ainda houver o que mostrar. */
  function vistaViva(v) { return (v !== 'v-ausencias' || modoRH()) && (!(CMP && CMP.VISTAS.indexOf(v) >= 0) || modoCMP()) && (!(COM && COM.VISTAS.indexOf(v) >= 0) || modoCOM()) && (!(AR && AR.VISTAS.indexOf(v) >= 0) || (modoAR() && AR.viva(v))) && (v !== 'v-obra-ler' || !!c.obraLer) && (v !== 'v-tf-form' || !!(TE && TE.temForm())) && (v !== 'v-tf-envio' || !!(TE && TE.temEnvio())) && (v !== 'v-bc-form' || !!(BE && BE.temForm())) && (v !== 'v-bc-envio' || !!(BE && BE.temEnvio())) && (v !== 'v-pm-form' || !!(ME && ME.temForm())) && (!(PE && PE.VISTAS.indexOf(v) >= 0) || pessoalAtivo()) && (v !== 'v-pes-form' || !!(PE && PE.temForm())) && (v !== 'v-pes-feito' || !!(PE && PE.temFeito())) && (v !== 'v-pes-desp-form' || !!(PE && PE.temDespForm && PE.temDespForm())) && (v !== 'v-pes-hora-form' || !!(PE && PE.temHoraForm && PE.temHoraForm())) && (v !== 'v-tarefas' || tarefasAtivo()) && (v !== 'v-fabrica' || modoDF()); }
  function mostrar(v) {
    if (v !== c.vista) tirarToast();
    c.vista = v;
    A.ir(v);
    if (v === 'v-hoje') desenharHoje(); else if (RH && RH.VISTAS.indexOf(v) >= 0) RH.desenhar(v); else if (CMP && CMP.VISTAS.indexOf(v) >= 0) CMP.desenhar(v); else if (COM && COM.VISTAS.indexOf(v) >= 0) COM.desenhar(v); else if (AR && AR.VISTAS.indexOf(v) >= 0) AR.desenhar(v); else if (v === 'v-obras') desenharObras(); else if (v === 'v-conta') desenharConta(); else if (v === 'v-obra-ler') desenharObraLer(); else if (v === 'v-diario') desenharDiario(true); else if (v === 'v-dia-envio') desenharDiaEnvio(); else if (v === 'v-diario7') desenharDiario7(); else if (v === 'v-fila') desenharFila(); else if (TE && TE.VISTAS.indexOf(v) >= 0) TE.desenhar(v); else if (BE && BE.VISTAS.indexOf(v) >= 0) BE.desenhar(v); else if (ME && ME.VISTAS.indexOf(v) >= 0) ME.desenhar(v); else if (PE && PE.VISTAS.indexOf(v) >= 0) PE.desenhar(v); else if (TA && TA.VISTAS.indexOf(v) >= 0) TA.desenhar(v); else if (DF && DF.VISTAS.indexOf(v) >= 0) DF.desenhar(v);
    desenharNav();
    var t = document.querySelector('#' + v + ' [data-foco-inicial]'); if (t) A.focar(t);
  }
  /** A entrada de uma folha ainda está no topo do histórico: um botão da folha mandou fechar e navegar logo a seguir, e o
      history.back() dela só sairia no fim da animação (200 ms). Quem navega trata dessa entrada, senão fica órfã por baixo
      (ou o «voltar» do «Guardar» só a tira a ela e o ecrã não sai do formulário). */
  function folhaNoTopo() { return !!(history.state && history.state.mvFolha); }
  function abrir(v, substituir, daFolha) {
    if (c.daFolha) { daFolha = true; c.daFolha = false; }   // «Precisa de ti» (abrirTi): a lista que um ecrã abre a partir de uma folha fica no lugar da entrada dela
    if (folhaNoTopo()) { A.fecharFolhas(true); daFolha = true; }   // o ecrã novo fica no lugar da entrada da folha
    if (c.vista === 'v-registo') A.gravarJa();
    if (substituir && c.pilha.length) c.pilha[c.pilha.length - 1] = v; else c.pilha.push(v);
    try { var st = { mvV: v, n: c.pilha.length }; if (substituir || daFolha) history.replaceState(st, ''); else history.pushState(st, ''); } catch (e) { /* sem histórico */ }
    if (v === 'v-registo') { tirarToast(); c.vista = v; A.abrirOcorrencia(); desenharNav(); return; }
    mostrar(v);
  }
  /** manterObra: volta à obra aberta (o «Feito» do diário); sem ele (o «Hoje» da barra), à página onde se estava. */
  function irHoje(manterObra) {
    if (c.vista === 'v-registo') A.gravarJa();
    gravarRascunhoJa();
    if (manterObra !== true) c.hx.obra = '';
    c.pilha = ['v-hoje'];
    try { history.replaceState(c.hx.obra ? { mvV: 'v-hoje', n: 1, hxObra: c.hx.obra } : { mvV: 'v-hoje', n: 1 }, ''); } catch (e) { /* nada */ }
    mostrar('v-hoje');
    ler(false);
  }
  /** Um destino da barra que não é o Hoje (Obras, Pessoal, Conta): por cima do Hoje (o «voltar» do telemóvel volta ao Hoje),
      lido a pedido. O Pessoal lê o Pessoal; as Obras e a Conta, o Hoje (o diário aberto ou fechado de cada obra). */
  function irDestino(v) {
    if (c.vista === 'v-registo') A.gravarJa();
    gravarRascunhoJa();
    c.hx.obra = ''; c.pilha = ['v-hoje', v];
    try { history.replaceState({ mvV: 'v-hoje', n: 1 }, ''); history.pushState({ mvV: v, n: 2 }, ''); } catch (e) { /* sem histórico */ }
    mostrar(v);
    if (v === 'v-pessoal') PE.ler(false); else if (v === 'v-tarefas') TA.ler(false); else ler(false);   // a Fábrica (Diretor de Fabrico) lê com o Hoje
  }
  /** O separador Pessoal (F1), com a conta lá dentro desde 24 nov 2026. */
  function irPessoal() { irDestino('v-pessoal'); }
  function irObras() { irDestino('v-obras'); }
  /** O separador Fábrica do Diretor de Fabrico (entrega 1, 17 dez 2026): só com o monitor (modoDF). */
  function irFabrica() { if (modoDF()) irDestino('v-fabrica'); }
  /** O separador Ausências do RH (22 dez 2026): só com o perfil do RH (modoRH); lê com o Hoje. */
  function irAusencias() { if (modoRH()) irDestino('v-ausencias'); }
  /** O separador «A chegar» das Compras (22 dez 2026): só com o perfil das Compras (modoCMP); lê com o Hoje. */
  function irChegar() { if (modoCMP()) irDestino('v-chegar'); }
  /** O separador «Orçamentos» do Comercial (22 e 23 dez 2026) e os Contactos: só com o perfil dele (modoCOM); lêem com o Hoje. */
  function irPropostas(amb, fil) { if (modoCOM()) { COM.abrirEm(amb, fil); irDestino('v-propostas'); } }   // amb: 'meus', 'todos' ou 'mkt'; fil: um filtro
  function irContactos() { if (modoCOM()) { COM.abrirContactos(); irDestino('v-contactos'); } }
  /** «Receber» e «Enviar», do armazém (22 dez 2026): só com o perfil dele (modoAR); lêem com o Hoje. */
  function irArmazem(v) { if (modoAR()) irDestino(v); }
  /** O separador Tarefas (S6, 11 dez 2026): só com a funcionalidade `tarefas` do servidor (tarefasAtivo). */
  function irTarefas() { if (tarefasAtivo()) irDestino('v-tarefas'); }
  /** O último destino: o Pessoal quando abre (a conta no fim dele); senão (sem Pessoal, ou «Em breve») o ecrã Conta. */
  function irConta() { irDestino(pessoalAtivo() ? 'v-pessoal' : 'v-conta'); }
  function voltar() {
    gravarRascunhoJa();
    if (c.pilha.length > 1) { try { if (folhaNoTopo()) { A.fecharFolhas(true); history.go(-2); } else history.back(); return; } catch (e) { /* segue */ } c.pilha.pop(); var v = c.pilha[c.pilha.length - 1]; if (v === 'v-hoje') irHoje(); else mostrar(v); return; }
    irHoje();
  }
  function aoVoltarHist(ev) {
    var st = ev && ev.state;
    if (!st || !st.mvV) return;                           // a entrada de uma folha (app.js trata dela) ou de fora da app: não é navegação
    if (!sessao() || A.vista() === 'v-login') return;
    var v = st.mvV;
    // O history.back() que tira a entrada de uma folha dá um popstate DEPOIS de ela fechar, com o estado da entrada onde já estamos.
    // O ecrã de envio vive na entrada do registo (a pilha da casca tem o registo como última entrada): ler isto como «ir para o registo» repunha o
    // formulário por cima de uma ocorrência que a pessoa acabou de enviar. A mesma entrada não é navegação.
    if (v === 'v-registo' && A.vista() === 'v-envio' && st.n === c.pilha.length) return;
    c.pilha = st.n > 1 ? c.pilha.slice(0, st.n - 1).concat([v]) : [v];
    if (c.vista === 'v-registo' && v !== 'v-registo') A.gravarJa();
    if (c.vista === 'v-diario' && v !== 'v-diario') gravarRascunhoJa();
    if (v === 'v-hoje') {   // várias obras: entrar e sair de uma obra é uma entrada do histórico do Hoje
      var alvo = st.hxObra || '';
      if (c.vista === 'v-hoje' && A.vista() === 'v-hoje') { if (alvo !== c.hx.obra) { if (alvo) { c.hx.obra = alvo; c.obraHoje = alvo; desenharHoje(); } else sairObraJa(); } return; }
      c.hx.obra = alvo;
    }
    if (v === A.vista() && v === c.vista) return;
    if (v === 'v-registo' || v === 'v-envio') { c.vista = v; if (v === 'v-registo') A.abrirOcorrencia(); desenharNav(); return; }
    if (v === 'v-dia-envio' && !c.envio) v = 'v-hoje';
    if (v === 'v-diario' && !c.form) v = 'v-hoje';
    if (!vistaViva(v)) v = 'v-hoje';
    mostrar(v);
    if (v === 'v-hoje' || v === 'v-obras' || v === 'v-conta' || v === 'v-fabrica' || v === 'v-ausencias' || v === 'v-chegar' || v === 'v-pedidos' || v === 'v-propostas' || v === 'v-contactos' || v === 'v-receber' || v === 'v-enviar') ler(false); else if (v === 'v-pessoal' && PE) PE.ler(false); else if (v === 'v-tarefas' && TA) TA.ler(false);
  }
  function rotuloVoltar() { var p = c.pilha.length > 1 ? c.pilha[c.pilha.length - 2] : 'v-hoje'; return ROTULO[p] || 'Hoje'; }

  // ── Barra de baixo: Hoje · Tarefas · + · Obras · Pessoal (sem Pessoal, o último é a Conta) ──
  /** Quem vê o quê na barra: a ÚNICA regra (Pessoal, F0, 16 nov 2026; contrato docs/analises/Movel-Pessoal-Contrato.md).
      - A conta só de telemóvel (o login diz `soTelemovel`, o `so_movel` da conta no servidor: encarregados, operários)
        não tem computador: nem Tarefas nem Pessoal (decisão do Pedro, 16 nov 2026, como no protótipo do encarregado).
      - O Pessoal é só de quem tem conta na app do computador e é da DOE: também não o vê a conta externa (o servidor
        diz `CONTA_EXTERNA` no Hoje; c.externa), a quem o «+» já não promete nada.
      A página não tem regra de papéis e não adivinha: sem a marca do servidor (sessão antiga) é uma conta normal. Na F1
      o servidor passa a dizê-lo em `funcionalidades` (`pessoal`, do login e do /movel/hoje). */
  function quemVe() { var so = encarregado(), rc = pessoalRecusa(), interna = !so && !c.externa && (!rc || rc === 'DB_INDISPONIVEL'); return { tarefas: interna && !(TA && TA.recusado()), pessoal: !so && !c.externa && (!rc || rc === 'DB_INDISPONIVEL') && !(PE && PE.recusado()) }; }   // DB_INDISPONIVEL é passageiro: o separador fica, sem abrir   // F1: o GET /movel/pessoal pode dizer SEM_PESSOAL ou CONTA_EXTERNA (marcada depois de entrar): sai nesta abertura
  /** Porque é que o Pessoal ainda não abre (a Edge de antes, sem `pessoal`; o servidor que não leu as pessoas): o texto do
      ecrã do último destino. '' = abre. */
  function pessoalEmBreve() { if (pessoalAtivo()) return ''; var mp = PE && PE.motivo ? PE.motivo() : ''; if (mp) return mp; return (pessoalRecusa() === 'DB_INDISPONIVEL' && self.DoeMovelPessoal ? self.DoeMovelPessoal.SEM_CONFIRMAR : 'Pessoal chega em breve: férias e despesas. Por agora, no computador.'); }
  /** A barra (24 nov 2026): Hoje · Tarefas · + · Obras · Pessoal. O Pessoal tem a conta dentro e abre SEMPRE (quando ainda
      não abre o Pessoal, leva ao ecrã da conta com o porquê: a conta nunca fica sem caminho). Sem Pessoal (quemVe), o último
      destino é a Conta (o círculo com as iniciais). Obras fica sempre à direita do «+». */
  /** A barra do Diretor de Produção (decisão do Pedro, 15 dez 2026): quem aprova o nível 3 dos mapas (`aprovaNivel3`)
      tem a barra Hoje · + · Obras, com o «+» ao centro; o Pessoal e a conta abrem-se no círculo das iniciais do topo. */
  function modoDP() { return !!(VA && VA.ativo() && VA.aprovaNivel3 && VA.aprovaNivel3()) && !encarregado() && !c.externa && !modoChefe() && !modoDF() && !modoRH() && !modoCMP() && !modoCOM(); }
  /** O RH (22 dez 2026, protótipo movel-perfis v2 aprovado pelo Pedro): o servidor mandou-lhe os ausentes e as férias paradas
      (`rh` do «Por validar», só ao departamento RH). Barra Hoje · + · Ausências · Pessoal. Cede ao chefe de equipa e ao Diretor
      de Fabrico; ganha ao Diretor de Produção (se também aprovar o nível 3, os Críticos ficam no Hoje do RH). */
  function modoRH() { return !!(RH && RH.ativo()) && !encarregado() && !c.externa && !modoChefe() && !modoDF(); }
  /** As Compras (22 dez 2026, o mesmo protótipo): o servidor mandou-lhe as encomendas a chegar (`compras`, só ao Coordenador e ao
      Técnico de Compras). Barra Hoje · + · A chegar · Pessoal. Cede aos mesmos e ao RH; ganha ao Diretor de Produção. */
  function modoCMP() { return !!(CMP && CMP.ativo()) && !encarregado() && !c.externa && !modoChefe() && !modoDF() && !modoRH(); }
  /** O Comercial (22 dez 2026, o mesmo protótipo): o servidor mandou-lhe os follow-ups e as propostas (`comercial`, só às funções do
      departamento). Barra Hoje · + · Orçamentos (23 dez); o Pessoal no círculo. Cede aos mesmos, ao RH e às Compras; ganha ao Diretor de Produção. */
  function modoCOM() { return !!(COM && COM.ativo()) && !encarregado() && !c.externa && !modoChefe() && !modoDF() && !modoRH() && !modoCMP(); }
  /** O chefe de equipa do Fabrico (16 dez 2026, protótipo movel-chefe-equipa aprovado pelo Pedro): o servidor leu-lhe o dia da
      equipa (fabrico-ecra.js). O Hoje é o dele e a barra tem só o «+ Registar», largo; o Pessoal e a conta no círculo do topo. */
  function modoChefe() { return !!(FA && FA.chefe()) && !c.externa; }
  /** O Diretor de Fabrico e o Responsável de Produção (entrega 1, 17 dez 2026, protótipo movel-perfis perfil «6» aprovado pelo
      Pedro): o servidor leu-lhe a fábrica (df-ecra.js; o papel PROD_DIR ou PROD_RESP decide-se no servidor). Barra Hoje · + ·
      Fábrica, no molde do Diretor de Produção. Precedência (uma conta, um Hoje): o chefe de equipa do Fabrico fica com o dele
      (regista o dia, é o que tem de fazer), depois o Diretor de Fabrico, depois o Diretor de Produção. */
  function modoDF() { return !!(DF && DF.diretor()) && !c.externa && !modoChefe(); }
  /** O operário de fábrica (22 dez 2026, protótipo movel-perfis v2 aprovado pelo Pedro): conta só de telemóvel, sem Pessoal nem
      Tarefas; a barra é a do chefe, só com o «+ Registar». Quem também tem obras (encarregado) fica com o Hoje delas. */
  function modoOP() { return !!(OP && OP.operario()) && !obras().length && !modoChefe() && !modoAR(); }
  /** O armazém (22 dez 2026): conta só de telemóvel que o servidor diz ser do armazém; barra Hoje · + · Receber · Enviar. */
  function modoAR() { return !!(AR && AR.armazem()) && !obras().length && !modoChefe(); }
  function navSeMudou() {
    if (modoChefe() !== !!c.eraChefe) { c.eraChefe = !c.eraChefe; if (c.eraChefe && OP) OP.ler(false); }   // acabou de se saber que é chefe: as OPs para a ocorrência dele
    // revisão de 17 dez 2026: perder o monitor (papel retirado, a Edge de antes) com a Fábrica aberta volta ao Hoje; senão o
    // ecrã ficava em «A ler as OPs abertas…» com a barra normal, sem separador para onde voltar
    if (c.navDF && !modoDF() && c.vista === 'v-fabrica') { irHoje(); return; }
    if (c.navRH && !modoRH() && c.vista === 'v-ausencias') { irHoje(); return; }
    if (c.navCMP && !modoCMP() && CMP.VISTAS.indexOf(c.vista) >= 0) { irHoje(); return; }
    if (c.navCOM && !modoCOM() && COM.VISTAS.indexOf(c.vista) >= 0) { irHoje(); return; }
    if (c.navAR && !modoAR() && AR.VISTAS.indexOf(c.vista) >= 0) { irHoje(); return; }
    if (modoAR() !== !!c.navAR || modoCOM() !== !!c.navCOM || modoRH() !== !!c.navRH || modoCMP() !== !!c.navCMP || (modoChefe() || modoOP()) !== !!c.navChefe || modoDF() !== !!c.navDF || modoDP() !== !!c.navDP) desenharNav();
  }
  function desenharNav() {
    var n = $('nav'); if (!n) return;
    limpar(n);
    var chf = c.navChefe = modoChefe() || modoOP();
    n.classList.toggle('fbc-nav', chf);
    var ar = c.navAR = !chf && modoAR(), df = c.navDF = !chf && !ar && modoDF();
    var rh = c.navRH = !chf && !ar && !df && modoRH();
    var cmp = c.navCMP = !chf && !ar && !df && !rh && modoCMP();
    var com = c.navCOM = !chf && !ar && !df && !rh && !cmp && modoCOM();
    var dp = c.navDP = !chf && !ar && !df && !rh && !cmp && !com && modoDP();
    var ve = quemVe(), lugares = ar ? 4 : dp || df || com ? 3 : 4 + (ve.tarefas && !rh && !cmp ? 1 : 0);
    n.classList.toggle('tres', lugares === 3);
    n.classList.toggle('cinco', lugares === 5); n.classList.toggle('quatro', lugares === 4);   // (desde 24 nov 2026 não há barra de três lugares)
    var dest = function (k, nomeIc, rot, ir, atual, embreve) {
      var b = bt('mv-dest'); if (nomeIc) b.appendChild(ic(nomeIc)); b.appendChild(el('span', null, rot));
      if (atual) b.setAttribute('aria-current', 'page');
      if (embreve) { b.setAttribute('aria-disabled', 'true'); b.classList.add('embreve'); b.addEventListener('click', function () { toast(embreve); }); }
      else b.addEventListener('click', function () { A.fecharFolhas(); ir(); });
      b.setAttribute('data-dest', k);
      return b;
    };
    if (chf) {   // o chefe de equipa do Fabrico: só o «+ Registar», largo; fora do Hoje (Pessoal, Conta), o Hoje ao lado para voltar
      n.classList.remove('tres', 'quatro', 'cinco'); n.classList.toggle('fbc-fora', c.vista !== 'v-hoje');
      if (c.vista !== 'v-hoje') n.appendChild(dest('hoje', 'casa', 'Hoje', function () { irHoje(); }, false));
      var rg = bt('mvb-btn pri fbc-reg'); rg.id = 'b-registar'; rg.setAttribute('aria-haspopup', 'dialog');
      var mais = el('span', 'fbc-reg-mais', '+'); mais.setAttribute('aria-hidden', 'true'); rg.appendChild(mais); rg.appendChild(document.createTextNode('Registar'));
      rg.addEventListener('click', function () { A.fecharFolhas(); if (modoOP()) OP.abrirRegistar(); else abrirRegistar(); });
      n.appendChild(rg);
      return;
    }
    n.classList.remove('fbc-fora');
    n.appendChild(dest('hoje', 'casa', 'Hoje', function () { irHoje(); }, c.vista === 'v-hoje'));
    if (ve.tarefas && !ar && !dp && !df && !rh && !cmp && !com) { var ta = dest('tarefas', 'lista', 'Tarefas', irTarefas, c.vista === 'v-tarefas', tarefasAtivo() ? null : 'Tarefas chega em breve. Por agora vês as tuas tarefas no computador.'); ta.id = 'b-tarefas'; n.appendChild(ta); }
    var reg = bt('mv-reg'); reg.setAttribute('aria-label', 'Registar'); reg.setAttribute('aria-haspopup', 'dialog'); reg.id = 'b-registar'; reg.appendChild(ic('mais'));
    reg.addEventListener('click', abrirRegistar); n.appendChild(reg);
    if (ar) { [['receber', 'caixa', 'Receber'], ['enviar', 'camiao', 'Enviar']].forEach(function (x) { var d = dest(x[0], x[1], x[2], function () { irArmazem('v-' + x[0]); }, c.vista === 'v-' + x[0]); d.id = 'b-arm-' + x[0]; n.appendChild(d); }); return; }   // a conta e o Pessoal: no círculo
    if (df) { var fb = dest('fabrica', 'obra', 'Fábrica', irFabrica, c.vista === 'v-fabrica'); fb.id = 'b-fabrica'; n.appendChild(fb); return; }   // o Diretor de Fabrico: Hoje · + · Fábrica; o Pessoal e a conta no círculo
    var ob = rh ? dest('ausencias', 'cal', 'Ausências', irAusencias, c.vista === 'v-ausencias') : cmp ? dest('chegar', 'camiao', 'A chegar', irChegar, c.vista === 'v-chegar') : com ? dest('propostas', 'guia', 'Orçamentos', function () { irPropostas(); }, c.vista === 'v-propostas') : dest('obras', 'obra', 'Obras', irObras, c.vista === 'v-obras'); ob.id = rh ? 'b-ausencias' : cmp ? 'b-chegar' : com ? 'b-propostas' : 'b-obras'; n.appendChild(ob);
    if (dp || com) return;   // o Pessoal e a conta: no círculo das iniciais (contaTopo)
    var naConta = c.vista === 'v-pessoal' || c.vista === 'v-conta';
    if (ve.pessoal) {
      var pe = dest('pessoal', 'pessoa', 'Pessoal', irConta, naConta); pe.id = 'b-pessoal';
      if (pessoalEmBreve()) pe.setAttribute('data-embreve', '1');   // abre o ecrã da conta, que diz porquê (antes: «Em breve» sem abrir)
      n.appendChild(pe);
      return;
    }
    var s = sessao(), conta = dest('conta', null, 'Conta', irConta, naConta); conta.id = 'b-conta';
    conta.setAttribute('aria-label', 'Conta' + (s && s.nome ? ': ' + s.nome : ''));
    var av = el('span', 'mv-av-n', M.iniciais(s && s.nome) || '·'); av.setAttribute('aria-hidden', 'true'); conta.insertBefore(av, conta.firstChild);
    n.appendChild(conta);
  }

  // ── Folha genérica (o <dialog> #folha-casca, com o mecanismo das folhas de app.js) ──
  function folha(o) {
    var d = $('folha-casca');
    d.className = 'mv-folha' + (o.alta ? ' alta' : '') + (o.b ? ' mvb-folha' : ''); d.removeAttribute('data-dono');
    d.style.top = ''; d.style.maxHeight = ''; d.style.height = '';   // a folha de antes podia estar colada ao topo pelo teclado (app.js); a nova sobe do fundo
    d.removeAttribute('data-dia');   // quem a abre marca-a de novo (bloqueios-ecra.js redesenha só a sua)
    // o.b (9 dez 2026, entrega 2 do material): a folha da direcção B (guia 13b, «Folha»): os cantos, o título e o subtítulo de B
    $('fx-t').textContent = o.titulo; $('fx-t').className = o.b ? 'mvb-folha-tit' : ''; var s = $('fx-s'); s.textContent = o.sub || ''; s.hidden = !o.sub; s.className = o.b ? 'mvb-folha-sub' : '';
    d._segura = o.segura || null;   // o.segura (revisão de 9 dez 2026, C1): fechar pela pessoa com trabalho por enviar pergunta antes (app.js)
    var cc = limpar($('fx-c')), p = limpar($('fx-p'));
    if (o.corpo) o.corpo(cc);
    p.hidden = !o.pe; if (o.pe) o.pe(p);
    A.abrirFolha(d, o.foco ? o.foco() : $('fx-t'), o.depois || null);
    return d;
  }
  function fecharFolha(depois) { A.fecharFolha($('folha-casca'), depois); }
  function linhaOp(nomeIc, titulo, desc, extra) {
    var b = bt('mv-op'), i = el('span', 'mv-obra-ic'); i.appendChild(ic(nomeIc)); b.appendChild(i);
    var t = el('span', 'mv-op-t'); t.appendChild(el('span', 'mv-op-l', titulo)); if (desc) t.appendChild(el('span', 'mv-op-d', desc)); b.appendChild(t);
    if (extra) b.appendChild(extra);
    return b;
  }

  // ── Aviso (toast), com Desfazer ou com uma acção ──
  var tToast = null, toastAtual = null, toastEspera = null;
  /** Revisão (C1): um aviso só informativo (sem Desfazer nem acção) não tira o lugar a um com Desfazer: espera que ele
      acabe (fica só o último). Um aviso com Desfazer novo continua a fechar o anterior (que segue, pelo aoFim). */
  function toast(texto, o) {
    o = o || {};
    if (!o.desfazer && !o.acao && toastAtual && toastAtual.desfazer) { toastEspera = { texto: texto, o: o }; return; }
    if (toastAtual) { var ant = toastAtual; toastAtual = null; clearTimeout(tToast); if (ant.aoFim) ant.aoFim(); }
    var t = $('toast'); limpar(t); t.appendChild(el('span', null, texto));
    if (o.acao) { var b2 = bt('', o.acao.rot); b2.addEventListener('click', function () { toastAtual = null; clearTimeout(tToast); esconderToast(); o.acao.fn(); }); t.appendChild(b2); }   // a acção antes do Desfazer (protótipo: «Feito · Foto do depois · Desfazer»)
    if (o.desfazer) { var b = bt('', 'Desfazer'); b.addEventListener('click', function () { var a = toastAtual; toastAtual = null; clearTimeout(tToast); esconderToast(); if (a && a.desfazer) a.desfazer(); toastSeguinte(); }); t.appendChild(b); }
    t.hidden = false;
    if (semMov()) t.classList.add('on'); else requestAnimationFrame(function () { t.classList.add('on'); });
    toastAtual = o;
    tToast = setTimeout(function () { var a = toastAtual; toastAtual = null; esconderToast(); if (a && a.aoFim) a.aoFim(); toastSeguinte(); }, o.ms || 5000);
  }
  function toastSeguinte() { var x = toastEspera; toastEspera = null; if (x) toast(x.texto, x.o); }
  /** Revisão (A1): larga o aviso de um comando (sem correr o aoFim dele, que voltava a pôr o comando a seguir). */
  function largarToastDe(itemId) { if (toastAtual && toastAtual.itemId === itemId) { toastAtual = null; clearTimeout(tToast); esconderToast(); } }
  /** Ao mudar de ecrã sai o aviso que só informava (o que tem Desfazer fica até acabar). */
  function tirarToast() { toastEspera = null; if (toastAtual && toastAtual.desfazer) return; var a = toastAtual; toastAtual = null; clearTimeout(tToast); var t = $('toast'); if (t && !t.hidden) esconderToast(); if (a && a.aoFim) a.aoFim(); }
  function esconderToast() { var t = $('toast'); t.classList.remove('on'); setTimeout(function () { if (!toastAtual) t.hidden = true; }, semMov() ? 0 : 200); }

  // ── O que esta pessoa regista (23 dez 2026, protótipo «acertos» aprovado pelo Pedro): UMA lista, a mesma no «+», nos botões
  // redondos e no cartão «Registar» do Hoje. O perfil vem do servidor (`registar` do «Por validar», movelFatia2.js); sem ele (a Edge
  // de antes, o encarregado, a conta externa) fica tudo, como estava. O Diretor de Fabrico, o armazém, o chefe e o operário têm as suas. ──
  var REGISTOS = { ocorrencia: ['alerta', 'Ocorrência', 'Algo errado em obra · vai para a triagem'], diario: ['diario', 'Diário de obra', 'Homens, trabalhos e fotos do dia'],
    tf: ['falta', 'Trabalho em falta', 'Foto, o que falta e onde'], bc: ['obra', 'Bloqueio do cliente', 'O que precisamos do cliente, foto e onde'],
    pm: ['caixa', 'Pedir material', 'O que precisas e até quando'], ent: ['guia', 'Entrega', 'A guia do material que chegou'] };   // a Entrega sem pedido (10 dez 2026)
  /** { sempre, obras } ou null (tudo). O RH, as Compras, o Comercial e o Diretor de Produção sabem-se sem o servidor novo: só a
      Ocorrência e, nas obras que são suas (as do Hoje de todas), tudo. Sem se saber quais são, fica como estava. */
  function permissoes() {
    if (encarregado() || c.externa || !VA) return null;
    var p = VA.registar(); if (p) return p;
    var l = modoRH() || modoCMP() || modoCOM() || modoDP() ? obrasTodas() : null; if (!l) return null;
    p = { sempre: ['ocorrencia'], obras: {} }; l.forEach(function (o) { p.obras[o.id] = Object.keys(REGISTOS); });
    return p;
  }
  function podePerfil(k, ob) { var p = permissoes(); return !p || self.DoeMovelVal.podeRegistar(p, k, ob); }
  /** Pode registar `k` (nesta obra; sem obra, em alguma)? O servidor serve-o e o perfil tem-no; um rascunho começado continua-se sempre. */
  function podeReg(k, ob) {
    if (k === 'ocorrencia') return (tem('ocorrencia') || !tem('diario')) && podePerfil(k, ob);
    if (k === 'diario') { var dia = hojeDia().dia; return tem('diario') && (podePerfil(k, ob) || obras().some(function (o) { return (!ob || o.id === ob) && !!c.rascunhos[idRascunho(o.id, dia)]; })); }
    if (k === 'tf') return !!TE && TE.disponivel() && (podePerfil(k, ob) || TE.temRascunho());
    if (k === 'bc') return !!BE && BE.disponivel() && (podePerfil(k, ob) || BE.temRascunho());
    if (k === 'pm') return !!ME && ME.disponivel() && podePerfil(k, ob);
    return k === 'ent' && podePerfil(k, ob) && !!(ME && ME.entLivreDisponivel && ME.entLivreDisponivel(obraReg('ent', ob)));
  }
  /** As obras em que se pode registar `k` (os formulários só deixam escolher estas). */
  function obrasReg(k) { return obras().filter(function (o) { return podePerfil(k, o.id); }); }
  /** As obras que o diário deixa escolher (o «Trocar» e a folha): a de agora e as minhas com ele aberto. */
  function obrasDiario(atual) { return obrasReg('diario').filter(function (o) { return o.id === atual || aberta(o.id); }); }
  /** A obra com um rascunho do diário de hoje: a que se está a ver, senão outra ('' = nenhuma; um anular por enviar não conta). */
  function obraRascunho() {
    var a = obraHoje(), dia = hojeDia().dia, l = obras().filter(function (o) { return !!c.rascunhos[idRascunho(o.id, dia)] && !anularPorEnviar(o.id, dia); });
    return l.length ? (l.some(function (o) { return o.id === a; }) ? a : l[0].id) : '';
  }
  /** A obra em que o registo abre: a pedida (`ob`) ou a que se está a ver e, se nela não pode, a primeira em que pode. O diário, sem obra
      pedida, continua primeiro o rascunho de hoje, na obra dele. */
  function obraReg(k, ob) { var r = k === 'diario' && !ob ? obraRascunho() : ''; if (r) return r; var a = ob || obraHoje(), l = obrasReg(k); return !l.length || l.some(function (o) { return o.id === a; }) ? a : l[0].id; }

  // ── Registar (o «+») ──
  /** O chefe de equipa do Fabrico: o dia da equipa e a Ocorrência (com a OP). Sem a lista das OPs (a Edge de antes), só o dia. */
  function abrirRegistarChefe() {
    var f = OP && podeReg('ocorrencia') ? OP.fabrica() : null;
    if (!f) { FA.abrirRegistar(); return; }
    folha({ titulo: 'Registar', corpo: function (cc) {
      var bd = linhaOp('relogio', 'Registar o dia da equipa', 'Quem esteve e em que OP'); bd.setAttribute('data-reg', 'dia');
      bd.addEventListener('click', function () { FA.abrirRegistar(); }); cc.appendChild(bd);   // na mesma folha, como a Entrega
      var bo = linhaOp('alerta', 'Ocorrência', 'Algo errado na fábrica · escolhes a OP', A.temRascunho() ? el('span', 'mv-rasc', 'Rascunho') : null); bo.setAttribute('data-reg', 'ocorrencia');
      bo.addEventListener('click', function () { A.fecharFolhas(true); abrir('v-registo', false, true); }); cc.appendChild(bo);
      if (!f.registar) { var p = el('p', 'mv-folha-txt', 'O servidor ainda não recebe as ocorrências da fábrica: a tua fica guardada neste telemóvel e segue quando ele estiver pronto.'); p.id = 'fbc-porinst-oc'; cc.appendChild(p); }
    } });
  }
  function abrirRegistar() {
    if (modoChefe()) { abrirRegistarChefe(); return; }
    if (modoAR()) { AR.abrirRegistar(); return; }   // o armazém: Receber, Enviar e Ocorrência
    var df = modoDF(), ops = (df ? ['ocorrencia'] : Object.keys(REGISTOS)).filter(function (k) { return podeReg(k); }).map(function (k) { return [k].concat(REGISTOS[k]); });
    if (df) {   // o Diretor de Fabrico (revisão de 17 dez 2026): sem obras, a Ocorrência; entrega 2, fatia 1: a Paragem (com `comandos`)
      var par = DF.podeMudar(), pe = DF.podeRegistar() && !!FA && FA.disponivel();   // fatia 3 (18 dez 2026): Registar por equipa, só com a SQL de 18 dez e a funcionalidade `fabrico`
      folha({ titulo: 'Registar', corpo: function (cc) {
        if (pe) {
          var be = linhaOp('relogio', 'Registar por equipa', 'O dia de qualquer equipa do Fabrico · fica em nome dela, com o teu nome'); be.setAttribute('data-reg', 'equipa');
          be.addEventListener('click', function () { FA.abrirPorEquipa(DF.equipasRegisto()); });
          cc.appendChild(be);
        }
        if (par) {
          var bp = linhaOp('pausa', 'Paragem', 'Bloquear uma OP, com motivo · ou retomar uma bloqueada'); bp.setAttribute('data-reg', 'paragem');
          bp.addEventListener('click', function () { DF.abrirParagemEscolha(); });
          cc.appendChild(bp);
        }
        ops.forEach(function (o) {
          var b = linhaOp(o[1], o[2], o[3], A.temRascunho() ? el('span', 'mv-rasc', 'Rascunho') : null); b.setAttribute('data-reg', o[0]);
          b.addEventListener('click', function () { A.fecharFolhas(true); abrir('v-registo', false, true); });
          cc.appendChild(b);
        });
        // o que ainda não está instalado diz-se; o que já existe não se promete
        var falta = (pe ? [] : ['registar por equipa']).concat(par ? [] : ['paragem']);
        if (falta.length) { var nt = el('p', 'mv-folha-txt mv-embreve-f', falta.join(' e ').replace(/^./, function (x) { return x.toUpperCase(); }) + ': em breve.'); nt.id = 'fx-df-embreve'; cc.appendChild(nt); }
      } });
      return;
    }
    // Férias, faltas e despesas vivem SÓ no separador Pessoal (pedido do Pedro, repetido a 25 nov): o «+» é o registo de obra.
    folha({ titulo: 'Registar', corpo: function (cc) {
      if (modoCOM()) COM.opcoes().forEach(function (o) { var bn = linhaOp(o[0], o[1], o[2]); bn.setAttribute('data-reg', o[3]); bn.addEventListener('click', o[4]); cc.appendChild(bn); });   // na mesma folha, como a Entrega
      ops.forEach(function (o) {
        var extra = null;
        if (o[0] === 'ocorrencia' && A.temRascunho()) extra = el('span', 'mv-rasc', 'Rascunho');
        if (o[0] === 'diario') { var od = obraReg('diario'), e = estadoDiarioHoje(od); if (!aceitaNovo(od, hojeDia().dia) && !e.meu && !e.pend && !e.rascunho) extra = el('span', 'mv-rasc neu', 'Fechado'); else if (e.anulando) extra = el('span', 'mv-rasc', 'Anulado, por enviar'); else if (e.rascunho) extra = el('span', 'mv-rasc', 'Rascunho'); else if (e.pend) extra = el('span', 'mv-rasc', 'Por enviar'); else if (e.meu) extra = el('span', 'mv-rasc neu', 'Feito'); }
        if ((o[0] === 'tf' && TE.temRascunho()) || (o[0] === 'bc' && BE.temRascunho())) extra = el('span', 'mv-rasc', 'Rascunho');   // fecho da 2a: o «+» continua-o
        var b = linhaOp(o[1], o[2], o[3], extra); b.setAttribute('data-reg', o[0]);
        b.addEventListener('click', function () {
          // a Entrega sem pedido (10 dez 2026) é uma folha: abre-se NA MESMA folha do «+» (fechá-la antes deixava o «close» do <dialog>, que
          // chega depois, a esconder a folha nova: aberta, sem a classe «on», invisível)
          if (o[0] === 'ent') { ME.abrirGuiaLivre(obraReg('ent')); return; }
          A.fecharFolhas(true); if (o[0] === 'ocorrencia') abrir('v-registo', false, true); else if (o[0] === 'tf') TE.abrirForm(obraReg('tf'), { daFolha: true }); else if (o[0] === 'bc') BE.abrirForm(obraReg('bc'), { daFolha: true }); else if (o[0] === 'pm') ME.abrirForm(obraReg('pm'), { daFolha: true }); else abrirDiario(obraReg('diario'), false, true); });   // o ecrã fica no lugar da entrada da folha (abrirDeFolha do protótipo)
        cc.appendChild(b);
      });
      var emb = [[TE, 'tf', 'trabalho em falta'], [BE, 'bc', 'bloqueio do cliente'], [ME, 'pm', 'material']].filter(function (x) { return !(x[0] && x[0].disponivel()) && podePerfil(x[1]); }).map(function (x) { return x[2]; });   // a despesa é do Pessoal (separador próprio), não do «+»; a entrega não tem entrada no «+» (10 dez 2026: com `entregas-livres` tem a sua; sem ela, nasce do «Recebi» de um pedido)
      if (c.externa) emb = [];   // revisão da parte 4: uma conta externa não chega a nada da fatia 2 (contrato): não se lhe promete
      if (emb.length) cc.appendChild(el('p', 'mv-folha-txt mv-embreve-f', 'Em breve: ' + (emb.length > 1 ? emb.slice(0, -1).join(', ') + ' e ' : '') + emb[emb.length - 1] + '.'));
    } });
  }

  // ── Hoje ──
  function saudacao() { var h = new Date().getHours(); return h < 13 ? 'Bom dia' : (h < 20 ? 'Boa tarde' : 'Boa noite'); }
  function minhaFila() { return c.fila.filter(function (q) { return q.contaId === contaId() && q.estado !== 'entregue' && !c.apagar[q.id]; }); }
  // ── Revisão de 3 dez 2026 (C): um comando de bloqueio ou de material ENTREGUE continua a descontar-se no Hoje («Precisa de ti»
  // e a faixa do material) até uma leitura do Hoje pedida depois da entrega: sem isto, ao sair da fila a linha voltava com os
  // números de antes. Guarda-se na cache da conta (cache.tiEntregues), para valer também numa página reaberta sem rede. ──
  var TI_ENTREGUE = { bc: ['confirmar'], pm: ['aceitar', 'recusar', 'reabrir', 'visto', 'recebi', 'problema'], ent: ['criar'] };   // ent (entrega 2): a Entrega recebe as linhas dos pedidos `pmIds`
  var TI_ENTREGUE_MS = 2 * 864e5, TI_ENTREGUE_MAX = 200;   // revisão de 3 dez 2026: sem leituras do Hoje (fatia 1) a lista não cresce sem fim
  function entreguesVivos() { var ch = cache(), l = Array.isArray(ch.tiEntregues) ? ch.tiEntregues : [], limite = Date.now() - TI_ENTREGUE_MS, v = l.filter(function (x) { return x && x.em > limite; }).slice(-TI_ENTREGUE_MAX); if (v.length !== l.length) ch.tiEntregues = v; return v; }
  function marcarEntregue(q) {
    if (!q || !TI_ENTREGUE[q.tipo] || TI_ENTREGUE[q.tipo].indexOf(q.accao) < 0) return;
    var ch = cache(); ch.tiEntregues = entreguesVivos().slice(-(TI_ENTREGUE_MAX - 1));
    ch.tiEntregues.push({ tipo: q.tipo, accao: q.accao, registoId: q.registoId, obraId: q.obraId, em: Date.now(), pmIds: Array.isArray(q.pmIds) ? q.pmIds.slice(0, 10) : undefined });
    gravarCache();
  }
  /** Uma leitura do Hoje pedida em t0 (ms) já traz o que se entregou antes dela, nas obras que trouxe; o que tem mais de 2 dias sai. */
  function podarEntregues(data, t0) {
    var ch = cache(), l = ch.tiEntregues; if (!Array.isArray(l) || !l.length) return;
    var ids = ((data && data.obras) || []).map(function (o) { return String(o.id); }), limite = Date.now() - TI_ENTREGUE_MS;
    ch.tiEntregues = l.filter(function (x) { return x && x.em > limite && !(x.em < t0 && ids.indexOf(String(x.obraId)) >= 0); });
  }
  /** O que o Hoje ainda não reflecte: os comandos desta conta na fila (o estado diz se está parado: H.precisaDeTi ignora-o) e
      os entregues desde a última leitura. */
  function pendentesHoje() {
    var l = minhaFila().map(function (q) { return { tipo: q.tipo, accao: q.accao, registoId: q.registoId, obraId: q.obraId, estado: q.estado, pmIds: q.pmIds }; });
    entreguesVivos().forEach(function (x) { l.push({ tipo: x.tipo, accao: x.accao, registoId: x.registoId, obraId: x.obraId, estado: 'entregue', pmIds: x.pmIds }); });
    return l;
  }
  function porEnviar() {
    var minhas = minhaFila(), oc = A.ocorrenciasPorEnviar();
    return { diarios: minhas, ocorrencias: oc.pend, alheias: oc.alheios, alheiosDia: c.fila.filter(function (q) { return q.contaId && q.contaId !== contaId() && q.estado !== 'entregue'; }), rascunho: oc.rascunho,
      erros: minhas.filter(function (q) { return q.estado === 'parado'; }).length + oc.pend.filter(function (r) { return r.parado; }).length,
      total: minhas.length + oc.pend.length };
  }
  /** O meu diário de hoje nesta obra: aceite pelo servidor (meu), na fila (pend), ou em rascunho. */
  function estadoDiarioHoje(ob) {
    var hd = hojeDia(), ch = cache();
    var pend = minhaFila().filter(function (q) { return q.tipo !== 'diario-cmd' && q.obraId === ob && q.dia === hd.dia && q.estado === 'a-enviar'; }).pop() || null;
    var anul = anularPorEnviar(ob, hd.dia);   // revisão (C3): um anular por enviar: o de hoje conta como «anulado, por enviar»
    if (anul) return { meu: null, pend: null, anulando: anul, rascunho: c.rascunhos[idRascunho(ob, hd.dia)] || null };
    return { meu: D.meuDeHoje(ch, ob, hd.dia), pend: pend, rascunho: c.rascunhos[idRascunho(ob, hd.dia)] || null };
  }
  /** O anular deste dia que ainda não saiu (revisão C3). */
  function anularPorEnviar(ob, dia) { return minhaFila().filter(function (q) { return q.tipo === 'diario-cmd' && q.accao === 'anular' && q.obraId === ob && q.dia === dia && q.estado === 'a-enviar'; })[0] || null; }
  // ── O Hoje, direcção B «Marca» (V2, 7 dez 2026; protótipo DOEX-Movel-Visual-Direcoes-Prototipo.html, guia 13b): o herói em
  // petróleo (a marca e a conta, a data, a saudação, UM número: as pessoas em obra hoje, e as acções redondas) e, a subir
  // sobre ele, os cartões sem filete: os envios com erro, as faixas do sistema, «Precisa de ti» (o encarregado: «À tua
  // espera»), «Nesta obra» (uma obra, ou dentro de uma) ou «As minhas obras» (várias). O encarregado com o diário de hoje
  // por fazer vê-o no herói, com um só botão, e o cartão «Registar». Peças mvb- (estilo.css); hd- só o que é do Hoje.
  // Cada facto num só sítio: nada de pilha de cartões, gráfico, média nem «Em breve» (saíram a 7 dez 2026). ──
  function pessoasTxt(n) { return n === 1 ? 'pessoa' : 'pessoas'; }
  /** A data («Quinta, 12 nov») e, só quando é anormal, o estado dos dados: sem rede, sessão acabada, a leitura que falhou
      com rede («não atualizou»), dados de outro dia, a primeira leitura (ou a que se pediu ao tocar), «· N por enviar». Tocar actualiza (sem rede diz porquê; com a sessão
      acabada pede para entrar). pos: o código da obra (dentro de uma obra), depois do dia. */
  function dataHd(pos) {
    var hd = hojeDia(), ch = cache(), p = porEnviar(), d = el('p', 'mvb-heroi-data hd-data'), t = '';
    var lido = ch.lidoEm ? Date.parse(ch.lidoEm) : 0, dados = lido ? D.textoDados(ch.lidoEm, new Date()) : '';
    if (!c.lendo) c.lerPedido = false;
    if (!online()) t = lido ? 'sem rede · dados ' + dados : 'sem rede · ainda sem dados';
    else if (!A.sessaoValida()) t = lido ? 'sessão acabada · dados ' + dados : 'sessão acabada';
    else if (c.lendo && (!lido || c.lerPedido)) t = lido ? 'a atualizar…' : 'a ler…';
    else if (c.leituraOk === false && tem('diario')) t = lido ? 'não atualizou · dados ' + dados : 'não atualizou';   // com rede, a última leitura falhou (sinal fraco, servidor em baixo): tocar tenta outra vez
    else if (lido && /^de /.test(dados)) t = 'dados ' + dados;
    else if (!lido && tem('diario')) t = 'ainda sem dados';
    var txt = D.textoDiaLongo(hd.dia) + (pos ? ' · ' + pos : ''), b = bt('hd-data-b');
    b.appendChild(document.createTextNode(txt));
    if (t) { b.appendChild(document.createTextNode(' · ')); b.appendChild(el('em', null, t)); }
    b.setAttribute('data-k', 'data');
    b.setAttribute('aria-label', txt + (t ? ' · ' + t : '') + (online() && !A.sessaoValida() ? '. Tocar para entrar outra vez' : '. Tocar para atualizar'));
    b.addEventListener('click', function () { if (!online()) { toast('Sem rede. Ficam os dados que já tinhas.'); return; } if (!A.sessaoValida()) { A.pedirLogin('Entra outra vez para atualizar o Hoje. O que tens por enviar fica guardado.'); return; } c.lerPedido = true; ler(true); });   // 30 nov 2026: «sessão acabada» sem nada por enviar não tinha Entrar
    d.appendChild(b);
    if (p.total && !p.erros && A.sessaoValida()) { var f = bt('hd-data-b'); f.appendChild(el('em', null, '· ' + p.total + ' por enviar')); f.setAttribute('data-k', 'por-enviar'); f.addEventListener('click', function () { abrir('v-fila'); }); d.appendChild(f); }
    return d;
  }
  /** A obra do Hoje no herói (uma obra): o nome (o código só para o leitor de ecrã); a quem tem várias permitidas, tocar troca. */
  function obraChip() {
    var o = obraDe(obraHoje()); if (!o) return null;
    var varias = obras().length > 1, b = varias ? bt('mvb-heroi-chip hd-obra') : el('p', 'mvb-heroi-chip hd-obra');
    b.appendChild(ic('obra')); b.appendChild(el('span', null, o.nome || o.codigo || ''));
    if (!varias) return b;
    b.appendChild(ic('chevB')); b.setAttribute('data-k', 'obra'); b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-label', 'Obra: ' + (o.nome || '') + (o.codigo ? ' (' + o.codigo + ')' : '') + '. Trocar de obra');
    b.addEventListener('click', function () { folhaObras('hoje'); });
    return b;
  }
  /** A série dos 7 dias: a da obra pelo servidor (M3) ou, sem ela, os meus registos aceites (sem afirmar «sem diário»). */
  function serieDe(ob) {
    var ch = cache(), hd = hojeDia(), e = estadoDiarioHoje(ob), pendTot = e.pend ? D.totalHomens(e.pend.equipas) : 0, ds = ch.dias[ob];
    if (ds && ds.data) {
      var so = D.serieObra(ds.data, hd.dia, feriados(), pendTot), h6 = so[6];
      if (!h6.tem && e.meu) {   // os dias da obra foram lidos antes de o meu de hoje entrar: o de hoje é o meu, aceite
        var hh = (ch.hist || []).filter(function (x) { return x.obraId === ob && x.dia === hd.dia && !x.soEquipas; })[0], ds2 = hh ? D.doeESub(hh.equipas) : { doe: e.meu.total, sub: 0 };
        Object.assign(h6, { tem: true, doe: ds2.doe, sub: ds2.sub, total: ds2.doe + ds2.sub, registos: 1, meu: { totalHomens: e.meu.total }, conhecido: true, pend: 0 });
      }
      return { s: so, obra: true, lidoEm: ds.lidoEm };
    }
    var pn = temHojeMv() ? H.obraNaCopia(ch, ob) : null;   // fatia 2a: sem os 14 dias, os 7 da leitura do Hoje (os da obra)
    if (pn) return { s: modeloDe(pn.o).serie, obra: true, lidoEm: pn.lidoEm };
    var loc = D.serie7(ch, ob, hd.dia).map(function (x) { return Object.assign(x, { conhecido: x.tem, feriado: feriados()[x.dia] || '', pend: x.hoje && !x.tem ? pendTot : 0 }); });
    return { s: loc, obra: false };
  }
  /** O gráfico dos 7 dias: desde 7 dez 2026 só o do ecrã «Diário · 7 dias» (o Hoje deixou de ter gráfico e média). grande:
      as colunas altas (--mv-g7-hg) e o dia abreviado por baixo; medOpc: a média a mostrar (null = sem média; sem ela, a de
      sempre, D.media, dos dias com registo). */
  function graf7(serie, grande, medOpc) {
    var max = Math.max(8, Math.max.apply(null, serie.map(function (x) { return Math.max(x.total, x.pend || 0); })));
    var med = medOpc === undefined ? D.media(serie) : (medOpc || 0), var_ = '--mv-g7-h' + (grande ? 'g' : '');
    var alt = function (v) { return 'calc((var(' + var_ + ') - var(--mv-g7-rot)) * ' + (v / max).toFixed(3) + ')'; };
    var util = function (x) { return !x.fds && !x.feriado; };
    var rot = 'Homens nos últimos 7 dias: ' + serie.map(function (x) { return D.textoDiaCurto(x.dia) + ' ' + (x.tem ? x.total + ' (' + x.doe + ' DOE, ' + x.sub + ' subempreiteiros)' : (x.pend ? x.pend + ' por enviar' : (x.hoje ? 'por fazer' : (x.feriado ? 'feriado' : (x.fds ? 'fim de semana' : (x.conhecido ? 'sem diário' : 'sem dados')))))); }).join(', ') + (med ? '. Média ' + Math.round(med) + '.' : '');
    var w = el('span', 'mv-g7' + (grande ? ' g' : '')); w.setAttribute('role', 'img'); w.setAttribute('aria-label', rot);
    var a = el('span', 'mv-g7-a'), dias = el('span', 'mv-g7-d'); dias.setAttribute('aria-hidden', 'true');
    serie.forEach(function (x, i) {
      var col = el('span', 'mv-g7-c' + (util(x) ? '' : ' fds') + (x.hoje ? ' hoje' : '')); col.style.setProperty('--i', String(i));
      if (x.tem) {
        col.appendChild(el('b', null, String(x.total)));
        if (x.sub) { var s = el('i', 'sub'); s.style.height = alt(x.sub); col.appendChild(s); }
        if (x.doe) { var dd = el('i', 'doe'); dd.style.height = alt(x.doe); col.appendChild(dd); }
      } else if (x.pend) { col.appendChild(el('b', null, String(x.pend))); var pe = el('i', 'por'); pe.style.height = alt(x.pend); col.appendChild(pe); }
      else if (x.hoje && util(x)) { col.appendChild(el('b', null, '?')); var pp = el('i', 'por'); pp.style.height = alt(med || max / 2); col.appendChild(pp); }
      else if (util(x) && x.conhecido) { col.appendChild(el('b', 'sem', '')); col.appendChild(el('i', 'sem')); }
      a.appendChild(col);
      dias.appendChild(el('span', x.hoje ? 'hoje' : (util(x) ? '' : 'fds'), grande ? D.diaCurto(x.dia) : D.inicialDia(x.dia)));
    });
    if (med) { var m = el('span', 'mv-g7-m'); m.setAttribute('aria-hidden', 'true'); m.style.bottom = alt(med); a.appendChild(m); }
    w.appendChild(a); w.appendChild(dias);
    return w;
  }
  function faixaEl(cls, nomeIc, forte, resto, botao, fn, id) {
    var f = botao ? bt('mv-faixa ' + cls + ' mv-faixa-toda') : el('div', 'mv-faixa ' + cls);
    if (!botao) f.setAttribute('role', 'status');
    if (id) f.id = id;
    f.appendChild(ic(nomeIc)); var t = el('span', 'mv-faixa-t'); t.appendChild(el('b', null, forte)); if (resto) t.appendChild(document.createTextNode(' ' + resto)); f.appendChild(t);
    if (botao) { f.appendChild(el('span', 'mv-faixa-b', botao)); f.addEventListener('click', fn); }
    return f;
  }
  /** O Hoje: o da fatia 2a (uma obra ou várias, pela leitura única) ou, sem ele no servidor, o da fatia 1. Desenha-se fora do
      documento e troca-se de uma vez; o foco fica onde estava (cada elemento que o pode ter leva data-k) e, se esse já não
      existir, vai para a saudação: um redesenho nunca deixa o foco perdido. */
  function desenharHoje() {
    var v = $('v-hoje'); if (!v) return;
    navSeMudou();   // o «aprovaNivel3» chega com a leitura do «Por validar»; o chefe, com a do Fabrico
    var ae = document.activeElement, dentro = !!(ae && ae !== v && v.contains(ae)), k = dentro ? ae.getAttribute('data-k') : null, modo = modoHoje();
    var tmp = el('div');
    if (modo === 'chefe') desenharChefe(tmp); else if (modo === 'df') desenharDF(tmp); else if (modo === 'rh') desenharRH(tmp); else if (modo === 'compras') desenharPerfil(tmp, 'compras', CMP); else if (modo === 'comercial') desenharPerfil(tmp, 'comercial', COM); else if (modo === 'operario') desenharPerfil(tmp, 'operario', OP); else if (modo === 'armazem') desenharPerfil(tmp, 'armazem', AR); else if (modo === 'validar') desenharValidar(tmp); else if (modo === 'f1') desenharHojeF1(tmp); else desenharHojeMv(tmp, modo);
    v.className = tmp.className; if (tmp.hasAttribute('data-hd')) v.setAttribute('data-hd', tmp.getAttribute('data-hd')); else v.removeAttribute('data-hd');
    limpar(v);
    while (tmp.firstChild) v.appendChild(tmp.firstChild);
    if (dentro) { var x = (k && v.querySelector('[data-k="' + k + '"]')) || $('h-hola'); if (x && x !== document.activeElement) A.focar(x); }
  }
  /** O herói, a parte de todos os modos: a barra (o logótipo claro ou, dentro de uma obra, «‹ Hoje»; a conta à direita), a
      obra (uma obra), a data e a saudação (ou o nome da obra). o: { volta, titulo, pos, obra } */
  function heroiBase(v, o) {
    var s = sessao(), h = el('div', 'mvb-heroi hd-heroi'), barra = el('div', 'mvb-heroi-barra');
    if (o.volta) {   // dentro de uma obra (várias obras): «‹ Hoje» volta ao Hoje de todas, com o foco na obra de onde se veio
      var vb = bt('hd-volta'); vb.appendChild(ic('chevE')); vb.appendChild(document.createTextNode('Hoje'));
      vb.setAttribute('data-k', 'volta'); vb.setAttribute('aria-label', 'Voltar ao Hoje de todas as obras'); vb.addEventListener('click', o.volta); barra.appendChild(vb);
    } else { var lg = el('img', 'hd-logo'); lg.src = 'logo-doex-escuro.png'; lg.alt = 'DOEX'; lg.width = 154; lg.height = 40; barra.appendChild(lg); }   // o logótipo de marcas claras, nos dois temas
    var av = contaTopo(); if (av) barra.appendChild(av);
    h.appendChild(barra);
    if (o.obra) { var oc = obraChip(); if (oc) h.appendChild(oc); }
    h.appendChild(dataHd(o.pos));
    var h1 = el('h1', 'mvb-heroi-tit', o.titulo || (saudacao() + (s && s.nome ? ', ' + primeiroNome(s.nome) : '')));
    h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', ''); h1.id = 'h-hola';
    h.appendChild(h1);
    v.appendChild(h);
    return h;
  }
  /** O número do herói. x: { n, t, est, ocre } → «38 pessoas em obra hoje», «– diário por fazer» (est a ocre quando pede
      acção). fn: numa obra, um botão que abre os 7 dias. */
  function numHd(x, fn) {
    var w = fn ? bt('mvb-heroi-num hd-num') : el('p', 'mvb-heroi-num hd-num'), n = el('b', null, x.n), sp = el('span');
    if (x.n === '–') n.setAttribute('aria-hidden', 'true');
    w.appendChild(n);
    if (x.t) sp.appendChild(document.createTextNode(x.t));
    if (x.est) { if (x.t) sp.appendChild(document.createTextNode(', ')); sp.appendChild(x.ocre ? el('em', null, x.est) : document.createTextNode(x.est)); }
    w.appendChild(sp);
    if (fn) {
      w.id = 'b-diario7'; w.setAttribute('data-k', 'diario7'); sp.appendChild(ic('chev'));   // a seta no fim do texto, na mesma linha
      w.setAttribute('aria-label', (x.n === '–' ? '' : x.n + ' ') + [x.t, x.est].filter(Boolean).join(', ') + '. Ver os 7 dias');
      w.addEventListener('click', fn);
    }
    return w;
  }
  /** O número de uma obra: o diário de hoje (da obra, ou o meu aceite; o meu por enviar), NUNCA o de ontem. m: o modelo do
      Hoje da 2a (null na fatia 1). porFazer: o mesmo que m.porFazer (aberta, dia útil, sem diário nem por enviar). */
  function numeroObra(ob, m) {
    var hd = hojeDia(), e = estadoDiarioHoje(ob), h = m ? m.serie[6] : serieDe(ob).s[6];
    var util = m ? m.util : D.diaUtil(hd.dia, feriados()), fech = m ? m.fechado : !aberta(ob);
    if (e.anulando) return { n: '–', est: 'anulado, por enviar', ocre: true };
    var tot = h.tem ? h.total : (e.meu ? e.meu.total : null);
    if (tot != null) return { n: String(tot), t: pessoasTxt(tot) + ' em obra hoje' };
    if (e.pend) { var pn = m ? m.pend : D.totalHomens(e.pend.equipas); return { n: String(pn), t: pessoasTxt(pn) + ' em obra hoje', est: 'por enviar', ocre: true }; }
    if (fech) return { n: '–', est: 'diário fechado' };
    if (!util) return { n: '–', est: h.feriado ? 'feriado' : 'fim de semana' };
    if (tem('diario') && !podeReg('diario', ob)) return { n: '–', est: 'sem diário hoje' };   // quem não o faz não o tem por fazer
    return { n: '–', est: 'diário por fazer', ocre: true, porFazer: true };
  }
  /** O número de várias obras: a soma das que têm o diário de hoje (ou o meu por enviar), «em N obras» = só as que entram nela.
      Sem nenhum registo hoje, «–» com uma legenda neutra: as obras por fazer dizem-se nas linhas de «As minhas obras» (um
      facto, um sítio); o encarregado vê-as no herói (desenharVarias). */
  function numeroVarias(ms) {
    var hd = hojeDia(), ab = ms.filter(function (m) { return !m.fechado; });
    if (!ab.length) return { n: '–', est: 'diário fechado' };
    var conta = ab.filter(function (m) { return (m.tem || m.pend) && !estadoDiarioHoje(m.id).anulando; });
    if (conta.length) {
      var n = conta.reduce(function (a, m) { return a + (m.tem ? m.homensHoje : m.pend); }, 0), pe = conta.filter(function (m) { return !m.tem; }).length;
      return { n: String(n), t: pessoasTxt(n) + ' em obra hoje, em ' + conta.length + (conta.length === 1 ? ' obra' : ' obras'), est: pe ? pe + ' por enviar' : '', ocre: true };
    }
    if (!D.diaUtil(hd.dia, feriados())) return { n: '–', est: feriados()[hd.dia] ? 'feriado' : 'fim de semana' };
    return { n: '–', t: 'pessoas em obra: ainda sem registos hoje' };
  }
  /** «Ontem: 12 pessoas, 8 da DOE.» (com o dia real: «A 10 nov: …»): o último dia com diário antes de hoje (o da obra; sem
      ele, o meu). Sem nenhum: «Sem diário nos últimos 7 dias.» só quando a página tem os dias da obra; sem eles (a fatia 1
      sem os dias, só os meus registos) não sabe e diz a frase verdadeira de antes. */
  function ontemTxt(ob, m) {
    var hd = hojeDia(), sd = m ? { s: m.serie, obra: true } : serieDe(ob), s = sd.s, u = null;
    for (var k = s.length - 2; k >= 0 && !u; k--) if (s[k].tem) u = { dia: s[k].dia, total: s[k].total, doe: s[k].doe };
    if (!u) { var uh = D.ultimoComRegisto(cache(), ob, hd.dia); if (uh) { var su = D.doeESub(uh.equipas); u = { dia: uh.dia, total: su.doe + su.sub, doe: su.doe }; } }
    if (!u) return sd.obra ? 'Sem diário nos últimos 7 dias.' : 'Ainda sem registos teus nesta obra.';
    return (D.difDias(u.dia, hd.dia) === 1 ? 'Ontem' : 'A ' + D.textoDiaMes(u.dia)) + ': ' + u.total + ' ' + pessoasTxt(u.total) + ', ' + u.doe + ' da DOE.';
  }
  /** O Diário das acções redondas: com várias obras, «Continuar» com um rascunho de hoje, a folha das obras por fazer (o
      ponto ocre); numa obra, «Continuar» com o rascunho. Sem isso abre o diário (abrirDiario: com a obra fechada, a folha
      «O diário desta obra está fechado»). soPorFazer (o botão do herói do encarregado): o rascunho só conta numa obra ainda
      por fazer; senão o botão abria uma obra já registada (ou fechada) e escondia a que falta. */
  function diarioAcao(ctx, ob, soPorFazer) {
    var dia = hojeDia().dia;
    if (ctx.ms) {
      var pf = H.porFazer(ctx.ms).filter(function (m) { return !estadoDiarioHoje(m.id).anulando; });
      var r = (soPorFazer ? pf : ctx.ms).filter(function (m) { return !!c.rascunhos[idRascunho(m.id, dia)] && !estadoDiarioHoje(m.id).anulando; })[0];
      if (r) return { rot: 'Continuar', aria: 'Continuar o diário de ' + (r.nome || r.codigo), fn: function () { abrirDiario(r.id); } };
      if (pf.length) return { rot: 'Diário', ponto: true, aria: pf.length + (pf.length === 1 ? ' diário por fazer' : ' diários por fazer'), fn: function () { folhaPorFazer(pf.map(function (m) { return m.id; })); } };
    }
    if (!ctx.ob) ob = obraReg('diario');   // só numa obra em que o tem
    if (c.rascunhos[idRascunho(ob, dia)] && !anularPorEnviar(ob, dia)) return { rot: 'Continuar', aria: 'Continuar o diário de hoje', fn: function () { abrirDiario(ob); } };
    return { rot: 'Diário', fn: function () { abrirDiario(ob); } };
  }
  /** As acções redondas, só as que a conta tem (as mesmas condições e funções do «+», abrirRegistar): Diário, Trabalho,
      Material, Ocorrência. ctx: { ob } (uma obra) ou { ms } (várias). cartao: o cartão «Registar» do encarregado (sem o
      Diário, que está no herói, e com os nomes inteiros). null = nenhuma. */
  function acoesHd(ctx, cartao) {
    var w = el('div', 'mvb-acoes hd-acoes' + (cartao ? ' claro' : '')), n = 0, ob = ctx.ob || obraHoje();
    var acao = function (k, nomeIc, rot, fn, o) {
      var b = bt('mvb-acao'), s = el('span'); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(nomeIc)); if (o && o.ponto) s.appendChild(el('i'));
      b.appendChild(s); b.appendChild(document.createTextNode(rot));
      b.setAttribute('data-k', (cartao ? 'rg-' : 'ac-') + k); b.setAttribute('data-reg', k); if (o && o.aria) b.setAttribute('aria-label', o.aria);
      b.addEventListener('click', fn); w.appendChild(b); n++;
    };
    if (!cartao && podeReg('diario', ctx.ob)) { var d = diarioAcao(ctx, ob); acao('diario', 'diario', d.rot, d.fn, d); }
    if (podeReg('tf', ctx.ob)) acao('tf', 'falta', cartao ? 'Trabalho em falta' : 'Trabalho', function () { TE.abrirForm(obraReg('tf', ob)); });
    if (podeReg('pm', ctx.ob)) acao('pm', 'caixa', cartao ? 'Pedir material' : 'Material', function () { ME.abrirForm(obraReg('pm', ob)); });
    if (podeReg('ocorrencia', ctx.ob)) acao('ocorrencia', 'alerta', 'Ocorrência', function () { abrir('v-registo'); });
    return n ? w : null;
  }
  /** O herói de uma obra (a fatia 1, uma obra, ou dentro de uma das várias): o número e as acções ou, ao encarregado com o
      diário de hoje por fazer, o diário no herói («O diário de hoje está por fazer.», o último dia e UM botão). ob '' = sem
      obras (só a marca, a data e a saudação). Devolve { h, enc }. o: o de heroiBase. */
  function heroiObra(v, ob, m, o) {
    var h = heroiBase(v, o);
    if (!ob) return { h: h, enc: false };
    var x = m || tem('diario') ? numeroObra(ob, m) : null, e = estadoDiarioHoje(ob);
    if (x && x.porFazer && encarregado() && tem('diario')) {
      var est = el('p', 'mvb-heroi-tit hd-estado'); est.appendChild(document.createTextNode('O diário de hoje está ')); est.appendChild(el('em', null, e.rascunho ? 'por acabar' : 'por fazer')); est.appendChild(document.createTextNode('.'));
      h.appendChild(est);
      h.appendChild(el('p', 'mvb-heroi-sub', ontemTxt(ob, m)));
      h.appendChild(ctaDiario(e.rascunho ? 'Continuar' : 'Fazer o diário', function () { abrirDiario(ob); }));
      return { h: h, enc: true };
    }
    if (x) h.appendChild(numHd(x, abrirDiario7));
    var ac = acoesHd({ ob: ob }); if (ac) h.appendChild(ac);
    return { h: h, enc: false };
  }
  /** O botão do diário no herói do encarregado (uma obra ou várias): «Fazer o diário» ou «Continuar». */
  function ctaDiario(rot, fn) {
    var b = bt('mvb-btn sobre hd-cta'); b.id = 'b-diario-fazer'; b.setAttribute('data-k', 'fazer');
    b.appendChild(ic('diario')); b.appendChild(document.createTextNode(rot)); b.addEventListener('click', fn);
    return b;
  }
  /** Por baixo do herói, a subir sobre ele: a coluna dos cartões. */
  function corpoHd(v) { var w = el('div', 'mvb-sobe hd-corpo'); v.appendChild(w); return w; }
  /** Os envios com erro: uma linha vermelha logo abaixo do herói, em todos os modos; abre «Por enviar». */
  function erroHd(w) {
    var p = porEnviar(); if (!p.erros) return;
    var cc = el('div', 'mvb-cartao hd-erro'), b = bt('mvb-linha'); b.id = 'b-erros'; b.setAttribute('data-k', 'erros');
    var s = el('span', 'mvb-selo neg'); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic('alerta')); b.appendChild(s);
    var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, p.erros + (p.erros === 1 ? ' envio com erro' : ' envios com erro'))); t.appendChild(el('small', null, 'Não chegaram: vê e tenta de novo')); b.appendChild(t);
    b.appendChild(ic('chev'));
    b.addEventListener('click', function () { abrir('v-fila'); });
    cc.appendChild(b); w.appendChild(cc);
  }
  /** Uma frase sozinha num cartão (sem obras; o Hoje desta obra ainda não está neste telemóvel). */
  function nadaHd(txt) { var cc = el('div', 'mvb-cartao hd-nada'); cc.appendChild(el('p', 'mv-nada', txt)); return cc; }
  /** Sem obras: o porquê. Numa conta de telemóvel cuja leitura da fábrica falhou não se sabe ainda (operario-ecra.js, semSaber). */
  function semObraTxt() { return (OP && OP.semSaber()) || (AR && AR.semSaber()) || 'Ainda não estás em nenhuma obra. Fala com o GP ou com o Diretor de Obra.'; }
  /** A primeira leitura: o lugar do número no herói e de duas ou três linhas por baixo, parados. */
  function esqueletoHd(h, w) {
    var n = el('div', 'mvb-heroi-num hd-sk'); n.setAttribute('aria-hidden', 'true'); n.appendChild(el('i', 'mv-sk hd-sk-n')); n.appendChild(el('i', 'mv-sk hd-sk-t')); h.appendChild(n);
    var cc = el('div', 'mvb-cartao hd-sk'); cc.setAttribute('aria-hidden', 'true'); w.setAttribute('aria-busy', 'true');
    for (var i = 0; i < 3; i++) { var l = el('div', 'mvb-linha'), t = el('span', 'mvb-linha-t'); l.appendChild(el('i', 'mv-sk mvb-selo')); t.appendChild(el('i', 'mv-sk w50')); t.appendChild(el('i', 'mv-sk w30')); l.appendChild(t); cc.appendChild(l); }
    w.appendChild(cc);
  }
  /** O cartão «Registar» do encarregado com o diário por fazer: Trabalho em falta, Pedir material, Ocorrência (os que tiver). */
  function registarHd(ob) {
    var ac = acoesHd({ ob: ob }, true); if (!ac) return null;
    var sec = el('section', 'mvb-cartao hd-reg'); sec.id = 'hd-reg'; sec.setAttribute('aria-labelledby', 'hd-reg-t');
    var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, 'Registar'); h2.id = 'hd-reg-t'; h.appendChild(h2); sec.appendChild(h);
    sec.appendChild(ac);
    return sec;
  }
  /** As faixas do sistema (sessão acabada, sessão antiga, rascunho de outro dia, servidor por preparar). false = sem
      obras (o Hoje fica por aqui). */
  function faixasSistema(v, semObras) {
    var s = sessao(), hd = hojeDia(), p = porEnviar();
    if (!A.sessaoValida() && p.total) v.appendChild(faixaEl('ama', 'relogio', p.total + ' por enviar', '· a sessão acabou: entra outra vez para seguirem', 'Entrar', function () { A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); }, 'b-faixa-sessao'));
    if (s && !Array.isArray(s.funcionalidades)) v.appendChild(faixaEl('nav', 'atual', 'Há novidades:', 'entra outra vez para veres o diário de obra', 'Entrar', function () { A.pedirLogin('Entra outra vez para veres o diário de obra. O que tens por enviar fica guardado.'); }, 'b-faixa-novidades'));
    if (semObras) return false;   // o Hoje de «Por validar» (sem obras): as faixas da sessão, e mais nada
    if (!obras().length && ((OP && OP.aSaber()) || (AR && AR.aSaber()))) { v.appendChild(nadaHd('A ler o teu dia…')); return false; }
    if (!obras().length) { v.appendChild(nadaHd(semObraTxt())); return false; }
    Object.keys(c.rascunhos).map(function (k2) { return c.rascunhos[k2]; }).filter(function (r) { return r.contaId === contaId() && r.dia !== hd.dia; }).slice(0, 1).forEach(function (r) {   // 2.ª revisão (4)
      v.appendChild(faixaEl('neu', 'diario', 'Diário de ' + D.textoDiaCurto(r.dia) + ' por acabar', obraDe(r.obraId) ? '· ' + (obraDe(r.obraId).nome || obraDe(r.obraId).codigo) : '', 'Continuar', function () { abrirDiario(r.obraId, false, false, r.dia); }, 'b-rasc-outro'));
    });
    if (c.aviso) v.appendChild(faixaEl('neu', 'relogio', c.aviso, ''));
    return true;
  }
  /** O Hoje da fatia 1 (o servidor sem o GET /movel/hoje): o herói da obra (o número do diário de hoje, as acções) e as faixas. */
  function desenharHojeF1(v) {
    var entra = !c.entrou; c.entrou = true;
    v.className = 'mv-hoje hd' + (entra && !semMov() ? ' entra' : ''); v.setAttribute('data-hd', 'f1');
    var ch = cache(), ob = obras().length ? obraHoje() : '', sk = tem('diario') && !ch.lidoEm && c.lendo;
    var r = sk ? { h: heroiBase(v, { obra: true }), enc: false } : heroiObra(v, ob, null, { obra: true });
    var w = corpoHd(v); erroHd(w);
    if (!faixasSistema(w)) return;
    if (sk) { esqueletoHd(r.h, w); return; }
    if (r.enc) { var rg = registarHd(ob); if (rg) w.appendChild(rg); }
  }
  // ── O Hoje da fatia 2a (hoje.js): a leitura única GET /movel/hoje. Um bloco que o servidor manda a null não aparece. ──
  function temHojeMv() { return !!H && tem('hoje') && !c.semHojeMv; }
  function obrasTodas() { var p = H ? H.copiaDe(cache(), 'todas') : null; return p ? (p.data.obras || []) : null; }
  /** 'f1' (o Hoje da fatia 1), 'uma' (uma obra) ou 'varias' (o Hoje de todas, com «As minhas obras»: quem tem duas ou mais das suas obras). */
  function modoHoje() { if (modoChefe()) return 'chefe'; if (modoAR()) return 'armazem'; if (modoOP()) return 'operario'; if (modoDF()) return 'df'; if (modoRH()) return 'rh'; if (modoCMP()) return 'compras'; if (modoCOM()) return 'comercial'; if (semObrasValida()) return 'validar'; if (!temHojeMv()) return 'f1'; if (obras().length > 1) { var l = obrasTodas(); if (l && l.length >= 2) return 'varias'; } return 'uma'; }
  /** Uma conta sem obras suas com «Por validar» (o Diretor de Produção): sem obras permitidas, ou com várias e nenhuma sua
      (o GET /movel/hoje?obra=todas leu-as e não há nenhuma), e com alguma coisa por validar ou a aprovar o nível 3 dos
      mapas (validar-ecra.js, relevante). Sem saber as suas, ou sem nada disso, fica o Hoje de sempre. */
  function semObrasValida() {
    if (!VA || !VA.ativo() || !VA.relevante()) return false;   // só com alguma coisa à espera ou a aprovar o nível 3 (`aprovaNivel3`)
    if (!obras().length) return true;
    if (!temHojeMv() || obras().length < 2) return false;
    var l = obrasTodas(); return Array.isArray(l) && l.length === 0;
  }
  /** O Hoje de quem só valida (o perfil «7 · Diretor de Produção» do protótipo de 15 dez 2026): no herói «N por validar», as
      acções Validar, Críticos (entrega 2: só a quem aprova o nível 3) e Ocorrência; por baixo, o cartão «Por validar» com uma
      linha por coisa e o cartão «Assuntos críticos» (o retrato do computador; validar-ecra.js). */
  function desenharValidar(v) {
    var entra = !c.entrou; c.entrou = true;
    v.className = 'mv-hoje hd' + (entra && !semMov() ? ' entra' : ''); v.setAttribute('data-hd', 'validar');
    var h = heroiBase(v, {});
    h.appendChild(numHd(VA.numero()));
    var w0 = el('div', 'mvb-acoes hd-acoes'), acao = function (k, nomeIc, rot, fn) {
      var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(nomeIc));
      b.appendChild(sp); b.appendChild(document.createTextNode(rot)); b.setAttribute('data-k', 'ac-' + k); b.setAttribute('data-reg', k);
      b.addEventListener('click', fn); w0.appendChild(b);
    };
    acao('validar', 'ok', 'Validar', function () { VA.abrirPrimeiro(); });
    var crit = modoDP() && VA.temCriticos();   // entrega 2 (15 dez 2026): os Críticos, o retrato do computador, só a quem aprova o nível 3
    if (crit) acao('criticos', 'critico', 'Críticos', function () { VA.abrirCriticos(); });
    if (podeReg('ocorrencia')) acao('ocorrencia', 'alerta', 'Ocorrência', function () { abrir('v-registo'); });
    h.appendChild(w0);
    var w = corpoHd(v); erroHd(w);
    faixasSistema(w, true);
    w.appendChild(VA.seccao());
    if (crit) w.appendChild(VA.seccaoCriticos());
  }
  /** O Hoje do RH (22 dez 2026): o topo com a próxima ação, «Por confirmar», «Ausentes hoje» e «Férias paradas» (rh-ecra.js). */
  function desenharRH(v) { desenharPerfil(v, 'rh', RH); }
  /** O Hoje de um perfil com ecrã próprio: o do RH e o das Compras (22 dez 2026: «A chegar e atrasadas», «Por validar» e «Pedidos de
      material», compras-ecra.js). */
  function desenharPerfil(v, nome, x) {
    var entra = !c.entrou; c.entrou = true;
    v.className = 'mv-hoje hd' + (entra && !semMov() ? ' entra' : ''); v.setAttribute('data-hd', nome);
    x.desenharHoje(v);
  }
  /** O Hoje do chefe de equipa do Fabrico (16 dez 2026): no herói a saudação e «Corte · equipa Corte A»; por baixo, os
      cartões «Por registar», «Registado» e «As OPs da equipa» (fabrico-ecra.js). */
  function desenharChefe(v) {
    var entra = !c.entrou; c.entrou = true;
    v.className = 'mv-hoje hd' + (entra && !semMov() ? ' entra' : ''); v.setAttribute('data-hd', 'chefe');
    var h = heroiBase(v, {}), sub = FA.subHeroi();
    if (sub) { var ps = el('p', 'mvb-heroi-sub', sub); ps.id = 'fbc-heroi-sub'; h.appendChild(ps); }
    var w = corpoHd(v); erroHd(w);
    faixasSistema(w, true);
    w.appendChild(FA.seccoes());
  }
  /** O Hoje do Diretor de Fabrico e do Responsável de Produção (entrega 1, 17 dez 2026): no herói «No ritmo» ou «Com N
      alertas» e as OPs no prazo (contagem, não percentagem: os registos chegam no fim do dia, uma % do plano de hoje de manhã
      seria inventada); as acções que já funcionam, Validar (só com «Por validar») e Ocorrência; por baixo, «Por validar» (o
      mesmo cartão do Diretor de Produção, validar-ecra.js), «Fora do previsto» e «Agora na fábrica» (df-ecra.js).
      Revisão de 17 dez 2026: o Diretor de Fabrico é a chefia do departamento PROD (ORG_DEPT_HEAD_ROLE) e tinha desde 15 dez
      o «Por validar» das férias da sua gente; o modo `df` toma o lugar do `validar` e não o pode deixar cair. O herói e a
      contagem continuam os do diretor. */
  function desenharDF(v) {
    var entra = !c.entrou; c.entrou = true;
    v.className = 'mv-hoje hd' + (entra && !semMov() ? ' entra' : ''); v.setAttribute('data-hd', 'df');
    var x = DF.heroi(), h = heroiBase(v, { titulo: x.titulo || '' });
    h.appendChild(numHd({ n: x.n, t: x.t }));
    var val = !!(VA && VA.ativo() && VA.relevante());
    var w0 = el('div', 'mvb-acoes hd-acoes'), acao = function (k, nomeIc, rot, fn) {
      var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(nomeIc));
      b.appendChild(sp); b.appendChild(document.createTextNode(rot)); b.setAttribute('data-k', 'ac-' + k); b.setAttribute('data-reg', k);
      b.addEventListener('click', fn); w0.appendChild(b);
    };
    // revisão de 17 dez 2026: quem aprova o nível 3 dos mapas e é PROD_DIR/PROD_RESP perdia os Críticos (o modoDP cede ao
    // modoDF); juntam-se aqui, com a mesma regra do Hoje do Diretor de Produção (desenharValidar). O cartão vai depois dos da
    // fábrica: o Hoje é o do diretor, e o «Por validar» já empurra o «Fora do previsto» (dívida registada).
    var crit = !!(VA && VA.ativo() && VA.aprovaNivel3 && VA.aprovaNivel3() && VA.temCriticos());
    if (val) acao('validar', 'ok', 'Validar', function () { VA.abrirPrimeiro(); });
    if (crit) acao('criticos', 'critico', 'Críticos', function () { VA.abrirCriticos(); });
    if (DF.podeRegistar() && FA && FA.disponivel()) acao('registar', 'relogio', 'Registar por equipa', function () { FA.abrirPorEquipa(DF.equipasRegisto()); });   // fatia 3 (18 dez 2026)
    if (DF.podeMudar()) acao('paragem', 'pausa', 'Paragem', function () { DF.abrirParagemEscolha(); });   // entrega 2, fatia 1 (17 dez 2026): só com `comandos`
    if (podeReg('ocorrencia')) acao('ocorrencia', 'alerta', 'Ocorrência', function () { abrir('v-registo'); });
    if (w0.children.length > 4) w0.className += ' muitas';   // 5 ações (Validar, Críticos, Registar por equipa, Paragem, Ocorrência): duas linhas, nunca 5 colunas esmagadas
    if (w0.firstChild) h.appendChild(w0);
    var w = corpoHd(v); erroHd(w);
    faixasSistema(w, true);
    if (VA) w.appendChild(val ? VA.seccao() : VA.avisosCartao());
    w.appendChild(DF.seccoes());
    if (crit) w.appendChild(VA.seccaoCriticos());
  }
  /** A única das minhas obras (quem tem várias permitidas e só uma sua abre nela). */
  function minhaUnica() { if (!H || obras().length < 2) return ''; var l = obrasTodas(); return l && l.length === 1 && obraDe(l[0].id) ? l[0].id : ''; }
  function encarregado() { var s = sessao(); return !!(s && s.soTelemovel); }
  // ── Diário aberto ou fechado por obra (18 nov 2026, decisão do Pedro) ──
  // O servidor diz quais das obras têm o diário aberto: no Hoje da 2a, cada obra lida traz diario.aberto (GET /movel/hoje); no
  // da fatia 1, GET /movel/diario/hoje traz obrasAbertas (diario.js obraAberta). Sem o dizer, todas abertas. Fechada, a obra não
  // pede o diário (nem «por fazer», nem a faixa) e um registo NOVO não se abre; o que já está registado lê-se e corrige-se.
  // Abrir e fechar faz-se no computador, na ficha da obra (o GP, o Diretor de Obra ou o Técnico): o telemóvel só lê.
  function aberta(id) {
    if (temHojeMv()) { var x = H.obraNaCopia(cache(), id), d = x && x.o && x.o.diario; return !(d && d.aberto === false); }   // uma obra que a cópia não tem: aberta (o servidor decide ao gravar)
    return D.obraAberta(cache(), id);
  }
  /** Um registo NOVO deste dia entra nesta obra? A regra do servidor (D.aceitaNovo): aberta, ou fechada até ao dia do fecho,
      esse incluído (decisão do Pedro, 18 nov 2026). Só com o que o servidor disse; sem o dizer, entra (o servidor decide). */
  function aceitaNovo(id, dia) {
    if (aberta(id)) return true;
    var fd;
    if (temHojeMv()) { var x = H.obraNaCopia(cache(), id); fd = x && x.o && x.o.diario ? x.o.diario.fechadoDia : undefined; }
    else fd = D.fechadoDia(cache(), id);
    return D.aceitaNovo(false, fd, dia);
  }
  function quemAbreTxt() { return encarregado() ? 'Quando houver gente em obra, o GP ou o Diretor de Obra abrem-no.' : 'Quem gere a obra (o GP, o Diretor de Obra ou o Técnico) abre-o no computador, na ficha da obra, em «Diário de obra».'; }
  /** Tenho já um registo (aceite, na fila ou em rascunho) desta obra neste dia? Então corrige-se, mesmo com o diário fechado. */
  function temRegistoMeu(ob, dia) {
    var ch = cache(), k = D.chaveDia(ob, dia);
    return !!ch.registos[k] || (!!ch.ids[k] && ch.versoes[ch.ids[k]] != null) || (ch.hist || []).some(function (x) { return x.obraId === ob && x.dia === dia && !x.soEquipas; })
      || minhaFila().some(function (q) { return q.tipo === 'diario' && q.obraId === ob && q.dia === dia; }) || !!c.rascunhos[idRascunho(ob, dia)];
  }
  /** O diário desta obra está fechado: diz-o e, havendo, oferece as minhas obras com o diário aberto. */
  function folhaDiarioFechado(ob) {
    var o = obraDe(ob), outras = obrasDiario('').filter(function (x) { return x.id !== ob; });
    folha({ titulo: 'Diário de obra', sub: o ? (o.codigo ? o.codigo + ' · ' : '') + o.nome : '', corpo: function (cc) {
      var t = el('p', 'mv-folha-txt'); t.id = 'fx-diario-fechado';
      t.appendChild(el('b', null, obras().some(function (x) { return x.id !== ob && aberta(x.id); }) ? 'O diário desta obra está fechado.' : 'Nenhuma obra tem o diário aberto.'));
      t.appendChild(document.createTextNode(' ' + quemAbreTxt())); cc.appendChild(t);
      if (outras.length) cc.appendChild(el('p', 'mv-lh', 'Com o diário aberto'));
      outras.forEach(function (x) {
        var b = bt('mv-lo mv-lo-ir'); b.setAttribute('data-obra', x.id);
        junta(b, el('code', null, x.codigo || ''), el('span', 'mv-lo-n', x.nome), ic('chev'));
        b.addEventListener('click', function () { A.fecharFolhas(true); abrirDiario(x.id, false, true); });
        cc.appendChild(b);
      });
    } });
  }
  /** O que este telemóvel sabe do meu diário de hoje nessa obra (aceite ou na fila), para o modelo da obra. */
  function ctxObra(id) {
    var hd = hojeDia(), e = estadoDiarioHoje(id), ch = cache(), meu = null;
    if (e.meu) { var hh = (ch.hist || []).filter(function (x) { return x.obraId === id && x.dia === hd.dia && !x.soEquipas; })[0], ds = hh ? D.doeESub(hh.equipas) : { doe: e.meu.total, sub: 0 }; meu = { doe: ds.doe, sub: ds.sub }; }
    return { hoje: hd.dia, feriados: feriados(), meu: meu, pend: e.pend ? D.totalHomens(e.pend.equipas) : 0, fechado: !aberta(id), naoFaz: tem('diario') && !podeReg('diario', id) };
  }
  function modeloDe(o) { return H.modeloObra(o, ctxObra(o.id)); }
  function desenharHojeMv(v, modo) {
    var entra = !c.entrou; c.entrou = true;
    v.className = 'mv-hoje hd' + (entra && !semMov() ? ' entra' : '');
    if (modo === 'varias') desenharVarias(v); else desenharUma(v);
  }
  // ── Várias obras: o Hoje de todas (o número somado) com «As minhas obras»; tocar numa obra entra nela: o mesmo desenho só
  // dessa obra, com «‹ Hoje» no herói e o gesto voltar. ──
  function desenharVarias(v) {
    var copia = H.copiaDe(cache(), 'todas'), ms = (copia.data.obras || []).map(modeloDe), ord = H.ordenar(ms);
    if (c.hx.obra && !ms.some(function (m) { return m.id === c.hx.obra; })) c.hx.obra = '';
    if (c.hx.obra) { desenharDentro(v, ms.filter(function (m) { return m.id === c.hx.obra; })[0], copia.data.dia); return; }
    v.setAttribute('data-hd', 'geral');
    var h = heroiBase(v, {}), x = numeroVarias(ms);
    // o encarregado com diários por fazer: no herói «N diários por fazer.», as pessoas de hoje (se há) e UM botão, que abre a
    // folha das obras por fazer (ou «Continuar» um rascunho de hoje); as acções passam ao cartão «Registar»
    var pf = encarregado() && tem('diario') ? H.porFazer(ms).filter(function (m) { return !estadoDiarioHoje(m.id).anulando; }) : [];
    if (pf.length) {
      var est = el('p', 'mvb-heroi-tit hd-estado'); est.appendChild(document.createTextNode(pf.length + (pf.length === 1 ? ' diário ' : ' diários '))); est.appendChild(el('em', null, 'por fazer')); est.appendChild(document.createTextNode('.'));
      h.appendChild(est);
      if (x.n !== '–') h.appendChild(el('p', 'mvb-heroi-sub', x.n + ' ' + x.t + (x.est ? ', ' + x.est : '') + '.'));
      var d = diarioAcao({ ms: ms }, '', true);
      var cta = ctaDiario(d.ponto ? 'Fazer o diário' : 'Continuar', d.fn); if (d.ponto) cta.setAttribute('aria-haspopup', 'dialog');
      cta.setAttribute('aria-label', d.ponto ? 'Fazer o diário: ' + d.aria : d.aria);
      h.appendChild(cta);
    } else {
      h.appendChild(numHd(x));
      var ac = acoesHd({ ms: ms }); if (ac) h.appendChild(ac);
    }
    var w = corpoHd(v); erroHd(w);
    faixasSistema(w);
    var pv = porValidarHd(); if (pv) w.appendChild(pv);
    var ti = precisaHd(ms, 'geral', copia.data.dia); if (ti) w.appendChild(ti);
    if (pf.length) { var rg = registarHd(obraHoje()); if (rg) w.appendChild(rg); }
    w.appendChild(obrasHd(ord));
  }
  // ── «Precisa de ti» (fatia 2 do Hoje 2026-11, 2 dez 2026; decisões do Pedro de 25 nov 2026; desde 7 dez 2026 logo abaixo do
  // herói, num cartão sem filete; o encarregado lê «À tua espera»). Uma linha por obra e por tipo (H.precisaDeTi, só com os
  // contadores do /movel/hoje); as 3 primeiras e, com mais, «Ver tudo», que abre a folha com todas, agrupadas por obra. Sem
  // nada, uma linha calma (só com certeza). Com várias obras, o nome da obra no pormenor. Tocar abre a lista que já existe
  // dessa obra. O diário por fazer não entra (está no herói). Nunca no Hoje da fatia 1 nem na conta externa. ──
  var TI_MAX = 3, tiFolha = null;   // tiFolha: { ctx, sig } da folha «Ver tudo» aberta (refaz-se num redesenho, nunca fecha)
  /** As linhas de «Precisa de ti» (o cartão e a folha contam as mesmas; desde 7 dez 2026 sem faixa de acção, nada fica de
      fora). Os comandos por enviar desta conta (pendentes) descontam-se: o que se acabou de decidir, receber ou confirmar
      sem rede não volta a pedir atenção com os números antigos. */
  function linhasTi(ms, diaCopia) {
    var ls = linhasTiObras(ms, diaCopia);   // «Por validar» já não entra aqui: é o cartão fixo do topo do Hoje (porValidarHd, perfil «Aprovador», 22 dez 2026)
    // ...mas «Nada à tua espera.» também não o pode contradizer nem dizer-se sem o saber: com o cartão «Por validar» à vista, ou
    // com a leitura dele por chegar ou falhada, a certeza cai; a caminho, o lugar fica reservado (um esqueleto) e a linha calma
    // entra no mesmo sítio quando a leitura diz que não há nada.
    var e = VA && !encarregado() && !c.externa && VA.estadoTi ? VA.estadoTi() : '';
    if (!e) return ls;
    var r = ls.slice(), reserva = e === 'lendo' && ls.certo && !ls.length;   // as marcas de `ls` não se escrevem: copia-se com as de agora
    Object.defineProperty(r, 'certo', { value: false }); Object.defineProperty(r, 'lendo', { value: ls.lendo || reserva });
    Object.defineProperty(r, 'porSaber', { value: reserva ? Math.max(ls.porSaber || 0, 1) : ls.porSaber });
    return r;
  }
  function linhasTiObras(ms, diaCopia) {
    var P = self.DoeMovelPm;
    return H.precisaDeTi(ms, { hoje: hojeDia().dia, encarregado: encarregado(), fora: [], pendentes: pendentesHoje(),
      // revisão de 3 dez 2026 (A): uma cópia de outro dia, sem rede, sem sessão, ou sem uma leitura bem-sucedida nesta abertura (a
      // última falhou: o sinal fraco da obra) nunca diz «Nada à tua espera»; uma releitura normal não mexe na marca (nada pisca)
      fresco: online() && A.sessaoValida() && !!c.leituraOk && diaCopia === hojeDia().dia,
      abre: { trabalhos: !!(TE && TE.disponivel()), cliente: !!(BE && BE.disponivel()), material: !!(ME && ME.disponivel()) },
      bc: function (id) { return BE && BE.paraMim ? BE.paraMim(id, c.vista === 'v-hoje') : null; },
      qtdUn: P && P.qtdUn ? function (ch) { return P.qtdUn(ch); } : null });
  }
  /** O cartão «Por validar» fixo no topo do Hoje de quem tem obras (perfil «Aprovador», 22 dez 2026: os mapas do 2.º nível das
      suas obras e as férias da chefia direta; o servidor só manda o que cabe à conta). Sem nada à espera, não há cartão. Não
      entra dentro de uma obra (é da conta, não da obra) nem no encarregado (À tua espera). */
  function porValidarHd() { return VA && !encarregado() && !c.externa ? VA.seccaoAprovador() : null; }
  function tituloTi() { return encarregado() ? 'À tua espera' : 'Precisa de ti'; }
  /** ms: as obras à vista (todas, ou a de dentro); ctx: 'geral' ou o id da obra. Revisão de 2 dez 2026: «Nada à tua espera.»
      só quando a página SABE (H.precisaDeTi `certo`): sem rede, permissões por ler ou uma parte por chegar, a secção vazia
      não aparece. Enquanto as permissões dos bloqueios estão a caminho, o cartão reserva o lugar das linhas que podem vir
      (esqueleto) e entram todas de uma vez: nada salta debaixo do dedo. */
  function precisaHd(ms, ctx, diaCopia) {
    if (c.externa || !H || !H.precisaDeTi) return null;
    var ls = linhasTi(ms, diaCopia), comObra = ctx === 'geral';
    if (!ls.lendo) refazerFolhaTi(ls, ctx);   // revisão de 3 dez 2026 (G): a folha aberta acompanha também quando as linhas acabam (com certeza ou sem ela)
    if (!ls.length && !ls.certo && !ls.lendo) return null;
    var sec = el('section', 'mvb-cartao hd-ti-c'); sec.id = 'hd-ti'; sec.setAttribute('aria-labelledby', 'hd-ti-t');
    var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, tituloTi()); h2.id = 'hd-ti-t';
    if (!ls.lendo && ls.length) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(ls.length))); }
    h.appendChild(h2);
    if (!ls.lendo && ls.length > TI_MAX) {
      var vt = bt('mvb-cartao-lk', 'Ver tudo'); vt.id = 'b-ti-tudo'; vt.setAttribute('data-k', 'ti-tudo'); vt.setAttribute('aria-haspopup', 'dialog'); vt.setAttribute('aria-label', 'Ver tudo: ' + ls.length);
      vt.addEventListener('click', function () { folhaTi(ms, ctx, diaCopia); }); h.appendChild(vt);
    }
    sec.appendChild(h);
    if (ls.lendo) {   // o lugar das linhas que podem vir; o cartão não diz nada até saber
      sec.setAttribute('aria-busy', 'true');
      for (var i = 0; i < Math.min(TI_MAX, ls.length + ls.porSaber); i++) { var r = el('div', 'mvb-linha hd-ti-sk'), t = el('span', 'mvb-linha-t'); r.setAttribute('aria-hidden', 'true'); r.appendChild(el('i', 'mv-sk mvb-selo')); t.appendChild(el('i', 'mv-sk w50')); t.appendChild(el('i', 'mv-sk w30')); r.appendChild(t); sec.appendChild(r); }
    } else if (!ls.length) {
      var calmo = el('p', 'mvb-linha hd-ti-calmo'); calmo.id = 'hd-ti-nada';
      var ci = el('span', 'mvb-selo pos'); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); calmo.appendChild(ci);
      calmo.appendChild(el('span', 'mvb-linha-t', 'Nada à tua espera.')); sec.appendChild(calmo);
    } else ls.slice(0, TI_MAX).forEach(function (l) { sec.appendChild(linhaTi(l, comObra, false)); });
    return sec;
  }
  /** Uma linha: o selo com a cor e o ícone, o que é e o pormenor (com várias obras, o nome da obra primeiro), a seta. Texto do
      servidor sempre por textContent (el). */
  function linhaTi(l, comObra, naFolha) {
    var b = l.abre ? bt('mvb-linha hd-ti') : el('div', 'mvb-linha hd-ti'); b.setAttribute('data-k', (naFolha ? 'f' : '') + l.k); b.setAttribute('data-ti', l.tipo); b.setAttribute('data-obra-ti', l.obraId);
    var ci = el('span', 'mvb-selo ' + l.cor); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic(l.ic)); b.appendChild(ci);
    var obra = comObra && !l.semObra ? (l.nome || l.codigo) : '', tx = el('span', 'mvb-linha-t');
    tx.appendChild(el('b', null, l.titulo)); tx.appendChild(el('small', null, (obra ? obra + ' · ' : '') + l.sub)); b.appendChild(tx);
    if (!l.abre) return b;   // só informa (o PT que saiu da fábrica): sem destino, não se toca
    b.appendChild(ic('chev'));
    var alvo = { trabalhos: 'Abrir os trabalhos em falta', cliente: 'Abrir os bloqueios do cliente', material: l.pedidoId ? 'Abrir o pedido de material' : 'Abrir os pedidos de material' }[l.abre];
    b.setAttribute('aria-label', (obra ? obra + ': ' : '') + l.titulo + '. ' + l.sub + '. ' + alvo);
    b.addEventListener('click', function () { abrirTi(l, naFolha); });
    return b;
  }
  /** O pedido está neste telemóvel (abre sem rede)? */
  function pedidoNaCopia(id, ob) { var P = self.DoeMovelPm, x = P && P.listaDe ? P.listaDe(cache(), ob) : null; return !!(x && (x.data.pedidos || []).some(function (p) { return p.id === id; })); }
  /** O toque: a lista que já existe DESSA obra (os trabalhos, os bloqueios) ou, no material, o pedido (por decidir, chega
      hoje) ou a lista da obra (atrasados). Da folha, a folha fecha primeiro (o pedido abre-se no lugar dela). Sem rede e sem
      o pedido neste telemóvel, diz-se porquê (nunca um toque calado). */
  function abrirTi(l, naFolha) {
    if (l.abre === 'material' && l.pedidoId && ME) {
      if (!online() && !pedidoNaCopia(l.pedidoId, l.obraId)) {
        // revisão de 3 dez 2026 (F): da folha, o fecho de sempre (A.fecharFolhas deixava o foco perdido no documento): o aviso vem
        // quando ela fechou (com ela aberta o #app fica inerte e o aviso não se ouvia, molde de desligarTelemoveis) e o foco
        // volta ao «Ver tudo» que se vê
        var aviso = function () { toast('Sem rede: o pedido abre quando houver rede.'); return focoTiTudo(); };
        var fc = $('folha-casca'); if (naFolha && fc && fc.hasAttribute('open')) fecharFolha(aviso); else aviso();
        return;
      }
      ME.abrirPedido(l.pedidoId, l.obraId); return;   // a folha do pedido toma o lugar desta
    }
    if (naFolha) { A.fecharFolhas(true); c.daFolha = true; }   // o ecrã fica no lugar da entrada da folha no histórico (o voltar dá o Hoje)
    if (l.abre === 'trabalhos' && TE) TE.abrirLista(l.obraId);
    else if (l.abre === 'cliente' && BE) BE.abrirLista(l.obraId);
    else if (l.abre === 'material' && ME) ME.abrirLista(l.obraId);
    c.daFolha = false;
  }
  /** «Ver tudo»: a folha com todas as linhas, agrupadas por obra (nome · código), sem a obra em cada linha. */
  function corpoFolhaTi(cc, ls) {
    // sem linhas: «Nada à tua espera.» só com certeza (a mesma regra da secção); sem ela, diz-se que é o que este telemóvel sabe
    if (!ls.length) { var n = el('p', 'mv-folha-txt', ls.certo ? 'Nada à tua espera.' : 'Nada por agora, com o que este telemóvel sabe.'); n.id = 'fx-ti-nada'; cc.appendChild(n); return; }
    H.precisaPorObra(ls).forEach(function (o) {
      var w = el('div', 'hd-ti-ob'), h3 = el('h3', 'hd-ti-h', o.nome || o.codigo);
      if (o.nome && o.codigo) h3.appendChild(el('small', null, ' · ' + o.codigo));
      w.appendChild(h3);
      o.linhas.forEach(function (l) { w.appendChild(linhaTi(l, false, true)); });
      cc.appendChild(w);
    });
  }
  function sigTi(ls) { return (ls.certo ? '1' : '0') + '\u0003' + ls.map(function (l) { return [l.k, l.titulo, l.sub, l.valor, l.estado].join('\u0001'); }).join('\u0002'); }
  /** Ao fechar, o foco volta ao «Ver tudo» de AGORA (o Hoje pode ter-se redesenhado com a folha aberta: o botão de antes já
      não está no documento); sem ele, à saudação. */
  function focoTiTudo() { return document.querySelector('#v-hoje [data-k="ti-tudo"]') || $('h-hola'); }
  function folhaTi(ms, ctx, diaCopia) {
    var ls = linhasTi(ms, diaCopia);
    var d = folha({ titulo: tituloTi() + ' · ' + ls.length, alta: ls.length > 6, corpo: function (cc) { corpoFolhaTi(cc, ls); }, depois: focoTiTudo });
    if (d) d.setAttribute('data-dono', 'ti');
    tiFolha = { ctx: ctx, sig: sigTi(ls) };
  }
  /** Num redesenho do Hoje, a folha «Ver tudo» aberta fica aberta e acompanha os números (o foco e o rolar ficam). */
  function refazerFolhaTi(ls, ctx) {
    var d = $('folha-casca');
    if (!tiFolha || !d || !d.hasAttribute('open') || d.getAttribute('data-dono') !== 'ti' || tiFolha.ctx !== ctx) return;
    var sig = sigTi(ls);
    if (sig === tiFolha.sig) return;
    tiFolha.sig = sig;
    var cc = $('fx-c'), ae = document.activeElement, k = ae && cc.contains(ae) ? ae.getAttribute('data-k') : null, y = cc.scrollTop;
    limpar(cc); corpoFolhaTi(cc, ls); $('fx-t').textContent = tituloTi() + ' · ' + ls.length;
    cc.scrollTop = y;
    if (k) { var x = cc.querySelector('[data-k="' + k + '"]'); if (x) A.focar(x); }
  }
  var COR_ESTADO = { 'neg-t': 'neg', 'ama-t': 'ama', 'pos-t': 'pos' };
  /** «As minhas obras»: pela atenção que pedem (H.ordenar); o nome, as pessoas de hoje e o código no pormenor, a palavra do
      estado numa pílula (H.palavra: só o mais grave). Tocar entra na obra. */
  function obrasHd(ord) {
    var sec = el('section', 'mvb-cartao hd-obras'); sec.id = 'hd-obras'; sec.setAttribute('aria-labelledby', 'hd-obras-t');
    var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, 'As minhas obras'); h2.id = 'hd-obras-t'; h.appendChild(h2); sec.appendChild(h);
    ord.forEach(function (m) {
      var w = H.palavra(m), anul = estadoDiarioHoje(m.id).anulando, n = anul ? null : (m.tem ? m.homensHoje : (m.pend || null));
      var b = bt('mvb-linha so-t hd-ob'); b.setAttribute('data-obra', m.id); b.setAttribute('data-k', 'ob-' + m.id);
      var det = [n != null ? n + ' ' + pessoasTxt(n) + ' hoje' : '', m.codigo].filter(Boolean).join(' · ');
      var tx = el('span', 'mvb-linha-t'); tx.appendChild(el('b', null, m.nome || m.codigo)); if (det) tx.appendChild(el('small', null, det)); b.appendChild(tx);
      b.appendChild(el('span', 'mvb-estado' + (COR_ESTADO[w.cls] ? ' ' + COR_ESTADO[w.cls] : ''), w.t));
      b.setAttribute('aria-label', (m.nome || '') + (m.codigo ? ' (' + m.codigo + ')' : '') + (n != null ? ': ' + n + ' ' + pessoasTxt(n) + ' hoje' : '') + '. ' + w.t + (m.problema === 'semResposta' ? ' do cliente' : '') + '. Entrar na obra');
      b.addEventListener('click', function () { entrarObra(m.id); });
      sec.appendChild(b);
    });
    return sec;
  }
  /** «Nesta obra» (uma obra, ou dentro de uma das várias): os trabalhos em falta, os bloqueios do cliente e os pedidos de
      material da obra; um toque abre a lista (é a única porta delas no Hoje: o encarregado não as pode perder). Só os blocos
      que o servidor manda (a null quando a conta não os tem) e, no material, só com os ecrãs dele nesta página. */
  function nestaObraHd(m) {
    var ls = [];
    if (m.trabalhos) ls.push({ k: 'trabalhos', t: 'Trabalhos em falta', n: Number(m.trabalhos.abertos) || 0, fn: function () { if (TE && TE.disponivel()) TE.abrirLista(m.id); else folhaTrabalhos(m.trabalhos, (m.nome || '') + (m.codigo ? ' · ' + m.codigo : ''), null); } });   // a lista por Localização; sem ela, os números
    if (m.cliente) ls.push({ k: 'cliente', t: 'Bloqueios do cliente', n: (Number(m.cliente.ativos) || 0) + (Number(m.cliente.resolvidosComTrabalhos) || 0), fn: function () {
      if (BE && BE.disponivel()) { BE.abrirLista(m.id); return; }
      toast((BE && BE.motivoFora()) || 'Os bloqueios do cliente vêem-se com ligação ao servidor.', { ms: 4000 });
    } });
    if (m.material && ME && ME.disponivel()) ls.push({ k: 'material', t: 'Pedidos de material', s: 'por receber', n: Number(m.material.porReceber) || 0, fn: function () { ME.abrirLista(m.id); } });
    if (!ls.length) return null;
    var sec = el('section', 'mvb-cartao hd-nesta'); sec.id = 'hd-nesta'; sec.setAttribute('aria-labelledby', 'hd-nesta-t');
    var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, 'Nesta obra'); h2.id = 'hd-nesta-t'; h.appendChild(h2); sec.appendChild(h);
    ls.forEach(function (x) {
      var b = bt('mvb-linha so-t'); b.id = 'hd-n-' + x.k; b.setAttribute('data-k', 'n-' + x.k);
      var tx = el('span', 'mvb-linha-t'); tx.appendChild(el('b', null, x.t)); if (x.s) tx.appendChild(el('small', null, x.s)); b.appendChild(tx);
      b.appendChild(el('span', 'mvb-linha-v', String(x.n))); b.appendChild(ic('chev'));
      b.setAttribute('aria-label', x.t + ': ' + x.n + (x.s ? ' ' + x.s : '') + '. Ver a lista');
      b.addEventListener('click', x.fn);
      sec.appendChild(b);
    });
    return sec;
  }
  /** Dentro de uma obra (várias obras): o mesmo desenho só dessa obra, com «‹ Hoje» no herói; sem deslize para a obra ao lado. */
  function desenharDentro(v, m, diaCopia) {
    v.setAttribute('data-hd', 'obra');
    var r = heroiObra(v, m.id, m, { volta: sairObra, titulo: m.nome || m.codigo, pos: m.nome ? m.codigo : '' });
    var w = corpoHd(v); erroHd(w);
    faixasSistema(w);
    corpoObraHd(w, m, diaCopia, r);
  }
  /** Os cartões de uma obra: «Precisa de ti» / «À tua espera», «Registar» (o encarregado com o diário por fazer) e «Nesta obra». */
  function corpoObraHd(w, m, diaCopia, r) {
    // o bloqueio por confirmar mais antigo: a lista da obra lê-se em segundo plano (uma vez por minuto) quando o Hoje diz que
    // há e a cópia não condiz (bloqueios-ecra.js; era a faixa de acção, que saiu a 7 dez 2026). O que mostra é de «Precisa de ti».
    if (BE && !encarregado() && m.cliente) BE.porConfirmarParaMim(m.id, m.cliente.porConfirmar, true);
    var ti = precisaHd([m], m.id, diaCopia); if (ti) w.appendChild(ti);
    if (r.enc) { var rg = registarHd(m.id); if (rg) w.appendChild(rg); }
    var no = nestaObraHd(m); if (no) w.appendChild(no);
  }
  /** Entra numa das minhas obras (várias obras), numa entrada nova do histórico: o gesto voltar sai dela. */
  function entrarObra(id) {
    c.hx.y = window.scrollY || 0; c.hx.obra = id; c.obraHoje = id;
    c.pilha.push('v-hoje');
    try { history.pushState({ mvV: 'v-hoje', n: c.pilha.length, hxObra: id }, ''); } catch (e) { /* sem histórico */ }
    desenharHoje(); window.scrollTo(0, 0);
    var h = $('h-hola'); if (h) A.focar(h);
  }
  /** «‹ Hoje» e o gesto voltar: o Hoje de todas as obras, na mesma posição, com o foco na obra de onde se veio. */
  function sairObra() { if (history.state && history.state.hxObra && c.pilha.length > 1) { try { history.back(); return; } catch (e) { /* segue */ } } sairObraJa(); }
  function sairObraJa() {
    var id = c.hx.obra; c.hx.obra = '';
    if (c.pilha.length > 1 && c.pilha[c.pilha.length - 1] === 'v-hoje' && c.pilha[c.pilha.length - 2] === 'v-hoje') c.pilha.pop();
    try { if (history.state && history.state.hxObra) history.replaceState({ mvV: 'v-hoje', n: c.pilha.length }, ''); } catch (e) { /* nada */ }
    desenharHoje(); window.scrollTo(0, c.hx.y || 0);
    var b = document.querySelector('#hd-obras [data-obra="' + id + '"]');
    if (b) { A.focar(b); if (typeof b.scrollIntoView === 'function') b.scrollIntoView({ block: 'nearest' }); }   // vindo das Obras (sem posição guardada) a linha pode estar abaixo da dobra: o foco vê-se
  }
  /** O Hoje de uma obra (quem tem só uma, ou a escolhida na folha «Obra»). */
  function desenharUma(v) {
    v.setAttribute('data-hd', 'uma');
    var ob = obras().length ? obraHoje() : '', x = ob ? H.obraNaCopia(cache(), ob) : null;
    if (!x) {
      var h = heroiBase(v, { obra: true }), w = corpoHd(v); erroHd(w);
      if (!faixasSistema(w)) return;
      if (c.lendo || (online() && A.sessaoValida())) { esqueletoHd(h, w); return; }
      if (VA) w.appendChild(VA.avisosCartao());
      w.appendChild(nadaHd('Ainda não tenho o Hoje desta obra neste telemóvel: aparece quando houver rede.'));
      return;
    }
    var m = modeloDe(x.o), r = heroiObra(v, ob, m, { obra: true }), w2 = corpoHd(v); erroHd(w2);
    if (!faixasSistema(w2)) return;
    var pv = porValidarHd(); if (pv) w2.appendChild(pv);
    corpoObraHd(w2, m, x.dia, r);
  }
  /** Barra alta com os números dentro: atrasados, bloqueados (com trama), por fazer, por planear. */
  function barra20(segs) {
    var w = el('span', 'mv-b20'); w.setAttribute('role', 'img'); w.setAttribute('aria-label', segs.map(function (x) { return x[1] + ' ' + x[2]; }).join(', '));
    segs.forEach(function (x) { var i = el('i', x[0]); i.style.flex = String(x[1]); i.appendChild(el('b', null, String(x[1]))); w.appendChild(i); });
    return w;
  }
  /** A folha dos números de Trabalhos (só sem os ecrãs dos trabalhos): os números por estado (somam o do bloco) e, no
      Geral, por obra. O bloco Cliente abre sempre a lista dos bloqueios (bloqueios-ecra.js); a folha dele saiu (parte 3). */
  function linhaN(rot, n, cls, sub) {
    var d = el('div', 'mv-rl'), s = el('span', null, rot); if (sub) s.appendChild(el('small', null, sub)); d.appendChild(s);
    d.appendChild(el('b', cls || null, String(n))); return d;
  }
  function folhaNumeros(o) {
    folha({ titulo: o.titulo, sub: o.sub, corpo: function (cc) {
      cc.appendChild(linhaN(o.rotTotal, o.total, 'mv-rl-tot'));
      o.linhas.forEach(function (l) { cc.appendChild(linhaN(l.rot, l.n, l.n ? l.cls : '', l.sub)); });
      (o.extra || []).forEach(function (x) { cc.appendChild(x); });
      if (o.porObra && o.porObra.length > 1) { cc.appendChild(el('p', 'mv-lh', 'Por obra')); o.porObra.forEach(function (x) { cc.appendChild(linhaN(x.rot, x.n)); }); }
      cc.appendChild(el('p', 'mv-folha-txt', 'A lista chega na próxima versão.'));
    } });
  }
  function folhaTrabalhos(t, sub, ms) {
    var L = H.linhasTrabalhos(t);
    folhaNumeros({ titulo: 'Trabalhos em falta', sub: sub, rotTotal: 'Em falta', total: L.total, linhas: L.linhas,
      extra: [el('p', 'mv-lh', 'Esta semana'), linhaN('Feitos desde segunda', L.feitosSemana)],
      porObra: ms ? ms.map(function (m) { return { rot: m.codigo + ' · ' + m.nome, n: m.trabalhos ? m.trabalhos.abertos : 0 }; }) : null });
  }
  /** «Diário por fazer»: um toque em cada obra abre o diário dela (as mesmas obras que o número da faixa). */
  function folhaPorFazer(ids) {
    var ms = (obrasTodas() || []).filter(function (o) { return ids.indexOf(o.id) >= 0; }).map(modeloDe).filter(function (m) { return m.porFazer; });
    folha({ titulo: 'Diário por fazer', sub: 'Um toque em cada obra', corpo: function (cc) {
      ms.forEach(function (m) {
        var b = bt('mv-lo mv-lo-ir'); b.setAttribute('data-obra', m.id);
        var n = el('span', 'mv-lo-n', m.nome); n.appendChild(el('small', null, H.ultimoTexto(m)));
        junta(b, el('code', null, m.codigo), n, ic('chev'));
        b.addEventListener('click', function () { A.fecharFolhas(true); abrirDiario(m.id, false, true); });
        cc.appendChild(b);
      });
    } });
  }
  /** A obra do Hoje escolhida pela pessoa (a folha «Obra» do Hoje e o destino Obras): fica para a próxima abertura. */
  function escolherObraHoje(id) { c.obraHoje = id; lsGravar(LS_OBRA_HOJE, id); }
  /** Depois de escolher: com o Hoje novo, só a leitura dessa obra (e o registo dela, para o formulário); senão, tudo de novo. */
  function lerObraEscolhida(id) {
    if (temHojeMv()) { if (!H.obraNaCopia(cache(), id) || online()) lerPainelObra(id); lerObraAgora(id); }
    else ler(true);
  }
  function folhaObras(ctx) {
    var atual = ctx === 'hoje' ? obraHoje() : (c.form && c.form.obraId);
    folha({ titulo: ctx === 'hoje' ? 'Obra' : 'Escolher a obra', alta: obras().length > 6, corpo: function (cc) {
      (ctx === 'hoje' ? obras() : obrasDiario(atual)).forEach(function (o) {   // 18 nov 2026: no diário, só as obras com ele aberto
        var b = bt('mv-lo'); b.setAttribute('aria-pressed', o.id === atual ? 'true' : 'false');
        junta(b, el('code', null, o.codigo || ''), el('span', 'mv-lo-n', o.nome), ic('ok'));
        b.addEventListener('click', function () {
          fecharFolha();
          if (ctx === 'hoje') { escolherObraHoje(o.id); desenharHoje(); lerObraEscolhida(o.id); }
          else if (o.id !== atual) { gravarRascunhoJa(); abrirDiario(o.id, true); }
        });
        cc.appendChild(b);
      });
    } });
  }

  // ── Rascunho do diário (M1): por conta, obra e dia, a cada alteração ──
  function idRascunho(ob, dia) { return ('rd-' + contaId() + '-' + ob + '-' + dia).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120); }
  var tRasc = null;
  /** O rascunho guarda (2.ª revisão, 3) a versão do registo em que se baseou e SÓ os campos em que a pessoa mexeu. */
  function mexeu(campo) {
    var f = c.form; if (!f) return;
    f.mexeu = true; f.mexidos = f.mexidos || {}; if (campo) f.mexidos[campo] = true;
    clearTimeout(tRasc); tRasc = setTimeout(gravarRascunhoJa, MS_RASCUNHO);
  }
  function gravarRascunhoJa() {
    if (TE) TE.gravarRascunhoJa(); if (BE) BE.gravarRascunhoJa();   // fecho da 2a: os do trabalho em falta e do bloqueio do cliente, nos mesmos momentos
    clearTimeout(tRasc); tRasc = null;
    var f = c.form; if (!f || !f.mexeu || !contaId()) return;
    var mx = f.mexidos || {};
    var r = { id: idRascunho(f.obraId, f.dia), tipo: 'diario-rascunho', estado: 'rascunho', contaId: contaId(), obraId: f.obraId, dia: f.dia, registoId: f.registoId, baseVersao: Number(f.versaoBase) || 0, guardadoEm: new Date().toISOString(),
      mexidos: { equipasDelta: mx.equipas ? D.deltaEquipas(f.equipasBase || [], f.equipas) : undefined, equipasVistas: f.equipasVistas || f.equipasBase || undefined, texto: mx.texto ? f.texto : undefined, localizacoes: mx.localizacoes && f.conhece && f.conhece.localizacoes !== false ? f.localizacoes : undefined, locsDoTrabalho: f.locsDoTrabalho,
        fotosNovas: (f.fotos || []).filter(function (x) { return x.estado === 'nova' && x.blob; }).map(function (x) { return { blob: x.blob, sha256: x.sha256, tipo: x.tipo, tamanho: x.tamanho }; }), fotosTiradas: (f.tiradas || []).slice() } };
    c.rascunhos[r.id] = r; guardarItem(r);
  }
  /** Por cima do registo de agora aplica-se só o que a pessoa mexeu; nunca se passa a «conhecer» uma lista que não se leu. */
  function aplicarRascunho(form, rasc, meu) {
    var mx = rasc.mexidos, mudou = false;
    form.mexidos = {}; form.tiradas = [];
    var vistas = mx.equipasVistas ? JSON.parse(JSON.stringify(mx.equipasVistas)) : null;
    if (vistas && !meu && !form.corrigir) form.equipas = vistas;   // 4c: o dia sem registo no servidor parte do que a pessoa viu quando começou
    if (vistas) form.equipasVistas = vistas;
    if (mx.equipasDelta && mx.equipasDelta.length) { form.equipas = D.aplicarDeltaEquipas(form.equipas, mx.equipasDelta); form.mexidos.equipas = true; mudou = true; }   // 4a: só as equipas mexidas
    else if (mx.equipas) { form.equipas = JSON.parse(JSON.stringify(mx.equipas)); form.mexidos.equipas = true; mudou = true; }   // rascunho do formato anterior
    if (mx.texto != null) { form.texto = mx.texto; form.mexidos.texto = true; mudou = true; }
    if (mx.localizacoes && form.conhece && form.conhece.localizacoes !== false) { form.localizacoes = mx.localizacoes.slice(); form.locsDoTrabalho = (mx.locsDoTrabalho || []).slice(); form.mexidos.localizacoes = true; form.tocouFotosOuLocs = true; mudou = true; }
    if (form.conhece && form.conhece.fotos !== false) {
      (mx.fotosTiradas || []).forEach(function (n) { var i = -1; form.fotos.forEach(function (f, j) { if (f.n === n && f.estado === 'servidor') i = j; }); if (i >= 0) { D.tirarFoto(form, i); form.tiradas.push(n); form.tocouFotosOuLocs = true; mudou = true; } });
      (mx.fotosNovas || []).forEach(function (x) { if (x.blob && D.juntarFoto(form, x)) mudou = true; });
      if ((mx.fotosNovas || []).length || (mx.fotosTiradas || []).length) form.mexidos.fotos = true;
    } else if ((mx.fotosNovas || []).length) form.fotosEspera = mx.fotosNovas;   // sem saber as fotos do servidor não se juntam: ficam no rascunho
    if (form.conhece && form.conhece.localizacoes !== false) D.juntarTrabalhos(form);
    form.mexeu = mudou;
    var base = Number(rasc.baseVersao) || 0;
    if (meu && Number(meu.versao) !== base) c.avisoRascunho = { hora: D.horaDe(meu.alteradoEm) || '', mudou: vistas ? D.resumoDiferencas(vistas, meu.equipas || [], mx.equipasDelta) : '' };
  }
  function folhaRascunhoFechado(ob, dia) {
    folha({ titulo: 'Diário de ' + D.textoDiaCurto(dia), sub: 'Já foi enviado e já não se corrige', corpo: function (cc) {
      cc.appendChild(el('p', 'mv-folha-txt', 'Já há um diário enviado deste dia, e já não se corrige: quem o fez corrige e anula até 7 dias depois do dia. Depois, só o DO ou o GP. O que ficou neste rascunho não pode entrar.'));
    }, pe: function (pp) { var b = bt('mv-btn', 'Deitar fora o rascunho'); b.id = 'b-rasc-fora'; b.addEventListener('click', function () { apagarRascunho(ob, dia); fecharFolha(); redesenhar(); }); pp.appendChild(b); } });
  }
  /** Revisão (C3): o diário deste dia tem um anular por enviar: não se abre por cima (seria um registo novo, sem as fotos do
      servidor). Desfaz-se o anular primeiro, se ainda não saiu. */
  function folhaAnulando(q) {
    var saiu = !!(q.tentou || (c.emCurso && c.atual === q.id));
    folha({ titulo: 'Diário de ' + D.textoDiaCurto(q.dia), sub: 'Anulado, por enviar', corpo: function (cc) {
      cc.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0', saiu ? 'O anular deste diário pode já ter seguido. Quando o servidor responder, voltas a poder fazer o diário deste dia.' : 'O anular deste diário ainda não saiu do telemóvel. Para o corrigir, desfaz primeiro o anular.'));
    }, pe: saiu ? null : function (p) { var b = bt('mv-btn', 'Desfazer o anular'); b.id = 'b-desf-anular'; b.addEventListener('click', function () {
      if (q.tentou || (c.emCurso && c.atual === q.id) || c.fila.indexOf(q) < 0) { fecharFolha(); toast('O anular pode já ter seguido: vê o «Por enviar».', { ms: 4000 }); return; }   // revisão (A1): decide-se no clique
      largarToastDe(q.id); c.fila = c.fila.filter(function (x) { return x !== q; }); apagarItem(q.id); fecharFolha(); toast('O anular saiu da fila: o diário fica como estava', { ms: 3000 }); redesenhar(); }); p.appendChild(b); } });
  }
  /** Revisão (P4): um dia passado aberto sem rede: o que este telemóvel leu (a cópia), sem acções. */
  function folhaDiaSemRede(ob, dia, cop, motivo) {
    folha({ titulo: 'Diário de ' + D.textoDiaCurto(dia), sub: (obraDe(ob) || {}).codigo || '', corpo: function (cc) {
      if (cop && Array.isArray(cop.equipas)) { cop.equipas.forEach(function (e) { cc.appendChild(rlinha(e.nome, eqTxt(ob, e))); }); if (cop.texto) cc.appendChild(el('p', 'mv-desc', cop.texto)); }
      cc.appendChild(el('p', 'mv-folha-txt', motivo || 'Sem rede: as acções voltam com rede.'));
    } });
  }
  function apagarRascunho(ob, dia) { var id = idRascunho(ob, dia); clearTimeout(tRasc); tRasc = null; delete c.rascunhos[id]; apagarItem(id); }

  // ── Diário de obra: o formulário ──
  async function abrirDiario(ob, substituir, daFolha, diaPedido, semRascunho) {
    if (!ob) { toast(semObraTxt()); return; }
    var hd0 = hojeDia(), outroDia = !!diaPedido && diaPedido !== hd0.dia;
    if (!outroDia) await lerObraAgora(ob);   // com rede lê sempre o registo: é ele que diz o que se conhece (A1)
    if (!cache().locs[ob]) lerLocsAgora(ob).then(function () { if (c.vista === 'v-diario') zona('locs'); });
    // 13 nov 2026 (liberdade de corrigir): um dia passado lê-se com rede (o meu registo desse dia, com o `pode`)
    var lido = outroDia ? await lerDiaAgora(ob, diaPedido) : null;
    var ch = cache(), hd = outroDia ? { dia: diaPedido } : hojeDia(), k = D.chaveDia(ob, hd.dia), o = ch.obras[ob];
    var rasc = semRascunho ? null : c.rascunhos[idRascunho(ob, hd.dia)];
    // 18 nov 2026: com o diário fechado não se abre um registo NOVO (a regra do servidor: aceitaNovo). Só com rede e com o que
    // o servidor disse; sem rede a página não bloqueia pela cópia: deixa registar e pôr na fila, e o servidor decide. O que
    // já existe (aceite, lido agora do servidor, na fila ou em rascunho) corrige-se sempre.
    var jaTemMeu = temRegistoMeu(ob, hd.dia) || (outroDia ? !!(lido && lido.meu) : !!(o && o.dia === hd.dia && o.meu));
    if (online() && A.sessaoValida() && !jaTemMeu && !aceitaNovo(ob, hd.dia)) { folhaDiarioFechado(ob); return; }
    var anul = anularPorEnviar(ob, hd.dia);
    if (anul) { folhaAnulando(anul); return; }   // revisão (C3): por cima de um anular por enviar não se abre um registo novo
    // revisão (P5): conta a por enviar e a parada por corrigir (a pessoa muda e guarda); nunca a parada por dia fechado ou
    // anulado (não se corrige). Revisão (C7): uma com fotos com ficheiro abre-se sempre a partir dela (senão perdiam-se).
    var pend = minhaFila().filter(function (q) { return q.tipo === 'diario' && q.obraId === ob && q.dia === hd.dia && (q.estado === 'a-enviar' || (q.estado === 'parado' && q.motivo === 'corrigir')); }).pop();
    var pendComFicheiro = !!(pend && (pend.fotos || []).some(function (f) { return !!f.blob; }));
    var meuDia = null;   // o meu registo de um dia passado que ainda se corrige (o `pode` do servidor, ou da cópia sem rede)
    if (outroDia && !pend) {   // revisão (P5): com uma correcção na fila, abre-se a partir dela (como hoje), nunca do servidor
      var cop = ch.registos[k] || null;
      var jaHa = lido ? !!lido.meu : (!!cop || ch.versoes[ch.ids[k]] != null || (ch.hist || []).some(function (x) { return x.obraId === ob && x.dia === hd.dia && !x.soEquipas; }));
      var reg = lido ? lido.meu : cop;
      if (jaHa && !lido) { folhaDiaSemRede(ob, hd.dia, cop, !online() ? 'Sem rede: as acções voltam com rede.' : (!A.sessaoValida() ? 'A sessão acabou: entra outra vez para corrigir ou anular.' : 'Não consegui ler este dia agora: tenta daqui a pouco.')); return; }   // revisão (P4): sem rede, a leitura da cópia, sem acções
      if (jaHa && !(reg && D.podeNoRegisto(reg, 'corrigir'))) { folhaRascunhoFechado(ob, hd.dia); return; }
      if (jaHa) meuDia = Object.assign({}, reg, { dia: reg.dia || hd.dia });
    }
    var meu = outroDia ? meuDia : (o && o.dia === hd.dia && o.lidoEm ? o.meu : null);
    var id = D.idRegistoDe(ch, ob, hd.dia, meu, function () { return M.novoId(); });
    var form;
    if (outroDia && pend) form = null;   // revisão (P5): o ramo da fila, abaixo
    else if (outroDia && meuDia) form = D.formDiario({ obraId: ob, dia: hd.dia, meu: meuDia });   // corrigir um dia passado (dentro da janela, ou o GP/DO)
    else if (outroDia && !pend) form = D.formDiario({ obraId: ob, dia: hd.dia, ultimo: null, registoId: id });   // entra como registo novo atrasado (até 7 dias); com o id de um anulado, repõe-no
    else if (meu && !outroDia && !pendComFicheiro) form = D.formDiario({ obraId: ob, dia: hd.dia, meu: meu });
    if (!form && pend) {   // o que está na fila é o mais recente: corrige-se a partir dele (o que ele omitia continua desconhecido)
      var om = pend.omitir || {}, reg = ch.registos[k] || null;
      form = D.formDiario({ obraId: ob, dia: hd.dia, meu: { id: pend.registoId, dia: pend.dia, versao: pend.versaoBase, equipas: pend.equipas, texto: om.texto && reg ? reg.texto : pend.texto, localizacoes: om.localizacoes ? (reg && reg.conhecido.localizacoes ? reg.localizacoes : []) : pend.localizacoes, fotos: [],
        conhecido: { texto: !om.texto || !!(reg && reg.conhecido.texto), localizacoes: !om.localizacoes || !!(reg && reg.conhecido.localizacoes), fotos: !om.fotos } } });
      form.fotos = pend.fotos.filter(function (f) { return f.estado !== 'sem-lugar' && f.estado !== 'fora-de-prazo'; }).map(function (f) { return f.blob ? { n: f.n, nPedido: f.n, estado: 'nova', blob: f.blob, sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho } : { n: f.n, estado: 'servidor', estadoServidor: 'por-arquivar', sha256: f.sha256, tipo: f.tipo, tamanho: f.tamanho }; });
      form.nMax = D.proximoN(form) - 1;
      form.versaoBase = ch.versoes[pend.registoId] != null ? ch.versoes[pend.registoId] : pend.versaoBase;
      if (meu && meu.fotos && !outroDia) (meu.fotos || []).forEach(function (sf) { var x = form.fotos.filter(function (f) { return f.n === sf.n && f.estado === 'servidor'; })[0]; if (x) x.pode = Array.isArray(sf.pode) ? sf.pode.slice() : []; });   // o `pode` de cada foto, do servidor
    } else if (form) { /* já escolhido acima */ } else if (ch.registos[k] && ch.registos[k].versao) form = D.formDiario({ obraId: ob, dia: hd.dia, meu: ch.registos[k] });   // a cópia do último aceite (sem rede)
    else if (ch.versoes[id] != null) {   // existe no servidor, mas este telemóvel não tem o conteúdo: só as equipas (A1)
      var h = (ch.hist || []).filter(function (x) { return x.obraId === ob && x.dia === hd.dia; })[0];
      form = D.formDesconhecido({ obraId: ob, dia: hd.dia, registoId: id, versao: ch.versoes[id], equipas: h ? h.equipas : [] });
    } else {
      var ultimo = o && o.ultimo ? o.ultimo : null, uh = D.ultimoComRegisto(ch, ob, hd.dia);
      if (!ultimo && uh) ultimo = { dia: uh.dia, equipas: uh.equipas };
      form = D.formDiario({ obraId: ob, dia: hd.dia, ultimo: ultimo, registoId: id });
    }
    c.avisoRascunho = null;
    // revisão (C6): as fotos com um tirar desta conta por enviar continuam «a tirar…»
    minhaFila().filter(function (q) { return q.tipo === 'diario-cmd' && q.accao === 'foto-tirar' && q.registoId === (form.registoId || id) && q.estado === 'a-enviar'; }).forEach(function (q) { (form.fotos || []).forEach(function (f) { if (f.n === q.n && f.estado === 'servidor') f.aTirar = true; }); });
    form.equipasBase = JSON.parse(JSON.stringify(form.equipas));   // a lista de partida: o rascunho guarda o que se mexeu em relação a ela
    if (rasc && rasc.mexidos) aplicarRascunho(form, rasc, meu);
    if (!form.equipasVistas) form.equipasVistas = JSON.parse(JSON.stringify(form.equipas));
    gravarCache();
    form.registoId = form.registoId || id;
    form.uid = M.novoId();
    c.form = form; c.tentou = false; c.erroFoto = ''; c.erroCampo = c.erroDe && c.erroDe.obraId === ob ? c.erroDe : null; c.erroDe = null;
    lsGravar('doeMovel.obra', ob);
    if (c.vista === 'v-diario') { desenharDiario(true); return; }
    abrir('v-diario', !!substituir, !!daFolha);
  }
  function seccao(titulo, meta, idH, tag) {
    var s = el('section', 'mv-sec'), h = el('div', 'mv-sec-h'), h2 = el(tag || 'h2', tag ? 'mv-h2' : null, titulo); if (idH) { h2.id = idH; s.setAttribute('aria-labelledby', idH); }
    h.appendChild(h2); if (meta != null) h.appendChild(el('span', 'mv-sec-m', meta)); s.appendChild(h); return s;
  }
  var ZONAS = ['obra', 'hom', 'fez', 'locs', 'fotos', 'anular'];
  /** M8: o formulário monta-se uma vez por abertura; depois só se redesenha a zona que mudou (o foco, a selecção e o cursor
      ficam onde estavam). */
  function desenharDiario(tudo) {
    var v = $('v-diario'); if (!v || !c.form) return;
    if (tudo || v.getAttribute('data-form') !== c.form.uid) {
      limpar(v); v.setAttribute('data-form', c.form.uid);
      ZONAS.forEach(function (z) { var d = el('div'); d.id = 'z-' + z; v.appendChild(d); });
      ZONAS.forEach(function (z) { zona(z); });
    }
    desenharBarraDia();
  }
  function zona(z) {
    var box = $('z-' + z); if (!box || !c.form) return;
    var ae = document.activeElement, chave = ae && box.contains(ae) ? ae.getAttribute('data-k') : null;
    limpar(box);
    ({ obra: zonaObra, hom: zonaHomens, fez: zonaFez, locs: zonaLocs, fotos: zonaFotos, anular: zonaAnular })[z](box);
    if (chave) { var x = box.querySelector('[data-k="' + chave + '"]'); if (x && !x.disabled) A.focar(x); }
  }
  function zonaObra(box) {
    var f = c.form, o = obraDe(f.obraId), hd = hojeDia();
    if (c.avisoRascunho) {
      var av = el('div', 'mv-faixa neu mv-rasc-aviso'); av.setAttribute('role', 'status'); av.appendChild(ic('relogio'));
      av.appendChild(el('span', 'mv-faixa-t', 'O diário foi alterado noutro telemóvel' + (c.avisoRascunho.hora ? ' às ' + c.avisoRascunho.hora : '') + (c.avisoRascunho.mudou ? ' (' + c.avisoRascunho.mudou + ')' : '') + '; mantive o que tinhas mudado aqui.'));
      var fora = bt('mv-faixa-b', 'Deitar fora o meu rascunho'); fora.id = 'b-rasc-deitar';
      fora.addEventListener('click', function () { var ob = f.obraId, dia = f.dia; apagarRascunho(ob, dia); c.form = null; abrirDiario(ob, true, false, dia === hd.dia ? null : dia, true); });
      av.appendChild(fora); box.appendChild(av);
    }
    if (f.fotosEspera && f.fotosEspera.length) { var fe = el('p', 'mv-fotos-nota'); fe.textContent = f.fotosEspera.length === 1 ? 'A foto do teu rascunho junta-se quando abrires o diário com rede.' : 'As ' + f.fotosEspera.length + ' fotos do teu rascunho juntam-se quando abrires o diário com rede.'; box.appendChild(fe); }
    var so = el('section', 'mv-sec pri'); so.setAttribute('aria-labelledby', 'h-obra-dia');
    var sh = el('div', 'mv-sec-h'); sh.appendChild(el('h2', null, 'Obra')).id = 'h-obra-dia'; so.appendChild(sh);
    var bo = bt('mv-obra' + (o ? '' : ' vazia')); bo.id = 'c-obra-dia'; bo.setAttribute('data-k', 'obra');
    var oi = el('span', 'mv-obra-ic'); oi.appendChild(ic('obra')); bo.appendChild(oi);
    var ot = el('span', 'mv-obra-t'), oc = el('span', 'mv-obra-cod');
    if (o) { if (o.codigo) oc.appendChild(el('code', null, o.codigo)); oc.appendChild(el('span', null, f.corrigir ? (f.dia === hd.dia ? 'o teu diário de hoje' : 'o teu diário de ' + D.textoDiaCurto(f.dia)) : (f.baseDia ? 'a de ' + D.quandoFoi(f.baseDia, hd.dia).replace(/^a /, '') : 'a última que usaste'))); ot.appendChild(oc); ot.appendChild(el('span', 'mv-obra-n', o.nome)); }
    else ot.appendChild(el('span', 'mv-obra-n', 'Escolher a obra'));
    bo.appendChild(ot);
    var troca = obrasDiario(f.obraId).some(function (x) { return x.id !== f.obraId; }), oa = el('span', 'mv-obra-acc', troca ? 'Trocar' : ''); oa.appendChild(ic('chev')); bo.appendChild(oa);   // a mesma lista da folha
    if (troca) bo.addEventListener('click', function () { folhaObras('dia'); }); else { bo.disabled = true; oa.hidden = true; }
    so.appendChild(bo); box.appendChild(so);
  }
  function zonaHomens(box) {
    var f = c.form, hd = hojeDia(), tot = D.totalHomens(D.equipasParaEnviar(f.equipas)), sec = seccao('Homens em obra', null, 'h-hom');
    sec.querySelector('.mv-sec-h').appendChild(el('span', 'mv-sec-m mv-tot', D.txtHomens(tot)));
    if (!f.corrigir && f.baseDia) sec.appendChild(el('p', 'mv-lead mv-como', D.comoAntes(f) ? 'Como ' + D.quandoFoi(f.baseDia, hd.dia) + '. Ajusta só o que mudou.' : 'Mudaste em relação a ' + D.quandoFoi(f.baseDia, hd.dia).replace(/^a /, '') + '.'));
    f.equipas.forEach(function (e, i) {
      var linha = el('div', 'mv-eq' + (e.homens ? '' : ' zero'));
      var nb = bt('mv-eq-n', e.nome); nb.setAttribute('aria-label', 'Equipa ' + e.nome + '. Trocar o nome'); nb.setAttribute('data-k', 'eq-' + i);
      nb.addEventListener('click', function () { folhaEquipa(i); });
      var menos = bt('mv-passo'); menos.appendChild(ic('menos')); menos.setAttribute('aria-label', 'Menos um homem em ' + e.nome); menos.disabled = !e.homens; menos.setAttribute('data-k', 'menos-' + i);
      var val = el('span', 'mv-eq-v', String(e.homens)); val.setAttribute('aria-live', 'polite');
      var mais = bt('mv-passo'); mais.appendChild(ic('mais')); mais.setAttribute('aria-label', 'Mais um homem em ' + e.nome); mais.setAttribute('data-k', 'mais-' + i); mais.disabled = e.homens >= D.LIMITES.homens;
      menos.addEventListener('click', function () { D.mudarHomens(f.equipas, i, -1); mexeu('equipas'); zona('hom'); desenharBarraDia(); });
      mais.addEventListener('click', function () { D.mudarHomens(f.equipas, i, 1); mexeu('equipas'); zona('hom'); desenharBarraDia(); });
      junta(linha, nb, menos, val, mais); sec.appendChild(linha);
      if (e.homens && pedeHoras(f)) {   // 23 dez 2026: só ao Diretor de Obra da ficha
        var bh = bt('mv-link mv-eq-h'), tr = e.localizacao ? nomesLocs(f.obraId, [e.localizacao])[0] : 'Em que trabalho?'; bh.appendChild(ic('relogio')); bh.appendChild(el('span', null, tr + ' · ' + horasTxt(e.horas)));
        bh.setAttribute('data-k', 'eq-h-' + i); bh.setAttribute('aria-label', e.nome + ': ' + tr + ', ' + horasTxt(e.horas) + ' por pessoa'); bh.addEventListener('click', function () { folhaHoras(i); }); sec.appendChild(bh);
      }
    });
    var ne = bt('mv-link'); ne.appendChild(ic('mais')); ne.appendChild(document.createTextNode('Equipa')); ne.setAttribute('data-k', 'eq-nova');
    ne.addEventListener('click', function () { folhaEquipa(null); }); sec.appendChild(ne);
    box.appendChild(sec);
  }
  function zonaFez(box) {
    var f = c.form, ch = cache(), sf = el('section', 'mv-sec'), sfh = el('div', 'mv-sec-h'), lb = el('label', 'mv-h2', 'O que se fez'); lb.htmlFor = 'c-fez';
    junta(sfh, lb, el('span', 'mv-sec-m', 'Opcional')); sf.appendChild(sfh);
    var fr = el('div', 'mv-chips envolve mv-frases'); fr.setAttribute('role', 'group'); fr.setAttribute('aria-label', 'Frases de um toque');
    var sug = ch.obras[f.obraId] && ch.obras[f.obraId].sugestoes;
    var ta = el('textarea', 'mv-campo curto' + (c.erroCampo && c.erroCampo.campo === 'texto' ? ' tentou' : ''));
    var marcar = function () { Array.prototype.forEach.call(fr.children, function (b) { b.setAttribute('aria-pressed', String(f.texto.indexOf(b.textContent) >= 0)); }); };
    D.frasesPara(sug).forEach(function (x, i) {
      var b = bt('mv-chip', x); b.setAttribute('data-k', 'frase-' + i);
      b.addEventListener('click', function () { f.texto = D.alternarFrase(f.texto, x); ta.value = f.texto; marcar(); mexeu('texto'); desenharBarraDia(); });
      fr.appendChild(b);
    });
    sf.appendChild(fr);
    ta.id = 'c-fez'; ta.value = f.texto; ta.maxLength = D.LIMITES.texto; ta.placeholder = 'Ou escreve, ou dita: o microfone do teclado.';
    ta.setAttribute('autocapitalize', 'sentences'); ta.setAttribute('enterkeyhint', 'enter'); ta.spellcheck = true; ta.setAttribute('data-k', 'texto');
    ta.addEventListener('input', function () { f.texto = ta.value; ta.classList.remove('tentou'); marcar(); mexeu('texto'); desenharBarraDia(); });
    marcar();
    sf.appendChild(ta);
    if (f.conhece && f.conhece.texto === false) { var dj = el('p', 'mv-dica mv-junta'); dj.id = 'c-fez-junta'; dj.appendChild(ic('mais')); dj.appendChild(el('span', null, 'Junta-se ao que já está escrito no diário de hoje')); ta.setAttribute('aria-describedby', 'c-fez-junta'); sf.appendChild(dj); }   // 2.ª revisão (2)
    if (c.erroCampo && c.erroCampo.campo === 'texto') { var er = el('p', 'mv-erro'); er.setAttribute('role', 'alert'); er.appendChild(ic('alerta')); er.appendChild(el('span', null, c.erroCampo.texto)); sf.appendChild(er); }
    box.appendChild(sf);
  }
  function notaDesconhecido() { var p = el('p', 'mv-faixa neu mv-desconhecido'); p.setAttribute('role', 'note'); p.appendChild(ic('semrede')); p.appendChild(el('span', 'mv-faixa-t', 'Sem rede: as Localizações e as fotos já enviadas não se vêem aqui, mas ficam como estão.')); return p; }
  function zonaLocs(box) {
    var f = c.form, ch = cache(), nl = f.localizacoes.length, sl = seccao('Localizações trabalhadas', 'Opcional', 'h-locs');
    if (f.conhece && f.conhece.localizacoes === false) { sl.appendChild(notaDesconhecido()); box.appendChild(sl); return; }
    var bl = bt('mv-obra'); bl.id = 'c-locs'; bl.setAttribute('data-k', 'locs');
    var li = el('span', 'mv-obra-ic'); li.appendChild(ic('obra')); bl.appendChild(li);
    var lt = el('span', 'mv-obra-t'), nomes = nomesLocs(f.obraId, f.localizacoes);
    lt.appendChild(el('span', 'mv-obra-n', nl ? nl + (nl === 1 ? ' localização' : ' localizações') : 'Escolher'));
    lt.appendChild(el('span', 'mv-obra-cod', nl ? nomes.join(' · ') : (ch.locs[f.obraId] ? 'Produtos e localizações da obra' : (online() ? 'A ler as localizações…' : 'Sem rede: ainda não as tenho neste telemóvel'))));
    bl.appendChild(lt); var la = el('span', 'mv-obra-acc', nl ? 'Trocar' : ''); la.appendChild(ic('chev')); bl.appendChild(la);
    bl.addEventListener('click', folhaLocs); sl.appendChild(bl); box.appendChild(sl);
  }
  function zonaFotos(box) {
    var f = c.form, ativas = D.fotosAtivas(f), sfo = seccao('Fotos', ativas.length ? ativas.length + ' de ' + D.LIMITES.fotos : 'Opcional · até ' + D.LIMITES.fotos, 'h-fotos-dia');
    if (f.conhece && f.conhece.fotos === false) { if (!(f.conhece.localizacoes === false)) sfo.appendChild(notaDesconhecido()); else sfo.appendChild(el('p', 'mv-fotos-nota', 'Para juntar fotos, abre o diário com rede.')); box.appendChild(sfo); return; }
    sfo.appendChild(fotosDia(f));
    if (c.erroFoto) { var ef = el('p', 'mv-erro'); ef.setAttribute('role', 'alert'); ef.appendChild(ic('alerta')); ef.appendChild(el('span', null, c.erroFoto)); sfo.appendChild(ef); }
    box.appendChild(sfo);
  }
  /** «Anular este diário» no fundo do formulário de um registo que já está no servidor: só com o `pode` dele. */
  function zonaAnular(box) {
    var f = c.form; if (!f || !f.corrigir || !D.podeNoRegisto(f, 'anular')) return;
    var b = bt('mv-link mv-link-tirar mv-link-anular'); b.id = 'b-dia-anular'; b.setAttribute('data-k', 'anular'); b.appendChild(ic('lixo')); b.appendChild(document.createTextNode('Anular este diário'));
    b.addEventListener('click', function () { folhaAnularDiario({ obraId: f.obraId, dia: f.dia, id: f.registoId, versao: f.versaoBase }); });
    box.appendChild(b);
  }
  /** Anular pede confirmação; depois vai à fila como comando, com Desfazer de 5 s (nada sai se a pessoa desfizer); sem rede
      segue quando houver rede. */
  function folhaAnularDiario(r) {
    folha({ titulo: 'Anular o diário de ' + D.textoDiaCurto(r.dia) + '?', sub: (obraDe(r.obraId) || {}).codigo || '', corpo: function (cc) {
      cc.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0', 'Deixa de contar nos homens da obra. As fotos que ainda não estão nos documentos da obra saem.'));
      cc.appendChild(el('p', 'mv-folha-txt', 'Enquanto o puderes corrigir, voltas a fazer o diário deste dia.' + (online() ? '' : ' Sem rede: segue quando houver rede.')));
    }, pe: function (p) {
      var b = bt('mv-btn neg', 'Anular o diário'); b.id = 'b-dia-anular-ok';
      b.addEventListener('click', function () { fecharFolha(); anularDiario(r); });
      p.appendChild(b);
    } });
  }
  /** Anular e tirar uma foto (13 nov 2026): um comando na fila (D.itemComandoDiario), com o Desfazer de sempre (o pedido só
      sai depois do aviso); sem rede fica no «Por enviar»; uma foto que um posto está a arquivar repete-se mais tarde. */
  var ADIAR_CMD = self.DOE_MOVEL_TF_ADIAR || 5000;   // o mesmo Desfazer dos trabalhos (os testes encurtam-no)
  function comandoDiario(o, texto, desfeito) {
    var s = sessao(), it = D.itemComandoDiario(Object.assign({ contaId: contaId(), contaNome: s && s.nome, novoId: function () { return M.novoId(); }, adiarMs: ADIAR_CMD }, o));
    c.fila.push(it); guardarItem(it); redesenhar();
    toast(texto + (online() ? '' : ' · segue quando houver rede'), { ms: ADIAR_CMD, itemId: it.id,
      desfazer: function () { c.fila = c.fila.filter(function (x) { return x !== it; }); apagarItem(it.id); if (desfeito) desfeito(); redesenhar(); },
      aoFim: function () { if (c.fila.indexOf(it) < 0) return; it.adiadoAte = ''; guardarItem(it); drenar(false); } });   // revisão (A1): um comando que já saiu da fila não volta
    return it;
  }
  function anularDiario(r) {
    if (c.form && c.form.registoId === r.id) { c.form = null; if (c.vista === 'v-diario') voltar(); }
    comandoDiario({ accao: 'anular', registoId: r.id, obraId: r.obraId, dia: r.dia, versaoBase: Number.isInteger(r.versao) ? r.versao : null }, 'Diário de ' + D.textoDiaCurto(r.dia) + ' anulado');
  }
  /** Tirar uma foto já enviada (o `pode` dela), sem prazo, enquanto não está arquivada. desfeito: o que volta se a pessoa desfizer. */
  function tirarFotoDiario(r, n, desfeito) {
    comandoDiario({ accao: 'foto-tirar', registoId: r.id, obraId: r.obraId, dia: r.dia, n: n }, 'Foto ' + n + ' tirada', desfeito);
  }
  /** O que um comando aceite muda neste telemóvel (a cópia do registo, a versão de base dos que esperam, o formulário aberto). */
  async function aoComandoDiario(q, res) {
    if (contaId() !== q.contaId) return;   // revisão (C5): como o aoGravado
    // revisão (P3): o aviso da reserva diz-se uma vez e nunca tira o lugar a um aviso com Desfazer
    if (res.estado !== 'entregue') { if (res.reservada && res.mensagem && !q.avisouReserva && !(toastAtual && toastAtual.desfazer)) { q.avisouReserva = true; guardarItem(q); toast(res.mensagem, { ms: 6000 }); } if (q.estado === 'parado' && q.accao === 'foto-tirar') aoTirarParado(q); return; }
    var ch = cache(), data = res.data || {}, k = D.chaveDia(q.obraId, q.dia), v = Number(data.versao) || 0;
    if (q.accao === 'anular') {
      D.aoAnulado(ch, q.obraId, q.dia, data); if (v) marcarVersaoMinha(ch, q.registoId, v);
      toast('Diário de ' + D.textoDiaCurto(q.dia) + ' anulado' + (data.removidas && data.removidas.length ? (data.removidas.length === 1 ? ' · 1 foto saiu' : ' · ' + data.removidas.length + ' fotos saíram') : ''), { ms: 3000 });
    } else {
      if (ch.registos[k]) { ch.registos[k].fotos = (ch.registos[k].fotos || []).filter(function (f) { return f.n !== q.n; }); ch.registos[k].versao = v; }
      if (v) { ch.versoes[q.registoId] = v; marcarVersaoMinha(ch, q.registoId, v); }
      // o que espera na fila deste registo (e o formulário aberto) parte da versão que este telemóvel conhecia: segue com a nova
      // revisão (C2): a foto sai também dos que esperam e do formulário (já não existe no servidor); P1: a versão sobe só se não é repetido
      c.fila.forEach(function (x) { if (x.tipo === 'diario' && x.registoId === q.registoId && !x.resposta) { x.fotos = (x.fotos || []).filter(function (f) { return !(f.n === q.n && f.estado === 'servidor'); }); if (!data.repetido && x.versaoBase === v - 1) x.versaoBase = v; guardarItem(x); } });
      if (c.form && c.form.registoId === q.registoId) { c.form.fotos = c.form.fotos.filter(function (f) { return !(f.n === q.n && f.estado === 'servidor'); }); if (!data.repetido && c.form.versaoBase === v - 1) c.form.versaoBase = v; if (c.vista === 'v-diario') zona('fotos'); }
    }
    gravarCache(); redesenhar();
    if (c.vista === 'v-diario7') { await lerDiasDe(q.obraId); if (c.vista === 'v-diario7') desenharDiario7(); }
  }
  /** Revisão (C2): um tirar que ficou parado (a foto já foi arquivada, ou já não existe): a foto continua no registo, por isso
      volta ao formulário e aos que esperam com o `n` dela, e deixa de estar «a tirar». */
  /** Uma versão que este telemóvel fez (um comando aceite): na cache da conta, as 200 mais recentes. */
  function marcarVersaoMinha(ch, id, v) { if (!ch.versoesMinhas || typeof ch.versoesMinhas !== 'object') ch.versoesMinhas = {}; ch.versoesMinhas[id + '|' + v] = true; var ks = Object.keys(ch.versoesMinhas); if (ks.length > 200) ks.slice(0, ks.length - 200).forEach(function (x) { delete ch.versoesMinhas[x]; }); }
  function aoTirarParado(q) {
    var reg = cache().registos[D.chaveDia(q.obraId, q.dia)], f0 = reg && (reg.fotos || []).filter(function (f) { return f.n === q.n; })[0];
    c.fila.forEach(function (x) { if (x.tipo !== 'diario' || x.registoId !== q.registoId || x.resposta || (x.omitir && x.omitir.fotos)) return; if (!(x.fotos || []).some(function (f) { return f.n === q.n; }) && f0) { x.fotos.push({ n: f0.n, nPedido: f0.n, sha256: f0.sha256, tipo: f0.tipo, tamanho: f0.tamanho, estado: 'servidor' }); guardarItem(x); } });
    if (c.form && c.form.registoId === q.registoId) { c.form.fotos.forEach(function (f) { if (f.n === q.n) { f.aTirar = false; f.pode = (f.pode || []).filter(function (a) { return a !== 'tirar'; }); } }); c.erroFoto = 'A foto ' + q.n + ' não saiu: ' + (q.erro || 'o servidor não a deixou tirar.'); if (c.vista === 'v-diario') zona('fotos'); }
  }
  function nomesLocs(ob, ids) {
    var mapa = {}, lc = cache().locs[ob];
    ((lc && lc.produtos) || []).forEach(function (p) { (p.localizacoes || []).forEach(function (l) { mapa[l.id] = l.nome || l.codigo; }); });
    return ids.map(function (id) { return mapa[id] || id; });
  }
  /** Os homens de uma equipa e, quando os tem, as horas e o trabalho: «2 (7,5 h, Piso 1)». */
  function eqTxt(ob, e) { var m = (e.horas ? [horasTxt(e.horas)] : []).concat(e.localizacao ? nomesLocs(ob, [e.localizacao]) : []); return e.homens + (m.length ? ' (' + m.join(', ') + ')' : ''); }
  function fotosDia(f) {
    var box = el('div'), ativas = D.fotosAtivas(f), pode = D.podeJuntarFoto(f), prep = c.aPreparar || 0;
    var add = function (cls, nomeIc, txt, rot, input) { var b = bt('mv-add' + (cls ? ' ' + cls : '')); b.appendChild(ic(nomeIc)); b.appendChild(el('span', null, txt)); if (rot) b.setAttribute('aria-label', rot); b.disabled = prep > 0; b.addEventListener('click', function () { gravarRascunhoJa(); $(input).click(); }); return b; };
    if (!ativas.length && !prep) { var vz = el('div', 'mv-fotos-vazio'); var cam = add('cam', 'cam', 'Tirar foto', '', 'd-cam'); cam.id = 'b-cam-dia'; vz.appendChild(cam); vz.appendChild(add('gal', 'gal', 'Galeria', 'Juntar da galeria', 'd-gal')); box.appendChild(vz); return box; }
    var g = el('div', 'mv-fotos');
    f.fotos.forEach(function (ft, i) {
      if (ft.estado === 'sem-lugar' || ft.estado === 'fora-de-prazo') return;
      var cel = el('div', 'mv-foto' + (ft.blob ? '' : ' srv')), outro = !ft.blob && ft.estadoServidor === 'por-enviar';
      if (ft.blob) { if (!ft.prev && URL.createObjectURL) ft.prev = URL.createObjectURL(ft.blob); var img = el('img'); img.alt = 'Foto ' + (i + 1); img.src = ft.prev || ''; cel.appendChild(img); }
      else { cel.appendChild(ic('gal')); cel.appendChild(el('span', null, 'Foto ' + ft.n)); cel.appendChild(el('small', null, outro ? 'por enviar noutro telemóvel' : 'já enviada')); }
      // 13 nov 2026: uma foto já enviada só se tira com o `pode` dela (enquanto não está arquivada), pelo comando foto-tirar; uma
      // deste telemóvel ainda por enviar sai só daqui
      var servidor = ft.estado === 'servidor', podeTirar = !ft.aTirar && (!servidor || (ft.pode || []).indexOf('tirar') >= 0);
      if (ft.aTirar) { cel.classList.add('a-tirar'); cel.appendChild(el('small', 'mv-foto-atirar', 'a tirar…')); }
      if (podeTirar) {
        var x = bt('mv-foto-x'); x.setAttribute('aria-label', outro ? 'Tirar esta foto do diário' : 'Tirar a foto ' + (i + 1)); var sp = el('span'); sp.appendChild(ic('x')); x.appendChild(sp);
        x.addEventListener('click', function () {
          // revisão (C2): sai SÓ pelo comando foto-tirar; até lá fica na lista do formulário (marcada «a tirar») e numa correcção
          if (servidor) { ft.aTirar = true; zona('fotos'); tirarFotoDiario({ id: f.registoId, obraId: f.obraId, dia: f.dia }, ft.n, function () { ft.aTirar = false; if (c.form === f) zona('fotos'); }); return; }
          if (ft.prev && URL.revokeObjectURL) URL.revokeObjectURL(ft.prev); if (ft.sha256) { f.tiradasSha = f.tiradasSha || []; f.tiradasSha.push(ft.sha256); } D.tirarFoto(f, i); f.tocouFotosOuLocs = true; mexeu('fotos'); zona('fotos'); desenharBarraDia();
        });
        cel.appendChild(x);
      }
      g.appendChild(cel);
    });
    for (var k = 0; k < prep; k++) { var p = el('div', 'mv-foto prep'); p.setAttribute('role', 'status'); p.appendChild(el('span', 'pulsa', 'A preparar…')); var pb = el('div', 'mv-pb'); pb.appendChild(el('i')); p.appendChild(pb); g.appendChild(p); }
    var livres = pode ? D.LIMITES.fotos - ativas.length - prep : 0;
    if (livres >= 1) { var c1 = add('cam', 'cam', 'Câmara', 'Tirar outra foto', 'd-cam'); c1.id = 'b-cam-dia'; g.appendChild(c1); }
    if (livres >= 2) g.appendChild(add('', 'gal', 'Galeria', 'Juntar da galeria', 'd-gal'));
    box.appendChild(g);
    if (livres === 1) { var lk = bt('mv-link'); lk.appendChild(ic('gal')); lk.appendChild(document.createTextNode('Ou da galeria')); lk.addEventListener('click', function () { $('d-gal').click(); }); box.appendChild(lk); }
    if (!livres && !prep) box.appendChild(el('p', 'mv-fotos-nota', pode || ativas.length >= D.LIMITES.fotos ? D.LIMITES.fotos + ' de ' + D.LIMITES.fotos + ', o máximo. Tira uma (✕) para juntar outra.' : 'Este diário já usou todas as fotos que pode ter.'));
    return box;
  }
  async function juntarFotos(lista) {
    var files = Array.prototype.slice.call(lista || []); c.erroFoto = '';
    if (!files.length || c.aPreparar || !c.form) return;
    var f = c.form, cabem = Math.max(0, D.LIMITES.fotos - D.fotosAtivas(f).length);
    if (files.length > cabem) c.erroFoto = 'No máximo ' + D.LIMITES.fotos + ' fotos por diário.';
    files = files.slice(0, cabem);
    var redesenhar = function () { if (c.vista === 'v-diario' && c.form === f) { zona('fotos'); desenharBarraDia(); } };
    c.aPreparar = files.length; f.aPreparar = true; redesenhar();
    try {
      for (var i = 0; i < files.length; i++) {
        try { var x = await A.comprimir(files[i]); if (c.form !== f) break; if (!D.juntarFoto(f, x)) { c.erroFoto = 'Este diário já não leva mais fotos.'; break; } mexeu('fotos'); }
        catch (e) { c.erroFoto = (e && e.message) || 'Não consegui abrir esta foto.'; }
        c.aPreparar = files.length - i - 1; redesenhar();
      }
    } finally { c.aPreparar = 0; f.aPreparar = false; redesenhar(); }
  }
  function folhaEquipa(i) {
    var f = c.form, nova = i == null, e = nova ? null : f.equipas[i];
    var sug = D.sugestoesLivres(f.equipas, (cache().obras[f.obraId] && cache().obras[f.obraId].sugestoes.equipas) || [], nova ? undefined : i);
    var usar = function (eq) { var r = D.porEquipa(f.equipas, eq, nova ? undefined : i, pedeHoras(f)); if (!r.ok) { var er = $('fx-erro'); if (er) { er.textContent = r.motivo; er.hidden = false; } return; } mexeu('equipas'); fecharFolha(); zona('hom'); desenharBarraDia(); };
    folha({ titulo: nova ? 'Nova equipa' : 'Equipa', sub: 'DOE ou um subempreiteiro · sem nomes de pessoas', foco: function () { return $('fx-t'); }, corpo: function (cc) {
      if (sug.length) { cc.appendChild(el('p', 'mv-lh', 'Já escritas nesta obra')); sug.forEach(function (s) { var b = bt('mv-lo'); b.setAttribute('aria-pressed', String(!!e && D.chaveEquipa(e) === D.chaveEquipa(s))); junta(b, el('span', 'mv-lo-n', s.nome), ic('ok')); b.addEventListener('click', function () { usar(s); }); cc.appendChild(b); }); }
      cc.appendChild(el('p', 'mv-lh', 'Outra equipa'));
      var lin = el('div', 'mv-ml-a'), inp = el('input', 'mv-in'); inp.id = 'c-equipa'; inp.type = 'text'; inp.placeholder = 'Nome da equipa ou do subempreiteiro'; inp.setAttribute('aria-label', 'Nome da equipa'); inp.setAttribute('autocapitalize', 'words'); inp.setAttribute('enterkeyhint', 'done'); inp.maxLength = D.LIMITES.nomeEquipa;
      if (e && e.tipo !== 'DOE') inp.value = e.nome;
      var ok = bt('mv-btn compacto mv-btn-curto', 'Usar'); ok.addEventListener('click', function () { usar({ tipo: 'SUB', nome: inp.value }); });
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); ok.click(); } });
      junta(lin, inp, ok); cc.appendChild(lin);
      var er = el('p', 'mv-erro ama'); er.id = 'fx-erro'; er.hidden = true; er.setAttribute('role', 'alert'); cc.appendChild(er);
      if (!nova) { var t = bt('mv-link mv-link-tirar'); t.appendChild(ic('lixo')); t.appendChild(document.createTextNode('Tirar esta equipa')); t.addEventListener('click', function () { D.porTrabalho(f, i, ''); f.equipas.splice(i, 1); mexeu('equipas'); fecharFolha(); zona('hom'); desenharBarraDia(); }); cc.appendChild(t); }
    } });
  }
  function pedeHoras(f) { var o = cache().obras[f.obraId]; return !!(o && o.pedeHoras); }
  function horasTxt(h) { return String(Number(h) || D.LIMITES.horasDia).replace('.', ',') + ' h'; }
  /** O trabalho e as horas de uma equipa. As horas são por pessoa; sem se mexer nelas, o computador conta 8. */
  function folhaHoras(i) {
    var f = c.form, e = f.equipas[i], lc = cache().locs[f.obraId], semLocs = f.conhece && f.conhece.localizacoes === false;
    if (!e) return;
    folha({ titulo: e.nome, sub: 'Em que trabalho e quantas horas', alta: true, corpo: function (cc) {
      var linha = el('div', 'mv-eq mv-eq-folha'), v = el('span', 'mv-eq-v', horasTxt(e.horas)), passo = function (nome, rot, d) {
        var b = bt('mv-passo'); b.appendChild(ic(nome)); b.setAttribute('aria-label', rot);
        b.addEventListener('click', function () { e.horas = D.mudarHoras(e.horas, d); v.textContent = horasTxt(e.horas); mexeu('equipas'); limites(); }); return b; };
      var bMenos = passo('menos', 'Menos meia hora', -0.5), bMais = passo('mais', 'Mais meia hora', 0.5);
      var limites = function () { bMenos.disabled = e.horas != null && e.horas <= D.LIMITES.horasMin; bMais.disabled = e.horas >= D.LIMITES.horasMax; };
      limites();
      v.id = 'v-horas'; v.setAttribute('aria-live', 'polite');
      junta(linha, el('span', 'mv-eq-n mv-eq-rot', 'Horas por pessoa'), bMenos, v, bMais); cc.appendChild(linha);
      if (semLocs) { cc.appendChild(notaDesconhecido()); return; }
      listaLocs(cc, lc, function (id) { return e.localizacao === id; }, function (id, b) {
        if (!D.porTrabalho(f, i, e.localizacao === id ? '' : id)) { toast('Este diário já tem ' + D.LIMITES.localizacoes + ' localizações.'); return; }
        f.tocouFotosOuLocs = true; mexeu('equipas'); mexeu('localizacoes');
        Array.prototype.forEach.call(cc.querySelectorAll('.mv-lo-v'), function (x) { x.setAttribute('aria-pressed', String(x === b && e.localizacao === id)); });
      });
    }, pe: function (p) { var b = bt('mv-btn pri', 'Feito'); b.id = 'b-horas-feito'; b.addEventListener('click', function () { fecharFolha(); }); p.appendChild(b); },
    depois: function () { if (c.vista === 'v-diario') { zona('hom'); zona('locs'); desenharBarraDia(); } return document.querySelector('[data-k="eq-h-' + i + '"]'); } });
  }
  /** A lista de Localizações da obra com a procura: a das trabalhadas (várias) e a do trabalho de uma equipa (uma). */
  function listaLocs(cc, lc, marcada, aoTocar) {
    if (!lc) { cc.appendChild(el('p', 'mv-vazio', online() ? 'A ler as localizações da obra… fecha e abre outra vez daqui a nada.' : 'Sem rede, e ainda não tenho as localizações desta obra neste telemóvel.')); return; }
    var pq = el('div', 'mv-pesq'); pq.appendChild(ic('proc'));
    var q = el('input', 'mv-in'); q.type = 'search'; q.id = 'q-locs'; q.placeholder = 'Procurar produto ou localização'; q.setAttribute('aria-label', 'Procurar produto ou localização'); q.setAttribute('inputmode', 'search'); q.setAttribute('enterkeyhint', 'search'); q.autocomplete = 'off';
    pq.appendChild(q); cc.appendChild(pq);
    var lista = el('div'); cc.appendChild(lista);
    var desenhar = function () {
      limpar(lista); var qq = String(q.value || ''), n = 0;
      var norm = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }, partes = norm(qq).trim().split(/\s+/).filter(Boolean);
      (lc.produtos || []).forEach(function (p) {
        var ls = (p.localizacoes || []).filter(function (l) { var h = norm(p.nome + ' ' + l.codigo + ' ' + l.nome); return partes.every(function (x) { return h.indexOf(x) >= 0; }); });
        if (!ls.length) return;
        lista.appendChild(el('p', 'mv-lh', p.nome));
        ls.forEach(function (l) {
          n++;
          var on = marcada(l.id), b = bt('mv-lo mv-lo-v'); b.setAttribute('aria-pressed', String(on));
          var chk = el('span', 'mv-chk'); chk.setAttribute('aria-hidden', 'true'); chk.appendChild(ic('ok'));
          var nm = el('span', 'mv-lo-n', l.nome); if (l.codigo) nm.appendChild(el('small', null, l.codigo));
          junta(b, chk, nm);
          b.addEventListener('click', function () { aoTocar(l.id, b); });
          lista.appendChild(b);
        });
      });
      if (!n) lista.appendChild(el('p', 'mv-vazio', qq.trim() ? 'Nada com «' + qq.trim() + '».' : 'Esta obra ainda não tem localizações.'));
    };
    q.addEventListener('input', desenhar); desenhar();
  }
  function folhaLocs() {
    var f = c.form, lc = cache().locs[f.obraId];
    var rotulo = function () { var n = f.localizacoes.length; return n ? 'Feito · ' + n + (n === 1 ? ' localização' : ' localizações') : 'Feito'; };
    folha({ titulo: 'Localizações trabalhadas', alta: true, corpo: function (cc) {
      listaLocs(cc, lc, function (id) { return f.localizacoes.indexOf(id) >= 0; }, function (id, b) {
        var ix = f.localizacoes.indexOf(id);
        if (ix >= 0) { f.localizacoes.splice(ix, 1); if (D.largarTrabalho(f, id)) { mexeu('equipas'); zona('hom'); } } else if (f.localizacoes.length < D.LIMITES.localizacoes) f.localizacoes.push(id);
        f.tocouFotosOuLocs = true; mexeu('localizacoes'); b.setAttribute('aria-pressed', String(ix < 0)); var bf = $('b-locs-feito'); if (bf) bf.textContent = rotulo();
      });
    }, pe: function (p) { var b = bt('mv-btn pri', rotulo()); b.id = 'b-locs-feito'; b.addEventListener('click', function () { fecharFolha(function () { return $('c-locs'); }); zona('locs'); desenharBarraDia(); }); p.appendChild(b); },
    depois: function () { if (c.vista === 'v-diario') zona('locs'); return $('c-locs'); } });
  }
  function desenharBarraDia() {
    var box = $('barra-dia'); if (!box || !c.form) return;
    limpar(box);
    var f = c.form, fl = D.faltaDiario(f, !!obraDe(f.obraId)), hd = hojeDia(), nota = el('p', 'mv-barra-nota'); nota.id = 'barra-nota-dia';
    var txt, nomeIc;
    if (semArmazem()) { nomeIc = 'alerta'; txt = 'Neste telemóvel não consigo guardar: não feches esta página'; nota.classList.add('falta'); }
    else if (fl && (c.tentou || fl.espera)) { nomeIc = fl.espera ? 'relogio' : 'alerta'; txt = fl.texto; nota.classList.add('falta'); if (c.tentou && !fl.espera) nota.classList.add('tentou'); }
    else if (!online()) { nomeIc = 'semrede'; txt = 'Sem rede: fica guardado e segue sozinho'; }
    else if (!A.sessaoValida()) { nomeIc = 'relogio'; txt = 'Sessão acabada: guarda e entra outra vez'; }
    else if (f.corrigir) { nomeIc = 'relogio'; txt = 'Corriges e anulas até 7 dias depois do dia; depois, só o DO ou o GP'; }
    if (txt) { nota.appendChild(ic(nomeIc)); nota.appendChild(el('span', null, txt)); box.appendChild(nota); }
    var b = bt('mv-btn pri', fl && !fl.espera ? fl.texto : D.rotuloGuardar(f, hd.dia)); b.id = 'b-dia';
    b.setAttribute('aria-disabled', fl ? 'true' : 'false');
    b.addEventListener('click', guardarDiario);
    box.appendChild(b);
    A.medirBarra();
  }
  var aGuardar = false;
  async function guardarDiario() {
    var f = c.form; if (!f || aGuardar) return;
    var fl = D.faltaDiario(f, !!obraDe(f.obraId));
    if (fl) { c.tentou = true; desenharBarraDia(); if (fl.campo === 'obra') { var bo = $('c-obra-dia'); if (bo) bo.click(); } return; }
    if (f.corrigir && !D.mudouAlgo(f) && (f.fotos || []).some(function (x) { return x.aTirar; })) { apagarRascunho(f.obraId, f.dia); c.form = null; voltar(); return; }   // revisão (A2)
    if (f.corrigir && !D.mudouAlgo(f)) { apagarRascunho(f.obraId, f.dia); toast('Não mudaste nada: o diário fica como estava.', { ms: 3000 }); voltar(); return; }
    aGuardar = true;
    try {
      var s = sessao(), item = D.itemDaFila({ form: f, contaId: contaId(), contaNome: s && s.nome, novoId: function () { return M.novoId(); } });
      // o que estava parado para este registo (recusado, B4) é substituído por esta correcção: nada dele entrou no servidor
      c.fila.filter(function (q) { return q.tipo === 'diario' && q.contaId === contaId() && q.registoId === item.registoId && q.estado === 'parado' && (q.fotos || []).every(function (fp) { return !fp.blob || ['sem-lugar', 'removida', 'fora-de-prazo'].indexOf(fp.estado) >= 0 || (f.tiradasSha || []).indexOf(fp.sha256) >= 0 || item.fotos.some(function (fn) { return fn.blob && fn.sha256 === fp.sha256; }); }); }).forEach(function (q) { c.fila = c.fila.filter(function (x) { return x !== q; }); apagarItem(q.id); });
      var r = D.porNaFila(c.fila, item); c.fila = r.fila;
      await guardarItem(r.item);
      apagarRascunho(f.obraId, f.dia);
      c.envio = { item: r.item, fase: 'a-enviar' };
      c.form = null;
      if (!A.sessaoValida()) {   // A3: fica na fila e pede o login; depois de entrar volta aqui e segue
        c.envio.fase = 'guardado'; c.envio.mensagem = 'Guardado no telemóvel · entra outra vez para seguir.';   // A3
        abrir('v-dia-envio', true);
        A.pedirLogin('Guardado no telemóvel · entra outra vez para seguir.');
        return;
      }
      abrir('v-dia-envio', true);
      drenar(true);
    } finally { aGuardar = false; }
  }

  // ── Diário guardado (o ecrã de envio) ──
  function rlinha(rot, val) { var d = el('div', 'mv-rl'); d.appendChild(el('span', null, rot)); d.appendChild(typeof val === 'string' ? el('b', null, val) : val); return d; }
  function desenharDiaEnvio() {
    var v = $('v-dia-envio'); if (!v || !c.envio) return;
    limpar(v);
    var e = c.envio, it = e.item, o = obraDe(it.obraId), fase = e.fase, selo = el('div', 'mv-selo'), om = it.omitir || {};
    selo.setAttribute('role', 'img');
    if (fase === 'a-enviar') { selo.className = 'mv-selo nav'; selo.setAttribute('aria-label', 'A enviar'); var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'mv-roda'); s.setAttribute('viewBox', '0 0 72 72'); s.setAttribute('aria-hidden', 'true'); var ci = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); ci.setAttribute('cx', '36'); ci.setAttribute('cy', '36'); ci.setAttribute('r', '34'); s.appendChild(ci); selo.appendChild(s); selo.appendChild(ic('subir')); }
    else if (fase === 'guardado') { selo.className = 'mv-selo ama'; selo.setAttribute('aria-label', 'Guardado no telemóvel'); selo.appendChild(ic(semArmazem() ? 'alerta' : 'tel')); }
    else if (fase === 'parado') { selo.className = 'mv-selo neg'; selo.setAttribute('aria-label', 'Não entrou'); selo.appendChild(ic('alerta')); }
    else { selo.setAttribute('aria-label', 'Guardado'); selo.appendChild(ic('ok')); }
    v.appendChild(selo);
    var est = el('div', 'mv-env-estado'); est.setAttribute('aria-live', 'polite'); est.setAttribute('aria-atomic', 'true');
    var t = el('h1', 'mv-env-t'); t.id = 'de-titulo'; t.tabIndex = -1; t.setAttribute('data-foco-inicial', '');
    var nf = (it.fotos || []).filter(function (x) { return x.blob || x.prev; }).length, tot = D.totalHomens(it.equipas);
    var sub = el('p', 'mv-env-s');
    if (fase === 'a-enviar') { t.textContent = 'A enviar…'; sub.textContent = 'Não feches a app até chegar a confirmação.'; }
    else if (fase === 'guardado') { t.textContent = semArmazem() ? 'Por enviar' : 'Diário guardado no telemóvel'; sub.textContent = semArmazem() ? 'Neste telemóvel não consigo guardar: não feches esta página. Segue quando houver rede.' : (e.mensagem && !e.rede ? e.mensagem : 'Segue sozinho quando houver rede, com a app aberta.'); }
    else if (fase === 'parado') { t.textContent = 'Não entrou'; sub.textContent = e.mensagem || it.erro || ''; }
    else { t.textContent = 'Diário de ' + D.textoDiaMes(it.dia) + ' guardado'; sub.textContent = (o ? o.codigo + ' · ' : '') + D.txtHomens(tot) + (nf ? ' · ' + nf + (nf === 1 ? ' foto' : ' fotos') : ''); }
    est.appendChild(t); est.appendChild(sub); v.appendChild(est);
    (it.avisos || []).forEach(function (a) { var p = el('p', 'mv-erro ama'); p.appendChild(ic('alerta')); p.appendChild(el('span', null, a)); v.appendChild(p); });
    var semLugar = (it.fotos || []).filter(function (x) { return x.estado === 'sem-lugar'; }).length;
    if (semLugar && !(it.avisos || []).some(function (a) { return /não coube/.test(a); })) { var p2 = el('p', 'mv-erro ama'); p2.appendChild(ic('alerta')); p2.appendChild(el('span', null, semLugar === 1 ? 'Uma foto não coube no diário.' : semLugar + ' fotos não couberam no diário.')); v.appendChild(p2); }
    var lista = el('div', 'mv-lista');
    lista.appendChild(rlinha('Equipas', it.equipas.length ? it.equipas.map(function (q) { return q.nome + ' ' + eqTxt(it.obraId, q); }).join(' · ') : 'Sem homens'));
    if (it.texto && !om.texto) lista.appendChild(rlinha('O que se fez', it.texto));
    if (!om.localizacoes && it.localizacoes.length) lista.appendChild(rlinha('Localizações', nomesLocs(it.obraId, it.localizacoes).join(' · ')));
    if (om.localizacoes || om.fotos) lista.appendChild(rlinha('Localizações e fotos', 'ficam como estavam'));
    if (nf) { var mi = el('b', 'mv-minis'); it.fotos.forEach(function (x, i) { if (!x.blob && !x.prev) return; if (!x.prev && URL.createObjectURL) x.prev = URL.createObjectURL(x.blob); var im = el('img'); im.alt = 'Foto ' + (i + 1); im.src = x.prev; mi.appendChild(im); }); lista.appendChild(rlinha('Fotos', mi)); }
    v.appendChild(lista);
    if (fase === 'feito') { var cm = el('p', 'mv-calmo'); cm.appendChild(ic('ok')); cm.appendChild(document.createTextNode('Corriges e anulas até 7 dias depois do dia em que registaste. Depois, só o DO ou o GP.')); v.appendChild(cm); }
    var bb = limpar($('barra-dia-env'));
    var bf = bt('mv-btn pri', 'Feito'); bf.id = 'b-dia-feito'; bf.addEventListener('click', function () { c.envio = null; irHoje(true); });
    if (fase === 'guardado' || fase === 'parado') { var vf = bt('mv-btn ghost compacto', 'Ver por enviar'); vf.addEventListener('click', function () { c.envio = null; abrir('v-fila', true); }); bb.appendChild(vf); }
    bb.appendChild(bf);
    A.medirBarra();
  }

  // ── Diário · 7 dias: os da obra, pelo servidor (M3) ──
  async function abrirDiario7() { abrir('v-diario7'); if (online() && A.sessaoValida()) { var ok = await lerDiasDe(obraHoje()); if (ok && c.vista === 'v-diario7') desenharDiario7(); } }
  function desenharDiario7() {
    var v = $('v-diario7'); if (!v) return; limpar(v);
    var ob = obraHoje(), o = obraDe(ob), hd = hojeDia(), sr = serieDe(ob), e = estadoDiarioHoje(ob);
    var lead = el('p', 'mv-lead'); lead.tabIndex = -1; lead.setAttribute('data-foco-inicial', '');
    if (o) junta(lead, el('code', null, o.codigo || ''), ' · ' + o.nome + (sr.obra ? ' · todos os registos da obra' : ' · os teus registos'));
    if (sr.obra && sr.lidoEm && (!online() || /^de /.test(D.textoDados(sr.lidoEm)))) lead.appendChild(document.createTextNode(' · dados ' + D.textoDados(sr.lidoEm)));
    v.appendChild(lead);
    var g = el('div', 'mv-d7g'); g.appendChild(graf7(sr.s, true)); v.appendChild(g);
    var leg = el('div', 'mv-segleg'), med = D.media(sr.s);
    var it = function (cls, txt) { var s = el('span'); s.appendChild(el('i', cls)); s.appendChild(document.createTextNode(txt)); leg.appendChild(s); };
    it('doe', 'DOE'); it('sub', 'Subempreiteiros'); it('tr', 'Dia sem diário'); if (med) it('med', 'média ' + Math.round(med));
    v.appendChild(leg);
    if (!sr.obra) v.appendChild(el('p', 'mv-lead mv-d7-nota', online() ? 'Ainda não li os dias desta obra.' : 'Sem rede: os dias da obra vêem-se quando houver rede.'));
    var lista = el('div', 'mv-lista mv-d7lista');
    sr.s.slice().reverse().forEach(function (x) {
      var util = !x.fds && !x.feriado;
      var anx = anularPorEnviar(ob, x.dia);   // revisão (C3): o dia com um anular por enviar
      if (anx) { var da = el('div', 'mv-fl mv-d7l sem'), ta = el('span', 'mv-fl-t'); ta.appendChild(el('b', null, (x.hoje ? 'Hoje' : D.textoDiaCurto(x.dia)) + ' · anulado, por enviar')); ta.appendChild(el('small', null, anx.tentou || (c.emCurso && c.atual === anx.id) ? 'Pode já ter seguido' : (online() ? 'Ainda dá para desfazer no «Por enviar»' : 'Segue quando houver rede'))); da.appendChild(ta); lista.appendChild(da); return; }
      if (x.hoje && !x.tem) {
        var d0 = el('div', 'mv-fl mv-d7l sem'), t0 = el('span', 'mv-fl-t'); t0.appendChild(el('b', null, 'Hoje · ' + (e.pend ? 'por enviar' : (util ? 'por fazer' : (x.feriado ? 'feriado' : 'fim de semana'))))); t0.appendChild(el('small', null, e.pend ? D.txtHomens(D.totalHomens(e.pend.equipas)) + ' · segue quando houver rede' : 'Ainda sem o teu registo')); d0.appendChild(t0); lista.appendChild(d0); return;
      }
      if (!x.tem) {
        if (!x.conhecido) return;                                   // nunca se afirma «sem diário» sobre um dia que não se conhece
        if (x.feriado) { var df = el('div', 'mv-fl mv-d7l sem'), tf = el('span', 'mv-fl-t'); tf.appendChild(el('b', null, D.textoDiaCurto(x.dia))); tf.appendChild(el('small', null, 'Feriado · ' + x.feriado)); df.appendChild(tf); lista.appendChild(df); return; }
        if (x.fds) return;
        var ds = el('div', 'mv-fl mv-d7l sem'), ts = el('span', 'mv-fl-t'); ts.appendChild(el('b', null, D.textoDiaCurto(x.dia))); ts.appendChild(el('small', null, 'Sem diário')); ds.appendChild(ts); lista.appendChild(ds); return;
      }
      var b = bt('mv-fl mv-d7l'); b.appendChild(el('span', 'mv-d7n', String(x.total)));
      var t = el('span', 'mv-fl-t'); t.appendChild(el('b', null, x.hoje ? 'Hoje' : D.textoDiaCurto(x.dia)));
      var resumo = sr.obra ? (x.registos === 1 ? '1 registo' : x.registos + ' registos') + (x.meu ? ' · o teu: ' + D.txtHomens(Number(x.meu.totalHomens) || 0) : '') : (String(x.texto || '').split(/[.\n]/)[0] || D.txtHomens(x.total));
      t.appendChild(el('small', null, resumo));
      b.appendChild(t); b.appendChild(ic('chev'));
      b.addEventListener('click', function () { folhaDia(x, sr.obra); });
      lista.appendChild(b);
    });
    v.appendChild(lista);
    // 13 nov 2026: os meus registos de antes dos 7 dias (o servidor dá 14): quem os fez corrige-os até 7 dias depois do dia
    var dd = (cache().dias[ob] && cache().dias[ob].data && cache().dias[ob].data.dias) || [], antes = dd.filter(function (x) { return x.meu && D.difDias(x.dia, hd.dia) >= 7; }).sort(function (a, b) { return a.dia < b.dia ? 1 : -1; });
    if (antes.length && tem('diario')) {
      v.appendChild(el('p', 'mv-lh', 'Os teus de antes'));
      var la = el('div', 'mv-lista mv-d7lista');
      antes.forEach(function (x) {
        var b = bt('mv-fl mv-d7l'); b.appendChild(el('span', 'mv-d7n', String(Number(x.meu.totalHomens) || 0)));
        var t = el('span', 'mv-fl-t'); t.appendChild(el('b', null, D.textoDiaCurto(x.dia))); t.appendChild(el('small', null, 'o teu: ' + D.txtHomens(Number(x.meu.totalHomens) || 0)));
        b.appendChild(t); b.appendChild(ic('chev'));
        b.addEventListener('click', function () { folhaDia({ dia: x.dia, total: x.total, doe: x.doe, sub: x.sub, registos: x.registos, meu: x.meu, hoje: false }, true); });
        la.appendChild(b);
      });
      v.appendChild(la);
    }
    var bb = limpar($('barra-d7'));
    if (tem('diario') && (e.meu || e.pend || podeReg('diario', ob))) { var bd = bt('mv-btn pri', e.meu || e.pend ? 'Corrigir o diário de hoje' : 'Fazer o diário de hoje'); bd.id = 'b-d7'; bd.addEventListener('click', function () { abrirDiario(ob); }); bb.appendChild(bd); }
    A.medirBarra();
  }
  function folhaDia(x, daObra) {
    var ob = obraHoje(), h = (cache().hist || []).filter(function (y) { return y.obraId === ob && y.dia === x.dia; })[0], hd = hojeDia().dia;
    // 13 nov 2026: o meu registo deste dia, para Corrigir e Anular. O `pode` vem do servidor (lido ao abrir, com rede).
    var meuDele = !!(x.meu || (h && !h.soEquipas)) && tem('diario');
    var pe = function (p, est) {
      limpar(p);
      if (est.lendo) { p.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0 pulsa', 'A ver o teu registo…')); return; }
      var reg = est.reg;
      if (!reg) { p.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0', est.semRede ? 'Para corrigir ou anular, abre com rede.' : 'Já não tens registo neste dia.')); return; }
      if (!D.podeNoRegisto(reg, 'corrigir') && !D.podeNoRegisto(reg, 'anular')) { p.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0', 'Já passaram os 7 dias: agora, só o DO ou o GP o corrigem.')); peFotos(p, reg); return; }
      if (D.podeNoRegisto(reg, 'corrigir')) { var bc = bt('mv-btn pri'); bc.id = 'b-dia-cor'; bc.appendChild(ic('lapis')); bc.appendChild(document.createTextNode('Corrigir')); bc.addEventListener('click', function () { A.fecharFolhas(true); abrirDiario(ob, false, true, x.dia === hd ? null : x.dia); }); p.appendChild(bc); }
      if (D.podeNoRegisto(reg, 'anular')) { var ba = bt('mv-link mv-link-anular'); ba.id = 'b-dia7-anular'; ba.appendChild(ic('lixo')); ba.appendChild(document.createTextNode('Anular este diário')); ba.addEventListener('click', function () { folhaAnularDiario({ obraId: ob, dia: x.dia, id: reg.id, versao: reg.versao }); }); p.appendChild(ba); }
      p.appendChild(el('p', 'mv-folha-txt', 'Corriges e anulas até 7 dias depois do dia em que registaste. Depois, só o DO ou o GP.'));
      if (!D.podeNoRegisto(reg, 'corrigir')) peFotos(p, reg);   // com Corrigir, as fotos tiram-se no formulário
    };
    var peFotos = function (p, reg) {   // as fotos que ainda se tiram (o `pode` de cada uma; sem prazo, enquanto não estão arquivadas)
      var ts = ((reg && reg.fotos) || []).filter(function (f) { return (f.pode || []).indexOf('tirar') >= 0; });
      ts.forEach(function (f) { var b = bt('mv-link mv-foto-acc'); b.setAttribute('data-k', 'dia-foto-tirar-' + f.n); b.appendChild(ic('x')); b.appendChild(document.createTextNode('Tirar a foto ' + f.n)); b.addEventListener('click', function () { fecharFolha(); tirarFotoDiario({ id: reg.id, obraId: ob, dia: x.dia }, f.n); }); p.appendChild(b); });
      if (ts.length) p.appendChild(el('p', 'mv-folha-txt', 'Uma foto sai enquanto não estiver arquivada; depois, só o DO ou o GP a retiram.'));
    };
    if (meuDele) {
      var est = { lendo: online() && A.sessaoValida(), reg: null, semRede: !online() };
      (est.lendo ? lerDiaAgora(ob, x.dia) : Promise.resolve(null)).then(function (dt) {
        est.lendo = false;
        if (dt) est.reg = dt.meu || null; else { est.semRede = true; }
        var p = $('fx-p'), d = $('folha-casca'); if (p && d && d.open && d.getAttribute('data-dia') === x.dia) pe(p, est);
      });
    }
    var fd = folha({ titulo: D.textoDiaCurto(x.dia), sub: (obraDe(ob) || {}).codigo || '', pe: meuDele ? function (p) { pe(p, est); } : null, corpo: function (cc) {
      if (daObra) {
        cc.appendChild(rlinha('Homens na obra', D.txtHomens(x.total)));
        cc.appendChild(rlinha('DOE', String(x.doe))); cc.appendChild(rlinha('Subempreiteiros', String(x.sub)));
        cc.appendChild(rlinha('Registos', String(x.registos)));
        cc.appendChild(el('p', 'mv-folha-txt', 'Quando duas pessoas registam a mesma equipa conta o número mais alto.'));
      }
      if (x.meu || h) {
        cc.appendChild(el('p', 'mv-lh', 'O teu registo'));
        if (h) { h.equipas.forEach(function (e) { cc.appendChild(rlinha(e.nome, eqTxt(ob, e))); }); if (h.texto) cc.appendChild(el('p', 'mv-desc', h.texto)); }
        else cc.appendChild(rlinha('Homens', D.txtHomens(Number(x.meu.totalHomens) || 0)));
      }
    } });
    fd.setAttribute('data-dia', x.dia);
  }

  // ── Por enviar (a fila das duas: ocorrências e diários) ──
  function desenharFila() {
    var v = $('v-fila'); if (!v) return; limpar(v);
    var p = porEnviar(), rf = (TE ? TE.linhasRascunho() : []).concat(BE ? BE.linhasRascunho() : []);   // fecho da 2a: os rascunhos dos formulários
    var n = p.diarios.length + p.ocorrencias.length + p.alheias.length + p.alheiosDia.length + (p.rascunho ? 1 : 0) + rf.length;
    if (!n) { var nd = el('p', 'mv-nada', 'Nada por enviar.'); nd.tabIndex = -1; nd.setAttribute('data-foco-inicial', ''); v.appendChild(nd); return; }
    var lead = el('p', 'mv-lead', semArmazem() ? 'Isto só está guardado nesta página: não a feches.' : (!A.sessaoValida() ? 'A sessão acabou: entra outra vez para seguirem.' : (online() ? 'Seguem sozinhos com rede, com a app aberta.' : 'Sem rede. Seguem sozinhos quando houver rede.')));
    lead.tabIndex = -1; lead.setAttribute('data-foco-inicial', ''); v.appendChild(lead);
    var lista = el('div', 'mv-lista mv-fila');
    var linha = function (nomeIc, titulo, resumo, estado, cls, acoes, apagar) {
      var d = el('div', 'mv-fl'), i = el('span', 'mv-obra-ic'); i.appendChild(ic(nomeIc)); d.appendChild(i);
      var t = el('span', 'mv-fl-t'); t.appendChild(el('b', null, titulo)); if (resumo) t.appendChild(el('small', null, resumo)); if (estado) t.appendChild(el('small', cls || null, estado));
      if (acoes && acoes.length) { var ac = el('span', 'mv-mr-acc'); acoes.forEach(function (a) { var b = bt('mv-link'); b.appendChild(ic(a[0])); b.appendChild(document.createTextNode(a[1])); b.addEventListener('click', a[2]); ac.appendChild(b); }); t.appendChild(ac); }
      d.appendChild(t);
      if (apagar) { var x = bt('mv-icb'); x.setAttribute('aria-label', 'Apagar este envio'); x.appendChild(ic('lixo')); x.addEventListener('click', apagar); d.appendChild(x); }
      lista.appendChild(d);
    };
    p.ocorrencias.forEach(function (r) {
      var o = M.ordemDaFabrica(r) || obraDe(r.projectId), est = r.parado ? (r.bloqueio || 'Não foi enviada') : (r.numero ? 'Registada · faltam fotos' : (online() ? 'Na fila' : 'À espera de rede'));
      linha('alerta', 'Ocorrência' + (o ? ' · ' + o.codigo : ''), String(r.texto || '').slice(0, 60), est, r.parado ? 'neg' : null, [['chev', 'Ver', function () { c.pilha.push('v-envio'); try { history.pushState({ mvV: 'v-envio', n: c.pilha.length }, ''); } catch (e) { /* nada */ } A.verOcorrencia(r.id); }]]);
    });
    if (p.rascunho) { var ro = M.ordemDaFabrica(p.rascunho) || obraDe(p.rascunho.projectId); linha('alerta', 'Ocorrência' + (ro ? ' · ' + ro.codigo : ''), String(p.rascunho.texto || '').slice(0, 60), 'Rascunho · por acabar', 'ama', [['lapis', 'Continuar', function () { abrir('v-registo'); }]]); }
    Object.keys(c.rascunhos).map(function (k) { return c.rascunhos[k]; }).filter(function (r) { return r.contaId === contaId(); }).forEach(function (r) {
      var o = obraDe(r.obraId); linha('diario', 'Diário de obra' + (o ? ' · ' + o.codigo : '') + ' · ' + D.textoDiaMes(r.dia), D.txtHomens(D.totalHomens(D.equipasParaEnviar(r.form.equipas))), 'Rascunho · por acabar', 'ama', [['lapis', 'Continuar', function () { abrirDiario(r.obraId, false, false, r.dia); }]]);
    });
    rf.forEach(function (r) { linha(r.ic, r.titulo, r.resumo, 'Rascunho · por acabar', 'ama', [['lapis', 'Continuar', r.continuar]], function () { r.apagar(function () { desenharFila(); }); }); });
    p.diarios.slice().sort(function (a, b) { return String(a.criadoEm).localeCompare(String(b.criadoEm)); }).forEach(function (q) {
      if (q.tipo === 'diario-cmd') {   // anular e tirar uma foto do diário (13 nov 2026)
        var oc = obraDe(q.obraId), par = q.estado === 'parado', emC = c.emCurso && c.atual === q.id;
        var saiu = !par && (emC || !!q.tentou);   // revisão (C6): já saiu (ou está a sair): não se apaga, pode já ter seguido
        var estc = par ? (q.erro || 'Não entrou') : (emC ? 'A enviar…' : (q.adiadoAte ? 'Ainda dá para desfazer' : (!online() ? 'À espera de rede' : (q.erro || 'Na fila')))) + (saiu && !emC ? ' · pode já ter seguido' : '');
        linha('diario', 'Diário de obra' + (oc ? ' · ' + oc.codigo : '') + ' · ' + D.textoDiaMes(q.dia), D.resumoComandoDiario(q), estc, par ? 'neg' : null,
          par ? [] : [['atual', 'Tentar agora', function () { if (!A.sessaoValida()) { A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } drenar(true); }]], saiu ? null : function () { apagarDaFila(q); });
        return;
      }
      if (q.tipo === 'tf' || q.tipo === 'bc' || q.tipo === 'pm' || q.tipo === 'ent' || q.tipo === 'aus' || q.tipo === 'desp' || q.tipo === 'hor' || q.tipo === 'atr' || q.tipo === 'tar' || q.tipo === 'val' || q.tipo === 'fab' || q.tipo === 'dfo' || q.tipo === 'arm') { var E = q.tipo === 'arm' ? AR : q.tipo === 'tf' ? TE : (q.tipo === 'bc' ? BE : (q.tipo === 'pm' || q.tipo === 'ent' ? ME : (q.tipo === 'tar' ? TA : (q.tipo === 'val' ? VA : (q.tipo === 'fab' ? FA : (q.tipo === 'dfo' ? DF : PE)))))); if (!E) return; var L = E.linhaFila(q, c.emCurso && c.atual === q.id); linha(L.ic, L.titulo, L.resumo, L.estado, L.cls, L.acoes, L.apagar ? function () { apagarDaFila(q); } : null); return; }   // os trabalhos em falta e os bloqueios do cliente (trabalhos-ecra.js, bloqueios-ecra.js)
      var o = obraDe(q.obraId), parado = q.estado === 'parado', emCurso = c.emCurso && c.atual === q.id;
      var est = parado ? (q.erro || 'Não entrou') : (emCurso ? 'A enviar…' : (!A.sessaoValida() ? 'À espera de entrares' : (!online() ? 'À espera de rede' : (q.erro || 'Na fila'))));
      var acoes;
      if (parado && q.motivo === 'corrigir') acoes = [['lapis', 'Corrigir', function () { c.erroDe = { obraId: q.obraId, campo: q.campo || 'texto', texto: q.erro }; abrirDiario(q.obraId); }]];   // B4
      else if (parado) acoes = q.motivo === 'dia-fechado' || q.motivo === 'obra' || q.motivo === 'anulado' ? [] : [['atual', 'Tentar de novo', function () { q.estado = 'a-enviar'; q.erro = ''; guardarItem(q); drenar(true); desenharFila(); }]];
      else acoes = [['atual', 'Tentar agora', function () { if (!A.sessaoValida()) { A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } drenar(true); }]];
      linha('diario', 'Diário de obra' + (o ? ' · ' + o.codigo : '') + ' · ' + D.textoDiaMes(q.dia), D.resumoItem(q), est, parado ? 'neg' : null, acoes, parado ? function () { apagarDaFila(q); } : null);
    });
    // M5: de outra conta, só quantos e de quem (nunca o texto)
    var outras = {};
    p.alheias.concat(p.alheiosDia).forEach(function (r) { var nome = r.contaNome || 'outra conta'; outras[nome] = (outras[nome] || 0) + 1; });
    Object.keys(outras).forEach(function (nome) { var k = outras[nome]; linha('pessoa', k + (k === 1 ? ' envio de ' : ' envios de ') + nome, '', k === 1 ? 'Só essa conta o pode enviar' : 'Só essa conta os pode enviar', null); });
    v.appendChild(lista);
  }
  function apagarDaFila(q) {
    c.fila = c.fila.filter(function (x) { return x !== q; }); c.apagar[q.id] = true; desenharFila(); desenharHojeSeVisivel();
    toast(q.tipo === 'arm' ? 'Apagado · ' + (AR ? AR.tituloItem(q) : 'registo do armazém') : q.tipo === 'dfo' ? 'Apagado · ' + (DF ? DF.tituloItem(q).toLowerCase() : 'pedido da OP') : q.tipo === 'fab' ? 'Apagado · ' + (FA ? FA.tituloItem(q).toLowerCase() : 'horas do dia') : q.tipo === 'val' ? 'Apagado · ' + (VA ? VA.tituloItem(q).toLowerCase() : 'decisão') : q.tipo === 'tar' ? 'Apagado · ' + (TA ? TA.tituloItem(q).toLowerCase() : 'tarefa') : q.tipo === 'ent' ? 'Apagado · ' + (self.DoeMovelPm ? self.DoeMovelPm.tituloItemEnt(q).toLowerCase() : 'entrega') : q.tipo === 'pm' ? 'Apagado · ' + (self.DoeMovelPm ? self.DoeMovelPm.tituloItem(q).toLowerCase() : 'pedido de material') : q.tipo === 'desp' ? 'Apagado · ' + (self.DoeMovelDesp ? self.DoeMovelDesp.tituloItem(q).toLowerCase() : 'despesa') : (q.tipo === 'hor' || q.tipo === 'atr') ? 'Apagado · ' + (self.DoeMovelHoras ? self.DoeMovelHoras.tituloItem(q).toLowerCase() : 'horas') : q.tipo === 'aus' ? 'Apagado · ' + (self.DoeMovelAus ? self.DoeMovelAus.tituloItem(q).toLowerCase() : 'pedido do Pessoal') : q.tipo === 'tf' ? 'Apagado · ' + (self.DoeMovelTf ? self.DoeMovelTf.tituloItem(q).toLowerCase() : 'trabalho em falta') : (q.tipo === 'bc' ? 'Apagado · ' + (self.DoeMovelBc ? self.DoeMovelBc.tituloItem(q).toLowerCase() : 'bloqueio do cliente') : (q.tipo === 'diario-cmd' ? 'Apagado · ' + D.resumoComandoDiario(q).toLowerCase() : 'Apagado · diário de ' + D.textoDiaMes(q.dia))), { desfazer: function () { delete c.apagar[q.id]; c.fila.push(q); desenharFila(); }, aoFim: function () { if (c.apagar[q.id]) { delete c.apagar[q.id]; apagarItem(q.id); } } });
  }

  // ── Conta (24 nov 2026; redesenho do Pessoal, direcção A, decisão do Pedro) ──
  // O corpo é o de sempre (#conta-corpo do index.html, preenchido por app.js): o nome (a única vez), a sessão, a palavra-passe,
  // desligar os telemóveis, «Perdeste um telemóvel?» recolhido, Sair (longe do Desligar) e a versão. Com Pessoal vive na FOLHA
  // da conta (#folha-conta), aberta pela linha «A minha conta ›» no fim do Pessoal e pelo círculo das iniciais no topo; sem
  // Pessoal (ou com ele ainda por abrir) mostra-se aberto no ecrã Conta. Um só corpo, que se muda de sítio (sem ids repetidos).
  /** O corpo da conta, preenchido e com as operações (as de sempre). null sem sessão. */
  function corpoConta() {
    var s = sessao(), cc = s && A.contaCorpo ? A.contaCorpo() : null; if (!cc) return null;
    var q = function (id) { return cc.querySelector('#' + id); }, papel = q('fc-papel');
    papel.textContent = modoAR() ? 'Conta só de telemóvel · Armazém' : modoOP() ? 'Conta só de telemóvel · Operário de fábrica' : s.soTelemovel ? 'Encarregado · conta só de telemóvel' : ''; papel.hidden = !s.soTelemovel;
    var box = limpar(q('fc-ops')), av = VA && VA.avisosConta(); if (av) box.appendChild(av);
    var pw = linhaOp('chave', 'Mudar a palavra-passe', 'Os outros telemóveis têm de entrar outra vez'); pw.id = 'b-mudar-pass'; pw.setAttribute('data-k', 'conta-pass'); pw.addEventListener('click', folhaPassword); box.appendChild(pw);
    var dl = linhaOp('desligar', 'Desligar os meus telemóveis', 'Termina a sessão em todos, também neste'); dl.id = 'b-desligar'; dl.setAttribute('data-k', 'conta-desligar'); dl.addEventListener('click', desligarTelemoveis); box.appendChild(dl);
    var seg = q('fc-seg'), perdi = q('fc-perdi');   // «Perdeste um telemóvel?», recolhido (só faz sentido com o Desligar à vista)
    seg.hidden = false;
    seg.onclick = function () { var abre = seg.getAttribute('aria-expanded') !== 'true'; seg.setAttribute('aria-expanded', String(abre)); perdi.hidden = !abre; };
    return cc;
  }
  /** O corpo volta para dentro da folha (fechada): assim nunca fica fora do documento quando um ecrã se redesenha. */
  function devolverCorpoConta() { var cc = A.contaCorpo ? A.contaCorpo() : null, lugar = $('fc-lugar'); if (cc && lugar && cc.parentNode !== lugar) lugar.appendChild(cc); }
  /** Revisão de 48b0111b (C3): a secção da conta vive num só ecrã. Quem a põe num ecrã tira a de outro (sem ids repetidos). */
  function tirarSeccaoConta() { devolverCorpoConta(); Array.prototype.forEach.call(document.querySelectorAll('[id="pes-conta"]'), function (x) { if (x.parentNode) x.parentNode.removeChild(x); }); }
  /** A folha da conta (a de sempre, #folha-conta), com o corpo dentro: o foco vai para o título. */
  /** Onde volta o foco quando a conta se fecha (revisão de 029ccb2a, 4): o botão de AGORA (o Pessoal pode ter-se redesenhado com a
      folha aberta e o de antes já não existe), procurado pelo data-k; no ecrã Conta, a palavra-passe. */
  function focoDaConta(k) {
    var vc = $('v-conta'); if (vc && !vc.hidden) return $('b-mudar-pass');
    return document.querySelector('#v-pessoal:not([hidden]) [data-k="' + (k || 'conta-abrir') + '"]') || document.querySelector('#v-hoje:not([hidden]) [data-k="' + (k || 'conta-abrir') + '"]') || document.querySelector('#v-pessoal:not([hidden]) [data-k="conta-abrir"]');   // 7 dez 2026: o círculo da conta também no herói do Hoje
  }
  function abrirFolhaConta(k) { if (!corpoConta()) return; var kk = typeof k === 'string' ? k : 'conta-abrir'; A.abrirConta(null, function () { return focoDaConta(kk); }); }
  /** (6) «A minha conta ›»: UMA linha no fim do Pessoal, que abre a folha da conta. */
  function seccaoConta(v) {
    if (!sessao()) return null;
    tirarSeccaoConta();
    var s = el('section', 'mv-sec mv-pes-conta'); s.id = 'pes-conta';
    var h2 = el('h2', 'mv-so-leitor', 'A minha conta'); h2.id = 'conta-h2'; h2.tabIndex = -1; s.appendChild(h2);
    var b = bt('mv-pes-l'); b.setAttribute('data-k', 'conta-abrir'); b.setAttribute('aria-haspopup', 'dialog');
    b.appendChild(ic('pessoa', 'mv-pes-ico'));
    var t = el('span', 'mv-pes-lt'); t.appendChild(el('b', null, 'A minha conta')); t.appendChild(el('small', null, 'Palavra-passe, telemóveis, sair')); b.appendChild(t);
    b.appendChild(ic('chev'));
    b.addEventListener('click', function () { abrirFolhaConta('conta-abrir'); });
    s.appendChild(b); v.appendChild(s);
    return s;
  }
  /** O círculo pequeno das iniciais, no topo do Pessoal e na barra do herói do Hoje: abre a conta (o nome não se repete aqui). */
  function contaTopo() {
    var s = sessao(); if (!s) return null;
    var b = bt('mv-av'); b.setAttribute('data-k', 'conta-quem'); b.setAttribute('aria-label', 'A minha conta'); b.setAttribute('aria-haspopup', 'dialog');
    var av = el('span', null, M.iniciais(s.nome) || '·'); av.setAttribute('aria-hidden', 'true'); b.appendChild(av);
    if ((c.navDP || c.navChefe || c.navDF || c.navAR || c.navCOM) && c.vista !== 'v-pessoal' && c.vista !== 'v-conta') {   // Diretor de Produção: sem Pessoal na barra, o círculo leva lá
      b.setAttribute('data-k', 'conta-pessoal'); b.setAttribute('aria-label', quemVe().pessoal ? 'Pessoal e a minha conta' : 'A minha conta'); b.removeAttribute('aria-haspopup');
      b.addEventListener('click', function () { A.fecharFolhas(); irConta(); });
    } else b.addEventListener('click', irParaConta);
    return b;
  }
  function irParaConta() { abrirFolhaConta('conta-quem'); }
  /** O ecrã Conta: de quem não tem Pessoal (o nome «Conta»), ou com o Pessoal que ainda não abre (o nome «Pessoal» e porquê).
      A conta mostra-se aberta (o nome uma vez e as mesmas linhas da folha). */
  function desenharConta() {
    var v = $('v-conta'); if (!v) return;
    var ae = document.activeElement, k = ae && v.contains(ae) ? ae.getAttribute('data-k') : null, ve = quemVe(), emb = ve.pessoal ? pessoalEmBreve() : '';
    limpar(v);
    var cab = el('div', 'mv-hcab'), l = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', ve.pessoal ? 'Pessoal' : 'Conta'); h1.id = 'ct-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
    l.appendChild(h1); cab.appendChild(l); v.appendChild(cab);
    var nota = el('p', 'mv-pes-nota mv-conta-sem'); nota.id = 'ct-nota';
    nota.textContent = ve.pessoal ? (emb || '') : 'Esta conta não tem férias, faltas nem despesas.';
    if (nota.textContent) v.appendChild(nota);
    var cc = corpoConta(); if (cc) { tirarSeccaoConta(); var w = el('div', 'mv-conta-sec'); w.id = 'pes-conta'; w.appendChild(cc); v.appendChild(w); }
    if (k) { var x = v.querySelector('[data-k="' + k + '"]'); if (x) A.focar(x); }
  }
  /** Revisão de 48b0111b (C4): no ecrã Conta, o Pessoal passou a abrir (a Edge nova, o servidor já leu as pessoas): o ecrã
      passa ao Pessoal no MESMO lugar do histórico (sem entrada nova). */
  function contaParaPessoal() {
    if (c.vista !== 'v-conta' || A.vista() !== 'v-conta' || !PE || !quemVe().pessoal || !pessoalAtivo()) return false;
    if (c.pilha.length && c.pilha[c.pilha.length - 1] === 'v-conta') c.pilha[c.pilha.length - 1] = 'v-pessoal'; else c.pilha.push('v-pessoal');
    try { history.replaceState({ mvV: 'v-pessoal', n: c.pilha.length }, ''); } catch (e) { /* sem histórico */ }
    mostrar('v-pessoal');
    PE.ler(false);
    return true;
  }

  // ── Obras (24 nov 2026): as minhas obras e, por baixo, as outras recolhidas (decisão do Pedro na revisão de 48b0111b,
  // «as minhas, e as outras por baixo»). Uma das minhas abre o Hoje dela; uma das outras abre SÓ PARA LER, sem mudar a
  // obra do Hoje nem a do «+» (o diário nunca vai parar a uma obra que não é da pessoa). ──
  var OBRAS_PESQ = 6;   // a partir de quantas «outras» aparece a pesquisa
  /** O que o servidor disse do diário desta obra: true aberto, false fechado, null não disse (não se afirma). */
  function diarioConhecido(id) {
    if (!tem('diario')) return null;
    if (temHojeMv()) { var x = H.obraNaCopia(cache(), id), d = x && x.o && x.o.diario; return d && typeof d.aberto === 'boolean' ? d.aberto : null; }
    var a = cache().abertas; return a && Array.isArray(a.lista) ? D.obraAberta(cache(), id) : null;
  }
  /** As minhas obras e as outras. As minhas são as do Hoje (a leitura «todas» do servidor); sem ela (uma obra só, o Hoje da
      fatia 1, ainda por ler) não se separa: todas contam como minhas, como na folha «Obra» do Hoje. */
  function obrasSeparadas() {
    var l = obras(), t = temHojeMv() && l.length > 1 ? obrasTodas() : null;
    if (l.length < 2) return { minhas: l.slice(), outras: [] };
    if (!t) {   // revisão de 029ccb2a (9): sem a leitura «todas» (arranque sem rede nem cópia, Edge da fatia 1) não se sabe quais são as minhas: só a obra do Hoje (a do «+») abre o Hoje; as outras, só para ler (nunca mudam a obra do «+»)
      var oh = obraHoje(); return { minhas: l.filter(function (o) { return o.id === oh; }), outras: l.filter(function (o) { return o.id !== oh; }) };
    }
    var ids = {}; t.forEach(function (o) { ids[o.id] = true; });
    return { minhas: l.filter(function (o) { return ids[o.id]; }), outras: l.filter(function (o) { return !ids[o.id]; }) };
  }
  function linhaObraLista(o, minha) {
    var dz = diarioConhecido(o.id), b = bt('mv-lo mv-lo-ir'); b.setAttribute('data-obra', o.id); b.setAttribute('data-k', 'obra-' + o.id);
    if (!minha) b.setAttribute('data-ler', '1');
    var n = el('span', 'mv-lo-n', o.nome || '');
    if (dz != null) n.appendChild(el('small', dz ? null : 'mv-obra-fechada', dz ? 'Diário aberto' : 'Diário fechado'));
    // entrega 2 (15 dez 2026): nas Obras do Diretor de Produção, a linha de estado pelo retrato dos Críticos (validar-ecra.js)
    var ec = modoDP() && VA ? VA.estadoObra(o.id) : null, toca = !!(ec && (ec.cor === 'neg' || ec.cor === 'ama'));
    if (ec && !toca) n.appendChild(el('small', 'vld-ob-est' + (ec.cor ? ' ' + ec.cor : ''), ec.texto));
    junta(b, el('code', null, o.codigo || ''), n, ic('chev'));
    b.setAttribute('aria-label', (o.codigo ? o.codigo + ' · ' : '') + (o.nome || '') + (dz != null ? ', diário ' + (dz ? 'aberto' : 'fechado') : '') + (ec && !toca ? ', ' + ec.texto : '') + (minha ? '. Ver o Hoje desta obra' : '. Ver, só para ler'));
    b.addEventListener('click', function () { if (minha) abrirObraNoHoje(o.id); else abrirObraLer(o.id); });
    if (!toca) return b;
    // 23 dez 2026 (pedido do Pedro): o aviso dos críticos abre os críticos da obra; o resto da linha continua a abrir o Hoje dela
    var cr = bt('mv-lo mv-lo-ir vld-ob-crit'), tx = el('span', 'mv-lo-n'); cr.setAttribute('data-obra-crit', o.id); cr.setAttribute('data-k', 'crit-obra-' + o.id);
    tx.appendChild(el('small', 'vld-ob-est ' + ec.cor, 'Ver ' + ec.texto));
    junta(cr, el('code'), tx, ic('chev'));
    cr.setAttribute('aria-label', (o.codigo ? o.codigo + ' · ' : '') + (o.nome || '') + ': ver ' + ec.texto);
    cr.addEventListener('click', function () { VA.abrirCriticos(o.id); });
    var par = document.createDocumentFragment(); junta(par, b, cr); return par;
  }
  function encherOutras(box, outras) {
    limpar(box);
    var f = M.filtrarObras(outras, c.obrasQ || '');
    if (!f.length) { box.appendChild(el('p', 'mv-folha-txt', 'Nenhuma obra com «' + (c.obrasQ || '') + '».')); return; }
    var g = el('div', 'mv-grupo mv-obras-l'); f.forEach(function (o) { g.appendChild(linhaObraLista(o, false)); }); box.appendChild(g);
  }
  function desenharObras() {
    var v = $('v-obras'); if (!v) return;
    var ae = document.activeElement, k = ae && v.contains(ae) ? ae.getAttribute('data-k') : null, l = obras(), sp = obrasSeparadas();
    if (k === 'ob-q') return;   // a escrever na pesquisa: só a lista muda (encherOutras), o campo fica
    limpar(v);
    var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', 'Obras'); h1.id = 'ob-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
    hl.appendChild(h1); cab.appendChild(hl); v.appendChild(cab);
    if (!l.length) { v.appendChild(el('p', 'mv-nada', semObraTxt())); return; }
    var nm = sp.minhas.length;
    if (nm) {
      v.appendChild(el('p', 'mv-lead mv-obras-lead', nm === 1 ? 'A tua obra · toca para ver o Hoje dela' : nm + ' obras tuas · toca numa para ver o Hoje dela'));
      var g = el('div', 'mv-grupo mv-obras-l'); g.id = 'ob-minhas'; sp.minhas.forEach(function (o) { g.appendChild(linhaObraLista(o, true)); }); v.appendChild(g);
    }
    if (sp.outras.length) {
      var aberto = !nm || !!c.obrasOutras;   // sem obras minhas, as outras vêem-se logo (nada recolhido a mais)
      var sec = el('section', 'mv-sec mv-obras-outras'); sec.id = 'ob-outras';
      if (nm) {
        var tg = bt('mv-obras-tg'); tg.id = 'b-obras-outras'; tg.setAttribute('data-k', 'ob-outras'); tg.setAttribute('aria-expanded', String(aberto)); tg.setAttribute('aria-controls', 'ob-outras-c');
        var tt = el('span', 'mv-quem-t'); tt.appendChild(el('b', null, 'Outras obras · ' + sp.outras.length)); tt.appendChild(el('small', null, 'Só para ler: o «+» e o diário ficam nas tuas')); tg.appendChild(tt);
        tg.appendChild(ic(aberto ? 'chevB' : 'chev'));
        tg.addEventListener('click', function () { c.obrasOutras = !c.obrasOutras; desenharObras(); var b2 = $('b-obras-outras'); if (b2) A.focar(b2); });
        sec.appendChild(tg);
      } else v.appendChild(el('p', 'mv-lead mv-obras-lead', 'Nenhuma é tua · toca numa para a ver, só para ler'));
      var corpo = el('div', 'mv-obras-oc'); corpo.id = 'ob-outras-c'; corpo.hidden = !aberto;
      if (sp.outras.length > OBRAS_PESQ) {
        var pq = el('div', 'mv-pesq'); pq.appendChild(ic('proc'));
        var inp = el('input', 'mv-in'); inp.id = 'ob-q'; inp.type = 'search'; inp.setAttribute('data-k', 'ob-q'); inp.setAttribute('inputmode', 'search'); inp.setAttribute('enterkeyhint', 'search'); inp.autocomplete = 'off'; inp.setAttribute('autocapitalize', 'none'); inp.setAttribute('autocorrect', 'off'); inp.spellcheck = false;
        inp.placeholder = 'Procurar obra ou código'; inp.setAttribute('aria-label', 'Procurar nas outras obras'); inp.value = c.obrasQ || '';
        pq.appendChild(inp); corpo.appendChild(pq);
        var lb = el('div'); lb.id = 'ob-outras-l'; corpo.appendChild(lb);
        inp.addEventListener('input', function () { c.obrasQ = inp.value; encherOutras(lb, obrasSeparadas().outras); });
        encherOutras(lb, sp.outras);
      } else { var g2 = el('div', 'mv-grupo mv-obras-l'); sp.outras.forEach(function (o) { g2.appendChild(linhaObraLista(o, false)); }); corpo.appendChild(g2); }
      sec.appendChild(corpo); v.appendChild(sec);
    }
    if (k) { var x = v.querySelector('[data-k="' + k + '"]'); if (x) A.focar(x); }
  }
  /** Tocar numa das minhas obras: o Hoje dessa obra, sem deixar uma entrada morta no histórico (revisão de 48b0111b, C5).
      Várias obras: entra nela, no lugar das Obras no histórico (o «‹ Hoje» e o «voltar» dão o Hoje de todas, com o foco na
      linha dela em «As minhas obras»); sem leitura própria (C2: a obra já está na leitura «todas»). Uma página só: volta ao Hoje pelo «voltar» (a entrada das Obras
      sai) e só lê a obra se ela mudou. */
  function abrirObraNoHoje(id) {
    if (!obraDe(id)) return;
    var naObras = c.vista === 'v-obras' && c.pilha.length > 1 && c.pilha[c.pilha.length - 1] === 'v-obras';
    if (modoHoje() === 'varias' && (obrasTodas() || []).some(function (o) { return o.id === id; })) {
      c.hx.obra = id; c.obraHoje = id; c.hx.y = 0;
      if (naObras) {
        c.pilha[c.pilha.length - 1] = 'v-hoje';
        try { history.replaceState({ mvV: 'v-hoje', n: c.pilha.length, hxObra: id }, ''); } catch (e) { /* sem histórico */ }
        mostrar('v-hoje'); ler(false); return;
      }
      irHoje(true); return;
    }
    var mudou = id !== obraHoje();
    escolherObraHoje(id); c.hx.obra = '';
    var voltou = false;
    if (naObras && history.state && history.state.mvV === 'v-obras') { try { history.back(); voltou = true; } catch (e) { voltou = false; } }
    if (!voltou) irHoje();
    if (mudou) lerObraEscolhida(id);
  }

  // ── Uma obra que não é minha, SÓ PARA LER (revisão de 48b0111b, C1 e C2): uma leitura própria, em memória; nunca muda a
  // obra do Hoje (c.obraHoje, doeMovel.obraHoje) nem a do «+». ──
  function abrirObraLer(id) {
    if (!obraDe(id)) return;
    var x = temHojeMv() ? H.obraNaCopia(cache(), id) : null;
    c.obraLer = { id: id, o: x ? x.o : null, lendo: false, erro: '' };
    abrir('v-obra-ler');
    lerObraLer();
  }
  async function lerObraLer() {
    var ol = c.obraLer; if (!ol) return;
    if (!temHojeMv() || !online() || !A.sessaoValida()) { desenharObraLerSeVisivel(); return; }
    var conta = contaId(); ol.lendo = true; desenharObraLerSeVisivel();
    var r = await H.lerHoje(deps(), ol.id);
    if (contaId() !== conta || c.obraLer !== ol) return;
    ol.lendo = false;
    if (r.ok) { ol.o = ((r.data && r.data.obras) || []).filter(function (x) { return x.id === ol.id; })[0] || ol.o; ol.erro = ol.o ? '' : 'Esta obra já não está na tua lista.'; }
    else { var m = D.mensagemDiario(r); if (talvezLogin(m)) return; ol.erro = m.texto; }
    desenharObraLerSeVisivel();
  }
  function desenharObraLerSeVisivel() { if (c.vista === 'v-obra-ler' && A.vista() === 'v-obra-ler') desenharObraLer(); }
  function desenharObraLer() {
    var v = $('v-obra-ler'), ol = c.obraLer; if (!v || !ol) return;
    limpar(v);
    var o = obraDe(ol.id) || { codigo: '', nome: '' }, lead = el('p', 'mv-lead'); lead.tabIndex = -1; lead.setAttribute('data-foco-inicial', '');
    junta(lead, el('code', null, o.codigo || ''), ' · ' + (o.nome || '')); v.appendChild(lead);
    var f = el('div', 'mv-faixa neu'); f.id = 'ol-so-ler'; f.setAttribute('role', 'note'); f.appendChild(ic('olho'));
    var ft = el('span', 'mv-faixa-t'); ft.appendChild(el('b', null, 'Só para ler.')); ft.appendChild(document.createTextNode(' Não é uma das tuas obras: o «+» e o diário continuam nas tuas.')); f.appendChild(ft); v.appendChild(f);
    if (!ol.o) { v.appendChild(el('p', 'mv-nada', ol.lendo ? 'A ler esta obra…' : (ol.erro || (!online() ? 'Sem rede: esta obra lê-se quando houver rede.' : 'Ainda sem dados desta obra.')))); return; }
    var m = modeloDe(ol.o), g = el('div', 'mv-grupo mv-obra-ler-g'), t = m.trabalhos, cl = m.cliente, dz = ol.o.diario && typeof ol.o.diario.aberto === 'boolean' ? ol.o.diario.aberto : null;
    g.appendChild(rlinha('Homens hoje', m.tem ? String(m.homensHoje) : '–'));
    if (dz != null) g.appendChild(rlinha('Diário', dz ? 'aberto' : 'fechado'));
    if (t) g.appendChild(rlinha('Trabalhos em falta', String(Number(t.abertos) || 0) + (Number(t.atrasados) ? ' · ' + t.atrasados + (Number(t.atrasados) === 1 ? ' atrasado' : ' atrasados') : '')));
    if (cl) g.appendChild(rlinha('Bloqueios do cliente', String((Number(cl.ativos) || 0) + (Number(cl.resolvidosComTrabalhos) || 0))));
    v.appendChild(g);
    if (ol.erro) v.appendChild(el('p', 'mv-folha-txt', ol.erro));
  }
  function folhaPassword() {
    var erro = function (txt) { var e = $('fx-erro'); e.textContent = ''; if (!txt) { e.hidden = true; return; } e.appendChild(ic('alerta')); e.appendChild(el('span', null, txt)); e.hidden = false; };
    folha({ titulo: 'Mudar a palavra-passe', sub: 'Pelo menos 8 caracteres. Os teus outros telemóveis terão de entrar outra vez.', foco: function () { return $('fx-t'); }, depois: function () { return focoDaConta('conta-abrir'); }, corpo: function (cc) {
      var campo = function (id, rot, auto) {
        var l = el('label', 'mv-rot', rot); l.htmlFor = id; cc.appendChild(l);
        var w = el('div', 'mv-pass'), i = el('input', 'mv-in'); i.id = id; i.type = 'password'; i.autocomplete = auto; i.setAttribute('autocapitalize', 'none'); i.setAttribute('autocorrect', 'off'); i.spellcheck = false; i.setAttribute('enterkeyhint', id === 'p-nova' ? 'done' : 'next');
        var ver = bt('mv-icb'); ver.setAttribute('aria-label', 'Mostrar a palavra-passe'); ver.setAttribute('aria-pressed', 'false'); ver.appendChild(ic('olho'));
        ver.addEventListener('click', function () { var v = i.type === 'password'; i.type = v ? 'text' : 'password'; ver.setAttribute('aria-pressed', String(v)); limpar(ver).appendChild(ic(v ? 'olhoNao' : 'olho')); });
        junta(w, i, ver); cc.appendChild(w); return i;
      };
      campo('p-atual', 'Palavra-passe atual', 'current-password'); campo('p-nova', 'Palavra-passe nova', 'new-password');
      var e = el('p', 'mv-erro'); e.id = 'fx-erro'; e.hidden = true; e.setAttribute('role', 'alert'); cc.appendChild(e);
      cc.firstChild.classList.add('mv-rot-1');
    }, pe: function (p) {
      var b = bt('mv-btn pri', 'Mudar'); b.id = 'b-pass-ok'; p.appendChild(b);
      var a = false, espera = 0;
      b.addEventListener('click', async function () {
        if (a) return;
        if (espera > Date.now()) { erro('Tenta outra vez daqui a ' + D.textoEspera((espera - Date.now()) / 1000) + '.'); return; }
        var at = $('p-atual').value, nv = $('p-nova').value;
        if (!at) { erro('Escreve a palavra-passe atual.'); $('p-atual').focus(); return; }
        if (String(nv).length < 8) { erro('A palavra-passe nova tem de ter pelo menos 8 caracteres.'); $('p-nova').focus(); return; }
        if (!online()) { erro('Para mudar a palavra-passe é preciso rede.'); return; }
        a = true; b.textContent = 'A mudar…'; b.classList.add('ocupado');
        var r;
        try { r = await D.mudarPassword(deps(), at, nv); } finally { a = false; b.textContent = 'Mudar'; b.classList.remove('ocupado'); }
        if (r.ok) { A.trocarToken(r.data.token, r.data.expiraEm); fecharFolha(); toast('Palavra-passe mudada. Os outros telemóveis têm de entrar outra vez.', { ms: 4000 }); drenar(false); if (VA) VA.ler(true); return; }
        if (r.rede) { erro(r.online === false ? 'Sem rede. Para mudar a palavra-passe é preciso rede.' : 'Não sei se a palavra-passe mudou (a resposta perdeu-se): experimenta entrar com a nova.'); return; }   // B1
        if (r.code === 'PASSWORD_ALTERADA_ENTRA_DE_NOVO') { A.fecharFolhas(); apagarCache(); A.sairCom(D.mensagemDiario(r).texto); return; }
        if (r.code === 'DEMASIADOS_PEDIDOS' || r.status === 429) { espera = Date.now() + Math.max(1, r.retryAfter || 60) * 1000; erro('Demasiadas tentativas. Tenta outra vez daqui a ' + D.textoEspera(r.retryAfter || 60) + '.'); return; }
        if (r.code === 'MOVEL_POR_INSTALAR') { erro('A mudança de palavra-passe pelo telemóvel ainda está a ser preparada no servidor. Tenta mais tarde, ' + (encarregado() ? 'ou pede ao escritório que a mude.' : 'ou muda-a no computador.')); return; }   // a conta só de telemóvel não tem computador (Pessoal, F0)
        var m = D.mensagemDiario(r);
        if (talvezLogin(m)) { A.fecharFolhas(); return; }
        erro(m.texto.replace(/ Fica no telemóvel;?[^.]*\./, '').replace(/; tento outra vez\.?/, '.'));
      });
    } });
  }
  var aDesligar = false;
  /** M6: corre ao tocar (acção deliberada, sem Desfazer: quem fecha a app logo a seguir fica mesmo desligado). */
  async function desligarTelemoveis() {
    if (aDesligar) return;
    if (!online()) {   // revisão de 029ccb2a (1): com a folha aberta o #app fica inerte e o aviso não se via nem se ouvia; a folha fecha primeiro e o aviso vem quando ela fechou
      var aviso = function () { toast('Sem rede: não desliguei. Liga-te e toca outra vez em «Desligar os meus telemóveis».', { ms: 8000, acao: { rot: 'Tentar de novo', fn: desligarTelemoveis } }); return focoDaConta('conta-abrir'); };
      var fc = $('folha-conta'); if (fc && fc.hasAttribute('open')) A.fecharFolha(fc, aviso); else aviso();
      return;
    }   // revisão de 029ccb2a (1): a folha fecha antes do aviso (com ela aberta, o #app fica inerte e o aviso não se via nem se ouvia)
    aDesligar = true;
    var bd = $('b-desligar'), rot = bd && bd.querySelector('.mv-op-l'); if (rot) rot.textContent = 'A desligar…';
    var r;
    try { r = await D.desligar(deps()); } finally { aDesligar = false; if (rot) rot.textContent = 'Desligar os meus telemóveis'; }
    if (r.ok || r.code === 'TOKEN_REVOGADO') { A.fecharFolhas(); apagarCache(); A.sairCom('Desligaste os teus telemóveis. Para voltar, entra outra vez (com rede).'); return; }
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') { A.fecharFolhas(); talvezLogin(m); return; }
    A.fecharFolhas();
    toast(r.rede ? 'Não desliguei: sem rede.' : 'Não desliguei: ' + m.texto, { ms: 8000, acao: { rot: 'Tentar de novo', fn: desligarTelemoveis } });
  }

  // ── A fila dos diários: envia por ordem; um que falha não pára os seguintes (A4) ──
  async function drenar(manual) {
    if (c.emCurso) { c.mais = true; return; }
    if (!sessao() || !A.sessaoValida()) { desenharHojeSeVisivel(); desenharFilaSeVisivel(); return; }
    c.emCurso = true; clearTimeout(c.timer);
    var parou = null, conta = contaId(), feitos = {}, repete = 0, bloqueados = {}, entregouHoje = false;   // 2.ª revisão (5): um registo que falhou faz esperar os seguintes dele
    try {
      for (var volta = 0; volta < 60; volta++) {
        c.mais = false;
        var agoraIso = new Date().toISOString();
        // um trabalho ou bloqueio não espera por um parado do mesmo registo (2.ª revisão: cada comando decide-se no servidor pelo estado de agora); um diário sim
        var q = c.fila.filter(function (x) { return x.estado === 'a-enviar' && x.contaId === conta && !c.apagar[x.id] && !feitos[x.id] && !bloqueados[x.registoId] && !(x.adiadoAte && x.adiadoAte > agoraIso)   // adiadoAte: o comando com Desfazer só segue depois do aviso
          && !(x.tipo === 'tf' && !(TE && TE.disponivel())) && !(x.tipo === 'bc' && !(BE && BE.disponivel())) && !(x.tipo === 'pm' && !(ME && ME.disponivel())) && !(x.tipo === 'ent' && !(ME && ME.entDisponivel()))   // revisão da parte 4: sem a funcionalidade (Edge recuada), ficam; os diários seguem
          && !(x.tipo === 'aus' && (!(PE && PE.ausDisponivel()) || PE.retido(x)))   // Pessoal, F2: sem `ausencias` (Edge recuada) ficam; o que se está a mudar no formulário espera
          && !(x.tipo === 'desp' && (!(PE && PE.despDisponivel && PE.despDisponivel()) || PE.retido(x)))   // Pessoal, F3: o mesmo com `despesas`
          && !(x.tipo === 'hor' && (!(PE && PE.horDisponivel && PE.horDisponivel()) || PE.retido(x)))   // Pessoal, F4: o mesmo com `horas`
          && !(x.tipo === 'atr' && (!(PE && PE.atrDisponivel && PE.atrDisponivel()) || PE.retido(x)))   // e com `atrasos`
          && !(x.tipo === 'tar' && (!(TA && TA.disponivel()) || TA.retido(x)))   // Tarefas (S6): sem `tarefas` (Edge ou SQL recuados), ficam; com o Desfazer à vista, esperam
          && !(x.tipo === 'fab' && (!(FA && FA.disponivel()) || FA.retido(x)))   // o chefe de equipa do Fabrico: sem `fabrico` ficam; com o Desfazer à vista, esperam
          && !(x.tipo === 'dfo' && (!(DF && DF.disponivel()) || DF.retido(x)))   // Paragem e Mudar equipa (Diretor de Fabrico, entrega 2): sem `comandos` ficam; com o Desfazer à vista, esperam
          && !(x.tipo === 'arm' && (!(AR && AR.disponivel()) || AR.retido(x)))   // o armazém: sem os comandos no servidor ficam; com o Desfazer à vista, esperam
          && !(x.tipo === 'val' && (!(VA && VA.disponivel()) || VA.retido(x)))   // «Por validar» (entrega 1): sem `validar` ficam; com o Desfazer à vista, esperam
          // revisão (C1): só um DIÁRIO parado faz esperar o diário seguinte do mesmo registo; um comando decide-se pelo estado de agora
          && (x.tipo !== 'diario' || !c.fila.some(function (y) { return y !== x && y.tipo === 'diario' && y.registoId === x.registoId && y.estado === 'parado' && String(y.criadoEm) < String(x.criadoEm); }))
          // revisão (C2): no diário, nada passa à frente de um item adiado (com Desfazer) mais antigo do mesmo registo
          && !((x.tipo === 'diario' || x.tipo === 'diario-cmd') && c.fila.some(function (y) { return y !== x && (y.tipo === 'diario' || y.tipo === 'diario-cmd') && y.registoId === x.registoId && y.estado === 'a-enviar' && y.adiadoAte && y.adiadoAte > agoraIso && String(y.criadoEm) < String(x.criadoEm); })); }).sort(function (a, b) { return String(a.criadoEm).localeCompare(String(b.criadoEm)); })[0];
        if (!q || contaId() !== conta) break;
        c.atual = q.id; desenharFilaSeVisivel();
        var tk = A.token();
        var res = q.tipo === 'arm' ? (AR ? await AR.processar(q) : { estado: 'pendente', mensagem: '' }) : q.tipo === 'tf' ? (TE ? await TE.processar(q) : { estado: 'pendente', mensagem: '' }) : (q.tipo === 'bc' ? (BE ? await BE.processar(q) : { estado: 'pendente', mensagem: '' }) : (q.tipo === 'pm' || q.tipo === 'ent' ? (ME ? await ME.processar(q) : { estado: 'pendente', mensagem: '' }) : (q.tipo === 'aus' || q.tipo === 'desp' || q.tipo === 'hor' || q.tipo === 'atr' ? (PE ? await PE.processar(q) : { estado: 'pendente', mensagem: '' }) : q.tipo === 'tar' ? (TA ? await TA.processar(q) : { estado: 'pendente', mensagem: '' }) : q.tipo === 'val' ? (VA ? await VA.processar(q) : { estado: 'pendente', mensagem: '' }) : q.tipo === 'fab' ? (FA ? await FA.processar(q) : { estado: 'pendente', mensagem: '' }) : q.tipo === 'dfo' ? (DF ? await DF.processar(q) : { estado: 'pendente', mensagem: '' }) : (q.tipo === 'diario-cmd' ? await D.processarComandoDiario(q, deps()) : await D.processarDiario(q, deps())))));
        c.atual = '';
        if (res.estado === 'entregue' && (q.tipo === 'bc' || q.tipo === 'pm' || q.tipo === 'ent' || q.tipo === 'tf') && contaId() === conta) { marcarEntregue(q); entregouHoje = true; }   // revisão de 3 dez 2026 (C): antes de aoResultado redesenhar o Hoje
        if (res.estado === 'login' && res.revogado && A.token() && A.token() !== tk && repete < 2) { repete++; continue; }   // B2: a palavra-passe mudou a meio: repete com o token novo
        if (q.tipo === 'tf') { if (TE) await TE.aoResultado(q, res); if (BE) BE.aoTrabalho(q, res); }   // um trabalho desbloqueado sai do bloqueio do cliente
        else if (q.tipo === 'bc') { if (BE) await BE.aoResultado(q, res); }
        else if (q.tipo === 'pm' || q.tipo === 'ent') { if (ME) await ME.aoResultado(q, res); }   // fatia 2b, entregas 1 e 2
        else if (q.tipo === 'aus' || q.tipo === 'desp' || q.tipo === 'hor' || q.tipo === 'atr') { if (PE) await PE.aoResultado(q, res); }   // Pessoal, F2, F3 e F4
        else if (q.tipo === 'tar') { if (TA) await TA.aoResultado(q, res); }   // Tarefas (S6)
        else if (q.tipo === 'val') { if (VA) await VA.aoResultado(q, res); }   // «Por validar» (entrega 1)
        else if (q.tipo === 'fab') { if (FA) await FA.aoResultado(q, res); }   // o chefe de equipa do Fabrico
        else if (q.tipo === 'dfo') { if (DF) await DF.aoResultado(q, res); }   // o Diretor de Fabrico: Paragem e Mudar equipa (entrega 2, fatia 1)
        else if (q.tipo === 'arm') { if (AR) await AR.aoResultado(q, res); }   // o armazém
        else if (q.tipo === 'diario-cmd') await aoComandoDiario(q, res);   // anular e tirar uma foto (13 nov 2026)
        else if (c.envio && c.envio.item.id === q.id) {
          c.envio.fase = res.estado === 'entregue' ? 'feito' : (res.estado === 'parar' || res.estado === 'corrigir' ? 'parado' : 'guardado');
          c.envio.mensagem = res.mensagem; c.envio.rede = !!res.rede;
          if (c.vista === 'v-dia-envio') desenharDiaEnvio();
        } else if (res.estado === 'entregue') toast('Diário de ' + D.textoDiaMes(q.dia) + (obraDe(q.obraId) ? ' · ' + obraDe(q.obraId).codigo : '') + ': enviado', { ms: 3500 });
        if (res.estado === 'entregue') { c.fila = c.fila.filter(function (x) { return x !== q; }); apagarItem(q.id); c.tentativas = 0; continue; }
        if (res.estado === 'login') { parou = 'login'; talvezLogin({ accao: 'login', texto: res.mensagem, revogado: res.revogado }); break; }
        if (res.estado === 'pendente') { feitos[q.id] = true; if (q.tipo !== 'diario-cmd') bloqueados[q.registoId] = true; q.erro = res.rede ? '' : (res.mensagem || ''); guardarItem(q); if (res.rede || (res.longo && !res.contrato && q.tipo !== 'tf' && q.tipo !== 'bc' && q.tipo !== 'pm' && q.tipo !== 'ent' && q.tipo !== 'aus' && q.tipo !== 'desp' && q.tipo !== 'hor' && q.tipo !== 'atr' && q.tipo !== 'tar' && q.tipo !== 'val' && q.tipo !== 'fab' && q.tipo !== 'dfo' && q.tipo !== 'arm' && q.tipo !== 'diario-cmd')) { parou = res; break; } parou = parou || res; continue; }   // rede: os outros também falhavam; senão segue para o próximo (um trabalho ou bloqueio com o servidor por preparar ou recuado não prende os diários)
        feitos[q.id] = true; if (q.tipo === 'diario') bloqueados[q.registoId] = true;   // parado (dia fechado, obra, recusa): fica com o motivo e segue (os outros registos; num trabalho ou bloqueio, também os seguintes dele)
      }
    } finally { c.emCurso = false; c.atual = ''; }
    desenharHojeSeVisivel(); desenharFilaSeVisivel();
    if (entregouHoje && contaId() === conta) relerHojeDepoisDeEntregar();
    var agoraMs = Date.now(), prox = c.fila.filter(function (x) { return x.estado === 'a-enviar' && x.contaId === conta && x.adiadoAte && Date.parse(x.adiadoAte) > agoraMs; }).map(function (x) { return Date.parse(x.adiadoAte); }).sort()[0];
    clearTimeout(c.timerAdiado); if (prox) c.timerAdiado = setTimeout(function () { drenar(false); }, prox - agoraMs + 50);   // o próximo comando com Desfazer, quando o aviso acabar
    if (parou && parou !== 'login') {
      if (manual) c.tentativas = 0;
      var ms = c.tentativas < ESPERAS.length ? Math.max(ESPERAS[c.tentativas], (parou.retryAfter || 0) * 1000) : null;
      if (parou.longo) ms = Math.max(ms || 0, 5 * 60 * 1000);
      c.tentativas++;
      if (ms != null && !(parou.rede && !online())) c.timer = setTimeout(function () { drenar(false); }, ms);
    } else if (c.mais) drenar(false);
  }
  /** Revisão de 3 dez 2026 (C): um trabalho, bloqueio ou pedido de material entregue muda os números do Hoje: relê-se já (com
      uma leitura a meio, no fim dela). Até lá, os entregues descontam-se (pendentesHoje). Sem rede ou sem sessão, fica para a
      leitura seguinte. */
  function relerHojeDepoisDeEntregar() {
    if (!temHojeMv() || !online() || !A.sessaoValida()) return;
    if (c.lendo) { c.relerDepois = true; return; }
    ler(true);
  }
  function desenharHojeSeVisivel() { if (c.vista === 'v-hoje' && A.vista() === 'v-hoje') desenharHoje(); }
  function desenharFilaSeVisivel() { if (c.vista === 'v-fila' && A.vista() === 'v-fila') desenharFila(); }
  function redesenhar() { if (contaParaPessoal()) return; desenharHojeSeVisivel(); desenharObraLerSeVisivel(); desenharFilaSeVisivel(); if (c.vista === 'v-obras' && A.vista() === 'v-obras') desenharObras(); if (c.vista === 'v-conta' && A.vista() === 'v-conta') desenharConta(); if (TE) TE.redesenhar(); if (BE) BE.redesenhar(); if (PE) PE.redesenhar(); if (TA) TA.redesenhar(); if (VA) VA.redesenhar(); if (FA) FA.redesenhar(); if (DF) DF.redesenhar(); }

  // ── Ganchos chamados por app.js ──
  function rotaDoEndereco() {
    try { var q = new URLSearchParams(location.search); var ir = q.get('ir'); if (ir === 'ocorrencia' || ir === 'diario') return ir; if (q.get('obra')) return 'ocorrencia'; } catch (e) { /* nada */ }
    return '';
  }
  /** Abre o primeiro ecrã: o do endereço (?ir=ocorrencia, ?ir=diario, ?obra=PHX), senão o Hoje. A fila segue logo (A2). */
  function abrirInicial() {
    var r = c.rotaInicial;
    c.pilha = ['v-hoje'];
    try { history.replaceState({ mvV: 'v-hoje', n: 1 }, ''); } catch (e) { /* nada */ }
    if (r === 'ocorrencia') { abrir('v-registo'); ler(false); }
    else if (r === 'diario' && podeReg('diario')) { mostrar('v-hoje'); abrirDiario(obraReg('diario')); ler(false); }
    else { mostrar('v-hoje'); ler(true); }
    if (!tem('diario') || !online() || !A.sessaoValida()) drenar(false);   // com rede, a fila segue depois da 1.ª leitura (o contrato do servidor de agora decide)
  }
  function antesDoLogin() { var v = A.vista(); if (v && v !== 'v-login') c.antes = v; gravarRascunhoJa(); }   // o rascunho a meio grava-se já (com a conta de agora)
  function depoisDoLogin(contaMudou) {
    c.semHojeMv = false; c.externa = false; c.funcsHoje = null; c.recusaHoje = ''; c.leituraOk = undefined; if (PE) PE.aoSair(); if (TA) TA.aoSair(); if (VA) VA.aoSair(); if (RH) RH.aoSair(); if (CMP) CMP.aoSair(); if (COM) COM.aoSair(); if (FA) FA.aoSair(); if (DF) DF.aoSair(); if (OP) OP.aoSair(); if (AR) AR.aoSair();   // a sessão nova traz as funcionalidades do servidor de agora (também o Pessoal)
    var chL = contaId() ? cache() : null; if (chL) { chL.bcPode = {}; gravarCache(); }   // «Precisa de ti»: as permissões dos bloqueios relêem-se depois de um login (revisão de 3 dez 2026: também no disco, senão uma página reaberta voltava a usá-las)
    if (contaMudou) { toastEspera = null; if (TE) TE.aoSair(); if (BE) BE.aoSair(); if (ME) ME.aoSair(); c.cache = null; c.form = null; c.envio = null; c.lidoMs = 0; c.obraHoje = ''; c.antes = ''; c.hx = { obra: '', y: 0 }; c.obraLer = null; c.obrasQ = ''; c.obrasOutras = false; }   // 2.ª revisão: também o formulário, o envio e o «fora» dos trabalhos e bloqueios
    var v = c.antes; c.antes = '';
    if (v === 'v-registo' || v === 'v-envio') { c.pilha = ['v-hoje', 'v-registo']; try { history.replaceState({ mvV: 'v-registo', n: 2 }, ''); } catch (e) { /* nada */ } c.vista = 'v-registo'; A.abrirOcorrencia(); desenharNav(); }   // M7: volta ao formulário da ocorrência
    else if (v && ehCasca(v) && (v !== 'v-diario' || c.form) && (v !== 'v-dia-envio' || c.envio) && vistaViva(v)) mostrar(v);
    else abrirInicial();
    ler(true); drenar(true);
    if (TA && c.vista === 'v-tarefas' && tarefasAtivo()) TA.ler(true);   // Tarefas (S6): relê-se com a sessão nova
    if (PE && PE.ler && PE.ativo && PE.ativo()) PE.ler(true);   // 30 nov 2026 (revisão): o Pessoal relê-se com a sessão nova (o login prometia «atualizar»)
  }
  function aoSair() { toastEspera = null; c.eraChefe = false; if (TE) TE.aoSair(); if (BE) BE.aoSair(); if (ME) ME.aoSair(); if (PE) PE.aoSair(); if (TA) TA.aoSair(); if (VA) VA.aoSair(true); if (RH) RH.aoSair(); if (CMP) CMP.aoSair(); if (COM) COM.aoSair(); if (FA) FA.aoSair(); if (DF) DF.aoSair(); if (OP) OP.aoSair(); if (AR) AR.aoSair(); c.funcsHoje = null; c.recusaHoje = ''; c.leituraOk = undefined; clearTimeout(c.timer); clearTimeout(c.timerAdiado); gravarRascunhoJa(); apagarCache(); c.pilha = []; c.vista = ''; c.entrou = false; c.semHojeMv = false; c.hx = { obra: '', y: 0 }; c.obraLer = null; c.obrasQ = ''; c.obrasOutras = false; }
  async function ligar(ponte) {
    A = ponte;
    c.store = await abrirStore(); c.memoria = !!c.store.memoria;
    var todos = []; try { todos = await c.store.listar(); } catch (e) { todos = []; }
    c.fila = []; c.rascunhos = {}; var rascF = [];
    var hj = new Date(); hj.setDate(hj.getDate() - 7); var limiteRasc = hj.getFullYear() + '-' + ('0' + (hj.getMonth() + 1)).slice(-2) + '-' + ('0' + hj.getDate()).slice(-2);
    todos.forEach(function (r) {
      if (!r) return;
      if (r.tipo === 'diario-rascunho') { if (!r.mexidos || String(r.dia) < limiteRasc) { apagarItem(r.id); return; } c.rascunhos[r.id] = r; return; }   // mais de 7 dias (ou do formato antigo): sai, com as fotos
      if (r.tipo === 'tf-rascunho' || r.tipo === 'bc-rascunho') { rascF.push(r); return; }   // os dos formulários (fecho da 2a): ficam com os ecrãs deles
      if (r.tipo !== 'diario' && r.tipo !== 'diario-cmd' && r.tipo !== 'tf' && r.tipo !== 'bc' && r.tipo !== 'pm' && r.tipo !== 'ent' && r.tipo !== 'aus' && r.tipo !== 'desp' && r.tipo !== 'hor' && r.tipo !== 'atr' && r.tipo !== 'tar' && r.tipo !== 'val' && r.tipo !== 'fab' && r.tipo !== 'dfo' && r.tipo !== 'arm') return;   // 'tar': os comandos das Tarefas (S6, 11 dez 2026)
      // 'ent': a Entrega em obra com a foto da guia (entrega 2, 9 dez 2026)   // 'diario-cmd': anular e tirar uma foto do diário (13 nov 2026); 'aus': os pedidos de férias e faltas (Pessoal, F2, 17 nov 2026); 'desp': as despesas (Pessoal, F3, 23 nov 2026)   // (numa base partilhada, como a dos testes, há também as ocorrências: não são daqui; 'tf' = os trabalhos em falta, 'bc' = os bloqueios do cliente)
      if (r.estado === 'entregue') { apagarItem(r.id); return; }
      c.fila.push(r);
    });
    c.rotaInicial = rotaDoEndereco();
    if (self.DoeMovelTfEcra) { TE = self.DoeMovelTfEcra.criar(kitTf()); TE.ligar(); TE.carregarRascunhos(rascF); Object.assign(ROTULO, TE.ROTULO); Object.assign(TITULO, TE.TITULO); }
    if (self.DoeMovelBcEcra) { BE = self.DoeMovelBcEcra.criar(kitTf()); BE.ligar(); BE.carregarRascunhos(rascF); Object.assign(ROTULO, BE.ROTULO); Object.assign(TITULO, BE.TITULO); }
    if (self.DoeMovelPmEcra) { ME = self.DoeMovelPmEcra.criar(kitTf()); if (ME.ligar) ME.ligar(); Object.assign(ROTULO, ME.ROTULO); Object.assign(TITULO, ME.TITULO); }   // fatia 2b, entrega 1 (24 nov 2026); ligar: as fotos da guia (entrega 2)
    if (self.DoeMovelPesEcra) { PE = self.DoeMovelPesEcra.criar(Object.assign(kitTf(), { funcsPessoal: funcsPessoal, desenharNav: desenharNav, voltar: voltar, irPessoal: irPessoal, contaTopo: contaTopo, seccaoConta: seccaoConta })); Object.assign(ROTULO, PE.ROTULO); Object.assign(TITULO, PE.TITULO); }   // Pessoal, F1
    if (self.DoeMovelTarEcra) { TA = self.DoeMovelTarEcra.criar(Object.assign(kitTf(), { funcs: funcs, desenharNav: desenharNav, contaTopo: contaTopo, irTarefas: irTarefas })); Object.assign(ROTULO, TA.ROTULO); Object.assign(TITULO, TA.TITULO); }   // Tarefas (S6, 11 dez 2026)
    if (self.DoeMovelValEcra) VA = self.DoeMovelValEcra.criar(Object.assign(kitTf(), { funcs: funcs }));   // «Por validar» (Diretor de Produção, entrega 1, 15 dez 2026)
    var kitPerfil = function () { return Object.assign(kitTf(), { VA: VA, irAusencias: irAusencias, irChegar: irChegar, irPropostas: irPropostas, irContactos: irContactos, textoDiaMes: D.textoDiaMes, textoDiaCurto: D.textoDiaCurto,
      hd: { heroi: heroiBase, numero: numHd, corpo: corpoHd, erro: erroHd, faixas: faixasSistema, ocorrencia: function () { return podeReg('ocorrencia'); } } }); };
    if (VA && self.DoeMovelRhEcra) { RH = self.DoeMovelRhEcra.criar(kitPerfil()); Object.assign(ROTULO, RH.ROTULO); Object.assign(TITULO, RH.TITULO); }   // o perfil do RH (22 dez 2026)
    if (VA && self.DoeMovelComprasEcra) { CMP = self.DoeMovelComprasEcra.criar(kitPerfil()); Object.assign(ROTULO, CMP.ROTULO); Object.assign(TITULO, CMP.TITULO); }   // o perfil das Compras (22 dez 2026)
    if (VA && self.DoeMovelComercialEcra) { COM = self.DoeMovelComercialEcra.criar(kitPerfil()); Object.assign(ROTULO, COM.ROTULO); Object.assign(TITULO, COM.TITULO); }   // o perfil do Comercial (22 dez 2026)
    if (self.DoeMovelFabEcra) FA = self.DoeMovelFabEcra.criar(Object.assign(kitTf(), { funcs: funcs, desenharNav: navSeMudou }));   // o chefe de equipa do Fabrico (16 dez 2026)
    if (self.DoeMovelDfEcra) DF = self.DoeMovelDfEcra.criar(Object.assign(kitTf(), { desenharNav: navSeMudou }));   // o Diretor de Fabrico e o Responsável de Produção (entrega 1, 17 dez 2026)
    if (VA && self.DoeMovelOpeEcra) OP = self.DoeMovelOpeEcra.criar(Object.assign(kitPerfil(), { desenharNav: navSeMudou, linhaOp: linhaOp, chefe: modoChefe, fabricaDe: function () { return AR ? AR.fabrica() : null; } }));   // o operário de fábrica (22 dez 2026)
    if (VA && self.DoeMovelArmEcra) { AR = self.DoeMovelArmEcra.criar(Object.assign(kitPerfil(), { desenharNav: navSeMudou, linhaOp: linhaOp, irVista: irArmazem })); Object.assign(ROTULO, AR.ROTULO); Object.assign(TITULO, AR.TITULO); }   // o armazém (22 dez 2026)
    window.addEventListener('popstate', aoVoltarHist);
    window.addEventListener('online', function () { c.tentativas = 0; c.falhasLer = 0; if (c.vista === 'v-obra-ler' && c.obraLer && !c.obraLer.o && !c.obraLer.lendo) lerObraLer(); redesenhar(); if (PE) PE.aoMudarRede(); if (TA) TA.aoMudarRede(); if (VA) VA.aoMudarRede(); if (FA) FA.aoMudarRede(); if (DF) DF.aoMudarRede(); if (OP) OP.aoMudarRede(); if (AR) AR.aoMudarRede(); if (c.vista === 'v-diario') desenharBarraDia(); if (tem('diario') && A.sessaoValida()) ler(true); else drenar(false); });   // 3.ª revisão: primeiro LER (o contrato), a fila segue no fim da leitura
    window.addEventListener('offline', function () { redesenhar(); if (PE) PE.aoMudarRede(); if (TA) TA.aoMudarRede(); if (VA) VA.aoMudarRede(); if (FA) FA.aoMudarRede(); if (DF) DF.aoMudarRede(); if (OP) OP.aoMudarRede(); if (AR) AR.aoMudarRede(); if (c.vista === 'v-diario') desenharBarraDia(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) gravarRascunhoJa(); else if (sessao()) { if (tem('diario') && A.sessaoValida()) ler(false); else drenar(false); } });   // a leitura drena no fim
    window.addEventListener('pagehide', gravarRascunhoJa);
    ['d-cam', 'd-gal'].forEach(function (id) { var i = $(id); if (i) i.addEventListener('change', function (ev) { juntarFotos(ev.target.files).then(function () { ev.target.value = ''; }); }); });
  }
  /** Os comandos novos de um trabalho ou bloqueio decididos de vez (chama-se no FIM do aviso, depois do Desfazer): o que estava
      parado no mesmo registo em conflito (ou com a ligação a outro que fechou) sai da fila, porque a pessoa já viu o que mudou
      e decidiu outra vez; nunca um que ainda tenha fotos por enviar (fica no «Por enviar», com o ✕). 2.ª revisão: antes saía
      logo ao pôr na fila, e uma foto do depois perdia-se, também com Desfazer. */
  function soltarConflitos(its) {
    (its || []).forEach(function (q) {
      c.fila = c.fila.filter(function (x) {
        var sai = x !== q && x.registoId === q.registoId && x.tipo === q.tipo && x.contaId === q.contaId && self.DoeMovelTf.conflitoSemFotos(x);
        if (sai) apagarItem(x.id);
        return !sai;
      });
    });
  }
  /** O kit que os ecrãs dos trabalhos em falta e dos bloqueios do cliente usam (trabalhos-ecra.js, bloqueios-ecra.js): o que a
      casca já tem, sem lhe dar o estado inteiro; tf() e bc() dão um ao outro (a folha de um trabalho abre o bloqueio dele). */
  function kitTf() {
    return { A: A, el: el, bt: bt, ic: ic, junta: junta, limpar: limpar, folha: folha, fecharFolha: fecharFolha, toast: toast, abrir: abrir, irHoje: irHoje, semObraTxt: semObraTxt,
      cache: cache, gravarCache: gravarCache, deps: deps, contaId: contaId, sessao: sessao, obras: obras, obrasReg: obrasReg, obraDe: obraDe, online: online, hojeDia: hojeDia, tem: tem, temHojeMv: temHojeMv,
      novoId: function () { return M.novoId(); }, guardarItem: guardarItem, apagarItem: apagarItem, semArmazem: semArmazem,
      fila: function () { return c.fila; }, porNaFila: function (q) { c.fila.push(q); }, soltarConflitos: soltarConflitos, tirarDaFila: function (q) { c.fila = c.fila.filter(function (x) { return x !== q; }); }, apagar: c.apagar,
      drenar: drenar, talvezLogin: talvezLogin, largarToastDe: largarToastDe, vista: function () { return c.vista; }, lerLocsAgora: lerLocsAgora, seccao: seccao, rlinha: rlinha, barra20: barra20,
      marcarReler: function () { c.lidoMs = 0; }, pendentesHoje: pendentesHoje, tf: function () { return TE; }, bc: function () { return BE; }, pm: function () { return ME; }, redesenharHoje: desenharHojeSeVisivel,
      redesenharObras: function () { if (c.vista === 'v-obras' && A.vista() === 'v-obras') desenharObras(); } };   // entrega 2 do DP (15 dez 2026): o estado das obras pelo retrato
  }
  self.DoeMovelCasca = {
    ligar: ligar, abrirInicial: abrirInicial, antesDoLogin: antesDoLogin, depoisDoLogin: depoisDoLogin, aoSair: aoSair,
    voltar: voltar, irHoje: irHoje, rotuloVoltar: rotuloVoltar, ehCasca: ehCasca,
    fabricaPrimeiro: modoChefe, fabrica: function () { return OP ? OP.fabrica() : null; }, escolherOp: function (id, fn, depois) { OP.escolherOp(id, fn, depois); },   // a ocorrência da fábrica (app.js)
    destino: function (v) { return DESTINOS.indexOf(v) >= 0; },   // os ecrãs com a barra de destinos e sem cabeçalho (Hoje, Obras, Pessoal, Conta)
    titulo: function (v) { if (v === 'v-diario' && c.form && c.form.dia !== hojeDia().dia) return 'Diário de ' + D.textoDiaCurto(c.form.dia); if (PE && PE.titulo) { var tp = PE.titulo(v); if (tp) return tp; } if (v === 'v-obra-ler' && c.obraLer && obraDe(c.obraLer.id)) return obraDe(c.obraLer.id).nome || TITULO[v]; return TITULO[v] || ''; },
    aoMudarFila: function (o) { if (o && o.recebida && ehCasca(c.vista)) toast('Ocorrência ' + o.recebida + ' recebida', { ms: 3500 }); redesenhar(); },
    nDiariosPorEnviar: function () { return minhaFila().length; },
    trabalhoNaPagina: function () { return semArmazem() ? minhaFila().length + Object.keys(c.rascunhos).length + (TE ? TE.linhasRascunho().length : 0) + (BE ? BE.linhasRascunho().length : 0) : 0; },
    abrirFila: function () { abrir('v-fila'); }, abrirDiario7: abrirDiario7, vista: function () { return c.vista; }, definirVista: function (v) { c.vista = v; },
    _estado: function () { return c; },
  };
}());
