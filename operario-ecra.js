/* DOE · Telemóvel — o ecrã do operário de fábrica (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «Operário
   de fábrica»). O Hoje (o topo diz a próxima ação; «A minha OP», «A equipa hoje», «A tua semana»), a folha da OP, a folha do
   «+ Registar» e a folha «Escolher a OP» da ocorrência (o formulário é o de app.js). A lógica é a de operario.js (pura); a casca dá o
   kit (`K`), com as peças do herói em `K.hd` e as da folha em `K.VA.pecas`. Nenhum estilo novo. Regras:
   - tudo o que vem do servidor entra por textContent;
   - quem é operário decide-o o servidor; outra conta (403), ou a Edge de antes (404), fica com o Hoje de sempre, sem barulho;
   - a leitura é a pedido (com a do Hoje) e a cópia fica na localStorage, numa chave desta conta; sai com a sessão;
   - quem também tem obras (encarregado) fica com o Hoje das obras; só a ocorrência lhe pergunta «Onde». */
(function () {
  'use strict';
  var R = self.DoeMovelOperario;
  if (!R) return;
  var MS_RELER = 60 * 1000, ESPERAS = [5000, 30000, 120000], PESQUISA_DESDE = 6;

  function criar(K) {
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    function novo() { return { lendo: false, erro: '', falhou: false, fora: false, lidoMs: 0, falhas: 0, timer: null, copia: null }; }

    // ── A cópia da conta ──
    function lsApagar() { try { localStorage.removeItem(R.LS); } catch (e) { /* sem armazenamento */ } }
    function dados() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia.data;
      var t = null; try { t = localStorage.getItem(R.LS); } catch (e) { t = null; }
      var d = t ? R.deGuardado(t, conta) : null;
      if (t && !d) lsApagar();
      S.copia = d ? { contaId: conta, data: d } : null;
      return d;
    }
    function apagarCopia() { S.copia = null; lsApagar(); }

    // ── Quem é (o servidor decide) ──
    function ativo() { var s = K.sessao(); return !!s && (!!s.soTelemovel || !!(K.soOps && K.soOps())) && !S.fora; }   // o chefe de equipa e o Diretor de Fabrico leem as OPs mesmo com conta de computador
    /** O servidor deu-lhe a equipa e as OPs (uma cópia desta conta basta, sem rede). */
    function operario() { var d = ativo() ? dados() : null; return !!d && !d.chefe; }
    /** Ainda não se sabe se esta conta é da fábrica: a primeira leitura vai a caminho. */
    function aSaber() { return ativo() && !dados() && S.lendo; }
    /** Sem cópia e sem leitura não se sabe quem é: o que a página diz em vez de «não estás em nenhuma obra» ('' = sabe-se). */
    function semSaber() {
      if (!ativo() || dados()) return '';
      if (!K.online()) return 'Sem rede não consigo ler o teu dia. Aparece quando houver rede.';
      return S.falhou && !S.lendo ? (S.erro || 'Não consegui ler o teu dia.') + ' Para tentar já, toca na data.' : '';
    }
    function doDia() { var d = dados(); return d && d.hoje === K.hojeDia().dia ? d : null; }

    // ── Leitura ──
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !ativo() || !K.online() || !K.A.sessaoValida()) return;
      if (!forcar && Date.now() - S.lidoMs < MS_RELER && dados()) return;
      var conta = K.contaId(), s0 = S, r;
      S.lendo = true; clearTimeout(S.timer);
      try { r = await R.ler(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta: esta leitura não é dela
      var d = r.ok ? R.fundir(r.data) : null;
      if (d) {
        S.copia = { contaId: conta, data: d }; S.erro = ''; S.falhou = false; S.falhas = 0; S.lidoMs = Date.now();
        var t = R.paraGuardar(conta, d); try { if (t) localStorage.setItem(R.LS, t); else lsApagar(); } catch (e) { /* sem espaço: fica em memória */ }
      } else {
        var f = R.falha(r); S.falhou = true;
        if (f.tipo === 'embreve') S.fora = true;
        else if (f.tipo === 'recusa') { apagarCopia(); S.fora = true; }
        else if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
        else S.erro = f.texto;
        if (f.tipo === 'repetir') { var ms = Math.max(ESPERAS[Math.min(S.falhas, ESPERAS.length - 1)], (f.retryAfter || 0) * 1000); S.falhas++; S.timer = setTimeout(function () { ler(true); }, ms); }
      }
      redesenhar();
      if (K.A.fabricaMudou) K.A.fabricaMudou();   // a ocorrência aberta passa a saber das OPs
    }
    function redesenhar() { K.desenharNav(); K.redesenharHoje(); }

    // ── Peças ──
    /** Uma linha: um botão com `fn` (com a seta), ou só de leitura. */
    function linha(s, x, fn) {
      var b = fn ? bt('mvb-linha vld-linha') : el('div', 'mvb-linha'), si = el('span', 'mvb-selo' + (x.cor ? ' ' + x.cor : '')), t = el('span', 'mvb-linha-t');
      si.setAttribute('aria-hidden', 'true'); si.appendChild(ic(x.icone)); b.appendChild(si);
      t.appendChild(el('b', null, x.titulo)); if (x.sub) t.appendChild(el('small', null, x.sub)); b.appendChild(t);
      if (x.pilula) b.appendChild(el('span', 'mvb-estado pos', x.pilula));
      if (fn) { b.setAttribute('data-k', x.k); b.setAttribute('aria-haspopup', 'dialog'); b.appendChild(ic('chev')); b.addEventListener('click', fn); }
      s.appendChild(b); return b;
    }
    function nada(s, id, texto) { var p = el('p', 'mv-nada vld-msg', texto); p.id = id; s.appendChild(p); }

    // ── O Hoje ──
    function desenharHoje(v) {
      var d = doDia(), por = K.A.ocorrenciasPorEnviar(), h = K.hd.heroi(v, {}), h1 = h.querySelector('#h-hola'), num = R.numero(d);
      limpar(h1); h1.appendChild(document.createTextNode(R.topo({ d: d, rascunho: K.A.temRascunho(), porEnviar: por.pend.filter(function (r) { return !r.parado; }).length, parados: por.pend.filter(function (r) { return r.parado; }).length })));
      if (num) h.appendChild(K.hd.numero(num));
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true);
      var ls = [], n = d ? d.minhas.length : 0, r;
      if (n === 1) ls.push({ ic: 'lista', cor: 'pos', t: R.tituloOp(d.minhas[0]), s: R.subOp(d.minhas[0], d.equipa), k: 'ope-op', folha: true, fn: function () { abrirOp(d.minhas[0].id); } });
      else if (n) ls.push({ ic: 'lista', cor: 'pos', t: n + ' OP da equipa' + (d.equipaDeHoje ? ' hoje' : ''), k: 'ope-op', folha: true, fn: function () { abrirLista('op', 'As OP da equipa' + (d.equipaDeHoje ? ' hoje' : ''), corpoOp); } });
      if (d && d.equipa && d.trabalha) ls.push({ ic: 'pessoa', t: (d.equipaDeHoje ? 'A equipa hoje · ' : 'A equipa desta semana · ') + d.equipa.nome, k: 'ope-equipa', folha: true, fn: function () { abrirLista('equipa', (d.equipaDeHoje ? 'A equipa hoje · ' : 'A equipa desta semana · ') + d.equipa.nome, corpoEquipa); } });
      if (d && d.semana.length) ls.push({ ic: 'cal', t: 'A tua semana', k: 'ope-semana', folha: true, fn: function () { abrirLista('semana', 'A tua semana', corpoSemana); } });
      r = K.hj().resumo({ id: 'ope-avisos', linhas: ls, dados: !!d, certo: !!d && !S.falhou && K.online(), lendo: S.lendo, acima: !!d });
      if (d && !n) { r = r || K.hj().cartao('ope-avisos', []); var p = el('p', 'mv-nada vld-msg', !d.trabalha ? 'Hoje não há OP: não é dia de trabalho.' : d.equipa ? 'Sem OP marcada para a tua equipa' + (d.equipaDeHoje ? ' hoje' : '') + ': o chefe diz por onde começar.' : 'Aparece aqui quando estiveres numa equipa.'); p.id = 'ope-op-nada'; r.insertBefore(p, r.firstChild); }
      if (r) w.appendChild(r);
      K.qldHoje(w);
    }
    // As listas que as linhas abrem: as linhas que estavam no Hoje até 23 dez 2026.
    function abrirLista(k, titulo, corpo) { K.hj().lista({ id: 'ope-' + k, titulo: function () { return titulo; }, foco: 'ope-' + k, corpo: function (cc) { var d = doDia(); return d ? corpo(cc, d) : false; } }); }
    function corpoOp(s, d) {
      if (!d.minhas.length) return false;
      d.minhas.forEach(function (o) { linha(s, { icone: 'lista', cor: 'pos', titulo: R.tituloOp(o), sub: R.subOp(o, d.equipa), k: 'ope-' + o.id }, function () { abrirOp(o.id); }); });
    }
    function corpoEquipa(s, d) {
      if (!d.equipa) return false;
      if (!d.hojeEquipa.length) nada(s, 'ope-equipa-nada', d.equipaDeHoje ? 'Ninguém da equipa marcado para hoje.' : 'Ninguém na equipa esta semana.');
      d.hojeEquipa.forEach(function (p) { linha(s, { icone: 'pessoa', titulo: p.nome, sub: R.papel(p) }); });
      if (!d.equipaDeHoje && d.hojeEquipa.length) nada(s, 'ope-equipa-semana', 'Quem falta hoje ainda não se sabe aqui: pergunta ao chefe.');
    }
    function corpoSemana(s, d) {
      if (!d.semana.length) return false;
      d.semana.forEach(function (x) { linha(s, { icone: 'cal', titulo: x.titulo + ' · ' + x.dias, sub: x.chefe, pilula: x.hoje ? 'hoje' : '' }); });
    }

    // ── A folha da OP (só para ler) ──
    function abrirOp(id) {
      var d = doDia(), o = d && d.minhas.filter(function (x) { return x.id === id; })[0]; if (!o) return;
      K.folha({ titulo: R.tituloOp(o), sub: o.obra ? [o.obra.codigo, o.obra.nome].filter(Boolean).join(' · ') : 'Sem obra', b: true,
        corpo: function (cc) { K.VA.pecas.campos(cc, [['Equipa', d.equipa.nome], [d.equipaDeHoje ? 'Hoje' : 'Esta semana', d.hojeEquipa.length === 1 ? '1 pessoa' : d.hojeEquipa.length + ' pessoas'], ['Fim planeado', o.fim ? R.diaMes(o.fim) : 'por marcar']]).id = 'ope-campos'; },
        pe: function (pe) { var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', 'Fechar'); b.id = 'ope-fechar'; b.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(b); pe.appendChild(w); },
        depois: function () { return document.querySelector('#v-hoje [data-k="ope-op"]'); } });
    }

    // ── «+ Registar» ──
    function abrirRegistar() {
      var d = dados();
      K.folha({ titulo: 'Registar', corpo: function (cc) {
        var b = K.linhaOp('alerta', 'Ocorrência', 'Algo errado · vai para a triagem', K.A.temRascunho() ? el('span', 'mv-rasc', 'Rascunho') : null); b.setAttribute('data-reg', 'ocorrencia');
        b.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir('v-registo', false, true); });
        cc.appendChild(b); K.minhasOc(cc);
        if (d && !d.registar) { var p = el('p', 'mv-folha-txt', 'O servidor ainda não recebe as ocorrências da fábrica: a tua fica guardada neste telemóvel e segue quando ele estiver pronto.'); p.id = 'ope-porinst'; cc.appendChild(p); }
      } });
    }

    // ── A ocorrência (app.js): as OPs para escolher ──
    /** { ops, semObra } de quem é da fábrica, ou null. */
    function fabrica() { return (ativo() && dados()) || (K.fabricaDe ? K.fabricaDe() : null); }   // também o chefe e o Diretor de Fabrico; fabricaDe: a conta do armazém traz as mesmas OP
    /** A folha «Escolher a OP». atual: o id escolhido; fn(op): recebe o que o rascunho guarda; depois: onde fica o foco. */
    function escolherOp(atual, fn, depois) {
      var d = fabrica(), ops = d ? d.ops : [];
      K.folha({ titulo: 'Escolher a OP', sub: 'As OP em curso e as concluídas há pouco', alta: ops.length >= PESQUISA_DESDE, depois: depois, corpo: function (cc) {
        var box = el('div'), q = null; box.id = 'ope-ops';
        if (ops.length >= PESQUISA_DESDE) {
          var w = el('div', 'mv-pesq'); w.appendChild(ic('proc')); q = el('input', 'mv-in'); q.type = 'search'; q.id = 'ope-q'; q.placeholder = 'Procurar OP, material ou obra'; q.setAttribute('aria-label', 'Procurar OP, material ou obra');
          q.autocomplete = 'off'; q.addEventListener('input', pintar); w.appendChild(q); cc.appendChild(w);
        }
        cc.appendChild(box); pintar();
        function grupo(titulo, l) {
          if (!l.length) return;
          if (titulo) box.appendChild(el('p', 'mv-lh', titulo));
          l.forEach(function (o) {
            var b = K.linhaOp('lista', R.tituloOp(o), (o.concluida ? 'Concluída · ' : '') + R.obraOp(o)); b.setAttribute('data-op', o.id); b.setAttribute('aria-pressed', o.id === atual ? 'true' : 'false');
            b.addEventListener('click', function () { fn(R.paraRascunho(o)); K.fecharFolha(depois); }); box.appendChild(b);
          });
        }
        function pintar() {
          limpar(box);
          var l = R.filtrar(ops, q ? q.value : ''), m = l.filter(function (o) { return o.minha; }), fe = l.filter(function (o) { return o.concluida; }), cu = l.filter(function (o) { return !o.minha && !o.concluida; });
          grupo(m.length ? 'Da tua equipa' : '', m); grupo(m.length ? 'Outras em curso' : (fe.length ? 'Em curso' : ''), cu); grupo('Concluídas há pouco', fe);
          if (!l.length) box.appendChild(el('p', 'mv-vazio', ops.length ? 'Nenhuma OP com «' + q.value.trim() + '». Procura pelo número ou pela obra.' : 'Nenhuma OP em curso. Fala com o chefe de equipa.'));
          var n = d ? d.semObra : 0;
          if (d && d.truncado) box.appendChild(el('p', 'mv-folha-txt', 'Há mais no computador: aqui só as primeiras.'));
          if (n) { var p = el('p', 'mv-folha-txt', (n === 1 ? '1 OP não aparece' : n + ' OP não aparecem') + ' por falta de uma obra ativa. Se for a tua, fala com o chefe de equipa.'); p.id = 'ope-semobra'; box.appendChild(p); }
        }
      } });
    }

    function aoSair() { clearTimeout(S.timer); S = novo(); }
    function aoMudarRede() { if (K.online()) ler(true); else redesenhar(); }
    return { ativo: ativo, operario: operario, aSaber: aSaber, semSaber: semSaber, ler: ler, desenharHoje: desenharHoje, abrirRegistar: abrirRegistar, fabrica: fabrica, escolherOp: escolherOp, apagarCopia: apagarCopia, aoSair: aoSair, aoMudarRede: aoMudarRede };
  }
  self.DoeMovelOpeEcra = { criar: criar };
}());
