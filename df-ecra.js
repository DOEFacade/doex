/* DOE · Telemóvel — o ecrã do Diretor de Fabrico e do Responsável de Produção, entrega 1 (17 dez 2026, protótipo aprovado pelo
   Pedro: movel-perfis/prototipo.html, perfil «6 · Diretor de Fabrico»; «não quero coisas diferentes»: o aspeto, as peças e o
   estilo são os da app, como o Diretor de Produção). O Hoje (o herói com «No ritmo» / «Com N alertas» e as OPs no prazo; os
   cartões «Fora do previsto» e «Agora na fábrica»), o separador «Fábrica» (todas as OPs abertas) e a ficha da OP numa folha,
   TUDO só de leitura. A lógica é a de df.js (pura); a casca dá o kit (`K`), desenha o herói e decide o modo do Hoje. Regras:
   - tudo o que vem do servidor entra por textContent; peças mvb- e mv- da casca; o que é só daqui, prefixo dfb- (estilo.css);
   - quem vê decide-o o servidor (GET /movel/fabrico/diretor: 403 SEM_PAPEL_FABRICO a quem não é PROD_DIR nem PROD_RESP):
     a recusa tira o monitor sem barulho e nada muda para essa conta; a Edge de antes (403 TOKEN_DE_AMBITO, 404) deixa-o fora
     nesta abertura, sem pedir o login;
   - nenhum botão que não faz nada: registar por equipa, ajustar o plano, paragem, ajustar a data de fim, atualizar a produção
     e a equipa são a entrega 2; a folha diz que isso continua no computador;
   - a leitura é a pedido (com a do Hoje, ao voltar a rede, ao abrir a Fábrica) e a cópia fica na localStorage numa chave
     própria com a conta dentro (`doeMovel.diretorFabrico`); a casca apaga-a ao sair e quando o telemóvel é desligado. */
(function () {
  'use strict';
  var F = self.DoeMovelDf, D = self.DoeMovelDiario;
  if (!F || !D) return;
  var MS_RELER = 30 * 1000, ESPERAS = self.DOE_MOVEL_ESPERAS_LER || [5000, 30000, 120000];

  function criar(K) {
    var S = novo();
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    function novo() { return { lendo: false, erro: '', fora: false, recusa: '', semLigacao: false, lidoMs: 0, leu: false, falhas: 0, timer: null, copia: null, aberta: '' }; }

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
      var nt = el('p', 'dfb-nota', 'Só para ler. Mudar as datas, a equipa ou a produção faz-se no computador.'); nt.id = 'dfb-op-ler'; cc.appendChild(nt);
    }
    function abrirOp(id) {
      var o = F.achar(dados(), id);
      if (!o) { K.toast('Esta OP já não está aberta.'); return; }
      S.aberta = id;
      var x = F.ficha(o, new Date());
      var d = K.folha({ b: true, alta: true, titulo: x.titulo, sub: x.sub, corpo: function (cc) { corpoOp(cc, o); } });
      if (d) d.setAttribute('data-dono', 'df:' + id);
    }
    function folhaAberta() { var d = $('folha-casca'); return d && d.open && String(d.getAttribute('data-dono') || '').indexOf('df:') === 0 ? d : null; }
    /** A folha aberta acompanha a leitura; se a OP saiu das abertas (concluída, cancelada), fecha e diz porquê. */
    function redesenharFolha() {
      if (!folhaAberta() || !S.aberta) return;
      var o = F.achar(dados(), S.aberta);
      if (!o) { K.fecharFolha(); if (ativo()) K.toast('Esta OP já não está aberta.'); return; }   // sem o monitor (papel retirado) fecha calada
      var c = $('fx-c'), top = c.scrollTop; limpar(c); corpoOp(c, o); c.scrollTop = top;
    }

    function aoSair() { clearTimeout(S.timer); S = novo(); }
    return {
      VISTAS: VISTAS, ativo: ativo, recusado: recusado, diretor: diretor, ler: ler, heroi: heroi, seccoes: seccoes, desenhar: desenhar, abrirOp: abrirOp,
      redesenhar: function () { if (K.vista() === 'v-fabrica' && K.A.vista() === 'v-fabrica') desenhar('v-fabrica'); redesenharFolha(); },   // a casca redesenha o Hoje; aqui a Fábrica e a folha
      aoMudarRede: function () { S.semLigacao = false; if (K.online() && ativo()) ler(true); else redesenhar(); },
      aoSair: aoSair, apagarCopia: apagarCopia, _estado: function () { return S; },
    };
  }
  self.DoeMovelDfEcra = { criar: criar };
}());
