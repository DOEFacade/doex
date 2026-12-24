/* GERADO por movel/gerar-planta.js a partir de js/src/modules/planta-mapa.js. NÃO editar à mão. */
// ── A PLANTA DA OBRA COMO UM MAPA: a peça comum ao computador e ao telemóvel (24 dez 2026, protótipo aprovado pelo Pedro) ──
// As plantas dos pisos, a implantação e os alçados vistos à mesma escala: arrastar, aproximar, mudar de piso, procurar, e a ficha do que há
// em cada sítio. Não lê nem grava nada: recebe os dados de quem a usa (montagem-planta.js no computador, movel/planta-ecra.js no telemóvel).
//
// A ESCALA: em cada desenho marcaram-se os mesmos dois cantos do edifício, A e B. O «mundo» conta-se nessa medida: A = (0,0) e B = (1,0), e
// `dist` são os metros entre eles. Um ponto de um piso é assim o mesmo ponto em qualquer outro, seja qual for a escala da folha.
// Num alçado marcam-se os cantos de baixo da fachada (a, b) e onde eles estão na planta (wa, wb): a altura dá o piso, se houver cotas.
//
// movel/planta-mapa.js e movel/planta-mapa.css são CÓPIAS geradas daqui: depois de mexer, `node movel/gerar-planta.js`.
// O telemóvel não aceita estilos escritos no HTML (CSP): as posições vão em data-css e aplicam-se por _estilo(). Prefixo pob-.
var PobMapa = (function () {
  'use strict';
  const PERTO = 6, FACHADA = 4;   // metros: até onde um sítio é «daquela localização», e até onde está junto a uma fachada

  // ── Contas (um ponto é [x, y], tratado como número complexo) ──
  const menos = (a, b) => [a[0] - b[0], a[1] - b[1]], mais = (a, b) => [a[0] + b[0], a[1] + b[1]], vezes = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const mod = a => Math.hypot(a[0], a[1]), por = (a, b) => { const q = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q]; };
  const px = (p, f) => [f[0] * p.largura, f[1] * p.altura];
  /** Para que lado fica o céu num alçado, na folha: A está à esquerda e B à direita, mesmo com a folha deitada. */
  function paraCima(ab) { const n = mod(ab); return ab[0] >= -.1 * n ? [ab[1] / n, -ab[0] / n] : [-ab[1] / n, ab[0] / n]; }
  /** De uma fracção do desenho para o mundo: { w, h } (h: a altura acima da linha de baixo, só nos alçados). */
  function paraMundo(p, x, y) {
    const c = p.acerto, a = px(p, c.a), ab = menos(px(p, c.b), a), z = menos(px(p, [x, y]), a), q = por(z, ab);
    if (p.tipo !== 'ALCADO') return { w: q, h: null };
    const f = menos(c.wb, c.wa), ce = paraCima(ab), acima = z[0] * ce[0] + z[1] * ce[1] > 0;
    return { w: mais(c.wa, [f[0] * q[0], f[1] * q[0]]), h: (acima ? 1 : -1) * Math.abs(q[1]) * mod(f) };
  }
  /** Do mundo para uma fracção do desenho: { x, y, t, longe } (longe: a que distância da fachada, na medida do mundo). */
  function deMundo(p, w, h) {
    const c = p.acerto, a = px(p, c.a), ab = menos(px(p, c.b), a);
    if (p.tipo !== 'ALCADO') { const z = mais(a, vezes(w, ab)); return { x: z[0] / p.largura, y: z[1] / p.altura, t: 0, longe: 0 }; }
    const f = menos(c.wb, c.wa), q = por(menos(w, c.wa), f), n = mod(ab), cima = paraCima(ab), s = (h || 0) / mod(f) * n;
    return { x: (a[0] + ab[0] * q[0] + cima[0] * s) / p.largura, y: (a[1] + ab[1] * q[0] + cima[1] * s) / p.altura, t: q[0], longe: Math.abs(q[1]) * mod(f) };
  }
  const metros = d => d.dist > 0 ? d.dist : 1;
  /** Quantos metros vale um pixel deste desenho. */
  function escala(d, p) { const n = mod(menos(px(p, p.acerto.b), px(p, p.acerto.a))); return metros(d) * (p.tipo === 'ALCADO' ? mod(menos(p.acerto.wb, p.acerto.wa)) : 1) / n; }
  const ativas = d => d.plantas.filter(p => p.estado === 'ATIVA'), planta = (d, id) => d.plantas.find(p => p.id === id) || null;
  const impl = d => ativas(d).find(p => p.tipo === 'IMPL') || null, pisos = d => ativas(d).filter(p => p.tipo === 'PISO').sort((a, b) => b.piso - a.piso), alcados = d => ativas(d).filter(p => p.tipo === 'ALCADO');
  /** O piso a que uma altura (na medida do mundo) corresponde, ou null se os pisos não têm cota. */
  function pisoDaAltura(d, h) { const l = pisos(d).filter(p => typeof p.cota === 'number').sort((a, b) => a.cota - b.cota), m = h * metros(d) + .01; return l.length ? (l.filter(p => p.cota <= m).pop() || l[0]).piso : null; }
  /**
   * Onde está uma marca: { w, piso, fora, h }, ou null se já não se pode mostrar. Uma marca num desenho substituído continua no mesmo ponto da
   * obra; num desenho retirado só se houver outro do mesmo piso.
   */
  function sitio(d, m) {
    const p = m && planta(d, m.plantaId);
    if (!p || !p.acerto || !(impl(d) || pisos(d).length)) return null;
    if (p.estado === 'RETIRADA' && !ativas(d).some(q => q.tipo === p.tipo && (p.tipo !== 'PISO' || q.piso === p.piso))) return null;
    const r = paraMundo(p, m.x, m.y);
    return { w: r.w, h: r.h, piso: p.tipo === 'PISO' ? p.piso : p.tipo === 'ALCADO' ? pisoDaAltura(d, r.h) : null, fora: p.tipo === 'IMPL' };
  }
  const longe = (d, a, b) => mod(menos(a.w, b.w)) * metros(d);
  /** A localização mais próxima deste sítio, no mesmo piso (as que têm sítio marcado e as dos problemas já marcados), ou ''. */
  function localPerto(d, s) {
    let sai = '', min = PERTO;
    const ve = (id, m) => { const q = id && m ? sitio(d, m) : null; if (!q || q.piso !== s.piso || q.fora !== s.fora) return; const n = longe(d, q, s); if (n <= min) { min = n; sai = id; } };
    d.locais.forEach(l => ve(l.id, d.marcas['LOC|' + l.id]));
    d.probs.forEach(r => ve(r.issueId, d.marcas[r.k]));
    return sai;
  }
  /** A localização escolhida à mão tem sítio marcado noutro piso: a marca deixou de servir. */
  function discorda(d, m, issueId) { const a = m && sitio(d, m), b = issueId && sitio(d, d.marcas['LOC|' + issueId]); return !!(a && b && a.piso !== b.piso); }
  /** O alçado que mostra este sítio de frente, ou null. */
  function alcadoDe(d, s) {
    if (!s || s.fora) return null;
    return alcados(d).map(p => ({ p, q: deMundo(p, s.w, 0) })).filter(a => a.q.t > -.03 && a.q.t < 1.03 && a.q.longe * metros(d) <= FACHADA).sort((a, b) => a.q.longe - b.q.longe).map(a => a.p)[0] || null;
  }
  /** A mesma marca no desenho que hoje a mostra (o dela, ou o que o substituiu): { plantaId, x, y }, ou null. */
  function atual(d, m) {
    const p = m && planta(d, m.plantaId), s = sitio(d, m); if (!s) return null;
    if (p.estado === 'ATIVA') return { plantaId: p.id, x: m.x, y: m.y };
    const q = p.tipo === 'ALCADO' ? alcadoDe(d, s) : s.fora ? impl(d) : pisos(d).find(x => x.piso === s.piso) || impl(d); if (!q) return null;
    const z = deMundo(q, s.w, s.h); return z.x >= 0 && z.y >= 0 && z.x <= 1 && z.y <= 1 ? { plantaId: q.id, x: z.x, y: z.y } : null;
  }
  // ── O que se diz da montagem e do material de uma localização: [texto, tom], igual no computador e no telemóvel ──
  /** m: { status, inicio, fim } da fase de Montagem; dia(iso) escreve uma data. */
  function montTxt(m, hoje, dia) {
    const s = m && m.status; if (!m || s === 'NOTHING_TO_DO') return ['sem montagem marcada', 'neu'];
    if (s === 'COMPLETED') return ['montado', 'pos'];
    if (s === 'BLOCKED') return ['bloqueado', 'neg'];
    if (s !== 'PLANNED' && s !== 'IN_EXECUTION') return ['à espera' + (s === 'WAITING_CLIENT' ? ' do cliente' : s === 'WAITING_PURCHASE' ? ' de compras' : ''), 'ama'];
    if (m.fim && m.fim < hoje) return ['atrasado, devia acabar a ' + dia(m.fim), 'neg'];
    if (s === 'IN_EXECUTION') return ['em montagem' + (m.fim ? ', até ' + dia(m.fim) : ''), 'nav'];
    return m.inicio ? [(m.inicio < hoje ? 'devia ter começado a ' : 'começa a ') + dia(m.inicio), m.inicio < hoje ? 'ama' : 'neu'] : ['sem datas', 'neu'];
  }
  /** m: o que doeMaterialObra devolve. */
  function matTxt(m, hoje, dia) {
    if (!m || m.estado === 'sem_transporte') return ['sem transporte para obra', 'neu'];
    if (m.estado === 'em_obra') return ['em obra' + (m.data ? ' desde ' + dia(m.data) : ''), 'pos'];
    const q = m.emTransito ? 'em viagem' : !m.data ? 'sem data' : m.data < hoje ? 'devia ter chegado a ' + dia(m.data) : 'chega a ' + dia(m.data), mau = !m.emTransito && m.data && m.data < hoje;
    return m.estado === 'parcial' ? ['chegou ' + m.chegados + ' de ' + m.total + ', o resto ' + q, mau ? 'neg' : 'ama'] : [q, mau ? 'neg' : m.emTransito || m.data ? 'nav' : 'neu'];
  }
  const nomePiso = (d, s) => s.fora ? (impl(d) || {}).nome || 'Exterior' : s.piso === null ? 'Fachada' : (pisos(d).find(p => p.piso === s.piso) || { nome: 'Piso ' + s.piso }).nome;
  /** «26001-TF004» fica «TF4»: é o que cabe numa marca. */
  function curto(e, cod) { const m = /(\d+)\D*$/.exec(String(cod || '')); return e + (m ? String(Number(m[1].slice(-4))) : ''); }
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b), E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  function _estilo(el) { el.querySelectorAll('[data-css]').forEach(e => { e.style.cssText = e.dataset.css; e.removeAttribute('data-css'); }); }

  // ── A folha: arrastar, aproximar (roda, dois dedos, botões, teclado) e tocar. A medida dela é o metro. ──
  function criarFolha(raiz, aoTocar, o) {
    let W = 1, H = 1, k = 1, tx = 0, ty = 0, kMin = 1, toda = true, lx = 0, ly = 0, ini = null, mexeu = false;
    raiz.innerHTML = '<div class="pob-pl"><div class="pob-ds"></div><div class="pob-ps"></div></div>';
    const pe = raiz.firstChild, ds = pe.children[0], ps = pe.children[1], dedos = new Map(), topo = () => o.topo ? o.topo() : 0;
    const vw = () => raiz.clientWidth, vh = () => raiz.clientHeight, prende = (t, lado, vista, folga) => lado <= vista - folga ? (vista + folga - lado) / 2 : Math.min(folga, Math.max(vista - lado, t));
    const lados = () => { for (const e of ps.children) { const x = parseFloat(e.style.left) / 100 * W * k + tx, y = parseFloat(e.style.top) / 100 * H * k + ty; e.classList.toggle('pob-baixo', y < 130); e.classList.toggle('pob-dir', x > vw() - 130); e.classList.toggle('pob-esq', x < 130); } };
    const pinta = () => {
      tx = prende(tx, W * k, vw(), 0); ty = prende(ty, H * k, vh(), topo());
      pe.style.width = W * k + 'px'; pe.style.height = H * k + 'px'; pe.style.transform = 'translate(' + tx + 'px,' + ty + 'px)';
      lados(); if (o.mudou) o.mudou(k);
    };
    const caber = () => { kMin = Math.min(vw() / W, (vh() - topo()) / H); if (!(kMin > 0)) kMin = .01; };
    const f = {
      raiz, ds, k: () => k, medidas: () => ({ w: W, h: H }),
      /** A folha toda. `cheia`: enche o ecrã (telemóvel) à volta do ponto dado. */
      ajustar(cheia) { caber(); toda = !cheia; k = cheia ? Math.max(vw() / W, (vh() - topo()) / H) : kMin; if (cheia) { tx = vw() / 2 - cheia.x * k; ty = (vh() + topo()) / 2 - cheia.y * k; } pinta(); },
      abranger(x1, y1, x2, y2) { caber(); k = Math.max(kMin, Math.min(kMin * 8, .6 * vw() / Math.max(3, x2 - x1), .6 * vh() / Math.max(3, y2 - y1))); toda = false; tx = vw() / 2 - (x1 + x2) / 2 * k; ty = (vh() + topo()) / 2 - (y1 + y2) / 2 * k; pinta(); },
      zoom(z, cx, cy) { if (cx == null) { cx = vw() / 2; cy = vh() / 2; } const n = Math.min(kMin * 24, Math.max(kMin, k * z)); tx = cx - (cx - tx) * n / k; ty = cy - (cy - ty) * n / k; k = n; toda = k <= kMin * 1.001; pinta(); },
      irPara(x, y, z) { caber(); k = z ? Math.max(k, kMin * z) : Math.max(k, kMin); toda = false; tx = vw() / 2 - x * k; ty = (vh() + topo()) / 2 - y * k; pinta(); },
      centro: () => ({ x: (vw() / 2 - tx) / k, y: ((vh() + topo()) / 2 - ty) / k }), toda: () => toda,
      medir(w, h) { W = w; H = h; caber(); }, marcas(h) { ps.innerHTML = h; _estilo(ps); if (vw()) lados(); }, arrasta(dx, dy) { tx += dx; ty += dy; toda = false; pinta(); }
    };
    const pt = e => { const b = raiz.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    // Um dedo em cima de uma marca também arrasta e aproxima. Só quando se mexe, ou com um segundo dedo, deixa de ser um toque nela.
    let naMarca = false, engole = false;
    const segura = () => dedos.forEach((v, id) => { try { raiz.setPointerCapture(id); } catch (x) { /* o dedo já saiu */ } });
    raiz.addEventListener('pointerdown', e => {
      if (!dedos.size) engole = naMarca = false;
      if (e.target.closest('.pob-fix')) return;
      const m = !!e.target.closest('button'); naMarca = naMarca || m;
      dedos.set(e.pointerId, pt(e)); mexeu = dedos.size > 1; ini = null; if (mexeu) engole = true; if (mexeu || !m) segura();
    });
    raiz.addEventListener('click', e => { if (engole && e.detail) { e.preventDefault(); e.stopPropagation(); } engole = false; }, true);
    raiz.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse' && !e.buttons) dedos.delete(e.pointerId);   // o botão largou-se fora do mapa
      if (!dedos.has(e.pointerId)) return;
      const a = dedos.get(e.pointerId), b = pt(e);
      if (dedos.size === 1) { ini = ini || a; if (!mexeu && Math.hypot(b[0] - ini[0], b[1] - ini[1]) < 6) return; if (!mexeu && naMarca) { engole = true; segura(); } mexeu = true; dedos.set(e.pointerId, b); f.arrasta(b[0] - a[0], b[1] - a[1]); return; }
      const q = [...dedos].find(d => d[0] !== e.pointerId)[1], d0 = Math.hypot(a[0] - q[0], a[1] - q[1]), d1 = Math.hypot(b[0] - q[0], b[1] - q[1]);
      dedos.set(e.pointerId, b); tx += (b[0] - a[0]) / 2; ty += (b[1] - a[1]) / 2; if (d0) f.zoom(d1 / d0, (b[0] + q[0]) / 2, (b[1] + q[1]) / 2);
    });
    const larga = e => { if (!dedos.delete(e.pointerId) || e.type !== 'pointerup' || mexeu || naMarca || dedos.size) return; const p = pt(e), x = (p[0] - tx) / k / W, y = (p[1] - ty) / k / H; if (x >= 0 && y >= 0 && x <= 1 && y <= 1) aoTocar(x, y); };
    raiz.addEventListener('pointerup', larga); raiz.addEventListener('pointercancel', larga);
    raiz.addEventListener('wheel', e => { e.preventDefault(); const p = pt(e); f.zoom(Math.exp(-e.deltaY * .0016), p[0], p[1]); }, { passive: false });
    // Com o teclado: setas para andar, + e − para aproximar, Enter toca no meio (onde está a mira).
    raiz.addEventListener('keydown', e => {
      if (e.target !== raiz) return;
      const s = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
      if (s) f.arrasta(s[0], s[1]); else if (e.key === '+' || e.key === '=') f.zoom(1.4); else if (e.key === '-') f.zoom(1 / 1.4); else if (e.key === 'Enter') { const m = f.centro(); if (m.x >= 0 && m.y >= 0 && m.x <= W && m.y <= H) aoTocar(m.x / W, m.y / H); } else return;
      e.preventDefault();
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => {
      const w = vw(), h = vh(); if (!w || !h || (w === lx && h === ly)) return;
      const c = lx ? { x: (lx / 2 - tx) / k, y: (ly / 2 - ty) / k } : null; lx = w; ly = h; caber();
      if (!c) { if (o.nasceu) o.nasceu(); return; }
      if (toda) f.ajustar(); else { k = Math.max(kMin, k); tx = w / 2 - c.x * k; ty = h / 2 - c.y * k; pinta(); }
    }).observe(raiz);
    return f;
  }
  const svg = p => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + p + '"/></svg>', X = svg('M6.5 6.5l11 11M17.5 6.5l-11 11'), ESQ = svg('M15 6l-6 6 6 6'), DIR = svg('M9 6l6 6-6 6'), LUPA = svg('M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0M15.5 15.5L20 20');
  const ZOOM = '<div class="pob-zoom pob-fix" role="group" aria-label="Ampliação"><button type="button" data-z="1.6" aria-label="Aproximar">+</button><button type="button" data-z="0.625" aria-label="Afastar">−</button><button type="button" data-z="0" aria-label="Ver a folha toda">' + svg('M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5') + '</button></div>';

  /**
   * A planta num elemento. st: o estado de antes, para voltar ao mesmo sítio. o: { tipo: 'pc' | 'mv', dados(), imagem(planta, n) → Promise<endereço ou ''>, info(texto),
   *   registar(marca, issueId), marcado(alvo, marca), marcar(alvo) (pede para começar), semRede(), abrir(k), problema(k), local(id), antes(marca) → pode sair?, cancelou(), voltar() }.
   * dados(): { dist, plantas, marcas: { 'TF|id': {plantaId, x, y} }, podeMarcar, podeGerir, probs: [{ k, curto, texto, estado, tom, resp, issueId, aberto }],
   *   locais: [{ id, nome, produto, pct, mont, montTom, mat, matTom, gente, fotos }] }.
   */
  function criar(el, o, st) {
    const mv = o.tipo === 'mv', $ = s => el.querySelector(s), S = () => o.dados();
    const bt = (t, a, pri, x) => '<button type="button" class="' + (mv ? 'mv-btn' + (pri ? ' pri' : ' ghost') : 'uix-btn uix-sm' + (pri ? ' uix-pri' : '')) + '" data-p="' + E(a) + '"' + (x || '') + '>' + E(t) + '</button>', ib = (i, a, r, x) => '<button type="button" class="pob-ib" data-p="' + a + '" aria-label="' + r + '"' + (x || '') + '>' + i + '</button>';
    st = Object.assign({ des: '', cam: 'prob', sel: '', lug: null, pin: null, grupo: null, q: '', alvo: '', vista: null }, st);
    const CAM = [['prob', 'Problemas'], ['mont', 'Montagem'], ['mat', 'Material']];
    el.innerHTML = '<div class="pob pob-' + o.tipo + '"><div class="pob-lado"><div class="pob-topo"><div class="pob-q">' + (mv ? ib(ESQ, 'voltar', 'Voltar') : '<span class="pob-lupa">' + LUPA + '</span>') + '<input type="search" autocomplete="off" placeholder="Procurar problema ou local" aria-label="Procurar na planta">' + ib(X, 'limpa', 'Limpar a procura', ' hidden') + '</div><div class="pob-cam ' + (mv ? 'mv-chips' : 'uix-segm') + '" role="group" aria-label="O que mostrar">' + CAM.map(c => '<button type="button"' + (mv ? ' class="mv-chip"' : '') + ' data-p="cam:' + c[0] + '">' + c[1] + '</button>').join('') + '</div></div><div class="pob-cart" aria-live="polite"></div></div><div class="pob-m"><div class="pob-av"></div><div class="pob-tela" tabindex="0" role="application" aria-label="Planta da obra. Setas para andar, mais e menos para aproximar, Enter para escolher o meio."></div></div></div>';
    const raiz = el.firstChild, tela = $('.pob-tela'), campo = $('.pob-q input');
    let mostrada = '', mudaK = 0, pronta = false, porCentrar = null;
    const folha = criarFolha(tela, tocou, { topo: () => mv ? 112 : 0, nasceu: () => { pronta = true; pintar(); const c = porCentrar; porCentrar = null; if (c) centra(c.m, c.z); }, mudou: k => { if (mudaK !== k) { mudaK = k; marcas(); regua(); imagem(); } } });
    tela.insertAdjacentHTML('beforeend', '<div class="pob-pisos pob-fix" role="group" aria-label="Piso"></div><div class="pob-fr pob-fix"></div><i class="pob-mira" aria-hidden="true"></i><div class="pob-esc" aria-hidden="true"></div>' + ZOOM);

    // ── O que há ──
    const des = () => { const d = S(), p = planta(d, st.des); return p && p.estado === 'ATIVA' ? p : impl(d) || pisos(d)[pisos(d).length - 1] || alcados(d)[0] || null; };
    const onde = m => sitio(S(), m), dos = r => onde(S().marcas[r.k]), abertos = () => S().probs.filter(r => r.aberto), com = () => abertos().filter(dos), sem = () => abertos().filter(r => !dos(r)), reg = k => S().probs.find(r => r.k === k) || null, loc = id => S().locais.find(l => l.id === id) || null;
    const peso = r => ({ neg: 0, ama: 1, '': 2, neu: 3 })[r.tom] ?? 4, ord = l => l.slice().sort((a, b) => peso(a) - peso(b)), eLoc = a => a.slice(0, 4) === 'LOC|';
    const noDes = s => { const p = des(); return !!s && (p.tipo === 'IMPL' || (p.tipo === 'PISO' ? s.piso === p.piso || s.piso === null : false)); };
    /** Onde cai no desenho à vista, em fracção, ou null se não é daqui. Num alçado: o que lá se marcou, e o que está junto a essa fachada. */
    function aqui(m) {
      const d = S(), p = des(), s = onde(m); if (!s) return null;
      if (m.plantaId === p.id) return { x: m.x, y: m.y };
      if (p.tipo !== 'ALCADO') { if (!noDes(s)) return null; const q = deMundo(p, s.w); return q.x >= 0 && q.y >= 0 && q.x <= 1 && q.y <= 1 ? q : null; }
      if (s.fora) return null;
      const c = pisos(d).find(x => x.piso === s.piso), h = s.h !== null ? s.h : c && typeof c.cota === 'number' ? (c.cota + 1.2) / metros(d) : null; if (h === null) return null;
      const q = deMundo(p, s.w, h); return q.t > -.03 && q.t < 1.03 && q.longe * metros(d) <= FACHADA ? q : null;
    }
    const sitioTxt = r => { const s = dos(r), l = loc(r.issueId); return [...new Set([l ? l.nome : '', s ? nomePiso(S(), s) : 'sem sítio marcado'])].filter(Boolean).join(' · '); };

    // ── O mapa ──
    const css = (x, y, resto) => ' data-css="left:' + x * 100 + '%;top:' + y * 100 + '%' + (resto || '') + '"';
    function marcas() {
      const p = des(); if (!p || !pronta) return;
      const d = S(), m = folha.medidas(), k = folha.k(), a = m.w * k, b = m.h * k; let h = '';
      if (st.cam === 'prob') {
        const gr = [];
        d.probs.filter(r => r.aberto || r.k === st.sel).map(r => ({ r, q: d.marcas[r.k] && aqui(d.marcas[r.k]) })).filter(z => z.q).sort((x, y) => (y.r.k === st.sel) - (x.r.k === st.sel) || peso(x.r) - peso(y.r))
          .forEach(z => { const g = gr.find(c => Math.abs(c[0].q.x - z.q.x) * a < 42 && Math.abs(c[0].q.y - z.q.y) * b < 26); g ? g.push(z) : gr.push([z]); });
        gr.reverse().forEach(g => { const z = g[0], so = g.length === 1; h += '<button type="button" class="pob-pino pob-t-' + (z.r.tom || 'nav') + (so ? '' : ' pob-gr') + (g.some(c => c.r.k === st.sel) ? ' pob-sel' : '') + (st.alvo ? ' pob-apag' : '') + '"' + css(z.q.x, z.q.y) + ' data-p="' + E(so ? 'prob:' + z.r.k : 'grupo:' + g.map(c => c.r.k).join(',')) + '" aria-label="' + E(so ? z.r.curto + ', ' + z.r.texto : pl(g.length, 'problema', 'problemas')) + '">' + (so ? E(z.r.curto) : g.length) + (so && !mv ? '<span class="pob-dica">' + E(z.r.texto) + '<small>' + E(z.r.estado + ' · ' + sitioTxt(z.r)) + '</small></span>' : '') + '</button>'; });
      } else d.locais.forEach(l => { const q = d.marcas['LOC|' + l.id] && aqui(d.marcas['LOC|' + l.id]); if (q) h += '<button type="button" class="pob-pino pob-num pob-t-' + (st.cam === 'mont' ? l.montTom : l.matTom) + (st.lug && st.lug.id === l.id ? ' pob-sel' : '') + (st.alvo ? ' pob-apag' : '') + '"' + css(q.x, q.y) + ' data-p="' + E('local:' + l.id) + '" aria-label="' + E(l.nome + ', ' + (st.cam === 'mont' ? l.mont : l.mat)) + '">' + E(st.cam === 'mont' && l.pct != null ? l.pct + ' %' : l.nome.slice(0, 18)) + '</button>'; });
      const pin = st.pin && aqui(st.pin); if (pin) h += '<span class="pob-pino pob-sel pob-pin"' + css(pin.x, pin.y) + '>aqui</span>';
      folha.marcas(h);
    }
    function regua() { const k = folha.k(), n = [.5, 1, 2, 5, 10, 20, 50, 100].find(m => m * k >= 44) || 200, e = $('.pob-esc'); e.innerHTML = '<i data-css="width:' + Math.round(n * k) + 'px"></i>' + String(n).replace('.', ',') + ' m'; _estilo(e); }
    /** A imagem pequena primeiro; a grande quando a ampliação a pede. */
    function imagem() {
      const p = des(); if (!p) return; const quer = folha.medidas().w * folha.k() * (window.devicePixelRatio || 1);
      p.imagens.forEach((im, i) => {
        if (i && quer < p.imagens[i - 1].w * 1.15) return; const c = p.id + '|' + im.n; if (folha.ds.querySelector('[data-im="' + c + '"]')) return;
        const e = document.createElement('img'); e.alt = ''; e.decoding = 'async'; e.draggable = false; e.dataset.im = c; folha.ds.appendChild(e);
        const falhou = () => { e.remove(); if (des() === p && !folha.ds.children.length) $('.pob-av').innerHTML = aviso(o.semRede && o.semRede() ? 'Sem rede: este desenho ainda não está neste telemóvel.' : 'Não consegui abrir este desenho.', 'Tentar outra vez', 'imagem'); };
        Promise.resolve(o.imagem(p, im.n)).then(u => { if (!e.isConnected) return; if (!u) return falhou(); e.onerror = falhou; e.src = u; }, falhou);
      });
    }
    const aviso = (t, b, a) => '<div class="' + (mv ? 'pob-nota' : 'uix-aviso uix-aviso-info') + '" role="status"><span>' + E(t) + '</span>' + (b ? '<button type="button" class="' + (mv ? 'mv-link' : 'uix-btn uix-sm') + '" data-p="' + a + '">' + E(b) + '</button>' : '') + '</div>';
    /** Passa para o desenho escolhido sem sair do sítio: o ponto da obra que estava no meio continua no meio, à mesma ampliação. */
    function mapa() {
      const d = S(), p = des(), fr = p.tipo === 'ALCADO', u = escala(d, p), w = p.largura * u, h = p.altura * u, ant = planta(d, mostrada);
      raiz.classList.toggle('pob-defrente', fr);
      if (mostrada !== p.id && pronta) {
        const c = ant && !folha.toda() ? folha.centro() : st.vista && st.vista.des === p.id ? st.vista : null, m = folha.medidas();
        folha.ds.innerHTML = ''; mostrada = p.id; mudaK = 0; folha.medir(w, h);
        if (c && !ant) folha.irPara(c.x, c.y, c.z);
        else if (c && ant.tipo !== 'ALCADO' && !fr) { const q = deMundo(p, paraMundo(ant, c.x / m.w, c.y / m.h).w); folha.irPara(q.x * w, q.y * h); }
        else folha.ajustar(mv && !fr ? centroObra(p, w, h) : null);
        st.vista = null;
      }
      const conta = q => com().filter(r => { const s = dos(r); return s.piso === q; }).length, bp = (q, t) => { const n = st.cam === 'prob' && q.tipo === 'PISO' ? conta(q.piso) : 0; return '<button type="button" data-p="' + E('des:' + q.id) + '" aria-pressed="' + (p.id === q.id) + '" aria-label="' + E(q.nome + (n ? ', ' + pl(n, 'problema', 'problemas') : '')) + '">' + E(t) + (n ? '<i>' + n + '</i>' : '') + '</button>'; };
      const lp = pisos(d), im = impl(d); $('.pob-pisos').innerHTML = !fr && lp.length + (im ? 1 : 0) > 1 ? lp.map(q => bp(q, q.piso)).join('') + (im ? bp(im, 'Todos') : '') : '';
      $('.pob-fr').innerHTML = fr ? (alcados(d).length > 1 ? ib(ESQ, 'vira:-1', 'Alçado anterior') : '') + '<b>' + E(p.nome) + '</b>' + (alcados(d).length > 1 ? ib(DIR, 'vira:1', 'Alçado seguinte') : '') + (im || lp.length ? '<button type="button" class="pob-lk" data-p="cima">Ver de cima</button>' : '') : '';
      $('.pob-av').innerHTML = !mv && st.alvo ? aviso(pede() + '.', 'Cancelar', 'cancela') : '';
      tela.classList.toggle('pob-marcar', !!st.alvo); el.querySelectorAll('[data-p^="cam:"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === 'cam:' + st.cam));
      if (pronta) { marcas(); regua(); imagem(); }
    }
    function centroObra(p, w, h) { const l = com().map(r => aqui(S().marcas[r.k])).filter(Boolean), a = p.acerto; return l.length ? { x: l.reduce((s, q) => s + q.x, 0) / l.length * w, y: l.reduce((s, q) => s + q.y, 0) / l.length * h } : { x: (a.a[0] + a.b[0]) / 2 * w, y: (a.a[1] + a.b[1]) / 2 * h }; }
    const pede = () => { const r = eLoc(st.alvo) ? loc(st.alvo.slice(4)) : reg(st.alvo), t = r ? ' de «' + (r.nome || r.texto) + '»' : ' do problema'; return des().tipo === 'IMPL' && pisos(S()).length ? 'Escolhe o piso e toca no sítio' + t : 'Toca no sítio' + t; };
    function centra(m, z) { if (!pronta) { porCentrar = { m, z }; return; } const q = m && pronta && aqui(m), f = folha.medidas(); if (q) folha.irPara(q.x * f.w, q.y * f.h, z || 2.4); }
    /** Muda para o desenho onde este sítio se vê; no alçado à vista, se lá está. */
    function vaiPara(m, z) { if (!m || !onde(m)) return; const d = S(), s = onde(m); if (!(des().tipo === 'ALCADO' && aqui(m))) { const q = s.fora ? impl(d) : pisos(d).find(p => p.piso === s.piso) || impl(d) || pisos(d)[0]; if (q) st.des = q.id; } pintar(); centra(m, z); }

    // ── A ficha: o que há no sítio escolhido ──
    const cab = (t, s, fecha) => '<div class="pob-h"><div><h3>' + E(t) + '</h3>' + (s ? '<small>' + E(s) + '</small>' : '') + '</div>' + (fecha ? ib(X, 'fecha', 'Fechar') : '') + '</div>', pe = r => '<span class="pob-pe pob-t-' + (r.tom || 'nav') + '">' + E(r.curto) + '</span>';
    const linha = r => { const m = dos(r), h = pe(r) + '<span><b>' + E(r.texto) + '</b><small>' + E(r.estado + ' · ' + sitioTxt(r)) + '</small></span>'; return '<button type="button" class="pob-l" data-p="' + E((m ? 'prob:' : S().podeMarcar ? 'sem:' : 'abre:') + r.k) + '">' + h + '</button>'; };
    const lin = (t, s, a) => '<button type="button" class="pob-l pob-loc" data-p="' + E(a) + '"><span><b>' + E(t) + '</b>' + (s ? '<small>' + E(s) + '</small>' : '') + '</span></button>', facto = (r, b, x) => '<div class="pob-i"><span>' + r + '</span><span><b>' + E(b) + '</b>' + (x || '') + '</span></div>';
    const barra = l => l.pct == null ? '' : '<i class="pob-b"><i class="pob-t-' + l.montTom + '" data-css="width:' + Math.max(0, Math.min(100, l.pct)) + '%"></i></i>', seccao = (t, l, max) => l.length ? '<h4>' + E(t) + '</h4>' + l.slice(0, max || 60).join('') + (l.length > (max || 60) ? '<p>E mais ' + (l.length - (max || 60)) + '. Procura pelo nome.</p>' : '') : '';
    const deFrente = s => { const a = des().tipo !== 'ALCADO' && alcadoDe(S(), s); return a ? bt('Ver de frente', 'frente:' + a.id) : ''; }, vai = l => { const m = S().marcas['LOC|' + l.id]; if (m && onde(m)) return m; const r = S().probs.find(q => q.issueId === l.id && q.aberto && dos(q)); return r ? S().marcas[r.k] : null; };
    function achados() {
      // «piso 3» procura-se como um só termo, para o 3 não apanhar o piso 13
      const junta = s => norm(s).replace(/piso\s+(-?\d+)/g, 'piso_$1'), qs = junta(st.q).split(/[\s,]+/).filter(Boolean), tem = s => { const a = junta(s), w = a.split(/[\s,·]+/); return qs.every(x => /_-?\d/.test(x) ? w.includes(x) : a.includes(x)); };
      const d = S(), P = st.alvo ? [] : ord(abertos().filter(r => tem([r.curto, r.cod, r.texto, r.estado, r.resp, sitioTxt(r)].join(' ')))), L = d.locais.filter(l => tem(l.nome + ' ' + l.produto) && (vai(l) || !st.alvo)), D = ativas(d).filter(p => tem(p.nome + ' ' + (p.tipo === 'PISO' ? 'piso ' + p.piso : ''))), n = P.length + L.length + D.length;
      return cab(n ? pl(n, 'resultado', 'resultados') : 'Nada com «' + st.q + '»', n ? '' : 'Procura pelo texto, pelo estado, por quem trata ou pelo local.') + seccao('Problemas', P.map(linha), 20) + seccao('Localizações', L.map(l => lin(l.nome, [l.produto, vai(l) ? '' : 'por pôr na planta'].filter(Boolean).join(' · '), 'local:' + l.id)), 20) + seccao('Desenhos', D.map(p => lin(p.nome, '', 'des:' + p.id)), 20);
    }
    function ficha() {
      const d = S();
      if (st.q) return achados();
      if (st.alvo) {
        const s = st.pin && onde(st.pin), i = s && !eLoc(st.alvo) && localPerto(d, s), l = i && loc(i);
        return !mv ? cab('A marcar na planta', 'Para ir direto, procura o local ou escolhe o piso.') : cab(s ? (l ? l.nome : nomePiso(d, s)) : pede(), s ? (l ? nomePiso(d, s) : 'Toca outra vez para acertar.') : 'Aproxima com dois dedos para acertar melhor.') + '<div class="pob-bts">' + bt('Marcar aqui', 'marcado', true, s ? '' : ' disabled') + bt('Cancelar', 'cancela') + '</div>';
      }
      const r = st.sel && reg(st.sel);
      if (r) {
        const g = ord(com()), i = g.indexOf(r), s = dos(r);
        return cab(r.texto, [r.estado, r.resp].filter(Boolean).join(' · '), true) + '<div class="pob-on">' + pe(r) + '<span>' + E(sitioTxt(r)) + '</span></div><div class="pob-bts">' + (o.abrir && (!o.comAbrir || o.comAbrir(r.k)) ? bt('Abrir', 'abre:' + r.k, true) : '') + deFrente(s) + (loc(r.issueId) ? bt('Ver o local', 'local:' + r.issueId) : '') + '</div>'
          + (i >= 0 && g.length > 1 ? '<div class="pob-nav">' + ib(ESQ, 'passo:-1', 'Problema anterior') + '<span>' + (i + 1) + ' de ' + g.length + ' na planta</span>' + ib(DIR, 'passo:1', 'Problema seguinte') + '</div>' : '');
      }
      if (st.grupo) { const g = ord(st.grupo.map(reg).filter(q => q && q.aberto)); if (g.length) return cab(pl(g.length, 'problema', 'problemas') + ' nesta zona', '', true) + g.map(linha).join(''); }
      if (st.lug) {
        const l = loc(st.lug.id), s = st.pin ? onde(st.pin) : l && vai(l) ? onde(vai(l)) : null, ps = l ? ord(abertos().filter(q => q.issueId === l.id)) : [], reg1 = d.podeMarcar && o.registar ? bt('Registar aqui', 'registar', true) : '';
        if (!l) return cab(nomePiso(d, s), 'Sem localização marcada por perto.', true) + '<div class="pob-bts">' + reg1 + deFrente(s) + '</div>' + (d.podeGerir ? seccao('Pôr aqui uma localização', d.locais.filter(q => !onde(d.marcas['LOC|' + q.id])).map(q => lin(q.nome, q.produto, 'poe:' + q.id)), 12) : '');
        return cab(l.nome, [l.produto, s ? nomePiso(d, s) : ''].filter(Boolean).join(' · '), true) + '<div class="pob-bts">' + reg1 + deFrente(s) + (o.local ? bt('Abrir o trabalho', 'trab:' + l.id) : '') + (d.podeGerir && !st.pin ? bt(onde(d.marcas['LOC|' + l.id]) ? 'Mudar o sítio' : 'Pôr na planta', 'loc:' + l.id) : '') + '</div>'
          + (ps.length ? '<h4>' + pl(ps.length, 'problema', 'problemas') + '</h4>' + ps.map(linha).join('') : '<p>Sem problemas abertos.</p>') + '<div class="pob-fa">' + facto('Montagem', l.mont, barra(l)) + facto('Material', l.mat) + (l.gente ? facto('Hoje', l.gente) : '') + (l.fotos ? facto('Fotos', pl(l.fotos, 'foto', 'fotos') + ' nos problemas') : '') + '</div>';
      }
      const p = des(), al = p.tipo === 'ALCADO' ? [] : alcados(d).map(q => lin(q.nome, 'ver de frente', 'des:' + q.id));
      if (st.cam === 'prob') {
        const l = ord(com().filter(q => aqui(d.marcas[q.k]))), s = ord(sem());
        return cab(p.tipo === 'IMPL' && pisos(d).length ? 'Toda a obra' : p.nome, l.length ? pl(l.length, 'problema', 'problemas') : 'Sem problemas abertos aqui.') + (d.podeMarcar && o.registar && mv ? '<div class="pob-bts">' + bt('Registar problema', 'registar', true) + '</div>' : '') + l.slice(0, 60).map(linha).join('') + seccao('Sem sítio marcado (' + s.length + ')', s.map(linha)) + seccao('Alçados', al);
      }
      const t = l => lin(l.nome, st.cam === 'mont' ? l.mont : l.mat, 'local:' + l.id), cá = d.locais.filter(l => d.marcas['LOC|' + l.id] && aqui(d.marcas['LOC|' + l.id])), falta = d.locais.filter(l => !onde(d.marcas['LOC|' + l.id]));
      return cab(p.tipo === 'IMPL' && pisos(d).length ? 'Toda a obra' : p.nome, cá.length ? pl(cá.length, 'localização', 'localizações') : 'Ainda sem localizações postas aqui.') + cá.map(t).join('') + seccao('Por pôr na planta (' + falta.length + ')', falta.map(t)) + seccao('Alçados', al);
    }
    function cartao() { const c = $('.pob-cart'), y = c.scrollTop; c.innerHTML = ficha(); _estilo(c); c.scrollTop = c.dataset.de === chaveFicha() ? y : 0; c.dataset.de = chaveFicha(); $('[data-p="limpa"]').hidden = !st.q; }
    const chaveFicha = () => [st.q, st.alvo, st.sel, st.grupo, st.lug && st.lug.id, st.cam, st.des].join('|');
    /** Redesenha tudo o que depende dos dados; fica onde estava. */
    function pintar() {
      if (st.sel && !reg(st.sel)) st.sel = ''; if (st.alvo && st.alvo !== 'novo' && !eLoc(st.alvo) && !reg(st.alvo)) st.alvo = '';
      const p = des(); if (!p) return; st.des = p.id;
      const a = document.activeElement, foco = a && el.contains(a) ? a.dataset.p : ''; if (campo.value.trim() !== st.q) campo.value = st.q;
      mapa(); cartao(); if (foco && !a.isConnected) { const n = el.querySelector('[data-p="' + CSS.escape(foco) + '"]') || $('.pob-cart button'); if (n) n.focus({ preventScroll: true }); }
    }

    // ── As acções ──
    const limpo = () => { st.sel = ''; st.lug = null; st.pin = null; st.grupo = null; }, livre = m => !o.antes || o.antes(m || null) !== false, semQ = () => { st.q = ''; campo.value = ''; };
    function tocou(x, y) {
      const p = des(), m = { plantaId: p.id, x: Math.round(x * 1e5) / 1e5, y: Math.round(y * 1e5) / 1e5 };
      if (st.alvo) { st.pin = m; semQ(); return mv ? pintar() : o.marcado(st.alvo, m); }
      if (!livre(m)) return; limpo(); semQ(); const s = onde(m); if (!s) return o.info('Este sítio não se consegue pôr à escala: falta uma planta da obra.'); st.pin = m; st.lug = { id: localPerto(S(), s) }; pintar();
    }
    function mostra(k) { const m = S().marcas[k]; limpo(); semQ(); st.alvo = ''; st.sel = k; st.cam = 'prob'; m && onde(m) ? vaiPara(m) : pintar(); }
    const A = {
      voltar: () => { if (st.q) { semQ(); return cartao(); } if (st.alvo) return A.cancela(); if (st.sel || st.lug || st.grupo) { limpo(); return pintar(); } if (des().tipo === 'ALCADO' && (impl(S()) || pisos(S()).length)) return A.cima(); if (o.voltar) o.voltar(); },
      limpa: () => { semQ(); cartao(); campo.focus(); }, imagem: () => { $('.pob-av').innerHTML = ''; folha.ds.innerHTML = ''; imagem(); }, fecha: () => { if (!livre()) return; limpo(); pintar(); },
      cam: c => { st.cam = c; st.sel = ''; st.grupo = null; semQ(); pintar(); },
      des: id => { const d = S(), ant = des(), q = planta(d, id), s = st.pin && onde(st.pin); if (!q) return; st.des = id; semQ(); if (st.pin && ant.tipo === 'IMPL' && q.tipo === 'PISO') { const z = deMundo(q, s.w); st.pin = z.x >= 0 && z.x <= 1 && z.y >= 0 && z.y <= 1 ? { plantaId: q.id, x: z.x, y: z.y } : null; if (st.pin && st.lug) st.lug = { id: localPerto(d, onde(st.pin)) }; else if (!st.pin) st.lug = null; } else if (ant.id !== id && !st.alvo) { if (st.pin) st.lug = null; st.pin = null; st.sel = ''; st.grupo = null; } else if (ant.id !== id) st.pin = null; pintar(); },
      vira: n => { const l = alcados(S()); A.des(l[(l.findIndex(p => p.id === des().id) + +n + l.length) % l.length].id); }, frente: id => { const m = st.sel ? S().marcas[st.sel] : st.pin || (st.lug && st.lug.id && loc(st.lug.id) ? vai(loc(st.lug.id)) : null), g = { sel: st.sel, lug: st.lug, pin: st.pin }; st.des = id; Object.assign(st, g); pintar(); centra(m); },
      cima: () => { const m = st.sel ? S().marcas[st.sel] : st.pin, s = m && onde(m), d = S(), q = s && pisos(d).find(p => p.piso === s.piso) || impl(d) || pisos(d)[0]; st.des = q.id; pintar(); if (m) centra(m); },
      prob: k => { if (st.sel !== k && !livre()) return; mostra(k); if (o.problema) o.problema(k); },
      grupo: v => { if (!livre()) return; limpo(); semQ(); st.grupo = v.split(','); pintar(); const q = st.grupo.map(k => aqui(S().marcas[k])).filter(Boolean), f = folha.medidas(), x = q.map(a => a.x * f.w), y = q.map(a => a.y * f.h); if (q.length) folha.abranger(Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)); },
      local: id => { const l = loc(id); if (!l) return; if (!st.alvo && !livre()) return; const a = st.alvo; limpo(); semQ(); if (!a) st.lug = { id }; const m = vai(l); m ? vaiPara(m, 2) : pintar(); },
      passo: n => { const g = ord(com()), i = g.findIndex(r => r.k === st.sel); A.prob(g[(i + +n + g.length) % g.length].k); },
      sem: k => o.marcar(k), loc: id => o.marcar('LOC|' + id), poe: id => o.marcado('LOC|' + id, st.pin), abre: k => o.abrir ? o.abrir(k) : o.problema && o.problema(k), trab: id => o.local(id),
      registar: () => { if (st.pin || !mv) return o.registar(st.pin, st.lug ? st.lug.id : ''); const l = st.lug && st.lug.id && loc(st.lug.id), m = l && vai(l); o.marcar('novo'); if (m) { vaiPara(m, 2); } },
      marcado: () => { if (st.pin) o.marcado(st.alvo, st.pin); }, cancela: () => { st.alvo = ''; limpo(); if (o.cancelou) o.cancelou(); else pintar(); }
    };
    el.addEventListener('click', e => {
      const z = e.target.closest('[data-z]'); if (z) { +z.dataset.z ? folha.zoom(+z.dataset.z) : folha.ajustar(); return; }
      const b = e.target.closest('[data-p]'); if (!b || b.disabled) return; const v = b.dataset.p, i = v.indexOf(':'); A[i < 0 ? v : v.slice(0, i)](i < 0 ? '' : v.slice(i + 1));
    });
    campo.addEventListener('input', () => { st.q = campo.value.trim(); cartao(); });
    campo.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('.pob-cart .pob-l'); if (st.q && b) b.click(); } if (e.key === 'Escape' && st.q) { e.stopPropagation(); semQ(); cartao(); } });
    return {
      el, st, pintar, ir: mostra, local(id) { limpo(); semQ(); st.alvo = ''; st.lug = { id }; const l = loc(id), m = l && vai(l); m ? vaiPara(m, 2) : pintar(); }, voltar: A.voltar, limpar: () => { limpo(); pintar(); },
      /** Começa a marcar: 'novo', a chave de um problema ou 'LOC|id'. */
      marcar(alvo, m, issueId) { limpo(); semQ(); st.alvo = alvo; st.cam = eLoc(alvo) ? 'mont' : 'prob'; const l = loc(issueId || (reg(alvo) || {}).issueId), q = m || S().marcas[alvo] || (l && vai(l)); st.pin = m || null; q && onde(q) ? vaiPara(q, 2) : pintar(); },
      /** O sítio de um registo que se está a escrever fica à vista. */
      prender(m, id) { limpo(); st.alvo = ''; st.pin = m; st.lug = { id: id || '' }; pintar(); },
      guardar() { const c = folha.centro(); st.vista = pronta && !folha.toda() ? { des: mostrada, x: c.x, y: c.y, z: 1 } : null; return st; }
    };
  }
  /** Um recorte do desenho à volta de uma marca (data-pob-rec leva a imagem; quem usa põe o endereço). larg: metros à vista. */
  function recorteHtml(d, m, rot, tom, larg) {
    m = atual(d, m); if (!m) return '';
    const p = planta(d, m.plantaId), u = escala(d, p), z = p.largura * u / (larg || 16) * 100;
    return '<span class="pob-rec-d" data-css="width:' + z + '%;aspect-ratio:' + p.largura + '/' + p.altura + ';transform:translate(' + -m.x * 100 + '%,' + -m.y * 100 + '%)"><img alt="" data-pob-im="' + E(p.id) + '"></span><span class="pob-pino pob-t-' + (tom || 'nav') + '">' + E(rot) + '</span>';
  }
  return { paraMundo, deMundo, escala, sitio, atual, montTxt, matTxt, localPerto, discorda, alcadoDe, nomePiso, planta, ativas, impl, pisos, alcados, curto, criar, criarFolha, recorteHtml, estilo: _estilo, ZOOM };
}());
if (typeof module === 'object' && module.exports) module.exports = PobMapa;
