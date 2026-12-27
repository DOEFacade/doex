/* DOE · Telemóvel — o ecrã do chefe de equipa do Fabrico (16 dez 2026, aprovado pelo Pedro: protótipo movel-chefe-equipa).
   O Hoje do chefe («Por registar», «Registado», «As OPs da equipa»; na barra de baixo só «+ Registar») e a folha «Horas do
   dia» (onde, quem esteve, em que OPs). A lógica é a de fabrico.js (pura); a casca dá o kit (`K`), desenha o herói e decide
   o modo do Hoje. Regras:
   - tudo o que vem do servidor entra por textContent; peças mvb- e mv- da casca; o que é só daqui, prefixo fbc- (estilo.css);
   - só com a funcionalidade `fabrico` (Edge + SQL de 16 dez) e só a quem o servidor reconhece como chefe (GET /movel/fabrico
     dá 403 SEM_EQUIPA a quem não chefia: nada muda para essa conta); a Edge de antes (404) deixa-o fora nesta abertura;
   - os avisos não travam: com algum, «Enviar» mostra-os numa folha e «Enviar assim» segue; o que o servidor recusa (24 h)
     diz-se e não se envia;
   - o registo vai na fila única da casca (tipo 'fab', por conta, no IndexedDB), com Desfazer; sem rede fica «por enviar» e
     segue sozinho; o dia já registado (pela própria equipa) abre-se só para ver; anula-se o que se registou no próprio dia (o
     por enviar que nunca saiu sai da fila; o que já se tentou enviar anula-se no servidor, depois de ele chegar);
   - a cópia da leitura fica na localStorage numa chave própria com a conta dentro (`doeMovel.fabrico`).
   Registar por equipa (18 dez 2026, entrega 2 do Diretor de Fabrico, fatia 3): o PROD_DIR e o PROD_RESP abrem, no «+» e no herói do
   ecrã do Diretor (casca.js), `abrirPorEquipa`: escolhem a equipa, e daí o dia e o formulário são OS MESMOS do chefe, contra a
   leitura dessa equipa (`GET /movel/fabrico?equipa=`). Não há leitura nem cópia do chefe para estas contas (SEM_EQUIPA): a cópia do
   Diretor tem a sua chave (`doeMovel.fabricoDir`, a última equipa lida, com a conta dentro) e nunca se mistura com a do chefe.
   `S.dirEq` diz em que equipa se está: com ela, `dados()` é a leitura dessa equipa; os cartões do Hoje do chefe, `chefe()` e o
   «+ Registar» do chefe usam sempre a do chefe. O comando é o mesmo da fila (tipo 'fab', `campos.equipaId`); o autor é a conta. */
(function () {
  'use strict';
  var F = self.DoeMovelFab, D = self.DoeMovelDiario;
  if (!F || !D) return;
  var MS_RELER = 30 * 1000, ESPERAS = self.DOE_MOVEL_ESPERAS_LER || [5000, 30000, 120000];

  function criar(K) {
    var ADIAR = self.DOE_MOVEL_TF_ADIAR || 5000;
    var S = novo();
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var retidos = {};
    function novo() { return { lendo: false, erro: '', fora: false, foraTexto: '', recusa: '', semLigacao: false, lidoMs: 0, leu: false, falhas: 0, timer: null, ger: 0, copia: null, form: null, ver: null, busca: '', dirEq: null, dir: {}, dirLer: '', dirLerNome: '', dirTick: 0 }; }

    // ── A cópia da conta ──
    function lsLer() { try { return localStorage.getItem(F.LS); } catch (e) { return null; } }
    function lsApagar() { try { localStorage.removeItem(F.LS); } catch (e) { /* sem armazenamento */ } }
    function copia() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia;
      var t = lsLer(), c = t ? F.deGuardado(t, conta) : null;
      if (t && !c) lsApagar();
      S.copia = c ? { contaId: conta, data: c.data } : null;
      return S.copia;
    }
    function guardar(data) {
      S.copia = { contaId: K.contaId(), data: data };
      var g = F.paraGuardar(S.copia.contaId, data);
      try { if (g) localStorage.setItem(F.LS, g.texto); else lsApagar(); } catch (e) { /* sem espaço: fica em memória */ }
    }
    function apagarCopiaChefe() { S.copia = null; lsApagar(); }
    /** A casca apaga as duas cópias ao sair e quando o telemóvel é desligado. */
    function apagarCopia() { apagarCopiaChefe(); S.dir = {}; S.dirEq = null; try { localStorage.removeItem(F.LS_DIR); } catch (e) { /* sem armazenamento */ } }
    function dadosChefe() { var c = copia(); return c ? F.semAnulados(c.data, K.fila(), K.contaId()) : null; }
    // A cópia do Diretor: na memória uma por equipa; na localStorage só a última (chave própria, com a conta dentro).
    function dirDados() {
      if (!S.dirEq) return null;
      var conta = K.contaId(), m = S.dir[S.dirEq.id];
      if (m && m.contaId === conta) return m.data;
      var t = null; try { t = localStorage.getItem(F.LS_DIR); } catch (e) { t = null; }
      var c = t && conta ? F.deGuardadoDir(t, conta) : null;
      if (c && c.data.diretor.equipaId === S.dirEq.id) { S.dir[S.dirEq.id] = { contaId: conta, data: c.data }; return c.data; }
      return null;
    }
    function dirGuardar(data) {
      var conta = K.contaId(); S.dir[data.diretor.equipaId] = { contaId: conta, data: data };
      var g = F.paraGuardar(conta, data);
      try { if (g) localStorage.setItem(F.LS_DIR, g.texto); else localStorage.removeItem(F.LS_DIR); } catch (e) { /* sem espaço: fica em memória */ }
    }
    function dados() { return S.dirEq ? F.semAnulados(dirDados(), K.fila(), K.contaId()) : dadosChefe(); }

    // ── Quem é chefe (o servidor decide) ──
    function disponivel() { return F.disponivel(K.funcs()); }
    function recusado() { return !!S.recusa; }
    function ativo() { return !S.fora && !recusado() && disponivel(); }
    /** A conta é chefe de equipa do Fabrico: o servidor leu-lhe o Hoje (uma cópia desta conta basta, sem rede). */
    function chefe() { return ativo() && !!dadosChefe(); }
    function semComandos() { var d = dados(); return !!d && d.comandos === false; }
    /** A página SABE o que está registado agora: leu nesta abertura, com rede e sessão, e a última leitura não falhou. */
    function certo() { return S.leu && !S.semLigacao && !S.erro && K.online() && K.A.sessaoValida(); }

    // ── Leitura ──
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !ativo()) return;
      if (!K.online() || !K.A.sessaoValida()) { redesenhar(); return; }
      if (!forcar && Date.now() - S.lidoMs < MS_RELER && copia()) return;
      var conta = K.contaId(), s0 = S, g0 = S.ger;
      S.lendo = true; clearTimeout(S.timer);
      var r;
      try { r = await F.lerFabrico(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;
      if (r.ok) {
        if (S.ger !== g0) { S.lidoMs = 0; return ler(true); }
        var d = F.fundir(r.data);
        if (d) guardar(d);
        S.erro = ''; S.recusa = ''; S.semLigacao = false; S.falhas = 0; S.lidoMs = Date.now(); S.leu = true;
        redesenhar(); return;
      }
      var f = F.falha(r);
      if (f.tipo === 'rede') { S.semLigacao = K.online(); redesenhar(); return; }
      if (f.tipo === 'embreve') { S.fora = true; S.foraTexto = f.texto; redesenhar(); return; }
      if (f.tipo === 'recusa') { apagarCopiaChefe(); S.recusa = f.code; redesenhar(); return; }
      if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
      S.erro = f.texto;
      if (f.tipo === 'repetir') {
        var ms = Math.max(ESPERAS[Math.min(S.falhas, ESPERAS.length - 1)], (f.retryAfter || 0) * 1000); S.falhas++;
        S.timer = setTimeout(function () { ler(true); }, ms);
      }
      redesenhar();
    }
    // ── A leitura de uma equipa (o Diretor) ──
    /** Lê o dia de uma equipa (GET /movel/fabrico?equipa=). → { ok: true } | { ok: false, texto, rede } . Guarda a cópia dessa equipa. */
    async function lerDirDe(equipaId) {
      var conta = K.contaId(), s0 = S;
      var r = await F.lerFabrico(K.deps(), equipaId);
      if (S !== s0 || K.contaId() !== conta) return { ok: false, texto: '' };
      if (r.ok) {
        var d = F.fundir(r.data);
        if (!d || !d.diretor || d.diretor.equipaId !== equipaId) return { ok: false, texto: 'Não consegui ler o dia dessa equipa.' };
        dirGuardar(d); return { ok: true };
      }
      var f = F.falha(r);
      if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return { ok: false, texto: '' }; }
      return { ok: false, rede: f.tipo === 'rede', texto: f.tipo === 'rede' ? f.texto : (f.tipo === 'embreve' ? F.EM_BREVE : (f.texto || 'Não consegui ler o dia dessa equipa.')) };
    }

    function redesenhar() { K.redesenharHoje(); if (K.desenharNav) K.desenharNav(); redesenharFolha(); }

    // ── O Hoje do chefe ──
    function cartao(id, titulo, n) {
      var sec = el('section', 'mvb-cartao fbc-sec'); sec.id = id; sec.setAttribute('aria-labelledby', id + '-t');
      var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); h2.id = id + '-t';
      if (n) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(n))); }
      h.appendChild(h2); sec.appendChild(h);
      return sec;
    }
    function linha(k, cor, nomeIc, titulo, sub, estado, estadoCor, fn) {
      var b = fn ? bt('mvb-linha fbc-linha') : el('div', 'mvb-linha fbc-linha'); b.setAttribute('data-k', k);
      var s = el('span', 'mvb-selo ' + (estado && estadoCor ? 'neu' : (cor || ''))); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(nomeIc)); b.appendChild(s);   // um só ponto de cor por linha (guia 13b): com o estado a cor, o selo fica neutro
      var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, titulo)); if (sub) t.appendChild(el('small', null, sub)); b.appendChild(t);
      if (estado) b.appendChild(el('span', 'mvb-estado ' + (estadoCor || ''), estado));
      if (fn) { b.appendChild(ic('chev')); b.addEventListener('click', fn); }
      return b;
    }
    function calmo(sec, id, texto) {
      var p = el('p', 'mvb-linha hd-ti-calmo'); p.id = id;
      var ci = el('span', 'mvb-selo pos'); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); p.appendChild(ci);
      p.appendChild(el('span', 'mvb-linha-t', texto)); sec.appendChild(p);
    }
    /** O Hoje do chefe: «Por registar» e, desde 23 dez 2026 (mais discreto), uma linha para o que já está registado e outra para
        as OPs da equipa; cada uma abre a sua lista. */
    function seccoes() {
      var d = dadosChefe(), w = document.createDocumentFragment();
      var pr = F.porRegistar(d, K.fila(), K.contaId()), rg = F.registados(d, K.fila(), K.contaId()), ops = F.opsDaEquipa(d);
      var s1 = cartao('fbc-pr', 'Por registar', pr.length);
      if (S.erro) s1.appendChild(faixa('ama', 'alerta', S.erro));
      // Sem a lista de esperados do computador (a equipa de reserva do servidor, 16 dez 2026): diz-se, e regista-se na mesma.
      var semLista = !!d && lista(d.dias).some(function (x) { return lista(x.setores).some(function (s) { return s.reserva === true; }); });
      var semNada = !!d && !semLista && !lista(d.dias).some(function (x) { return x.retrato; });   // o servidor de antes, sem retrato
      if (semLista) { var sl = el('p', 'fbc-nota', F.SEM_LISTA); sl.id = 'fbc-sem-retrato'; s1.appendChild(sl); }
      else if (semNada) { var nr = el('p', 'fbc-nota', 'Ainda sem a lista de quem era esperado (vem do computador). Por agora, regista no computador.'); nr.id = 'fbc-sem-retrato'; s1.appendChild(nr); }
      // sem lista e sem ninguém na equipa não há «tudo registado» a dizer (não há o que registar por aqui)
      var semEquipa = semLista && !lista(d.dias).some(function (x) { return lista(x.setores).some(function (s) { return s.reserva === true && lista(s.outras).length; }); });
      // sem a lista, «Por registar» só sugere hoje e os dias com horas no setor: não se promete «tudo registado» nos 7 dias
      if (!pr.length && d && !semNada && !semEquipa) calmo(s1, 'fbc-pr-nada', !certo() ? 'Nada por registar, com o que este telemóvel sabe.' : semLista ? 'Nada por registar hoje. Para outro dia, «+ Registar».' : 'Tudo registado nos últimos 7 dias úteis.');
      pr.forEach(function (x) { var b = linha(x.k, 'ama', 'cal', x.titulo, x.sub, '', '', function () { S.dirEq = null; abrirDia(x.dia, x.centroId); }); comLembrete(b, x); s1.appendChild(b); });
      w.appendChild(s1);
      var pe = rg.filter(function (x) { return x.porEnviar && !x.parado; }).length, pa = rg.filter(function (x) { return x.parado; }).length, ls = [];
      if (rg.length) ls.push({ ic: pa ? 'alerta' : 'ok', cor: pa ? 'neg' : '', t: rg.length === 1 ? '1 registo' : rg.length + ' registos', s: [pa ? pa + (pa === 1 ? ' não entrou' : ' não entraram') : '', pe ? pe + ' por enviar' : ''].filter(Boolean).join(' · '), sc: pa ? 'neg' : '', k: 'fbc-rg', folha: true, fn: abrirRegistados });
      if (ops.length) ls.push({ ic: 'lista', t: ops.length === 1 ? '1 OP da equipa' : ops.length + ' OP da equipa', k: 'fbc-ops', folha: true, fn: abrirOps });
      var s2 = K.hj().resumo({ id: 'fbc-avisos', linhas: ls, dados: !!d, certo: true, acima: true }); if (s2) w.appendChild(s2);
      return w;
    }
    /** Os registos todos (os mesmos que a linha conta): os que não entraram no topo, depois os por enviar, depois os do servidor. */
    function abrirRegistados() {
      K.hj().lista({ id: 'fbc-rg', titulo: function () { return 'Registos'; }, foco: 'fbc-rg', corpo: function (cc) {
        var d = dadosChefe(), rg = d ? F.registados(d, K.fila(), K.contaId()) : []; if (!rg.length) return false;
        var ordem = function (x) { return x.parado ? 0 : x.porEnviar ? 1 : 2; };
        rg.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { return ordem(a.x) - ordem(b.x) || a.i - b.i; }).forEach(function (y) {
          var x = y.x;
          var est = x.parado ? 'não entrou' : (x.porEnviar ? 'por enviar' : (x.ninguem ? 'ninguém' : F.h(x.horas) + ' h')), cor = x.parado ? 'neg' : (x.porEnviar ? 'ama' : 'pos');
          var b = linha(x.k, cor, x.parado ? 'alerta' : 'ok', x.titulo, x.sub + (x.via === 'movel' && !x.porEnviar && !x.parado ? ' · no telemóvel' : ''), est, cor, function () { S.dirEq = null; abrirVer(x.k); });
          b.setAttribute('data-registo', x.registoId); cc.appendChild(b);
        });
      } });
    }
    function abrirOps() {
      K.hj().lista({ id: 'fbc-ops', titulo: function () { return 'As OPs da equipa'; }, foco: 'fbc-ops', corpo: function (cc) {
        var ops = F.opsDaEquipa(dadosChefe()); if (!ops.length) return false;
        ops.forEach(function (o) { cc.appendChild(linha('op-' + o.id, 'neu', 'lista', o.titulo, o.sub, o.estado, o.cor, null)); });
      } });
    }
    /** O «Lembrar» do computador, na linha do dia: sai quando as horas entram. */
    function comLembrete(b, x) { if (x && x.lembrete) b.querySelector('.mvb-linha-t').appendChild(el('small', 'vld-alerta', 'Lembrete para registar')); }

    // ── Escolher o dia («+ Registar») ──
    function abrirRegistar() { S.dirEq = null; escolherDia(); }
    function escolherDia() {
      var d = dados();
      if (!d || semComandos()) K.fecharFolha();   // vem da folha do «+»: com ela aberta o aviso ficava por baixo
      if (!d) { K.toast(S.lendo ? 'Ainda a ler o dia da equipa…' : 'Ainda não sei o dia da equipa: aparece quando houver rede.'); return; }
      if (semComandos()) { K.toast('Registar pelo telemóvel ainda não está instalado no servidor: por agora, no computador.'); return; }
      var pr = F.porRegistar(d, K.fila(), K.contaId());
      var hoje = pr.filter(function (x) { return x.dia === d.hoje; });
      if (hoje.length === 1) { abrirDia(hoje[0].dia, hoje[0].centroId); return; }
      var dd = K.folha({ b: true, titulo: 'Que dia?', sub: 'Os últimos 7 dias úteis',
        corpo: function (cc) {
          var w = el('div', 'mv-grupo fbc-dias'); w.id = 'fbc-dias';
          // Numa equipa sem setor sem a lista do computador, um dia sem setor sugerido é uma linha só (escolhe-se o setor no formulário).
          F.diasRegistar(d, K.fila(), K.contaId()).forEach(function (x) {
            var p = x.por, sem = F.semLista(d, x.dia, x.centroId), cel = F.celula(d, x.dia, x.centroId);
            var aberto = !!p || x.escolher || (sem && !F.fechado(d, K.fila(), K.contaId(), x.dia, x.centroId));
            var b = linha(x.k, aberto ? 'ama' : 'pos', aberto ? 'cal' : 'ok', F.nomeDia(x.dia, d.hoje) + ' · ' + (x.escolher ? 'escolhe o setor' : F.setorNome(d, x.centroId)),
              p ? p.sub : (aberto ? 'equipa · sem lista' : 'registado'), aberto ? 'por registar' : 'ver', aberto ? 'ama' : '', function () { abrirDia(x.dia, x.centroId); });
            comLembrete(b, p); w.appendChild(b);
          });
          if (!w.childNodes.length) w.appendChild(el('p', 'mv-folha-txt', 'Sem dias com a lista de quem era esperado. Regista no computador.'));
          cc.appendChild(w);
        } });
      if (dd) dd.setAttribute('data-dono', 'fab-dias');
    }
    /** Abre um dia e setor: registado → só para ver; senão, o formulário. */
    function abrirDia(dia, centroId) {
      var d = dados(); if (!d) return;
      var r = F.registados(d, K.fila(), K.contaId()).filter(function (x) { return x.dia === dia && x.centroId === centroId; });
      var cel = F.celula(d, dia, centroId), faltam = F.faltamDe(d, K.fila(), K.contaId(), dia, centroId), porPessoa = !!(faltam && lista(cel.esperados).length);
      // «Já registado» só pelo da própria equipa: o registo de outro chefe no mesmo setor não fecha o dia (vai como aviso no formulário).
      r = r.filter(function (x) { return x.daEquipa !== false; });
      // Por pessoa (22 dez 2026): enquanto faltar alguém abre-se o formulário só com quem falta; senão, para ver.
      if (r.length && (porPessoa ? !faltam.length : (cel && cel.registado || r.some(function (x) { return x.porEnviar; })))) { abrirVer(r[0].k); return; }
      if (!S.form || S.form.dia !== dia || S.form.centroId !== centroId || (S.form.equipaId || '') !== F.eqDe(d) || (!S.form.sujo && porPessoa)) S.form = F.novoForm(d, dia, centroId, '', porPessoa ? faltam : null);
      mostrarForm();
    }

    // ── Registar por equipa (o Diretor, fatia 3) ──
    /** A folha das equipas do Fabrico (as que o servidor deu na leitura do Diretor); escolhida uma, lê-se o dia dela e segue o do chefe. */
    function abrirPorEquipa(equipas) {
      if (!disponivel()) { K.toast('Registar por equipa ainda não está instalado no servidor: por agora, no computador.'); return; }
      var eqs = lista(equipas).filter(function (e) { return e && typeof e.id === 'string' && e.id && typeof e.nome === 'string' && e.nome; });
      if (!eqs.length) { K.toast('Não há equipas ativas do Fabrico.'); return; }
      var dd = K.folha({ b: true, titulo: 'Registar por equipa', sub: 'Escolhe a equipa · o registo fica em nome dela, com o teu nome',
        corpo: function (cc) {
          if (S.dirLer) cc.appendChild(indicadorLer());
          var w = el('div', 'mv-grupo fbc-equipas'); w.id = 'fbc-equipas';
          eqs.forEach(function (e) {
            var sub = [e.setor || 'Sem setor', e.chefe ? 'chefe ' + e.chefe : 'sem chefe'].join(' · ');
            w.appendChild(linha('eq-' + e.id, 'neu', 'pessoa', e.nome, sub, '', '', function () { escolherEquipa(e); }));
          });
          cc.appendChild(w);
        } });
      if (dd) dd.setAttribute('data-dono', 'fab-equipas');
    }
    /** O indicador de que se está a ler o dia de uma equipa: vive na própria folha das equipas (não é um aviso que se cole depois). */
    function indicadorLer() { var p = el('p', 'fbc-nota', 'A ler o dia da equipa ' + S.dirLerNome + '…'); p.id = 'fbc-a-ler'; p.setAttribute('role', 'status'); return p; }
    function mostrarIndicadorLer() {
      var cc = folhaDe('fab-equipas') ? $('fx-c') : null; if (!cc) return;
      var v = $('fbc-a-ler'); if (v) v.remove();
      if (S.dirLer) cc.insertBefore(indicadorLer(), cc.firstChild);
    }
    /** Lê a equipa (sem rede, usa a cópia da última vez, se for desta equipa) e segue para o dia. Uma leitura em curso da MESMA equipa
        não se repete; escolher outra descarta a anterior (o resultado dela já não abre nada) e lê-se a nova. */
    async function escolherEquipa(e) {
      if (S.dirLer === e.id) return;
      S.dirEq = { id: e.id, nome: e.nome };
      var tick = ++S.dirTick;
      if (!K.online() || !K.A.sessaoValida()) {
        S.dirLer = ''; mostrarIndicadorLer();
        if (dirDados()) { escolherDia(); return; }
        S.dirEq = null; K.toast(!K.online() ? 'Sem rede: ainda não tenho o dia desta equipa.' : 'Entra outra vez para ver o dia desta equipa.'); return;
      }
      var s0 = S;
      S.dirLer = e.id; S.dirLerNome = e.nome; mostrarIndicadorLer();
      var r;
      try { r = await lerDirDe(e.id); } catch (x) { r = { ok: false, texto: 'Não consegui ler o dia dessa equipa.' }; }
      if (S !== s0 || tick !== S.dirTick) return;   // outra equipa foi escolhida entretanto (ou saiu-se): esta leitura não abre nada
      S.dirLer = ''; mostrarIndicadorLer();
      if (!S.dirEq || S.dirEq.id !== e.id) return;
      if (!r.ok) {
        if (r.texto) K.toast(r.texto, { ms: 5000 });
        if (!dirDados()) { S.dirEq = null; return; }   // sem cópia desta equipa não há o que abrir
        if (!r.texto) return;
      }
      if (!folhaDe('fab-equipas')) return;   // a pessoa fechou a folha enquanto se lia: não se abre nada por cima
      escolherDia();
    }

    // ── A folha «Horas do dia» ──
    function faixa(cls, nomeIc, texto, titulo, id) {
      var f = el('div', 'mv-faixa fbc-faixa ' + (cls || '')); f.setAttribute('role', 'status'); if (id) f.id = id;
      f.appendChild(ic(nomeIc || 'alerta')); var t = el('span', 'mv-faixa-t');
      if (titulo) { t.appendChild(el('b', null, titulo)); t.appendChild(document.createElement('br')); }
      t.appendChild(document.createTextNode(texto)); f.appendChild(t); return f;
    }
    function sec(cc, t) { cc.appendChild(el('h3', 'fbc-sec-h', t)); }
    function subForm(d, f) { return F.nomeDia(f.dia, d.hoje) + (f.dia === d.hoje ? '' : '') + ' · ' + D.textoDiaLongo(f.dia).toLowerCase(); }
    function mostrarForm() {
      var f = S.form, d = dados(); if (!f || !d) return;
      var dd = K.folha({ b: true, alta: true, titulo: 'Horas do dia', sub: (f.dia === d.hoje ? 'Hoje, ' : '') + D.textoDiaLongo(f.dia).toLowerCase(),
        corpo: function (cc) { corpoForm(cc); },
        pe: function (p) { peForm(p); },
        segura: function () { if (!S.form || !S.form.sujo) return false; perguntarSair(mostrarForm); return true; } });
      if (dd) dd.setAttribute('data-dono', 'fab-form');
    }
    function corpoForm(cc) {
      var f = S.form, d = dados(); if (!f || !d) return;
      var cel = F.celula(d, f.dia, f.centroId);
      // Onde: o setor (só se a conta tiver mais de um) e o posto, opcional
      if (d.diretor) { var em = el('p', 'fbc-nota', 'Registas em nome da equipa ' + d.diretor.equipaNome + (d.diretor.chefeNome ? ' (chefe ' + d.diretor.chefeNome + ')' : '') + '. Fica o teu nome no registo.'); em.id = 'fbc-em-nome'; cc.appendChild(em); }
      sec(cc, 'Onde');
      // os setores deste dia (um setor sem célula nesse dia não se regista: o servidor recusaria)
      var meus = d.setores.filter(function (s) { var x = F.diaDe(d, f.dia); return x && F.registavel(x, F.celula(d, f.dia, s.centroId)); });
      if (meus.length > 1) {
        var ws = el('div', 'mv-chips envolve fbc-setores'); ws.id = 'fbc-setores';
        meus.forEach(function (s) {
          var b = bt('mv-chip', s.nome); b.setAttribute('aria-pressed', String(s.centroId === f.centroId)); b.setAttribute('data-k', 'setor-' + s.centroId);
          b.addEventListener('click', function () { if (s.centroId === f.centroId) return; var c2 = F.celula(d, f.dia, s.centroId); S.form = F.novoForm(d, f.dia, s.centroId, '', c2 && lista(c2.esperados).length ? F.faltamDe(d, K.fila(), K.contaId(), f.dia, s.centroId) : null); redesenharForm(); });
          ws.appendChild(b);
        });
        cc.appendChild(ws);
      }
      var st = F.setorDe(d, f.centroId), postos = st ? st.postos : [];
      var sg = el('div', 'mv-segm fbc-postos'); sg.id = 'fbc-postos'; sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Posto');
      var opc = [{ id: '', nome: (st ? st.nome : 'Setor') + ' (todo)' }].concat(postos.slice(0, 5));
      opc.forEach(function (p) {
        var b = bt('', p.nome); b.setAttribute('aria-pressed', String((f.postoId || '') === p.id)); b.setAttribute('data-k', 'posto-' + (p.id || 'todo'));
        b.addEventListener('click', function () { if ((f.postoId || '') === p.id) return; F.mudarPosto(d, f, p.id); redesenharForm(); });
        sg.appendChild(b);
      });
      cc.appendChild(sg);
      var dr = d.diretor;
      cc.appendChild(el('p', 'fbc-nota', dr ? (d.chefe.semSetor ? 'A equipa ' + dr.equipaNome + ' não tem setor: escolhe o setor; só com as pessoas dessa equipa.' : 'O setor é o da equipa ' + dr.equipaNome + '. O posto é opcional.')
        : (d.chefe.semSetor ? 'A tua equipa não tem setor: escolhe o setor; só com as pessoas da tua equipa.' : 'O setor é o da tua equipa. O posto é opcional.')));
      // Quem esteve: os esperados marcados, os ausentes riscados; um toque tira ou põe
      sec(cc, 'Quem esteve');
      var pes = F.pessoasForm(d, f), wp = el('div', 'mv-chips envolve fbc-pessoas'); wp.id = 'fbc-pessoas';
      pes.forEach(function (p) {
        var b = bt('mv-chip fbc-pe' + ((p.fora || p.nao) && !p.marcado ? ' fbc-riscado' : ''), p.nao ? p.nome.split(' ')[0] + ' · não esteve' : p.fora && !p.marcado ? p.nome.split(' ')[0] + ' · ' + p.motivo.toLowerCase() : p.nome.split(' ')[0]);
        b.setAttribute('aria-pressed', String(p.marcado)); b.setAttribute('data-k', 'pe-' + p.id); b.setAttribute('data-pessoa', p.id);
        b.setAttribute('aria-label', p.nome + (p.fora ? ' (' + p.motivo + ')' : '') + (p.marcado ? ': esteve' : (f.faltam && f.faltam.indexOf(p.id) >= 0 && !p.nao ? ': por marcar' : ': não esteve')));
        b.addEventListener('click', function () { F.tocar(f, p.id); redesenharForm(); });
        wp.appendChild(b);
      });
      var mais = bt('mv-chip fbc-mais'); mais.id = 'b-fbc-pessoa'; mais.setAttribute('data-k', 'pe-mais'); mais.appendChild(document.createTextNode('+ outra pessoa'));
      mais.addEventListener('click', abrirOutraPessoa); wp.appendChild(mais);
      cc.appendChild(wp);
      if (cel && cel.reserva === true) cc.insertBefore(faixa('ama', 'alerta', F.SEM_LISTA, null, 'fbc-reserva'), wp);
      else if (dr && F.retratoTxt(d)) cc.insertBefore(el('p', 'fbc-nota', F.retratoTxt(d)), wp);
      else if (!cel || (!lista(cel.esperados).length && !lista(cel.fora).length)) cc.appendChild(el('p', 'fbc-nota', 'Ninguém esperado aqui neste dia.'));
      var jt = F.jaTratados(d, f); if (jt.length) { var pj = el('p', 'fbc-nota', jt.join(' ')); pj.id = 'fbc-ja'; cc.appendChild(pj); }
      var ct = el('p', 'fbc-conta'); ct.id = 'fbc-conta'; cc.appendChild(ct);
      // Em que OPs: horas e quantidade feita por OP
      sec(cc, 'Em que OPs');
      var rs = el('div'); rs.id = 'fbc-resto'; cc.appendChild(rs);
      var wo = el('div', 'fbc-ops'); wo.id = 'fbc-ops';
      f.linhas.forEach(function (l, k) { wo.appendChild(cartaoOp(d, f, l, k)); });
      cc.appendChild(wo);
      var mo = bt('mvb-btn fbc-mais-op'); mo.id = 'b-fbc-op'; mo.setAttribute('data-k', 'op-mais'); mo.appendChild(document.createTextNode('+ OP'));
      mo.addEventListener('click', abrirJuntarOp); cc.appendChild(mo);
      var av = el('div', 'fbc-avisos'); av.id = 'fbc-avisos'; cc.appendChild(av);
      atualizarContas();
    }
    function lista(v) { return Array.isArray(v) ? v : []; }
    function cartaoOp(d, f, l, k) {
      var o = F.opDe(d, l.opId), c = el('div', 'fbc-op'); c.setAttribute('data-op', l.opId);
      var t = el('div', 'fbc-op-t'), tt = el('span', 'mvb-linha-t'); tt.appendChild(el('b', null, F.tituloOp(o))); if (o && o.desc) tt.appendChild(el('small', null, o.desc)); t.appendChild(tt);
      var x = bt('fbc-op-x'); x.setAttribute('aria-label', 'Tirar a ' + (o ? o.rotulo : 'OP')); x.setAttribute('data-k', 'op-x-' + k); x.appendChild(ic('x'));
      x.addEventListener('click', function () { f.linhas.splice(k, 1); f.sujo = true; redesenharForm(); });
      t.appendChild(x); c.appendChild(t);
      var w = el('div', 'fbc-op-c');
      w.appendChild(campoNum('fbc-h-' + k, 'Horas na ' + (o ? o.rotulo : 'OP'), l.horas, 'h', function (v) { l.horas = v; f.sujo = true; atualizarContas(); }));
      w.appendChild(campoNum('fbc-f-' + k, 'Quantidade feita na ' + (o ? o.rotulo : 'OP') + ' (vazio: não sei)', l.feito, ((o && o.unidade) || 'un') + ' feitos', function (v) { l.feito = v; f.sujo = true; atualizarContas(); }, '—'));
      c.appendChild(w);
      return c;
    }
    function campoNum(id, rotulo, valor, sufixo, aoMudar, ph) {
      var w = el('label', 'fbc-num'); w.htmlFor = id;
      var i = el('input', 'fbc-in'); i.id = id; i.setAttribute('data-k', id); i.setAttribute('inputmode', 'decimal'); i.setAttribute('autocomplete', 'off'); i.value = valor == null ? '' : String(valor);
      i.setAttribute('aria-label', rotulo); if (ph) i.placeholder = ph;
      i.addEventListener('input', function () { aoMudar(i.value); });
      w.appendChild(i); w.appendChild(el('span', 'fbc-suf', sufixo));
      return w;
    }
    /** O que muda com cada tecla sem redesenhar os campos: a conta das pessoas, os avisos e o botão. */
    function atualizarContas() {
      var f = S.form, d = dados(); if (!f || !d) return;
      var ct = $('fbc-conta'); if (ct) {
        limpar(ct); var n = F.presentesIds(d, f).length;
        ct.appendChild(document.createTextNode(n + (n === 1 ? ' pessoa' : ' pessoas') + ' × ' + F.h(F.horario(d, f)) + ' h = ')); ct.appendChild(el('b', null, F.h(F.possivel(d, f)) + ' h'));
      }
      var rs = $('fbc-resto'), falta = F.restoOp(d, f); if (rs) {
        limpar(rs);
        if (falta) {
          var br = bt('mvb-btn', falta.texto); br.id = 'b-fbc-resto'; br.setAttribute('data-k', 'resto');
          br.addEventListener('click', function () { var x = F.restoOp(dados(), f); if (!x) return; f.linhas[x.k].horas = x.horas; f.sujo = true; redesenharForm(); var i = $('fbc-h-' + x.k); if (i) i.focus({ preventScroll: true }); });
          rs.appendChild(br);
        }
      }
      var av = $('fbc-avisos'); if (av) { limpar(av); F.avisos(d, f).forEach(function (a) { av.appendChild(faixa('ama', 'alerta', a.texto, a.titulo, 'fbc-av-' + a.k)); }); }
      var pe = $('fx-p'); if (pe && folhaDe('fab-form')) { limpar(pe); peForm(pe); }
    }
    function peForm(p) {
      var f = S.form, d = dados(); if (!f || !d) return;
      var falta = F.faltaForm(d, f), w = el('div', 'mvb-pilha');
      if (falta) { var e = el('p', 'mv-erro fbc-erro', falta); e.id = 'fbc-falta'; e.setAttribute('role', 'alert'); w.appendChild(e); }
      var b = bt('mvb-btn pri'); b.id = 'b-fbc-enviar'; b.appendChild(document.createTextNode(F.semNinguem(d, f) ? F.textoFechar(d, f) : 'Enviar · ' + F.h(F.somaOps(f)) + ' h'));
      b.setAttribute('aria-disabled', falta ? 'true' : 'false');
      b.addEventListener('click', function () {
        var falta2 = F.faltaForm(dados(), S.form); if (falta2) { K.toast(falta2); return; }
        var av = F.avisos(dados(), S.form);
        if (av.length) confirmarAvisos(av); else enviar();
      });
      w.appendChild(b); p.appendChild(w);
    }
    function confirmarAvisos(av) {
      var dd = K.folha({ b: true, titulo: 'Antes de enviar', sub: av.length === 1 ? '1 aviso · não trava' : av.length + ' avisos · não travam',
        corpo: function (cc) { av.forEach(function (a) { cc.appendChild(faixa('ama', 'alerta', a.texto, a.titulo, 'fbc-c-' + a.k)); }); },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var s = bt('mvb-btn pri', 'Enviar assim'); s.id = 'b-fbc-assim'; s.addEventListener('click', enviar);
          var v = bt('mvb-btn', 'Voltar'); v.id = 'b-fbc-voltar'; v.addEventListener('click', mostrarForm);
          w.appendChild(s); w.appendChild(v); p.appendChild(w);
        } });
      if (dd) dd.setAttribute('data-dono', 'fab-avisos');
    }
    function enviar() {
      var f = S.form, d = dados(); if (!f || !d) return;
      var falta = F.faltaForm(d, f); if (falta) { K.toast(falta); return; }
      if ((f.equipaId || '') !== F.eqDe(d)) { K.toast('Este formulário é de outra equipa: abre-o de novo.'); return; }   // falha fechada: nunca em nome da equipa errada
      S.form = null; K.fecharFolha();
      var s = K.sessao() || {};
      var it = F.itemComando({ accao: 'registo', form: f, d: d, contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR });
      comando(it, 'Enviado · ' + (it.campos.presentesIds.length ? F.h(F.totalItem(it)) + ' h' : (it.campos.naoTexto || 'não veio ninguém')) + ' · ' + it.titulo.toLowerCase(), function () {
        // o Desfazer volta ao formulário COM a equipa dele (a pessoa pode entretanto ter escolhido outra)
        S.dirEq = f.equipaId ? { id: f.equipaId, nome: f.equipaNome || f.equipaId } : null;
        S.form = f; mostrarForm();
      });
    }
    function redesenharForm() {
      if (!folhaDe('fab-form') || !S.form) return;
      var cc = $('fx-c'), ae = document.activeElement, k = ae && cc.contains(ae) ? ae.getAttribute('data-k') : null, top = cc.scrollTop;
      limpar(cc); corpoForm(cc); cc.scrollTop = top;
      if (k) { var y = cc.querySelector('[data-k="' + k + '"]'); if (y) { try { y.focus({ preventScroll: true }); } catch (e) { y.focus(); } } }
    }
    function abrirOutraPessoa() {
      var f = S.form, d = dados(); if (!f || !d) return;
      var l = F.outrasPessoas(d, f);
      if (!l.length) { K.toast('Não há mais ninguém que possas marcar neste setor.'); return; }
      var dd = K.folha({ b: true, titulo: 'Outra pessoa', sub: 'Quem mais esteve neste setor',
        corpo: function (cc) {
          var w = el('div', 'mv-grupo'); w.id = 'fbc-outras';
          l.forEach(function (p) { w.appendChild(linha('ou-' + p.id, 'neu', 'pessoa', p.nome, '', '', '', function () { f.extra.push(p.id); f.presentes[p.id] = true; f.sujo = true; mostrarForm(); })); });
          cc.appendChild(w);
        },
        pe: function (p) { var v = bt('mvb-btn', 'Voltar'); v.addEventListener('click', mostrarForm); p.appendChild(v); } });
      if (dd) dd.setAttribute('data-dono', 'fab-pessoa');
    }
    /** «Juntar uma OP»: as do setor primeiro; «Procurar» filtra pelas outras em curso. */
    function abrirJuntarOp() {
      var f = S.form, d = dados(); if (!f || !d) return;
      S.busca = '';
      var dd = K.folha({ b: true, alta: true, titulo: 'Juntar uma OP', sub: 'As do setor primeiro',
        corpo: function (cc) {
          var i = el('input', 'mv-in fbc-busca'); i.id = 'c-fbc-busca'; i.setAttribute('data-k', 'busca'); i.placeholder = 'Procurar (OP, obra, material)'; i.setAttribute('aria-label', 'Procurar uma OP'); i.setAttribute('autocomplete', 'off');
          i.addEventListener('input', function () { S.busca = i.value; listaOps(); });
          cc.appendChild(i);
          var w = el('div', 'mv-grupo fbc-lista-ops'); w.id = 'fbc-lista-ops'; cc.appendChild(w);
          listaOps();
        },
        pe: function (p) { var v = bt('mvb-btn', 'Voltar'); v.addEventListener('click', mostrarForm); p.appendChild(v); } });
      if (dd) dd.setAttribute('data-dono', 'fab-op');
    }
    function listaOps() {
      var f = S.form, d = dados(), w = $('fbc-lista-ops'); if (!f || !d || !w) return;
      limpar(w);
      var ja = {}; f.linhas.forEach(function (l) { ja[l.opId] = true; });
      var q = String(S.busca || '').trim().toLowerCase();
      var l = d.ops.filter(function (o) { return !ja[o.id] && (!q || [o.rotulo, o.obra, o.desc].join(' ').toLowerCase().indexOf(q) >= 0); });
      if (!q) l = l.filter(function (o) { return o.doSetor; }).concat(l.filter(function (o) { return !o.doSetor; }).slice(0, 20));
      if (!l.length) { w.appendChild(el('p', 'mv-folha-txt', q ? 'Nenhuma OP em curso com isso.' : 'Não há mais OPs em curso.')); return; }
      l.slice(0, 40).forEach(function (o) {
        w.appendChild(linha('jo-' + o.id, o.doSetor ? '' : 'neu', 'lista', F.tituloOp(o), [o.desc, o.estado === 'bloqueada' ? o.motivo : (o.doSetor ? 'do setor' : '')].filter(Boolean).join(' · '), o.estado === 'bloqueada' ? 'bloqueada' : '', o.estado === 'bloqueada' ? 'neg' : '', function () {
          f.linhas.push({ opId: o.id, horas: '', feito: '' }); f.sujo = true; mostrarForm();
          setTimeout(function () { var x = $('fbc-h-' + (f.linhas.length - 1)); if (x) x.focus(); }, 0);
        }));
      });
    }
    function perguntarSair(continuar) {
      var dd = K.folha({ b: true, titulo: 'Sair sem enviar?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se o que marcaste aqui.')); },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var s = bt('mvb-btn', 'Sair sem enviar'); s.id = 'b-fbc-sair-sim'; s.addEventListener('click', function () { S.form = null; K.fecharFolha(); }); w.appendChild(s);
          var n = bt('mvb-btn pri', 'Continuar'); n.id = 'b-fbc-sair-nao'; n.addEventListener('click', continuar); w.appendChild(n);
          p.appendChild(w);
        } });
      if (dd) dd.setAttribute('data-dono', 'fab-sair');
    }

    // ── Ver um registo (o dia já registado abre-se só para ver) e anular ──
    function abrirVer(k) {
      var d = dados(); if (!d) return;
      var x = F.registados(d, K.fila(), K.contaId()).filter(function (r) { return r.k === k; })[0];
      if (!x) { K.toast('Esse registo já não está aqui.'); return; }
      S.ver = k;
      var dd = K.folha({ b: true, alta: true, titulo: 'Horas do dia', sub: x.titulo,
        corpo: function (cc) { corpoVer(cc, d, x); },
        pe: function (p) { peVer(p, d, x); } });
      if (dd) dd.setAttribute('data-dono', 'fab-ver:' + k);
    }
    function corpoVer(cc, d, x) {
      if (x.parado) cc.appendChild(faixa('neg', 'alerta', (x.q && x.q.erro) || 'O servidor não aceitou.', 'Não entrou', 'fbc-ver-erro'));
      else if (x.porEnviar && x.q && x.q.tentou) cc.appendChild(faixa('ama', 'alerta', 'Já se tentou enviar e pode já ter entrado. «Anular» anula-o no servidor logo a seguir a ele chegar.', 'Pode já ter seguido', 'fbc-ver-fila'));
      else if (x.porEnviar) cc.appendChild(faixa('ama', 'alerta', 'Envia sozinho quando houver rede. «Tentar agora» na lista «Por enviar».', 'Guardado no telemóvel', 'fbc-ver-fila'));
      else {
        var g = x.g || {}, hora = g.em ? new Date(g.em) : null;
        var quando = hora && !isNaN(hora.getTime()) ? ('0' + hora.getHours()).slice(-2) + ':' + ('0' + hora.getMinutes()).slice(-2) : '';
        cc.appendChild(faixa('pos', 'ok', [g.porNome ? 'Por ' + g.porNome.split(' ')[0] + (quando ? ' às ' + quando : '') : '', F.setorNome(d, x.centroId), x.ninguem ? '' : F.h(x.horas) + ' h'].filter(Boolean).join(' · ') + '.',
          x.daEquipa === false ? 'Registo de outra equipa neste setor' : 'Este dia já foi registado ' + (x.via === 'movel' ? 'no telemóvel' : 'no computador'), 'fbc-ver-ja'));
        if (!x.podeAnular) cc.appendChild(el('p', 'fbc-nota', x.ninguem ? 'Para corrigir: regista as horas no computador.' : 'Para corrigir: no computador, «Anular» e registar de novo.'));
      }
      var pessoas = x.g ? lista(x.g.presentes).map(function (p) { return p.nome; }) : (x.q ? F.pessoasForm(d, { dia: x.dia, centroId: x.centroId, postoId: x.q.campos.postoId, presentes: arrObj(x.q.campos.presentesIds), extra: x.q.campos.presentesIds.slice(), linhas: [] }).filter(function (p) { return p.marcado; }).map(function (p) { return p.nome; }) : []);
      if (x.ninguem) {
        var ids = x.q ? lista(x.q.campos.naoEstiveramIds) : [], cel = F.celula(d, x.dia, x.centroId);
        var nomes = x.g ? lista(x.g.naoEstiveram).map(function (p) { return p.nome; }) : lista(cel && cel.esperados).filter(function (p) { return ids.indexOf(p.id) >= 0; }).map(function (p) { return p.nome; });
        sec(cc, 'Não estiveram'); cc.appendChild(el('p', 'fbc-texto', nomes.join(', ') || '—')); return;
      }
      sec(cc, 'Quem esteve');
      cc.appendChild(el('p', 'fbc-texto', pessoas.join(', ') || '—'));
      sec(cc, 'Em que OPs');
      var ops = x.g ? lista(x.g.ops).map(function (o) { return [o.rotulo, F.h(o.horas) + ' h', o.feito != null ? F.h(o.feito) + ' ' + (o.unidade || 'un') : 'sem quantidade']; })
        : lista(x.q && x.q.campos.linhas).map(function (l) { var o = F.opDe(d, l.opId); return [o ? o.rotulo : 'OP', F.h(l.horas) + ' h', l.feito != null ? F.h(l.feito) + ' ' + ((o && o.unidade) || 'un') : 'sem quantidade']; });
      var w = el('div', 'mvb-campos'); w.id = 'fbc-ver-ops';
      ops.forEach(function (o) { var c = el('div', 'mvb-campo'); c.appendChild(el('span', null, o[0])); c.appendChild(el('b', null, o[1] + ' · ' + o[2])); w.appendChild(c); });
      cc.appendChild(w);
    }
    function arrObj(l) { var o = {}; lista(l).forEach(function (id) { o[id] = true; }); return o; }
    function peVer(p, d, x) {
      var w = el('div', 'mvb-pilha');
      if (x.porEnviar && !x.parado && x.q && x.q.tentou) {
        // Já saiu uma vez: pode ter entrado. Tirá-lo da fila não o desfaz; o «Anular» vai para a fila DEPOIS dele (retido até ele
        // chegar) e anula o registoId que o servidor lhe dá ('fhm-' + pedidoId).
        if (!semComandos()) { var a0 = bt('mvb-btn', 'Anular'); a0.id = 'b-fbc-anular'; a0.addEventListener('click', function () { abrirAnular(x); }); w.appendChild(a0); }
      } else if (x.porEnviar || x.parado) {
        var t = bt('mvb-btn', x.parado ? 'Apagar' : 'Anular (não envia)'); t.id = 'b-fbc-tirar';
        t.addEventListener('click', function () { K.fecharFolha(); if (x.q) { delete retidos[x.q.id]; K.largarToastDe(x.q.id); tirarDaFila(x.q); } K.toast('Anulado · não foi enviado'); redesenhar(); });
        w.appendChild(t);
      } else if (x.podeAnular && !semComandos()) {
        var a = bt('mvb-btn', 'Anular'); a.id = 'b-fbc-anular'; a.addEventListener('click', function () { abrirAnular(x); }); w.appendChild(a);
      }
      var v = bt('mvb-btn' + (w.childNodes.length ? '' : ' pri'), 'Fechar'); v.id = 'b-fbc-fechar'; v.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(v);
      p.appendChild(w);
    }
    function abrirAnular(x) {
      var st = { texto: '' };
      var dd = K.folha({ b: true, titulo: 'Anular as horas', sub: x.titulo + ' · ' + (x.ninguem ? x.sub : F.h(x.horas) + ' h'),
        corpo: function (cc) {
          var lb = el('label', 'mv-lh', 'Porquê anulas · fica no registo'); lb.htmlFor = 'c-fbc-motivo';
          var ta = el('textarea', 'mv-campo curto'); ta.id = 'c-fbc-motivo'; ta.setAttribute('data-k', 'motivo'); ta.maxLength = F.LIMITES.motivo;
          ta.addEventListener('input', function () { st.texto = ta.value; var e = $('fbc-motivo-erro'); if (e && !e.hidden) { var m = F.motivoInvalido(st.texto); e.textContent = m; e.hidden = !m; } });
          cc.appendChild(lb); cc.appendChild(ta);
          var e = el('p', 'mv-erro', ''); e.id = 'fbc-motivo-erro'; e.setAttribute('role', 'alert'); e.hidden = true; cc.appendChild(e);
          cc.appendChild(el('p', 'fbc-nota', x.ninguem ? 'O dia volta a «Por registar».' : 'Anula o registo inteiro, em todas as OPs. Depois podes registar o dia de novo.'));
        },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var b = bt('mvb-btn pri', 'Anular'); b.id = 'b-fbc-anular-ok';
          b.addEventListener('click', function () {
            var m = F.motivoInvalido(st.texto);
            if (m) { var e = $('fbc-motivo-erro'); if (e) { e.textContent = m; e.hidden = false; } K.toast(m); return; }
            K.fecharFolha();
            var s = K.sessao() || {};
            var it = F.itemComando({ accao: 'anular', registoId: x.registoId, motivo: st.texto, titulo: x.titulo, equipaId: F.eqDe(dados()), contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR });
            comando(it, 'Anulado · ' + x.titulo.toLowerCase());
          });
          var v = bt('mvb-btn', 'Voltar'); v.addEventListener('click', function () { abrirVer(x.k); });
          w.appendChild(b); w.appendChild(v); p.appendChild(w);
        },
        foco: function () { return $('c-fbc-motivo'); } });
      if (dd) dd.setAttribute('data-dono', 'fab-anular');
    }
    function folhaDe(prefixo) { var d = $('folha-casca'); return d && d.open && String(d.getAttribute('data-dono') || '').indexOf(prefixo) === 0 ? d : null; }
    function redesenharFolha() {
      if (folhaDe('fab-ver:') && S.ver) {
        var d = dados(), x = d ? F.registados(d, K.fila(), K.contaId()).filter(function (r) { return r.k === S.ver; })[0] : null;
        if (!x) { K.fecharFolha(); return; }
        var cc = $('fx-c'), p = $('fx-p'); limpar(cc); corpoVer(cc, d, x); limpar(p); peVer(p, d, x);
      }
    }

    // ── Os comandos: um item na fila da conta; com Desfazer, só segue depois de o aviso acabar ──
    function tirarDaFila(it) { K.tirarDaFila(it); K.apagarItem(it.id); }
    function comando(it, texto, aoDesfazer) {
      retidos[it.id] = true;
      K.porNaFila(it); K.guardarItem(it); redesenhar();
      K.toast(texto + (K.online() ? '' : ' · segue quando houver rede'), { ms: ADIAR, itemId: it.id,
        desfazer: function () { delete retidos[it.id]; tirarDaFila(it); redesenhar(); if (aoDesfazer) aoDesfazer(); },
        aoFim: function () { if (soltar(it)) K.drenar(false); } });
    }
    function soltar(it) {
      var tinha = retidos[it.id];
      delete retidos[it.id]; it.adiadoAte = '';
      if (K.fila().indexOf(it) < 0) return false;
      if (tinha) K.fila().filter(function (q) { return q !== it && q.tipo === 'fab' && q.accao === it.accao && q.contaId === it.contaId && q.estado === 'parado'
        && (q.campos.equipaId || '') === (it.campos.equipaId || '')
        && (it.accao === 'anular' ? q.registoId === it.registoId : (q.campos.dia === it.campos.dia && q.campos.centroId === it.campos.centroId)); }).forEach(tirarDaFila);
      K.guardarItem(it);
      return true;
    }
    /** Um comando espera: com o Desfazer à vista; e o «Anular» de um registo que ainda está na fila por enviar, até ele chegar;
        e um registo novo, até seguirem os «Anular» feitos antes (senão o servidor ainda via o dia registado). */
    function retido(q) {
      if (retidos[q.id]) return true;
      if (q.accao === 'registo') return K.fila().some(function (y) { return y !== q && y.tipo === 'fab' && y.accao === 'anular' && y.contaId === q.contaId && y.estado === 'a-enviar' && y.campos.registoId !== q.registoId && String(y.criadoEm) <= String(q.criadoEm); });
      return q.accao === 'anular' && K.fila().some(function (y) { return y !== q && y.tipo === 'fab' && y.accao === 'registo' && y.contaId === q.contaId && y.registoId === q.campos.registoId && y.estado === 'a-enviar'; });
    }
    function processar(q) { return F.processar(q, K.deps()); }
    async function aoResultado(q, res) {
      if (K.contaId() !== q.contaId) return;
      if (res.estado === 'entregue' || res.estado === 'parar') S.ger++;
      // O registo não entrou: o «Anular» que esperava por ele não tem o que anular; saem os dois (era o que a pessoa queria).
      if (q.accao === 'registo' && res.estado === 'parar') {
        var esp = K.fila().filter(function (y) { return y !== q && y.tipo === 'fab' && y.accao === 'anular' && y.contaId === q.contaId && y.campos && y.campos.registoId === q.registoId; });
        if (esp.length) { esp.forEach(tirarDaFila); tirarDaFila(q); }
      }
      var eq = q.campos && q.campos.equipaId;   // em nome de uma equipa (o Diretor): relê-se a dela, não a do chefe
      if (res.estado === 'entregue') { S.lidoMs = 0; if (eq) lerDirDe(eq).then(redesenhar); else ler(true); }
      else if (res.estado === 'parar') { K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 }); S.lidoMs = 0; if (eq) lerDirDe(eq).then(redesenhar); else ler(true); }
      redesenhar();
    }
    function linhaFila(q, emCurso) {
      var parado = q.estado === 'parado', adiado = q.adiadoAte && q.adiadoAte > new Date().toISOString();
      var saiu = !parado && (emCurso || !!q.tentou);
      var est = parado ? (q.erro || 'Não entrou') : (emCurso ? 'A enviar…' : (adiado ? 'Segue daqui a nada' : (!K.A.sessaoValida() ? 'À espera de entrares' : (!K.online() ? 'À espera de rede' : (q.erro || 'Na fila')))));
      if (saiu && !emCurso) est += ' · pode já ter seguido';
      var acoes = [];
      if (parado) acoes.push(['chev', 'Ver', function () { K.irHoje(); verDaFila(q); }]);
      else acoes.push(['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } K.largarToastDe(q.id); soltar(q); K.drenar(true); }]);
      return { ic: 'ok', titulo: F.tituloItem(q), resumo: F.resumoItem(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado || !saiu };
    }
    /** «Ver» um registo parado da fila: o do chefe abre-se logo; o de uma equipa (Diretor) precisa do dia dessa equipa (cópia ou leitura). */
    async function verDaFila(q) {
      var eq = q.campos && q.campos.equipaId;
      if (!eq) { S.dirEq = null; abrirVer('rg-' + q.registoId); return; }
      S.dirEq = { id: eq, nome: q.campos.equipaNome || eq };
      if (!dirDados() && K.online() && K.A.sessaoValida()) await lerDirDe(eq);
      if (!S.dirEq || S.dirEq.id !== eq) return;
      if (dirDados()) abrirVer('rg-' + q.registoId); else { S.dirEq = null; K.toast('Ainda não tenho o dia desta equipa: aparece quando houver rede.'); }
    }
    function aoSair() { clearTimeout(S.timer); S = novo(); }

    return {
      disponivel: disponivel, ativo: ativo, recusado: recusado, chefe: chefe, ler: ler, seccoes: seccoes, subHeroi: function () { return F.subHeroi(dados()); },
      abrirRegistar: abrirRegistar, abrirPorEquipa: abrirPorEquipa, abrirDia: abrirDia, redesenhar: redesenharFolha,
      aoMudarRede: function () { S.semLigacao = false; if (K.online() && ativo()) ler(true); else redesenhar(); },
      processar: processar, aoResultado: aoResultado, linhaFila: linhaFila, retido: retido, tituloItem: F.tituloItem,
      aoSair: aoSair, apagarCopia: apagarCopia, _estado: function () { return S; },
    };
  }
  self.DoeMovelFabEcra = { criar: criar };
}());
