/* DOEX · app do telemóvel — os AVISOS (push) do que há para validar (23 dez 2026, protótipo aprovado pelo Pedro).
   O servidor (movelAvisos.js) decide quem recebe, quando e o quê, e manda o aviso; o sw.js mostra-o. Aqui só se liga e desliga
   ESTE telemóvel, e se abre o item em que se tocou. Não há regra nenhuma de validação neste ficheiro.
   - só se oferece quando o servidor manda `avisos: { chave }` na leitura do «Por validar» (a conta valida alguma coisa e o SQL está
     aplicado): o cartão «Avisos no telemóvel» por cima do «Por validar» (uma vez; «Agora não» não volta a perguntar) e «Avisos neste
     telemóvel» na conta;
   - iPhone: só há avisos com a DOEX no ecrã principal; no Safari o cartão diz como se põe lá;
   - a permissão pede-se SÓ num toque; negada, a conta diz que está bloqueada nas definições do telemóvel;
   - a cada abertura (e depois de a palavra-passe mudar) o telemóvel volta a dizer ao servidor que existe;
   - sair, ou entrar com outra conta, desliga-o: o aviso de uma pessoa nunca aparece no telemóvel de outra. */
(function () {
  'use strict';
  var LS = 'doeMovel.avisos', ROTA = '/movel/avisos', MS_ABRIR = 5 * 60 * 1000;
  var TXT = {
    horas: 'Mapas e férias para validares, das 8h às 20h em dias úteis. Fora dessas horas, chegam de manhã. Um pedido para abrir o diário de uma obra chega logo.',
    iphone: 'Primeiro põe a DOEX no ecrã principal: toca em ⋯ (ou Partilhar) › «Adicionar ao ecrã principal». Depois abre-a por aí.',
    bloqueado: 'Os avisos da DOEX estão bloqueados neste telemóvel. Liga-os nas definições, em Notificações.',
    falhou: 'Não consegui ligar os avisos. Tenta outra vez com rede.',
  };

  /** K: o kit da casca. o: { dados(): a leitura, itens(): as linhas, abrirItem(k), ler() }. */
  function criar(K, o) {
    var el = K.el, bt = K.bt, S = { ocupado: false, erro: '', token: '' }, fila = Promise.resolve(), porAbrir = null;

    // ── O que este telemóvel sabe: { ligado: contaId, dispensou: [contaId] } ──
    function mem() { try { var m = JSON.parse(localStorage.getItem(LS) || '{}') || {}; return { ligado: typeof m.ligado === 'string' ? m.ligado : '', dispensou: Array.isArray(m.dispensou) ? m.dispensou : [] }; } catch (e) { return { ligado: '', dispensou: [] }; } }
    function gravar(m) { try { localStorage.setItem(LS, JSON.stringify(m)); } catch (e) { /* cheio ou privado: pergunta-se outra vez */ } }
    function chave() { var d = o.dados(); return (d && d.avisos && d.avisos.chave) || ''; }
    function iphone() { return /iPhone|iPad|iPod/.test(navigator.userAgent || '') || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1); }
    function instalada() { try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true; } catch (e) { /* sem matchMedia */ } return navigator.standalone === true; }
    /** 'ok' | 'instalar' (iPhone fora do ecrã principal) | 'bloqueado' | 'nao' */
    function suporte() {
      if (iphone() && !instalada()) return 'instalar';
      if (!self.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'nao';
      return Notification.permission === 'denied' ? 'bloqueado' : 'ok';
    }
    function ligado() { return !!K.contaId() && mem().ligado === K.contaId() && suporte() === 'ok' && Notification.permission === 'granted'; }

    // ── O telemóvel e o servidor (uma operação de cada vez) ──
    function emFila(fn) { fila = fila.then(fn, fn); return fila; }
    function registo() {
      return Promise.race([navigator.serviceWorker.ready, new Promise(function (r, falha) { setTimeout(function () { falha(new Error('sem service worker')); }, 10000); })]);
    }
    function bytes(t) { var s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), b = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
    function mesmaChave(sub, ch) {
      var a = sub.options && sub.options.applicationServerKey; if (!a) return true;
      a = new Uint8Array(a); var b = bytes(ch); return a.length === b.length && b.every(function (x, i) { return x === a[i]; });
    }
    function pedir(corpo, token) { var d = K.deps(); if (token) d.token = function () { return token; }; return self.DoeMovelDiario.pedir(d, 'POST', ROTA, corpo); }
    /** Subscreve (ou reaproveita a subscrição) e diz ao servidor. → true quando ficou ligado. */
    async function subscrever(conta) {
      var ch = chave(), reg = await registo(), sub = await reg.pushManager.getSubscription();
      if (!ch) return false;
      if (sub && !mesmaChave(sub, ch)) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(ch) });
      if (K.contaId() !== conta) return false;   // saiu entretanto
      var tk = K.A.token(), r = await pedir({ accao: 'ligar', sub: sub.toJSON() }, tk);
      if (r.ok) S.token = tk;
      return r.ok;
    }
    /** Desliga este telemóvel. O browser deixa de receber mesmo que o servidor não responda. */
    function largar(token) {
      return emFila(async function () {
        try {
          if (!('serviceWorker' in navigator)) return;
          var reg = await registo(); fecharAvisos(reg, function () { return true; });
          var sub = reg.pushManager && await reg.pushManager.getSubscription(); if (!sub) return;
          var fim = sub.endpoint; await sub.unsubscribe();
          if (token) await pedir({ accao: 'desligar', endpoint: fim }, token);
        } catch (e) { /* sem rede: o endereço já não existe e o servidor tira-o no próximo aviso */ }
      });
    }
    async function ligar() {
      if (S.ocupado) return;
      var conta = K.contaId(), perm;
      S.ocupado = true; S.erro = ''; mudou();
      try {
        perm = await Notification.requestPermission();   // tem de ser a primeira coisa depois do toque
        if (perm === 'granted') {
          var foi = await emFila(function () { return subscrever(conta).catch(function () { return false; }); });
          if (K.contaId() !== conta) return;
          if (foi) { var m = mem(); m.ligado = conta; gravar(m); K.toast('Avisos ligados neste telemóvel.', { ms: 3500 }); o.ler(); }   // relê: o que chegou desde a última leitura conta como visto
          else { largar(K.A.token()); S.erro = TXT.falhou; K.toast(TXT.falhou, { ms: 6000 }); }
        } else if (perm === 'denied') K.toast(TXT.bloqueado, { ms: 8000 });
      } catch (e) { S.erro = TXT.falhou; K.toast(TXT.falhou, { ms: 6000 }); }
      finally { S.ocupado = false; mudou(); }
    }
    function dispensar() { var m = mem(), c = K.contaId(); if (m.dispensou.indexOf(c) < 0) m.dispensou.push(c); m.dispensou = m.dispensou.slice(-10); gravar(m); }
    function desligar() { dispensar(); var m = mem(); m.ligado = ''; gravar(m); S.erro = ''; largar(K.A.token()); mudou(); }

    // ── O ecrã ──
    function mudou() { K.redesenharHoje(); var s = document.getElementById('avs-conta'); if (s) { var f = s.contains(document.activeElement) && document.activeElement.getAttribute('data-k'), n = seccaoConta(); if (n) s.replaceWith(n); else s.remove(); if (f) { var b = document.querySelector('#avs-conta [data-k="' + f + '"]'); if (b) b.focus(); } } }
    /** O cartão do Hoje, ou null (ligado, dispensado, sem suporte, ou o servidor não oferece). */
    function cartao() {
      var sp = suporte();
      if (!chave() || (sp !== 'ok' && sp !== 'instalar') || ligado() || mem().dispensou.indexOf(K.contaId()) >= 0) return null;
      var s = el('section', 'mvb-cartao avs-cartao'), h = el('div', 'mvb-cartao-h'), b = el('div', 'mv-btns'), ios = sp === 'instalar'; s.id = 'avs-cartao';
      var t = el('h2', null, ios ? 'Avisos no iPhone' : 'Avisos no telemóvel'); t.id = 'avs-t'; s.setAttribute('aria-labelledby', 'avs-t'); h.appendChild(t); s.appendChild(h);
      s.appendChild(el('p', 'mv-folha-txt', ios ? TXT.iphone : 'Um aviso quando houver algo para validares (dias úteis, 8h-20h).'));
      if (!ios) { var l = bt('mv-btn pri', S.ocupado ? 'A ligar…' : 'Ligar avisos'); l.setAttribute('data-k', 'avs-ligar'); l.disabled = S.ocupado; l.addEventListener('click', ligar); b.appendChild(l); }
      var n = bt('mv-btn ' + (ios ? 'pri' : 'ghost'), ios ? 'Percebi' : 'Agora não'); n.setAttribute('data-k', 'avs-nao'); n.disabled = S.ocupado;
      n.addEventListener('click', function () { dispensar(); mudou(); }); b.appendChild(n); s.appendChild(b);
      return s;
    }
    /** «Avisos neste telemóvel», na conta. null sem suporte ou sem o servidor os oferecer. */
    function seccaoConta() {
      var sp = suporte(); if (!chave() || sp === 'nao') return null;
      var s = el('div', 'avs-conta'), h = el('div', 'mv-sec-h'), t = el('h3', null, 'Avisos neste telemóvel'); s.id = 'avs-conta'; t.id = 'avs-conta-t'; h.appendChild(t); s.appendChild(h);
      if (sp === 'ok') {
        var g = el('div', 'mv-segm'), on = ligado(); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'avs-conta-t');
        [['Ligados', true, ligar], ['Desligados', false, desligar]].forEach(function (x) {
          var b = bt('', S.ocupado && x[1] ? 'A ligar…' : x[0]); b.setAttribute('data-k', 'avs-' + (x[1] ? 'on' : 'off')); b.setAttribute('aria-pressed', String(on === x[1])); b.disabled = S.ocupado;
          b.addEventListener('click', function () { if (ligado() !== x[1]) x[2](); }); g.appendChild(b);
        });
        s.appendChild(g);
      }
      var p = el('p', 'mv-folha-txt', S.erro || (sp === 'ok' ? TXT.horas : sp === 'bloqueado' ? TXT.bloqueado : TXT.iphone)); if (S.erro) p.setAttribute('role', 'alert'); s.appendChild(p);
      return s;
    }

    // ── Abrir o item do aviso ──
    function fecharAvisos(reg, quais) { if (!reg || !reg.getNotifications) return; reg.getNotifications().then(function (ns) { ns.forEach(function (n) { if (quais(n)) n.close(); }); }).catch(function () { /* nada */ }); }
    /** Tocou-se num aviso. k: a linha do «Por validar», ou '' (várias: só o Hoje). */
    function abrir(k) {
      porAbrir = { k: k, ate: Date.now() + MS_ABRIR };
      if (!K.sessao() || !K.A.sessaoValida()) return;   // o ecrã de entrada: abre-se depois da leitura que o login faz
      var d = aberta();
      if (d && d._segura && d._segura()) { porAbrir = null; return; }   // há texto por enviar: a folha pergunta, e o aviso não o tira
      if (aEscrever() || (d && temTexto(d))) { porAbrir = null; avisar(k); return; }   // um registo a meio não se tira a ninguém
      ir(k);
    }
    function aberta() { var d = document.getElementById('folha-casca'); return d && d.hasAttribute('open') ? d : null; }
    /** Corre fn quando a folha acabar de fechar. Num browser sem <dialog> não há `close`: vê-se pelo atributo. */
    function aoFechar(d, fn) {
      if (typeof d.close === 'function' && typeof d.showModal === 'function') { d.addEventListener('close', fn, { once: true }); return; }
      var t = setInterval(function () { if (!d.hasAttribute('open')) { clearInterval(t); fn(); } }, 100);
    }
    function temTexto(d) { return [].some.call(d.querySelectorAll('textarea, input:not([type=search]):not([type=checkbox]):not([type=radio]):not([type=file])'), function (x) { return !!x.value; }); }
    /** Diz que há coisas novas e deixa a pessoa escolher quando. Com uma folha aberta espera que feche (o aviso ficava por baixo dela). */
    function avisar(k) {
      var d = aberta(), conta = K.contaId();
      if (d) { aoFechar(d, function () { setTimeout(function () { if (K.contaId() === conta && K.sessao()) avisar(k); }, 0); }); return; }
      K.toast(k ? 'Há uma coisa nova para validares.' : 'Há coisas novas para validares.', { ms: 8000, acao: { rot: 'Ver', fn: function () { ir(k); } } });
    }
    /** Vai ao Hoje e abre o item. O `close` de um <dialog> chega depois: abrir outra folha antes dele deixava-a invisível. */
    function ir(k) {
      var d = aberta(); porAbrir = null;
      if (d) { aoFechar(d, function () { ir(k); }); K.A.fecharFolhas(true); return; }
      porAbrir = { k: k, ate: Date.now() + MS_ABRIR };
      K.A.fecharFolhas(true); K.irHoje();
      if (!tentar(false)) o.ler();
    }
    function aEscrever() { return /-form$|^v-(registo|diario)$/.test(K.vista() || ''); }
    /** Enquanto se lia, a pessoa foi para outro lado (outra folha, outro ecrã)? Então o item não se abre por cima. */
    function noHoje() { return K.vista() === 'v-hoje' && !aberta(); }
    function tentar(leu) {
      var p = porAbrir; if (!p) return true;
      if (Date.now() > p.ate) { porAbrir = null; return true; }
      if (p.k && !leu && !o.itens().some(function (x) { return x.k === p.k; })) return false;
      porAbrir = null; if (p.k && noHoje()) o.abrirItem(p.k);   // se já não estiver à espera, abrirItem di-lo
      return true;
    }
    /** Depois de cada leitura boa do «Por validar». */
    function aoLer() {
      conferirConta(); tentar(true);
      if (!('serviceWorker' in navigator)) return;
      var ks = o.itens().map(function (x) { return x.k; });
      navigator.serviceWorker.ready.then(function (reg) { fecharAvisos(reg, function (n) { var k = n.data && n.data.k; return !k || ks.indexOf(k) < 0; }); }).catch(function () { /* nada */ });
      if (ligado() && S.token !== K.A.token()) { var conta = K.contaId(); emFila(function () { return ligado() && K.contaId() === conta ? subscrever(conta).catch(function () { /* fica para a próxima leitura */ }) : null; }); }
    }
    /** Este telemóvel estava ligado para outra conta: desliga-se. */
    function conferirConta() { var m = mem(), c = K.contaId(); if (m.ligado && c && m.ligado !== c) { m.ligado = ''; gravar(m); largar(''); } }
    /** saiu: a pessoa saiu (senão foi só a sessão a renovar-se). */
    function aoSair(saiu) {
      S = { ocupado: false, erro: '', token: '' };
      if (saiu !== true) { conferirConta(); return; }
      var m = mem(); porAbrir = null; if (m.ligado) { m.ligado = ''; gravar(m); }
      largar(K.A.token());   // sempre: um «ligar» cuja resposta se perdeu, ou ainda a caminho, também tem de acabar
    }

    if ('serviceWorker' in navigator && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('message', function (ev) { if (ev && ev.data && typeof ev.data.abrirAviso === 'string') abrir(ev.data.abrirAviso); });
    try {   // aberta pelo aviso: ?ir=val&k=…; tira-se do endereço para um recarregar não abrir o mesmo outra vez
      var q = new URLSearchParams(location.search);
      if (q.get('ir') === 'val') { porAbrir = { k: q.get('k') || '', ate: Date.now() + MS_ABRIR }; history.replaceState(history.state, '', location.pathname); }
    } catch (e) { /* nada */ }
    return { cartao: cartao, seccaoConta: seccaoConta, aoLer: aoLer, aoSair: aoSair, abrir: abrir, ligado: ligado, suporte: suporte, _fila: function () { return fila; } };
  }
  self.DoeMovelAvisos = { criar: criar, TXT: TXT };
}());
