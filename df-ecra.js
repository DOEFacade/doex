/* DOE · Telemóvel — o ecrã do Diretor de Fabrico e do Responsável de Produção, entrega 1 (17 dez 2026, protótipo aprovado pelo
   Pedro: movel-perfis/prototipo.html, perfil «6 · Diretor de Fabrico»; «não quero coisas diferentes»: o aspeto, as peças e o
   estilo são os da app, como o Diretor de Produção). O Hoje (o herói com «No ritmo» / «Com N alertas» e as OPs no prazo; os
   cartões «Fora do previsto» e «Agora na fábrica»), o separador «Fábrica» (todas as OPs abertas) e a ficha da OP numa folha,
   TUDO só de leitura. A lógica é a de df.js (pura); a casca dá o kit (`K`), desenha o herói e decide o modo do Hoje. Regras:
   - tudo o que vem do servidor entra por textContent; peças mvb- e mv- da casca; o que é só daqui, prefixo dfb- (estilo.css);
   - quem vê decide-o o servidor (GET /movel/fabrico/diretor: 403 SEM_PAPEL_FABRICO a quem não é PROD_DIR nem PROD_RESP):
     a recusa tira o monitor sem barulho e nada muda para essa conta; a Edge de antes (403 TOKEN_DE_AMBITO, 404) deixa-o fora
     nesta abertura, sem pedir o login;
   - nenhum botão que não faz nada: o que ainda não existe (ajustar o plano além do fim, empréstimos de pessoas, planear pessoas
     por posto) continua no computador e a folha di-lo;
   - a leitura é a pedido (com a do Hoje, ao voltar a rede, ao abrir a Fábrica) e a cópia fica na localStorage numa chave
     própria com a conta dentro (`doeMovel.diretorFabrico`); a casca apaga-a ao sair e quando o telemóvel é desligado.
   Entrega 2, fatia 1 (17 dez 2026): no pé da ficha, «Paragem» (ou «Retomar», numa bloqueada) e «Mudar equipa», só com
   `comandos` na leitura; o «+» e o herói ganham «Paragem» (a escolha da OP). Cada comando vai na fila única da casca (tipo
   'dfo') com Desfazer: só segue depois de o aviso acabar, e só conta quando o servidor o aceita (até lá, a ficha diz «a
   enviar», «por enviar» ou «recusado» com a mensagem do servidor; o estado da OP é sempre o lido). Aceite, relê e redesenha a
   ficha e o Hoje. O resto (as outras datas, emprestar pessoas, planear pessoas por posto) continua no computador e a ficha di-lo.
   Entrega 2, fatia 3 (18 dez 2026): «Registar por equipa» (o «+» e o herói, em casca.js, chamam `FA.abrirPorEquipa(equipasRegisto())`
   do chefe, fabrico-ecra.js): só com `podeRegistar` (a leitura traz `comandoDir` e as equipas). «Atualizar a produção» é esse
   registo (a quantidade feita do dia, por OP). Aqui só se diz se há ação e quais as equipas.
   Entrega 2, fatia 2 (18 dez 2026): «Ajustar fim» no pé da ficha (OP aberta, só com `comandoFim` na leitura): um selector de data e
   o motivo obrigatório numa folha; muda o fim PROVISÓRIO da OP e grava logo (a expedição prevista fica no computador). Mesma fila
   `dfo`, mesmo Desfazer e mesma recusa que a Paragem.
   Entrega 2, fatia 4 (18 dez 2026): «Ajustar plano» no pé da ficha (OP aberta, só com `comandoPlano` na leitura): a folha lê o plano da OP
   ao abrir (GET /movel/fabrico/diretor?plano=<opId>), a pessoa escolhe o bloco, o dia (só úteis) e o posto DO MESMO SETOR, escreve o
   motivo (obrigatório) e guarda; grava logo. Mesma fila `dfo`, mesmo Desfazer, mesma recusa. Se o plano mudou entretanto, o servidor
   recusa (PLANO_MUDOU) e a página relê a leitura do diretor; o plano relê-se ao voltar a abrir a folha. */
(function () {
  'use strict';
  var F = self.DoeMovelDf, D = self.DoeMovelDiario;
  if (!F || !D) return;
  var MS_RELER = 30 * 1000, ESPERAS = self.DOE_MOVEL_ESPERAS_LER || [5000, 30000, 120000];

  function criar(K) {
    var ADIAR = self.DOE_MOVEL_TF_ADIAR || 5000;
    var retidos = {};
    var S = novo();
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    function novo() { return { lendo: false, erro: '', fora: false, recusa: '', semLigacao: false, lidoMs: 0, leu: false, falhas: 0, timer: null, copia: null, aberta: '', planoTick: 0 }; }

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
    function apagarCopia() { S.copia = null; lsApagar(); }
    function dados() { var c = copia(); return c ? c.data : null; }

    // ── Quem tem o monitor (o servidor decide) ──
    function recusado() { return !!S.recusa; }
    function ativo() { return !S.fora && !recusado(); }
    /** A conta é Diretor de Fabrico ou Responsável de Produção: o servidor leu-lhe a fábrica (uma cópia desta conta basta, sem rede). */
    function diretor() { return ativo() && !!dados(); }
    /** A página SABE o que está fora do previsto agora: leu nesta abertura, com rede e sessão. */
    function certo() { return S.leu && !S.semLigacao && K.online() && K.A.sessaoValida() && !!dados(); }
    /** A conta pode mandar (Paragem, Retomar, Mudar equipa): o servidor disse `comandos` na última leitura. */
    function podeMudar() { return ativo() && F.comandos(dados()); }
    /** Os comandos da fila seguem: o monitor ativo e a leitura com `comandos` (sem eles, a SQL recuada, ficam à espera). */
    function disponivel() { return podeMudar(); }
    /** «Registar por equipa»: o servidor disse que a SQL de 18 dez está instalada e há equipas do Fabrico ativas. */
    function podeRegistar() { return ativo() && F.podeRegistar(dados()); }
    function equipasRegisto() { var d = dados(); return d ? d.equipasRegisto : []; }

    // ── Leitura ──
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !ativo()) return;
      if (!K.online() || !K.A.sessaoValida()) { redesenhar(); return; }
      if (!forcar && Date.now() - S.lidoMs < MS_RELER && copia()) return;
      var conta = K.contaId(), s0 = S;
      S.lendo = true; clearTimeout(S.timer);
      var r;
      try { r = await F.lerDiretor(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta: esta leitura não é dela
      if (r.ok) {
        var d = F.fundir(r.data);
        if (d) guardar(d);
        S.erro = ''; S.recusa = ''; S.semLigacao = false; S.falhas = 0; S.lidoMs = Date.now(); S.leu = true;
        redesenhar(); return;
      }
      var f = F.falha(r);
      if (f.tipo === 'rede') { S.semLigacao = K.online(); redesenhar(); return; }
      if (f.tipo === 'embreve') { S.fora = true; redesenhar(); return; }
      if (f.tipo === 'recusa') { apagarCopia(); S.recusa = f.code; redesenhar(); return; }
      if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
      S.erro = f.texto;
      if (f.tipo === 'repetir') {
        var ms = Math.max(ESPERAS[Math.min(S.falhas, ESPERAS.length - 1)], (f.retryAfter || 0) * 1000); S.falhas++;
        S.timer = setTimeout(function () { ler(true); }, ms);
      }
      redesenhar();
    }
    function redesenhar() {
      if (K.desenharNav) K.desenharNav();
      K.redesenharHoje();
      if (K.vista() === 'v-fabrica' && K.A.vista() === 'v-fabrica') desenhar('v-fabrica');
      redesenharFolha();
    }

    // ── Peças ──
    function cartao(id, titulo, n) {
      var sec = el('section', 'mvb-cartao dfb-sec'); sec.id = id; sec.setAttribute('aria-labelledby', id + '-t');
      var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); h2.id = id + '-t';
      if (n) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(n))); }
      h.appendChild(h2); sec.appendChild(h);
      return sec;
    }
    /** A barra do avanço (a .mv-pb da casca, parada): `pct` 0–100; a cor é a da linha. */
    function barra(pct, cor) {
      var w = el('span', 'mv-pb dfb-pb'); w.setAttribute('role', 'img'); w.setAttribute('aria-label', pct + ' % feito');
      var i = el('i', cor || ''); i.style.width = pct + '%'; w.appendChild(i);
      return w;
    }
    function linha(k, x, nomeIc, extra) {
      var b = bt('mvb-linha dfb-linha'); b.setAttribute('data-k', k); b.setAttribute('data-op', x.id);
      var s = el('span', 'mvb-selo ' + (x.cor || 'neu')); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(nomeIc)); b.appendChild(s);
      var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, x.titulo));
      if (x.estado) t.appendChild(el('small', 'dfb-est ' + (x.cor || ''), x.estado));
      if (x.sub) t.appendChild(el('small', null, x.sub));
      if (extra) t.appendChild(extra);
      b.appendChild(t); b.appendChild(ic('chev'));
      b.setAttribute('aria-label', [x.titulo, x.estado, x.sub].filter(Boolean).join('. ') + '. Abrir a ficha da OP');
      b.addEventListener('click', function () { abrirOp(x.id); });
      return b;
    }
    function calmo(sec, id, texto) {
      var p = el('p', 'mvb-linha hd-ti-calmo'); p.id = id;
      var ci = el('span', 'mvb-selo pos'); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); p.appendChild(ci);
      p.appendChild(el('span', 'mvb-linha-t', texto)); sec.appendChild(p);
    }
    function faixa(cls, nomeIc, texto) { var f = el('div', 'mv-faixa ' + (cls || '')); f.setAttribute('role', 'status'); f.appendChild(ic(nomeIc || 'alerta')); f.appendChild(el('span', 'mv-faixa-t', texto)); return f; }
    /** «atualizado às 14:05» por baixo de um cartão; a âmbar com mais de 1 dia (a cópia de outro dia). */
    function notaHora(sec, id) {
      var d = dados(); if (!d) return;
      var t = F.atualizadoAs(d.lidoEm), velho = Date.now() - Date.parse(d.lidoEm || '') > 24 * 3600 * 1000;
      if (!t) return;
      var p = el('p', 'dfb-nota' + (velho ? ' dfb-velho' : ''), (S.semLigacao || !K.online() ? 'Sem rede · ' : '') + t); p.id = id; sec.appendChild(p);
    }

    // ── O Hoje ──
    /** { titulo, n, t } do herói (df.js heroi). */
    function heroi() { return F.heroi(dados()); }
    function seccoes() {
      var d = dados(), w = document.createDocumentFragment(), agora = new Date();
      var fora = F.foraDoPrevisto(d, agora), ag = F.agoraNaFabrica(d, agora);
      var s1 = cartao('dfb-fora', 'Fora do previsto', fora.length);
      if (S.erro) s1.appendChild(faixa('ama', 'alerta', S.erro));
      if (!fora.length) calmo(s1, 'dfb-fora-nada', certo() ? 'Nada fora do previsto.' : 'Nada fora do previsto, com o que este telemóvel sabe.');
      fora.forEach(function (x) { s1.appendChild(linha('dfb-f-' + x.id, x, 'alerta')); });
      notaHora(s1, 'dfb-hora');
      w.appendChild(s1);
      var s2 = cartao('dfb-agora', 'Agora na fábrica', 0);
      if (!ag.length) { var p0 = el('p', 'dfb-nota dfb-vazio', 'Nenhuma OP em produção agora.'); p0.id = 'dfb-agora-nada'; s2.appendChild(p0); }
      ag.forEach(function (x) { s2.appendChild(linha('dfb-a-' + x.id, x, 'relogio', x.pct != null ? barra(x.pct, x.cor) : null)); });
      w.appendChild(s2);
      if (d && d.truncado) { var tn = el('p', 'dfb-nota', 'Há mais OPs no computador: aqui só as primeiras.'); tn.id = 'dfb-trunc'; w.appendChild(tn); }
      return w;
    }

    // ── O separador «Fábrica» ──
    var VISTAS = ['v-fabrica'];
    function desenhar(v) {
      if (v !== 'v-fabrica') return;
      var sv = $('v-fabrica'); if (!sv) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null;
      limpar(sv);
      var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', 'Fábrica'); h1.id = 'dfb-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab);
      var d = dados(), agora = new Date();
      if (!d) {
        sv.appendChild(el('p', 'mv-nada', S.erro || (K.online() ? 'A ler as OPs abertas…' : 'Ainda não tenho neste telemóvel as OPs: aparecem quando houver rede.')));
        return;
      }
      var lead = el('p', 'mv-lead dfb-lead', d.ops.length + (d.ops.length === 1 ? ' OP aberta' : ' OPs abertas') + ' · toca numa para ver datas, avanço e equipa'); lead.id = 'dfb-lead'; sv.appendChild(lead);
      var sec = cartao('dfb-ops', 'OPs abertas', 0);
      if (S.erro) sec.appendChild(faixa('ama', 'alerta', S.erro));
      if (!d.ops.length) calmo(sec, 'dfb-ops-nada', 'Nenhuma OP aberta.');
      d.ops.forEach(function (o) { sec.appendChild(linha('dfb-o-' + o.id, F.linhaFabrica(o, agora), 'lista')); });
      notaHora(sec, 'dfb-ops-hora');
      sv.appendChild(sec);
      if (d.truncado) sv.appendChild(el('p', 'dfb-nota', 'Há mais OPs no computador: aqui só as primeiras.'));
      if (k) { var x = sv.querySelector('[data-k="' + k + '"]'); if (x) K.A.focar(x); }
    }

    // ── A ficha da OP (uma folha, só para ler) ──
    function secH(cc, t) { cc.appendChild(el('h3', 'dfb-sec-h', t)); }
    function campos(cc, pares, id) {
      var w = el('div', 'mvb-campos'); if (id) w.id = id;
      pares.forEach(function (p) { var c = el('div', 'mvb-campo' + (p[3] ? ' dfb-bloco' : '')); c.appendChild(el('span', null, p[0])); var b = el('b', p[2] || null, p[1]); c.appendChild(b); if (p[4]) c.appendChild(p[4]); w.appendChild(c); });
      cc.appendChild(w); return w;
    }
    function corpoOp(cc, o) {
      var x = F.ficha(o, new Date());
      campos(cc, [['Estado', x.estado.texto, 'dfb-est ' + x.estado.cor]].concat(x.bloqueio ? [['Bloqueio', x.bloqueio]] : []), 'dfb-op-estado');
      secH(cc, 'Datas');
      campos(cc, x.datas, 'dfb-op-datas');
      secH(cc, 'Quão atual está');
      if (x.atual.aviso) { var fx = faixa('ama dfb-atual', 'relogio', x.atual.texto); fx.id = 'dfb-op-atual'; cc.appendChild(fx); }
      else campos(cc, [['Registos', x.atual.texto, null, true]], 'dfb-op-atual');
      secH(cc, 'Avanço');
      campos(cc, [['Feito', x.avanco, null, true, x.pct != null ? barra(x.pct, x.estado.cor) : null]].concat(x.setores.map(function (s) { return [s.nome, s.texto, null, true, s.pct != null ? barra(s.pct, '') : null]; })), 'dfb-op-avanco');
      secH(cc, 'Equipa e falta fazer');
      campos(cc, [['Equipa', x.equipa], ['Falta', x.falta]], 'dfb-op-equipa');
      var pode = podeMudar();
      if (pode && o.estado === 'BLOCKED' && !F.podeRetomar(o)) { var nr = el('p', 'dfb-nota', 'Esta OP foi bloqueada já concluída: retoma-se no computador.'); nr.id = 'dfb-op-retomar-pc'; cc.appendChild(nr); }
      var nt = el('p', 'dfb-nota', pode ? (F.podeRegistar(dados()) ? (F.podeFim(dados(), o) ? 'Mudar as outras datas faz-se no computador.' : 'Mudar as datas faz-se no computador.') + ' A produção do dia regista-se em «Registar por equipa».'   // fatia 3: a quantidade feita do dia
      : F.podeFim(dados(), o) ? 'Mudar as outras datas ou a produção faz-se no computador.' : 'Mudar as datas ou a produção faz-se no computador.') : 'Só para ler. Mudar as datas, a equipa ou a produção faz-se no computador.'); nt.id = 'dfb-op-ler'; cc.appendChild(nt);
    }
    /** A frase do comando desta OP que ainda não foi aceite (o último), antes de tudo na ficha. */
    function faixaComando(cc, o) {
      var l = F.pendentesOp(K.fila(), K.contaId(), o.id); if (!l.length) return null;
      var q = l[l.length - 1], e = F.estadoComando(q, { retido: !!retidos[q.id], semRede: !K.online(), semSessao: !K.A.sessaoValida() });
      var f = faixa(e.cls, e.cls === 'neg' ? 'alerta' : 'relogio', e.texto); f.id = 'dfb-op-cmd'; f.setAttribute('data-cmd', q.estado === 'parado' ? 'parado' : 'a-enviar');
      cc.insertBefore(f, cc.firstChild);
      return q;
    }
    /** O pé da ficha: «Paragem» (ou «Retomar») e «Mudar equipa», só com `comandos` e sem um comando desta OP a seguir. */
    function peOp(p, o) {
      limpar(p);
      var l = podeMudar() ? F.pendentesOp(K.fila(), K.contaId(), o.id).filter(function (q) { return q.estado !== 'parado'; }) : null;
      if (!l || l.length) { p.hidden = true; return; }
      var w = el('div', 'mvb-pilha');
      if (F.podeRetomar(o)) { var r = bt('mvb-btn pri', 'Retomar'); r.id = 'b-dfb-retomar'; r.addEventListener('click', function () { abrirMotivo(o.id, 'retomar'); }); w.appendChild(r); }
      else if (F.podeBloquear(o)) { var b = bt('mvb-btn', 'Paragem'); b.id = 'b-dfb-paragem'; b.addEventListener('click', function () { abrirMotivo(o.id, 'bloquear'); }); w.appendChild(b); }
      if (F.podeFim(dados(), o)) { var f = bt('mvb-btn', 'Ajustar fim'); f.id = 'b-dfb-fim'; f.addEventListener('click', function () { abrirFim(o.id); }); w.appendChild(f); }
      if (F.podePlano(dados(), o)) { var pl = bt('mvb-btn', 'Ajustar plano'); pl.id = 'b-dfb-plano'; pl.addEventListener('click', function () { abrirPlano(o.id); }); w.appendChild(pl); }
      var e = bt('mvb-btn', 'Mudar equipa'); e.id = 'b-dfb-equipa'; e.addEventListener('click', function () { abrirEquipa(o.id); }); w.appendChild(e);
      p.appendChild(w); p.hidden = false;
    }
    function abrirOp(id) {
      var o = F.achar(dados(), id);
      if (!o) { K.toast('Esta OP já não está aberta.'); return; }
      S.aberta = id;
      var x = F.ficha(o, new Date());
      var d = K.folha({ b: true, alta: true, titulo: x.titulo, sub: x.sub, corpo: function (cc) { corpoOp(cc, o); faixaComando(cc, o); }, pe: podeMudar() ? function (p) { peOp(p, o); } : null });
      if (d) d.setAttribute('data-dono', 'df:' + id);
    }

    // ── Paragem, Retomar e Mudar equipa (entrega 2, fatia 1) ──
    /** Os comandos decidem-se sobre a OP que a pessoa viu (a da folha); a assinatura dela vai no comando. */
    function abrirMotivo(id, acao) {
      var o = F.achar(dados(), id);
      if (!o) { K.toast('Esta OP já não está aberta.'); return; }
      if (acao === 'bloquear' ? !F.podeBloquear(o) : !F.podeRetomar(o)) { abrirOp(id); return; }
      var st = { texto: '' }, obrig = acao === 'bloquear' || F.retomarPedeMotivo(o), x = F.ficha(o, new Date());
      var para = acao === 'bloquear' ? 'Bloqueado' : (F.ESTADO[o.retomaPara] || o.retomaPara);
      var dd = K.folha({ b: true, titulo: acao === 'bloquear' ? 'Paragem' : 'Retomar', sub: x.titulo,
        corpo: function (cc) {
          if (acao === 'bloquear') campos(cc, [['Estado agora', F.ESTADO[o.estado] || o.estado], ['Passa a', para]], 'dfb-motivo-de');
          else campos(cc, [['Bloqueada', x.bloqueio || 'sem motivo escrito', null, true], ['Volta a', para]], 'dfb-motivo-de');
          var lb = el('label', 'mv-lh', acao === 'bloquear' ? 'Porque para · fica no registo da OP' : (obrig ? 'Porque retomas · fica no registo da OP' : 'Nota, se quiseres · fica no registo da OP'));
          lb.htmlFor = 'c-dfb-motivo';
          var ta = el('textarea', 'mv-campo curto'); ta.id = 'c-dfb-motivo'; ta.setAttribute('data-k', 'motivo'); ta.maxLength = F.LIMITES.motivo; if (obrig) ta.required = true;
          ta.addEventListener('input', function () { st.texto = ta.value; var e = $('dfb-motivo-erro'); if (e && !e.hidden) { var m = F.motivoInvalido(st.texto, obrig, acao); e.textContent = m; e.hidden = !m; } });
          cc.appendChild(lb); cc.appendChild(ta);
          var e = el('p', 'mv-erro', ''); e.id = 'dfb-motivo-erro'; e.setAttribute('role', 'alert'); e.hidden = true; cc.appendChild(e);
          var nota = acao === 'bloquear' ? 'A OP fica Bloqueada: sai do «no prazo» e aparece em «Fora do previsto». Para voltar, «Retomar» na ficha da OP.'
            : (obrig ? 'A OP volta a Em Produção, como estava antes da paragem. Este telemóvel não vê se o material já chegou: escreve o que mudou.' : 'A OP volta a Planeado, como estava antes da paragem.');
          var n = el('p', 'dfb-nota', nota); n.id = 'dfb-motivo-nota'; cc.appendChild(n);
        },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var b = bt('mvb-btn pri', acao === 'bloquear' ? 'Bloquear OP' : 'Retomar'); b.id = 'b-dfb-motivo-ok';
          b.addEventListener('click', function () {
            var m = F.motivoInvalido(st.texto, obrig, acao);
            if (m) { var e = $('dfb-motivo-erro'); if (e) { e.textContent = m; e.hidden = false; } var ta = $('c-dfb-motivo'); if (ta) ta.focus(); return; }
            K.fecharFolha();   // o aviso com o Desfazer está na app, por baixo da folha (inerte com ela aberta): a folha fecha primeiro
            var s = K.sessao() || {};
            var it = F.itemComando({ acao: acao, op: o, motivo: st.texto, contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR });
            comando(it, (acao === 'bloquear' ? 'A bloquear a ' : 'A retomar a ') + o.rotulo);
          });
          var v = bt('mvb-btn', 'Voltar'); v.id = 'b-dfb-motivo-voltar'; v.addEventListener('click', function () { abrirOp(id); });
          w.appendChild(b); w.appendChild(v); p.appendChild(w);
        },
        foco: function () { return $('c-dfb-motivo'); } });
      if (dd) dd.setAttribute('data-dono', 'dfx:' + acao + ':' + id);
    }
    /** «Ajustar fim»: o fim PROVISÓRIO da OP (`dataRealFim`). Um selector de data e o motivo, obrigatório; grava logo e fica no registo
        da OP. A expedição prevista (o «Fim planeado») não muda: está no computador. */
    function abrirFim(id) {
      var o = F.achar(dados(), id), d = dados();
      if (!o) { K.toast('Esta OP já não está aberta.'); return; }
      if (!F.podeFim(d, o)) { abrirOp(id); return; }
      var x = F.ficha(o, new Date()), hoje = d.hoje || '';
      var st = { dia: o.dataRealFim || o.dataPrevFim || '', texto: '' };
      var dd = K.folha({ b: true, titulo: 'Ajustar fim', sub: x.titulo,
        corpo: function (cc) {
          campos(cc, [['Fim provisório agora', o.dataRealFim ? F.diaTxt(o.dataRealFim, hoje) : 'Ainda sem fim provisório'], ['Fim planeado', o.dataPrevFim ? F.diaTxt(o.dataPrevFim, hoje) : '—']], 'dfb-fim-de');
          var lb = el('label', 'mv-lh', 'Novo fim provisório'); lb.htmlFor = 'c-dfb-fim'; cc.appendChild(lb);
          var inp = el('input', 'mv-in'); inp.type = 'date'; inp.id = 'c-dfb-fim'; inp.setAttribute('data-k', 'fim'); inp.value = st.dia; inp.required = true;
          if (F.fimMinimo(o)) inp.min = F.fimMinimo(o);
          var er = el('p', 'mv-erro', ''); er.id = 'dfb-fim-erro'; er.setAttribute('role', 'alert'); er.hidden = true;
          var mudou = function () { st.dia = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : ''; if (!er.hidden) { var m = F.fimInvalido(o, st.dia, hoje); er.textContent = m; er.hidden = !m; } };
          inp.addEventListener('change', mudou); inp.addEventListener('input', mudou);
          cc.appendChild(inp); cc.appendChild(er);
          var lm = el('label', 'mv-lh', 'Porque mudas · fica no registo da OP'); lm.htmlFor = 'c-dfb-motivo'; cc.appendChild(lm);
          var ta = el('textarea', 'mv-campo curto'); ta.id = 'c-dfb-motivo'; ta.setAttribute('data-k', 'motivo'); ta.maxLength = F.LIMITES.motivo; ta.required = true;
          var em = el('p', 'mv-erro', ''); em.id = 'dfb-motivo-erro'; em.setAttribute('role', 'alert'); em.hidden = true;
          ta.addEventListener('input', function () { st.texto = ta.value; if (!em.hidden) { var m = F.motivoInvalido(st.texto, true, 'fim'); em.textContent = m; em.hidden = !m; } });
          cc.appendChild(ta); cc.appendChild(em);
          var n = el('p', 'dfb-nota', 'Muda o fim provisório da OP e grava logo. A data de entrega prevista continua a ser a do computador.'); n.id = 'dfb-fim-nota'; cc.appendChild(n);
        },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var b = bt('mvb-btn pri', 'Guardar data'); b.id = 'b-dfb-fim-ok';
          b.addEventListener('click', function () {
            var m = F.fimInvalido(o, st.dia, hoje), mm = F.motivoInvalido(st.texto, true, 'fim');
            if (m || mm) {
              var e1 = $('dfb-fim-erro'), e2 = $('dfb-motivo-erro');
              if (e1) { e1.textContent = m; e1.hidden = !m; }
              if (e2) { e2.textContent = mm; e2.hidden = !mm; }
              var alvo = $(m ? 'c-dfb-fim' : 'c-dfb-motivo'); if (alvo) alvo.focus();
              return;
            }
            K.fecharFolha();   // como a Paragem: o aviso com o Desfazer está por baixo da folha
            var s = K.sessao() || {};
            var it = F.itemComando({ acao: 'fim', op: o, dataFim: st.dia, motivo: st.texto, contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR });
            comando(it, 'A mudar o fim da ' + o.rotulo + ' para ' + F.diaTxt(st.dia, hoje));
          });
          var v = bt('mvb-btn', 'Voltar'); v.id = 'b-dfb-fim-voltar'; v.addEventListener('click', function () { abrirOp(id); });
          w.appendChild(b); w.appendChild(v); p.appendChild(w);
        },
        foco: function () { return $('c-dfb-fim'); } });
      if (dd) dd.setAttribute('data-dono', 'dfx:fim:' + id);
    }
    /** «Ajustar plano»: UM bloco do plano da OP (posto × dia, com horas) para outro dia e/ou posto do MESMO setor. Lê o plano ao abrir
        (o que a pessoa vê é o de agora e leva as assinaturas); o motivo é obrigatório; grava logo, com o Desfazer da fila `dfo`. */
    function abrirPlano(id) {
      var o = F.achar(dados(), id), d = dados();
      if (!o) { K.toast('Esta OP já não está aberta.'); return; }
      if (!F.podePlano(d, o)) { abrirOp(id); return; }
      var s0 = S, tick = ++S.planoTick, x = F.ficha(o, new Date()), dono = 'dfx:plano:' + id;
      var voltar = function (p) { var v = bt('mvb-btn', 'Voltar'); v.id = 'b-dfb-plano-voltar'; v.addEventListener('click', function () { abrirOp(id); }); return v; };
      var dd = K.folha({ b: true, alta: true, titulo: 'Ajustar plano', sub: x.titulo,
        corpo: function (cc) { var n = el('p', 'dfb-nota', 'A ler o plano da OP…'); n.id = 'dfb-plano-ler'; n.setAttribute('role', 'status'); cc.appendChild(n); },
        pe: function (p) { var w = el('div', 'mvb-pilha'); w.appendChild(voltar()); p.appendChild(w); } });
      if (dd) dd.setAttribute('data-dono', dono);
      var aindaAqui = function () { var f = $('folha-casca'); return S === s0 && tick === S.planoTick && !!f && f.open && f.getAttribute('data-dono') === dono; };
      (async function () {
        var r = await F.lerPlano(K.deps(), id);
        if (!aindaAqui()) return;   // outra OP, ou a folha fechou, ou saiu-se: esta leitura não desenha nada
        var p = r && r.ok ? F.fundirPlano(r.data) : null;
        var c = $('fx-c'), pe = $('fx-p');
        if (!p || !p.comandoPlano) {
          limpar(c); var txt = !r || !r.ok ? F.falha(r).texto : (p ? 'Ajustar o plano pelo telemóvel ainda não está disponível para a tua conta. Faz no computador.' : 'Não consegui ler o plano. Tenta outra vez.');
          var fx = faixa('ama', 'relogio', txt); fx.id = 'dfb-plano-erro-ler'; c.appendChild(fx); return;
        }
        desenharPlano(c, pe, o, p, voltar);
      }());
    }
    function desenharPlano(c, pe, o, p, voltar) {
      limpar(c); limpar(pe);
      var hoje = p.hoje || '', moveis = p.blocos.filter(function (b) { return b.podeMover; });
      if (!p.blocos.length) { var n0 = el('p', 'mv-nada', 'Esta OP não tem plano de fabrico a partir de hoje. Planear faz-se no computador.'); n0.id = 'dfb-plano-nada'; c.appendChild(n0); var w0 = el('div', 'mvb-pilha'); w0.appendChild(voltar()); pe.appendChild(w0); pe.hidden = false; return; }
      var st = { bloco: '', alvo: '', dia: '', texto: '' };
      secH(c, 'Que bloco mudas?');
      var gb = el('div', 'mv-grupo'); gb.id = 'dfb-plano-blocos'; gb.setAttribute('role', 'radiogroup'); gb.setAttribute('aria-label', 'Bloco do plano');
      p.blocos.forEach(function (b) {
        var bt1 = bt('mv-op'); bt1.setAttribute('role', 'radio'); bt1.setAttribute('aria-checked', 'false'); bt1.setAttribute('data-bloco', b.id); bt1.disabled = !b.podeMover;
        var t = el('span', 'mv-op-t'); t.appendChild(el('span', 'mv-op-l', F.blocoTxt(b, hoje)));
        if (!b.podeMover) t.appendChild(el('span', 'mv-op-d', b.alvoNome ? 'Sem outro posto do mesmo setor: muda-se no computador' : 'O posto já não existe: muda-se no computador'));
        else if (b.setor) t.appendChild(el('span', 'mv-op-d', 'Setor ' + b.setor));
        bt1.appendChild(t); var r1 = el('span', 'mv-radio'); r1.appendChild(ic('ok')); bt1.appendChild(r1);
        bt1.addEventListener('click', function () { escolherBloco(b); });
        gb.appendChild(bt1);
      });
      c.appendChild(gb);
      if (p.truncado) c.appendChild(el('p', 'dfb-nota', 'Só se mostram os primeiros blocos; os mais à frente mudam-se no computador.'));
      var e1 = el('p', 'mv-erro', ''); e1.id = 'dfb-plano-erro'; e1.setAttribute('role', 'alert'); e1.hidden = true; c.appendChild(e1);
      secH(c, 'Para que dia?');
      var lb = el('label', 'mv-lh', 'Dia (de segunda a sexta)'); lb.htmlFor = 'c-dfb-plano-dia'; c.appendChild(lb);
      var inp = el('input', 'mv-in'); inp.type = 'date'; inp.id = 'c-dfb-plano-dia'; inp.setAttribute('data-k', 'plano-dia'); if (hoje) inp.min = hoje; inp.required = true;
      inp.addEventListener('change', function () { st.dia = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : ''; limparErro(); });
      inp.addEventListener('input', function () { st.dia = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : ''; limparErro(); });
      c.appendChild(inp);
      secH(c, 'Para que posto?');
      var gp = el('div', 'mv-grupo'); gp.id = 'dfb-plano-postos'; gp.setAttribute('role', 'radiogroup'); gp.setAttribute('aria-label', 'Posto do bloco'); c.appendChild(gp);
      var um = el('p', 'dfb-nota', 'Escolhe primeiro o bloco: os postos são os do mesmo setor.'); um.id = 'dfb-plano-postos-nota'; c.appendChild(um);
      var lm = el('label', 'mv-lh', 'Porque mudas · fica no registo da OP'); lm.htmlFor = 'c-dfb-motivo'; c.appendChild(lm);
      var ta = el('textarea', 'mv-campo curto'); ta.id = 'c-dfb-motivo'; ta.setAttribute('data-k', 'motivo'); ta.maxLength = F.LIMITES.motivo; ta.required = true;
      var em = el('p', 'mv-erro', ''); em.id = 'dfb-motivo-erro'; em.setAttribute('role', 'alert'); em.hidden = true;
      ta.addEventListener('input', function () { st.texto = ta.value; if (!em.hidden) { var m = F.motivoInvalido(st.texto, true, 'plano'); em.textContent = m; em.hidden = !m; } });
      c.appendChild(ta); c.appendChild(em);
      var nt = el('p', 'dfb-nota', 'Muda UM bloco do plano e grava logo. Se a OP já tem horas nesse dia e posto, juntam-se. Só dentro do mesmo setor. Não servem fins de semana, feriados nem fechos da empresa.'); nt.id = 'dfb-plano-nota'; c.appendChild(nt);
      function limparErro() { e1.hidden = true; }
      function pintar(g, marca) { Array.prototype.forEach.call(g.querySelectorAll('[role="radio"]'), function (y) { y.setAttribute('aria-checked', String(marca(y))); }); }
      function escolherBloco(b) {
        st.bloco = b.id; st.dia = b.dia; inp.value = b.dia; st.alvo = b.alvoId; limparErro();
        pintar(gb, function (y) { return y.getAttribute('data-bloco') === b.id; });
        limpar(gp); var al = F.destinosDe(p, b); um.hidden = true;
        al.forEach(function (a) {
          var b2 = bt('mv-op'); b2.setAttribute('role', 'radio'); b2.setAttribute('aria-checked', String(a.id === st.alvo)); b2.setAttribute('data-posto', a.id);
          var t = el('span', 'mv-op-t'); t.appendChild(el('span', 'mv-op-l', a.nome)); if (a.id === b.alvoId) t.appendChild(el('span', 'mv-op-d', 'Posto atual')); b2.appendChild(t);
          var r2 = el('span', 'mv-radio'); r2.appendChild(ic('ok')); b2.appendChild(r2);
          b2.addEventListener('click', function () { st.alvo = a.id; limparErro(); pintar(gp, function (y) { return y.getAttribute('data-posto') === a.id; }); });
          gp.appendChild(b2);
        });
      }
      if (!moveis.length) { var nm = el('p', 'dfb-nota', 'Nenhum destes blocos tem outro posto do mesmo setor: muda-se no computador.'); nm.id = 'dfb-plano-sem'; c.insertBefore(nm, e1); }
      var w = el('div', 'mvb-pilha');
      if (moveis.length) {
        var ok = bt('mvb-btn pri', 'Guardar plano'); ok.id = 'b-dfb-plano-ok';
        ok.addEventListener('click', function () {
          var b = F.achaBloco(p, st.bloco), al = b ? F.destinosDe(p, b).filter(function (a) { return a.id === st.alvo; })[0] : null;
          var m = F.planoInvalido(p, b, al, st.dia, hoje), mm = F.motivoInvalido(st.texto, true, 'plano');
          if (m || mm) {
            e1.textContent = m; e1.hidden = !m; em.textContent = mm; em.hidden = !mm;
            var alvo = !m ? ta : (!b ? gb.querySelector('[role="radio"]:not(:disabled)') : (!al ? gp.querySelector('[role="radio"]') : inp)); if (alvo && alvo.focus) alvo.focus();
            return;
          }
          K.fecharFolha();   // como a Paragem: o aviso com o Desfazer está por baixo da folha
          var s = K.sessao() || {};
          var it = F.itemComando({ acao: 'plano', op: o, plano: p, bloco: b, alvo: al, dia: st.dia, motivo: st.texto, contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR });
          comando(it, 'A mudar o plano da ' + o.rotulo + ': ' + (F.diaMes(st.dia) || st.dia) + ' · ' + al.nome);
        });
        w.appendChild(ok);
      }
      w.appendChild(voltar()); pe.appendChild(w); pe.hidden = false;
    }
    /** «Mudar equipa»: as equipas ativas do Fabrico (as do servidor), a atual marcada. Emprestar pessoas fica no computador. */
    function abrirEquipa(id) {
      var o = F.achar(dados(), id), d = dados();
      if (!o) { K.toast('Esta OP já não está aberta.'); return; }
      var eqs = d ? d.equipas || [] : [], atual = eqs.filter(function (e) { return e.nome === o.equipa; })[0] || null;
      var st = { id: atual ? atual.id : '' }, x = F.ficha(o, new Date());
      var dd = K.folha({ b: true, titulo: 'Mudar equipa', sub: x.titulo,
        corpo: function (cc) {
          if (!atual) campos(cc, [['Equipa agora', o.equipa || 'Sem equipa na OP']], 'dfb-eq-agora');
          if (!eqs.length) { var nd = el('p', 'mv-nada', 'Não há equipas do Fabrico ativas.'); nd.id = 'dfb-eq-nada'; cc.appendChild(nd); return; }
          var g = el('div', 'mv-grupo'); g.id = 'dfb-eq-lista'; g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Equipa da OP');
          eqs.forEach(function (e) {
            var b = bt('mv-op'); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(st.id === e.id)); b.setAttribute('data-k', 'eq-' + e.id); b.setAttribute('data-eq', e.id);
            var t = el('span', 'mv-op-t'); t.appendChild(el('span', 'mv-op-l', e.nome)); if (atual && atual.id === e.id) t.appendChild(el('span', 'mv-op-d', 'Equipa atual')); b.appendChild(t);
            var r = el('span', 'mv-radio'); r.appendChild(ic('ok')); b.appendChild(r);
            b.addEventListener('click', function () { st.id = e.id; var er = $('dfb-eq-erro'); if (er) er.hidden = true; Array.prototype.forEach.call(g.querySelectorAll('[role="radio"]'), function (y) { y.setAttribute('aria-checked', String(y.getAttribute('data-eq') === e.id)); }); });
            g.appendChild(b);
          });
          cc.appendChild(g);
          var er = el('p', 'mv-erro', ''); er.id = 'dfb-eq-erro'; er.setAttribute('role', 'alert'); er.hidden = true; cc.appendChild(er);
          var n = el('p', 'dfb-nota', 'Muda a equipa da OP e fica no registo dela. Emprestar pessoas de outra equipa, só para hoje, faz-se no computador.'); n.id = 'dfb-eq-nota'; cc.appendChild(n);
        },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          if (eqs.length) {
            var b = bt('mvb-btn pri', 'Guardar'); b.id = 'b-dfb-equipa-ok';
            b.addEventListener('click', function () {
              var e = eqs.filter(function (y) { return y.id === st.id; })[0];
              if (!e || e.nome === o.equipa) { var er = $('dfb-eq-erro'); if (er) { er.textContent = 'Escolhe outra equipa.'; er.hidden = false; } return; }
              K.fecharFolha();
              var s = K.sessao() || {};
              var it = F.itemComando({ acao: 'equipa', op: o, equipa: e, contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR });
              comando(it, 'A mudar a equipa da ' + o.rotulo + ' para ' + e.nome);
            });
            w.appendChild(b);
          }
          var v = bt('mvb-btn', 'Voltar'); v.id = 'b-dfb-equipa-voltar'; v.addEventListener('click', function () { abrirOp(id); });
          w.appendChild(v); p.appendChild(w);
        } });
      if (dd) dd.setAttribute('data-dono', 'dfx:equipa:' + id);
    }
    /** «Paragem» do herói e do «+»: a escolha da OP. Em Produção e Planeadas param; as bloqueadas retomam-se. */
    function abrirParagemEscolha() {
      var d = dados();
      if (!d) { K.toast(S.lendo ? 'Ainda a ler as OPs…' : 'Ainda não sei as OPs: aparecem quando houver rede.'); return; }
      if (!podeMudar()) { K.toast('Parar uma OP pelo telemóvel ainda não está instalado no servidor: por agora, no computador.'); return; }
      var grupos = [['Em Produção', 'IN_EXECUTION', 'bloquear'], ['Planeadas', 'PLANNED', 'bloquear'], ['Bloqueadas · retomar', 'BLOCKED', 'retomar']];
      var dd = K.folha({ b: true, titulo: 'Paragem', sub: 'Escolhe a OP',
        corpo: function (cc) {
          var n = 0;
          grupos.forEach(function (g) {
            var ops = d.ops.filter(function (o) { return o.estado === g[1] && (g[2] === 'bloquear' ? F.podeBloquear(o) : F.podeRetomar(o)); });
            if (!ops.length) return;
            secH(cc, g[0]);
            var w = el('div', 'mv-grupo'); w.id = 'dfb-esc-' + g[1];
            ops.forEach(function (o) {
              var pend = F.pendentesOp(K.fila(), K.contaId(), o.id).filter(function (q) { return q.estado !== 'parado'; }).length > 0;
              var b = bt('mv-op'); b.setAttribute('data-k', 'esc-' + o.id); b.setAttribute('data-op', o.id);
              var i = el('span', 'mv-obra-ic'); i.appendChild(ic(g[2] === 'bloquear' ? 'pausa' : 'atual')); b.appendChild(i);
              var t = el('span', 'mv-op-t'); t.appendChild(el('span', 'mv-op-l', F.titulo(o)));
              t.appendChild(el('span', 'mv-op-d', pend ? 'Já tem um pedido a seguir' : F.estadoTxt(o))); b.appendChild(t);
              if (pend) b.disabled = true;
              b.addEventListener('click', function () { abrirMotivo(o.id, g[2]); });
              w.appendChild(b); n++;
            });
            cc.appendChild(w);
          });
          if (!n) { var nd = el('p', 'mv-nada', 'Nenhuma OP aberta para parar.'); nd.id = 'dfb-esc-nada'; cc.appendChild(nd); }
        } });
      if (dd) dd.setAttribute('data-dono', 'dfx:escolha');
    }

    // ── Os comandos: um item na fila da conta; com Desfazer, só segue depois de o aviso acabar ──
    function tirarDaFila(it) { K.tirarDaFila(it); K.apagarItem(it.id); }
    function comando(it, texto) {
      retidos[it.id] = true;
      K.porNaFila(it); K.guardarItem(it); redesenhar();
      K.toast(texto + (K.online() ? '' : ' · segue quando houver rede'), { ms: ADIAR, itemId: it.id,
        desfazer: function () { delete retidos[it.id]; tirarDaFila(it); redesenhar(); K.toast('Desfeito · não foi enviado'); },
        aoFim: function () { if (soltar(it)) K.drenar(false); redesenharFolha(); } });
    }
    /** O aviso acabou: o comando segue; os recusados da mesma OP saem (a pessoa decidiu outra vez, sobre o que viu). */
    function soltar(it) {
      var tinha = retidos[it.id];
      delete retidos[it.id]; it.adiadoAte = '';
      if (K.fila().indexOf(it) < 0) return false;
      if (tinha) K.fila().filter(function (q) { return q !== it && q.tipo === 'dfo' && q.contaId === it.contaId && q.estado === 'parado' && q.registoId === it.registoId; }).forEach(tirarDaFila);
      K.guardarItem(it);
      return true;
    }
    function retido(q) { return !!retidos[q.id]; }
    function processar(q) { return F.processar(q, K.deps()); }
    async function aoResultado(q, res) {
      if (K.contaId() !== q.contaId) return;
      if (res.estado === 'entregue') { K.toast('Feito · ' + F.feitoTxt(q), { ms: 3500 }); S.lidoMs = 0; ler(true); }
      else if (res.estado === 'parar') { K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 }); S.lidoMs = 0; ler(true); }
      redesenhar();
    }
    function linhaFila(q, emCurso) {
      var parado = q.estado === 'parado', adiado = q.adiadoAte && q.adiadoAte > new Date().toISOString();
      var saiu = !parado && (emCurso || !!q.tentou);
      var est = parado ? (q.code === 'OP_POR_INSTALAR' ? 'Por instalar · ' : 'Recusado · ') + (q.erro || 'não entrou') : (emCurso ? 'A enviar…' : (adiado ? 'Segue daqui a nada' : (!K.A.sessaoValida() ? 'À espera de entrares' : (!K.online() ? 'À espera de rede' : (q.erro || 'Na fila')))));
      if (saiu && !emCurso) est += ' · pode já ter seguido';
      var acoes = [];
      if (parado) acoes.push(['chev', 'Ver a OP', function () { K.irHoje(); if (F.achar(dados(), q.campos.opId)) abrirOp(q.campos.opId); else K.toast('Esta OP já não está aberta.'); }]);
      else acoes.push(['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } K.largarToastDe(q.id); soltar(q); K.drenar(true); }]);
      return { ic: 'lista', titulo: F.tituloItem(q), resumo: F.resumoItem(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado || !saiu };
    }
    function folhaAberta() { var d = $('folha-casca'); return d && d.open && String(d.getAttribute('data-dono') || '').indexOf('df:') === 0 ? d : null; }
    /** A folha aberta acompanha a leitura e a fila; se a OP saiu das abertas (concluída, cancelada), fecha e diz porquê. */
    function redesenharFolha() {
      if (!folhaAberta() || !S.aberta) return;
      var o = F.achar(dados(), S.aberta);
      if (!o) { K.fecharFolha(); if (ativo()) K.toast('Esta OP já não está aberta.'); return; }   // sem o monitor (papel retirado) fecha calada
      var c = $('fx-c'), top = c.scrollTop; limpar(c); corpoOp(c, o); faixaComando(c, o); c.scrollTop = top;
      var p = $('fx-p'); if (p) { if (podeMudar()) peOp(p, o); else { limpar(p); p.hidden = true; } }
    }

    function aoSair() { clearTimeout(S.timer); S = novo(); }
    return {
      VISTAS: VISTAS, ativo: ativo, recusado: recusado, diretor: diretor, ler: ler, heroi: heroi, seccoes: seccoes, desenhar: desenhar, abrirOp: abrirOp,
      podeMudar: podeMudar, disponivel: disponivel, podeRegistar: podeRegistar, equipasRegisto: equipasRegisto, abrirParagemEscolha: abrirParagemEscolha,
      processar: processar, aoResultado: aoResultado, linhaFila: linhaFila, retido: retido, tituloItem: F.tituloItem,
      redesenhar: function () { if (K.vista() === 'v-fabrica' && K.A.vista() === 'v-fabrica') desenhar('v-fabrica'); redesenharFolha(); },   // a casca redesenha o Hoje; aqui a Fábrica e a folha
      aoMudarRede: function () { S.semLigacao = false; if (K.online() && ativo()) ler(true); else redesenhar(); },
      aoSair: aoSair, apagarCopia: apagarCopia, _estado: function () { return S; },
    };
  }
  self.DoeMovelDfEcra = { criar: criar };
}());
