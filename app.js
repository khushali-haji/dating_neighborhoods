// UI: screens, onboarding, swipe deck, match / rejection / "are you sure" moments.
// Scoring and copy live in logic.js and data/. Art lives in art.js.
// Look: subway signage. Black, white, one yellow. Borough bullets in MTA line colors. No emoji.
(function () {
  'use strict';
  const L = window.NYC, ART = window.NYC_ART;
  const { META, HOODS, BY, N, PROF, FACTORS, ORDER } = L;
  const PHOTOS = window.PHOTOS || {};

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const noEmoji = (s) => String(s).replace(/\p{Extended_Pictographic}️?/gu, '').replace(/ {2,}/g, ' ').trim();

  const app = $('#app'), stage = $('#stage'), topbar = $('#top'), topRight = $('#top-right'), btnBack = $('#btn-back');
  const sheetWrap = $('#sheet-wrap'), sheet = $('#sheet'), pop = $('#pop'), toastEl = $('#toast');

  // ------------------------------------------------------------------ icons (stroke SVG, no glyph fonts)
  const ICON = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16L16 8M9 8h7v7"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  };

  // ------------------------------------------------------------------ boroughs as subway bullets
  const BORO = {
    Manhattan: ['MN', '#0039a6'], Brooklyn: ['BK', '#ff6319'], Queens: ['QN', '#b933ad'],
    Bronx: ['BX', '#00933c'], 'Staten Island': ['SI', '#6cbe45'],
  };
  const bullet = (b, cls = '') => { const [t, c] = BORO[b] || ['NY', '#808183']; return `<span class="bullet ${cls}" style="background:${c}" aria-label="${esc(b)}">${t}</span>`; };

  const LINE_COLOR = { 1: '#ee352e', 2: '#ee352e', 3: '#ee352e', 4: '#00933c', 5: '#00933c', 6: '#00933c', '6X': '#00933c', 7: '#b933ad', '7X': '#b933ad', A: '#0039a6', C: '#0039a6', E: '#0039a6', B: '#ff6319', D: '#ff6319', F: '#ff6319', M: '#ff6319', G: '#6cbe45', J: '#996633', Z: '#996633', L: '#a7a9ac', N: '#fccc0a', Q: '#fccc0a', R: '#fccc0a', W: '#fccc0a', S: '#808183', SIR: '#0039a6' };
  const lineDot = (l) => `<span class="line${['N', 'Q', 'R', 'W'].includes(l) ? ' dark' : ''}" style="background:${LINE_COLOR[l] || '#777'}">${esc(l === 'SIR' ? 'SI' : l.replace('X', ''))}</span>`;
  const linesRow = (h, max = 5) => (h.lines.length ? h.lines.slice(0, max).map(lineDot).join('') + (h.lines.length > max ? `<span class="more">+${h.lines.length - max}</span>` : '') : '');

  // ------------------------------------------------------------------ state
  const KEY = 'swiperight-nyc.profile.v1', HINT_KEY = 'swiperight-nyc.hinted';
  const defaults = () => ({
    name: '', vibe: 2, budget: 'mid', work: '306',
    imp: { rent: 3, commute: 3, transit: 3, safety: 3, green: 3, food: 3, density: 3, air: 3, rats: 3 },
  });
  let U = defaults();
  try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && saved.imp) U = Object.assign(defaults(), saved); } catch (e) { /* private mode */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(U)); } catch (e) { /* ignore */ } };
  let hinted = false;
  try { hinted = localStorage.getItem(HINT_KEY) === '1'; } catch (e) { /* ignore */ }
  const markHinted = () => { if (hinted) return; hinted = true; try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* ignore */ } };

  let S = null;            // swipe session
  let sheetMode = null;    // what the open sheet is for
  let sheetStash = null;   // sheet under the data-sources sheet, restored on close
  let view = 'welcome';
  let flow = null, step = 0;   // onboarding: flow is QUICK or REFINE

  // ------------------------------------------------------------------ helpers
  const meBtn = () => `<button class="me-btn" data-act="me" aria-label="Your profile">${avatarSVG(U.name)}</button>`;
  function setTop(opts) {
    if (!opts) { topbar.hidden = true; return; }
    topbar.hidden = false;
    btnBack.style.visibility = opts.back ? 'visible' : 'hidden';
    topRight.innerHTML = opts.right || '';
  }
  function toast(msg, undo = false) {
    toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`;
    toastEl.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (toastEl.hidden = true), undo ? 4000 : 1800);
  }
  const hideToast = () => { clearTimeout(toast.t); toastEl.hidden = true; };
  const tabbar = $('#tabs');
  function setTabs(active) {
    tabbar.hidden = !active;
    $$('[data-tab]', tabbar).forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === active)));
  }
  function screen(html, cls = '') {
    setTabs(null); hideToast();
    stage.innerHTML = `<section class="screen ${cls}">${html}</section>`;
    stage.firstElementChild.scrollTop = 0;
  }
  // slides on a card: real photos (data/photos.js), else the illustration; the stat poster is always last
  const mediaList = (code) => {
    const real = PHOTOS[code] || [];
    return real.length ? real.map((img) => ({ img })).concat([{ poster: 1 }]) : [{ scene: 1 }, { poster: 1 }];
  };
  const photo = (code, i) => {
    const p = PROF[code], m = mediaList(code)[i] || mediaList(code)[0];
    if (m.img) return `<img src="${esc(m.img.src)}" alt="${esc(p.d)}" draggable="false">`;
    if (m.scene) return ART.sceneSVG(code, p);
    return ART.posterSVG(code, p, L.poster(BY[code]));
  };
  const thumb = (code) => { const ph = (PHOTOS[code] || [])[0]; return ph ? `<img src="${esc(ph.src)}" alt="">` : ART.sceneSVG(code, PROF[code]); };
  const workShort = (c) => String(META.work_areas[c] || '').split(' & ')[0];
  const rentShort = (h) => (h.rent_typical == null ? 'Rent n/a' : '$' + (h.rent_typical / 1000).toFixed(1) + 'k');
  function commuteShort(h) {
    if (U.work === 'remote') return `${h.stations} station${h.stations === 1 ? '' : 's'}`;
    if (h.code === U.work) return 'You work here';
    const m = h.commute_min[U.work];
    return m == null ? 'No subway to work' : `${m} min to ${workShort(U.work)}`;
  }

  // ------------------------------------------------------------------ welcome
  function showWelcome() {
    S = null; view = 'welcome'; setTop(null);
    const hasSaved = !!U.name;
    const names = Object.keys(PROF).map((c) => esc(PROF[c].d)).join('<i>/</i>');
    const fan = (code, cls, stamp) => `<div class="fcard ${cls}"><div class="fmedia">${photo(code, 0)}</div>${stamp ? `<span class="fstamp ${stamp[0]}">${stamp[1]}</span>` : ''}</div>`;
    screen(`
      <div class="ticker" aria-hidden="true"><div>${names}<i>/</i>${names}<i>/</i></div></div>
      <div class="welcome">
        <div class="fan" aria-hidden="true">${fan('202', 'l', ['nope', 'NOPE'])}${fan('402', 'r', ['like', 'LIKE'])}${fan('211', 'c', null)}</div>
        <div class="w-copy">
          <p class="eyebrow">The neighborhood dating app</p>
          <h1>Swipe Right<br>on NYC.</h1>
          <p class="sub">42 neighborhoods. Real city data. They swipe back.</p>
        </div>
        <div class="actions-col">
          <button class="btn primary block" data-act="${hasSaved ? 'quick' : 'start'}">${hasSaved ? `Continue as ${esc(U.name)}` : 'Start swiping'}</button>
          ${hasSaved ? '<button class="btn ghost block" data-act="start">Start over</button>' : ''}
          <button class="link" data-act="sources">Where the data comes from</button>
        </div>
      </div>`, 'welcome-screen');
  }

  // ------------------------------------------------------------------ onboarding
  // Quick flow: three taps to the first card. Refine: two optional screens (name, priorities).
  const VIBE_OPTS = [
    ['On the couch. Door locked.', 'Sleep is a hobby.'],
    ['In a park. Home by sunset.', 'Early dinner, earlier bed.'],
    ['At dinner. Home by 11.', 'A little noise, mostly comfort.'],
    ['At a show. Out late.', 'The street should be awake.'],
    ['Out until the sun is up.', 'Quiet is for other people.'],
  ];
  const BUDGET_OPTS = {
    low: ['Scrappy', 'Space is a luxury. So is a door.'],
    mid: ['Comfortable', 'Fair rent for a fair block.'],
    high: ['Treat yourself', 'Rent is a love language.'],
  };
  const LEVELS = [[1, 'Meh'], [3, 'Nice'], [5, 'Must']];
  const levelOf = (v) => (v <= 2 ? 1 : v >= 5 ? 5 : 3);

  const prioStep = (sub, next) => ({
    title: 'What actually matters?', sub, next,
    body: () => `<div class="prio">${ORDER.filter((f) => !(f === 'commute' && U.work === 'remote')).map((f) => `<div class="prow"><span>${esc(FACTORS[f].label)}</span><div class="seg" role="group" aria-label="${esc(FACTORS[f].label)}">${LEVELS.map(([v, t]) => `<button data-imp="${f}" data-v="${v}" aria-pressed="${levelOf(U.imp[f]) === v}">${t}</button>`).join('')}</div></div>`).join('')}</div>`,
  });

  const QUICK = [
    {
      title: 'What\'s the rent situation?', sub: 'Typical rents across all 42 areas. Zillow\'s index, not a quote.',
      body: () => `<div class="opts">${Object.entries(BUDGET_OPTS).map(([k, o]) => `<button class="opt" data-budget="${k}" aria-pressed="${U.budget === k}"><b>${o[0]}</b><span>${o[1]}</span></button>`).join('')}</div>`,
    },
    {
      title: 'Where do you work?', sub: 'We time the subway ride. Buses and ferries don\'t count.',
      body: () => `<div class="opts">${Object.entries(META.work_areas).map(([c, n]) => `<button class="opt slim" data-work="${c}" aria-pressed="${U.work === c}"><b>${esc(n)}</b></button>`).join('')}<button class="opt slim" data-work="remote" aria-pressed="${U.work === 'remote'}"><b>From home</b><span>The commute is a hallway.</span></button></div>`,
    },
    {
      title: 'Saturday night, you\'re…', sub: 'Sets how loud you want your block.',
      body: () => `<div class="opts">${VIBE_OPTS.map((o, i) => `<button class="opt" data-vibe="${i}" aria-pressed="${U.vibe === i}"><b>${o[0]}</b><span>${o[1]}</span></button>`).join('')}</div>`,
    },
    prioStep('One tap per row. Everything starts at Nice.', 'Find my matches'),
  ];
  const REFINE = [
    {
      title: 'What should they call you?', sub: 'First name or an alias. Neighborhoods are judgy, not nosy.',
      body: () => `<input id="name" class="text-in" maxlength="20" autocomplete="given-name" placeholder="Pizza Rat" aria-label="Your name" value="${esc(U.name === 'Mystery Renter' ? '' : U.name)}">`,
      next: 'Next',
    },
    prioStep('One tap per row. This reshuffles your deck.', 'Reshuffle my deck'),
  ];

  function showStep(f, i) {
    flow = f; step = i; S = f === REFINE ? S : null; view = 'step';
    const s = f[i], quick = f === QUICK;
    setTop({ back: true, right: `<span class="count">${i + 1}/${f.length}</span>` });
    screen(`
      <div class="progress" aria-hidden="true"><i style="width:${((i + 1) / f.length) * 100}%"></i></div>
      <p class="kicker">${quick ? 'Four questions' : 'Edit'}</p>
      <h2 class="q-title">${s.title}</h2>
      <p class="q-sub">${s.sub}</p>
      ${s.body()}
      ${s.next ? `<div class="q-actions"><button class="btn primary block" data-act="next">${s.next}</button></div>` : ''}`);
    const inp = $('#name'); if (inp) setTimeout(() => inp.focus(), 100);
  }
  function nextStep() {
    if (flow === REFINE && step === 0) { const v = $('#name').value.trim(); U.name = v || 'Mystery Renter'; }
    save();
    if (step + 1 < flow.length) return showStep(flow, step + 1);
    return showLoading();
  }
  // quick-flow answers advance on tap, with a beat so the selection registers
  async function pickAndGo(apply, btn) {
    apply();
    $$('[aria-pressed]', btn.parentElement).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    if (flow !== QUICK) return;
    const at = step; await wait(220);
    if (view === 'step' && flow === QUICK && step === at) nextStep();
  }

  // ------------------------------------------------------------------ loading
  async function showLoading() {
    U.name = (U.name || '').trim() || 'Mystery Renter';
    save(); setTop(null); view = 'loading'; S = null;
    const msgs = ['Reading a year of rat inspections', 'Checking the air', 'Counting 20,000 restaurants', 'Riding every subway line', 'Asking landlords for comment. No reply.'];
    screen(`<div class="loading"><h2 class="q-title">Matchmaking for ${esc(U.name)}.</h2><div class="checks">${msgs.map((m, i) => `<div style="animation-delay:${i * 0.45}s"><svg class="tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M5.8 10.4l2.9 2.9 5.5-6"/></svg><span>${m}</span></div>`).join('')}</div></div>`);
    await wait(msgs.length * 450 + 500);
    if (view === 'loading') startDeck();
  }

  // ------------------------------------------------------------------ your profile
  function listFactors(pred) {
    return ORDER.filter((f) => !(f === 'commute' && U.work === 'remote') && pred(U.imp[f])).sort((a, b) => U.imp[b] - U.imp[a]);
  }
  const tagsFor = (fs) => (fs.length ? fs.map((f) => `<span class="tag">${esc(FACTORS[f].label)}</span>`).join('') : '<span class="tag muted">Nothing. Very chill.</span>');

  function projectedHTML() {
    const { deck } = L.buildDeck(U), n = deck.length, counts = {};
    deck.forEach((c) => { counts[BY[c].borough] = (counts[BY[c].borough] || 0) + 1; });
    const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return `<div class="proj"><p class="kicker">Your deck, by borough</p>
      <div class="proj-bar">${rows.map(([b, c]) => `<i style="flex:${c};background:${(BORO[b] || [])[1] || '#777'}"></i>`).join('')}</div>
      <div class="proj-l">${rows.map(([b, c]) => `<span>${bullet(b, 'sm')}${Math.round(100 * c / n)}%</span>`).join('')}</div></div>`;
  }

  // hand-drawn, monochrome doodle avatar; the wobble comes from an SVG displacement filter. Varies by name.
  function avatarSVG(name) {
    const nm = String(name || '').trim().toLowerCase(), mystery = !nm || nm === 'mystery renter';
    let h = 7; for (const ch of nm) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const style = h % 3, glasses = !mystery && (h >> 3) % 3 === 0;
    const hair = [
      '<path d="M31 44 Q29 20 50 19 Q71 20 69 44 M33 38 Q50 27 67 38 M38 26 q3 5 1 9 M47 22 q2 5 0 9 M57 23 q-1 5 1 9"/>',
      '<path d="M30 48 Q26 16 50 16 Q74 16 70 48 M30 48 L28 72 M70 48 L72 72 M34 36 Q50 24 66 36 M40 22 q2 6 0 12 M52 18 q2 6 0 12"/>',
      '<path d="M32 42 Q32 24 50 24 Q68 24 68 42 M44 24 q-4 -9 6 -10 q10 1 6 10 M36 34 Q50 26 64 34"/>',
    ][style];
    const hat = '<path d="M26 34 Q50 40 74 34 M34 34 L36 18 Q50 12 64 18 L66 34 M35 27 Q50 31 65 27 M70 20 q8 -10 14 -2"/>';
    const shades = '<path d="M33 45 h14 v7 q-7 4 -14 0z M53 45 h14 v7 q-7 4 -14 0z M47 47 h6" fill="currentColor"/>';
    const eyes = glasses ? '<circle cx="41" cy="48" r="6"/><circle cx="59" cy="48" r="6"/><path d="M47 48 h6"/><circle cx="41" cy="48" r="1" fill="currentColor"/><circle cx="59" cy="48" r="1" fill="currentColor"/>' : '<circle cx="42" cy="48" r="1.6" fill="currentColor"/><circle cx="58" cy="48" r="1.6" fill="currentColor"/>';
    const q = '<path d="M80 22 q-6 -9 2 -11 q9 -1 8 6 q-1 4 -5 6 M84 31 v1" stroke-width="2.2"/>';
    return `<svg class="avatar" viewBox="0 0 100 100" role="img" aria-label="Your avatar"><defs><filter id="wob" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="${h % 40}"/><feDisplacementMap in="SourceGraphic" scale="2.6"/></filter></defs>
      <g filter="url(#wob)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 100 Q14 72 50 70 Q86 72 88 100"/><path d="M40 70 Q50 80 60 70 M20 90 l8 -6 M26 96 l8 -6 M70 84 l8 6 M74 90 l8 6" stroke-width="1.4"/>
        <path d="M44 62 v9 M56 62 v9"/>
        <path d="M31 46 Q30 66 50 68 Q70 66 69 46 Q70 24 50 24 Q30 24 31 46"/>
        ${mystery ? hat : hair}${mystery ? shades : eyes}
        <path d="M44 58 Q50 63 56 58"/><path d="M50 50 q-2 5 1 6" stroke-width="1.4"/>
        ${mystery ? q : ''}
      </g></svg>`;
  }

  function showMe() {
    view = 'me'; closeSheet();
    setTop({ back: true });
    const must = listFactors((v) => v >= 4), chill = listFactors((v) => v <= 2), dealb = listFactors((v) => v === 5);
    const inDeck = S && S.idx < S.deck.length;
    screen(`
      <p class="kicker">Your profile</p>
      <h2 class="q-title">What they see.</h2>
      <article class="me-card">
        <div class="me-photo" aria-hidden="true">${avatarSVG(U.name)}<b>${esc(U.name || 'Mystery Renter')}</b></div>
        <dl class="me-body">
          <div><dt>Saturday night</dt><dd>${esc(VIBE_OPTS[U.vibe][0])}</dd></div>
          <div><dt>Rent</dt><dd>${esc(BUDGET_OPTS[U.budget][0])}</dd></div>
          <div><dt>Commute</dt><dd>${U.work === 'remote' ? 'None. Works from home.' : esc(META.work_areas[U.work])}</dd></div>
          <div><dt>Must-haves</dt><dd class="tagrow">${tagsFor(must)}</dd></div>
          <div><dt>Dealbreakers</dt><dd class="tagrow">${tagsFor(dealb)}</dd></div>
          <div><dt>Doesn't care about</dt><dd class="tagrow">${tagsFor(chill)}</dd></div>
        </dl>
      </article>
      ${projectedHTML()}
      <div class="q-actions">
        <button class="btn primary block" data-act="${inDeck ? 'resume' : 'deck'}">${inDeck ? 'Back to swiping' : 'Start swiping'}</button>
        <button class="btn ghost block" data-act="refine">Edit name and priorities</button>
        <button class="link" data-act="start">Start over</button>
      </div>`);
  }

  // ------------------------------------------------------------------ deck
  // ?demo=1 for screen recordings: swiping right on the first six cards gives no, no, match, no, match, match
  const DEMO = /[?&]demo\b/.test(location.search);
  function scriptedOpening(deck, scores) {
    const all = Object.keys(scores).sort((x, y) => scores[y].total - scores[x].total);
    const yes = all.filter((c) => scores[c].total >= L.MATCH_AT), no = all.filter((c) => scores[c].total < L.MATCH_AT);
    if (yes.length < 3 || no.length < 3) return;
    const open = [no[0], no[1], yes[0], no[2], yes[1], yes[2]];   // near misses and best fits, so it reads well on camera
    deck.splice(0, deck.length, ...open, ...deck.filter((c) => !open.includes(c)));
  }

  function startDeck() {
    const { deck, scores } = L.buildDeck(U);
    if (DEMO) scriptedOpening(deck, scores);
    S = { deck, scores, idx: 0, results: {}, reconsidered: new Set(), busy: false, photo: {} };
    renderDeck();
  }

  function cardHTML(code, depth) {
    const h = BY[code], p = PROF[code];
    S.photo[code] = S.photo[code] || 0;
    const showHint = depth === 0 && !hinted;
    return `<article class="card${depth ? ' behind' : ''}" data-code="${code}" aria-label="${esc(p.d)}">
      <div class="photo">
        <div class="slide" data-slide>${photo(code, S.photo[code])}</div>
        <div class="bars" aria-hidden="true">${mediaList(code).map((_, i) => `<i class="${i === S.photo[code] ? 'on' : ''}"></i>`).join('')}</div>
        <div class="tapz l" data-tap="-1"></div><div class="tapz m" data-act="info"></div><div class="tapz r" data-tap="1"></div>
        <div class="stamp like">LIKE</div><div class="stamp nope">NOPE</div>
        ${showHint ? '<div class="swipe-hints" aria-hidden="true"><span>Pass</span><span>Like</span></div>' : ''}
        <div class="cap" data-act="info">
          <div class="cap-top">${bullet(h.borough)}<span>${esc(h.borough)} · Age ${esc(p.age)}</span></div>
          <h2>${esc(p.d)}</h2>
          <p class="statline"><span>${rentShort(h)}</span><span>${esc(commuteShort(h))}</span>${h.lines.length ? `<span class="lines">${linesRow(h, 4)}</span>` : ''}</p>
        </div>
      </div>
    </article>`;
  }

  function renderDeck() {
    view = 'deck'; hideToast();
    setTop({ back: false, right: meBtn() });
    setTabs('swipe');
    const rest = S.deck.slice(S.idx, S.idx + 2);
    stage.innerHTML = `<div class="deck-area" id="deck">${rest.map((c, i) => cardHTML(c, i)).reverse().join('')}</div>
      <div class="actions">
        <button class="act no" data-act="nope" aria-label="Pass (left arrow)">${ICON.x}</button>
        <button class="act yes" data-act="like" aria-label="Like (right arrow)">${ICON.check}</button>
      </div>`;
    const top = $('#deck .card:last-child');
    if (top) attachDrag(top);
  }

  function attachDrag(card) {
    let sx = 0, sy = 0, dx = 0, dy = 0, down = false, moved = false, captured = false, pid = 0;
    const like = $('.stamp.like', card), nope = $('.stamp.nope', card);
    const clamp01 = (x) => Math.max(0, Math.min(1, x));
    card.addEventListener('pointerdown', (e) => {
      if (S.busy || e.target.closest('button')) return;
      down = true; moved = false; captured = false; pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = dy = 0;
      card.classList.remove('snap');
    });
    card.addEventListener('pointermove', (e) => {
      if (!down) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (moved && !captured) { captured = true; card.setPointerCapture(pid); } // capture only once it's a drag, so taps still reach the photo zones
      card.style.transform = `translate(${dx}px, ${dy * 0.3}px) rotate(${dx / 22}deg)`;
      like.style.opacity = clamp01(dx / 90); nope.style.opacity = clamp01(-dx / 90);
    });
    const end = () => {
      if (!down) return; down = false;
      if (dx > 110) fly(card, 'like');
      else if (dx < -110) fly(card, 'nope');
      else { card.classList.add('snap'); card.style.transform = ''; like.style.opacity = nope.style.opacity = 0; }
    };
    card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
    // swallow the click that follows a drag
    card.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }

  function fly(card, dir) {
    if (S.busy) return;
    S.busy = true; markHinted(); hideToast();
    const stamp = $(dir === 'like' ? '.stamp.like' : '.stamp.nope', card);
    if (stamp) stamp.style.opacity = 1;
    card.classList.add('fly');
    card.style.transform = dir === 'like' ? 'translate(520px,-30px) rotate(18deg)' : 'translate(-520px,-30px) rotate(-18deg)';
    setTimeout(() => onSwipe(card.dataset.code, dir), 340);
  }

  function swipeButton(dir) {
    if (!S || S.busy || !$('#deck')) return;
    const card = $('#deck .card:last-child'); if (card) fly(card, dir);
  }

  // ------------------------------------------------------------------ the two-way match
  function onSwipe(code, dir) {
    const total = S.scores[code].total, accepts = total >= L.MATCH_AT;
    if (dir === 'nope') {
      if (accepts && !S.reconsidered.has(code)) return openRegret(code);
      S.results[code] = { dir, accepted: accepts, total };
      advance();
      return toast(`Passed on ${PROF[code].d}`, true);
    }
    if (accepts) {
      S.results[code] = { dir, accepted: true, total };
      return openMatch(code);
    }
    S.results[code] = { dir, accepted: false, total };
    return openReject(code);
  }

  function undoSwipe() {
    hideToast();
    if (!S || S.busy || S.idx === 0) return;
    const prev = S.deck[S.idx - 1];
    delete S.results[prev]; S.reconsidered.delete(prev);
    S.idx -= 1; renderDeck(); toast(`${PROF[prev].d} is back`);
  }

  function advance() {
    S.idx += 1; S.busy = false;
    if (S.idx >= S.deck.length) return showResults();
    renderDeck();
  }

  // ------------------------------------------------------------------ sheets
  function openSheet(html, mode, full = false, extra = '') {
    sheetMode = mode; sheetStash = null;
    sheet.className = 'sheet' + (full ? ' full' : '') + (extra ? ' ' + extra : '');
    sheet.innerHTML = `<div class="grab"></div><button class="sheet-x" data-act="sheet-x" aria-label="Close">${ICON.x}</button>${html}`;
    sheetWrap.hidden = false; sheet.scrollTop = 0; sheet.setAttribute('tabindex', '-1'); sheet.focus({ preventScroll: true });
  }
  function closeSheet() { sheetWrap.hidden = true; sheet.innerHTML = ''; sheetMode = null; sheetStash = null; hidePop(); }

  function barsHTML(code) {
    const sc = S ? S.scores[code] : { parts: L.score(BY[code], U).parts };
    const rows = ORDER.filter((f) => sc.parts[f] != null && L.weightOf(f, U) > 0).sort((a, b) => L.weightOf(b, U) - L.weightOf(a, U));
    return `<div class="bars-row">${rows.map((f) => `<div class="br"><span>${FACTORS[f].label}</span><div class="t"><i class="${sc.parts[f] < 40 ? 'low' : ''}" style="width:${Math.round(sc.parts[f])}%"></i></div><span>${Math.round(sc.parts[f])}</span></div>`).join('')}</div>`;
  }

  const rating = (rank) => (rank == null ? ['n/a', ''] : rank <= 14 ? ['Good', 'good'] : rank <= 28 ? ['Fair', 'fair'] : ['Needs work', 'poor']);
  const pctBar = (rank) => (rank == null ? 0 : Math.round((100 * (N - rank)) / (N - 1)));
  const srcRow = (label, code) => `<div class="src"><span>${esc(label)}</span><code>${esc(code)}</code></div>`;
  const medianRent = (() => { const v = HOODS.map((h) => h.rent_typical).filter((x) => x != null).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; })();

  function hashtags(code) {
    const h = BY[code], r = h.ranks, T = { air: 'CleanAir', rats: 'FewRats', rent: 'Affordable', safety: 'LowCrime', green: 'GreenSpace', food: 'FoodScene', transit: 'SubwayRich' };
    const picks = Object.keys(T).filter((f) => r[f] != null && r[f] <= 8).sort((a, b) => r[a] - r[b]).slice(0, 3).map((f) => '#' + T[f]);
    return ['#' + h.borough.replace(/\s/g, '')].concat(picks);
  }

  // the data deep-dive: one panel per factor, each with its dataset
  function deepDive(code) {
    const h = BY[code], r = h.ranks, S_ = META.sources;
    const m = U.work === 'remote' ? null : h.commute_min[U.work];
    const bigT = U.work === 'remote' ? `${h.stations} stations` : h.code === U.work ? 'Right here' : m == null ? 'No rail route' : `${m} min`;
    const rentBig = h.rent_typical == null ? 'n/a' : '$' + L.num(h.rent_typical);
    const ra = rating(r.air), rg = rating(r.green), rs = rating(r.safety);
    const mark = (good) => `<span class="mark ${good ? 'up' : 'down'}">${good ? '▲' : '▼'}</span>`;
    return `
      <div class="panel statp"><div class="row"><b>Food</b><span><span class="big">${L.num(h.restaurants_per_km2)}</span> / km²</span></div>
        <div class="row sub"><span>${mark(r.food <= 21)}${esc(L.rankLabel('food', h))} of ${N}</span><span>Restaurants</span></div><div class="bar"><i style="width:${pctBar(r.food)}%"></i></div>${srcRow(S_.food.label, S_.food.dataset)}</div>
      <div class="panel statp"><div class="row"><b>Transit</b><span class="big">${esc(bigT)}</span></div>
        <div class="row sub"><span class="lines">${h.lines.length ? h.lines.map(lineDot).join('') : 'No subway lines'}</span><span>${U.work === 'remote' ? 'subway access' : 'to ' + esc(workShort(U.work))}</span></div>
        <div class="two" style="margin-top:12px"><div class="mini">Stations<b>${h.stations}</b></div><div class="mini">Per km²<b>${h.stations_per_km2 == null ? 'n/a' : h.stations_per_km2}</b></div></div>
        ${srcRow(S_.commute.label, 'mta-gtfs')}</div>
      <div class="panel statp"><div class="row"><b>Rent</b><span class="big">${rentBig}</span></div>
        <div class="row sub"><span>${r.rent == null ? '' : mark(r.rent <= 21)}Typical monthly, any size</span><span>Median: $${L.num(medianRent)}</span></div>
        <p class="fine">${r.rent == null ? 'No rent data for this area.' : `${esc(L.rankLabel('rent', h))} of ${N}. Median across ${h.rent_zip_count} of ${h.zips.length} ZIPs. Mixed unit sizes, not a quote.`}</p>${srcRow(S_.rent.label, 'zillow-zori')}</div>
      <div class="two">
        <div class="panel statp"><span class="warn ${ra[1]}">${ra[0]}</span><div class="big2">${h.pm25 == null ? 'n/a' : h.pm25.toFixed(1) + ' µg/m³'}</div><div class="sub">PM2.5</div>${srcRow('Air Survey', S_.air.dataset)}</div>
        <div class="panel statp"><span class="warn ${rg[1]}">${rg[0]}</span><div class="big2">${h.park_acres_per_1k.toFixed(1)}</div><div class="sub">Park acres / 1,000</div>${srcRow('NYC Parks', S_.green.dataset)}</div>
      </div>
      <div class="two">
        <div class="panel statp"><span class="warn ${rs[1]}">${rs[0]}</span><div class="big2">${h.felonies_per_1k.toFixed(1)}</div><div class="sub">Felonies / 1,000</div>${srcRow('NYPD', S_.safety.dataset)}</div>
        <div class="panel statp"><span class="warn ${r.density <= 14 ? 'fair' : 'good'}">${r.density <= 14 ? 'Busy' : 'Calm'}</span><div class="big2">${L.num(h.pop_density_per_km2)}</div><div class="sub">People / km²</div>${srcRow('Census ZCTA', S_.density.dataset)}</div>
      </div>
      <div class="panel statp"><div class="row"><b>Rats</b><span class="big">${h.rat_active_pct == null ? 'n/a' : h.rat_active_pct.toFixed(1) + '%'}</span></div>
        <div class="sub">${L.num(h.rat_active)} of ${L.num(h.rat_initial_inspections)} initial inspections found active rat signs in the last 12 months.</div>
        ${srcRow('DOHMH Rodent Inspection', S_.rats.dataset)}</div>`;
  }

  function creditsHTML(code) {
    const list = PHOTOS[code] || [];
    return list.length ? `<p class="credit">Photo${list.length > 1 ? 's' : ''}: ${list.map((ph) => `<a href="${esc(ph.source)}" target="_blank" rel="noopener">${esc(ph.credit)}, ${esc(ph.license)}</a>`).join('; ')}, via Wikimedia Commons</p>` : '';
  }

  function profileBody(code, match) {
    const h = BY[code], p = PROF[code], fill = (s) => esc(L.fill(s, h));
    const total = (S ? S.scores[code] : L.score(h, U)).total;
    const why = L.whyYes(h, U, 3);
    return `<div class="dhead"><button class="ibtn" data-act="sheet-x" aria-label="Back">${ICON.back}</button><div class="t">${bullet(h.borough, 'sm')}<span>${esc(p.d)}</span></div>${match ? `<span class="pct">${total}%</span>` : ''}</div>
      <div class="dbody">
        <div class="dhero"><div class="media">${photo(code, 0)}</div><div class="htext"><h1>${esc(p.d)}</h1><small>${esc(h.borough)} · Age ${esc(p.age)} · ${h.zips.length} ZIP${h.zips.length === 1 ? '' : 's'}</small></div></div>
        <p class="bio">${fill(p.bio)}</p>
        <div class="tags">${hashtags(code).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        <div class="panel"><h4>Looking for</h4>${esc(p.look)}</div>
        ${p.pr.map(([q, a]) => `<div class="panel"><h4>${esc(q.replace(/:$/, ''))}</h4>${fill(a)}</div>`).join('')}
        <div class="panel"><h4><span class="mark up">▲</span>Green flags</h4>${fill(p.green)}</div>
        <div class="panel"><h4><span class="mark down">▼</span>Red flags</h4>${fill(p.red)}</div>
        ${match && why.length ? `<div class="panel"><h4>Why it works</h4><ul class="why">${why.map((w) => `<li>${esc(w.text)}</li>`).join('')}</ul></div>` : ''}
        ${match ? `<div class="panel"><h4>How they score for you</h4>${barsHTML(code)}</div>` : ''}
        <h3 class="sec">The data</h3>
        ${deepDive(code)}
        <div class="panel"><h4>${esc(p.story[0])}</h4>${fill(p.story[1])}<p class="fine">Story facts are still being fact-checked.</p></div>
        ${match ? startLooking(code) : ''}
        ${creditsHTML(code)}
        <p class="fine center">Every number is cited or left blank. Not affiliated with the MTA, HPD, or any landlord. <button class="link" data-act="sources">Data sources</button></p>
      </div>`;
  }

  function startLooking(code) {
    const h = BY[code], p = PROF[code], t = L.tokens(h);
    const q = encodeURIComponent(`apartments for rent ${p.q}`);
    const near = h.lines.length ? `Start near the <b>${esc(h.lines.join(' '))}</b> (${h.stations} station${h.stations === 1 ? '' : 's'}).` : 'No subway here. Look near buses, rail or the ferry.';
    const rent = h.rent_typical == null ? 'No rent data for this area.' : `Typical rent is <b>${t.rent}</b>. Zillow index, a median across ${h.rent_zip_count} of ${h.zips.length} ZIPs, not a quote.`;
    return `<div class="panel"><h4>Where to start looking</h4>
      <p>${near} ${rent}</p><p style="margin-top:8px">ZIPs: <b>${h.zips.join(', ')}</b></p>
      <div class="links">
        <a class="a-btn" href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">Listings in ${esc(p.q.replace(/ (Brooklyn|Bronx|Queens|Manhattan|Staten Island)$/, ''))}${ICON.out}</a>
        <a class="a-btn" href="https://streeteasy.com/" target="_blank" rel="noopener">StreetEasy${ICON.out}</a>
        <a class="a-btn" href="https://hpdonline.nyc.gov/hpdonline/" target="_blank" rel="noopener">Building violations (HPD)${ICON.out}</a>
      </div><p class="fine">Look up the building before you sign. The landlord won't bring it up.</p></div>`;
  }

  function openProfile(code) {
    openSheet(`${profileBody(code, false)}<div class="sheet-cta row"><button class="btn ghost" data-act="sheet-pass">${ICON.x}Pass</button><button class="btn primary" data-act="sheet-like">${ICON.check}Like</button></div>`, 'profile', true);
  }

  // match: a black screen, one line, the borough bullet
  function openMatch(code) {
    const h = BY[code], p = PROF[code], total = S.scores[code].total;
    openSheet(`<div class="match-screen">
        <div class="ms-mid">
          ${bullet(h.borough, 'xl')}
          <p class="ms-k">It's a match</p>
          <h2>${esc(p.d)}</h2>
          <p class="ms-pct"><b>${total}%</b> compatible</p>
        </div>
        <div class="ms-cta">
          <button class="btn primary block" data-act="chat" data-code="${code}" data-from="match">Send a message</button>
          <button class="btn ghost block" data-act="match-profile" data-code="${code}">See the profile</button>
          <button class="link" data-act="match-next">${S.idx + 1 >= S.deck.length ? 'See all matches' : 'Keep swiping'}</button>
        </div>
      </div>`, 'match', true, 'black');
  }
  function openMatchProfile(code) {
    openSheet(`${profileBody(code, true)}<div class="sheet-cta"><button class="btn primary block" data-act="chat" data-code="${code}" data-from="match">Send a message</button><button class="btn ghost block" data-act="match-next">${S.idx + 1 >= S.deck.length ? 'See all matches' : 'Keep swiping'}</button></div>`, 'match', true);
  }

  function openReject(code) {
    const h = BY[code], p = PROF[code], total = S.scores[code].total, why = L.whyNo(h, U, 3);
    openSheet(`<div class="result"><p class="kicker">${bullet(h.borough, 'sm')}Swiped left on you</p><h2>${esc(p.d)} passed.</h2>
      <p class="r-line">${esc(p.rej)}</p>
      ${why.length ? `<h4>The reasons</h4><ul class="why">${why.map((w) => `<li>${esc(w.text)}</li>`).join('')}</ul>` : '<p class="r-line">No dealbreaker. Just no spark.</p>'}
      <p class="score"><b>${total}%</b> compatible. They needed ${L.MATCH_AT}%.</p></div>
      <div class="sheet-cta"><button class="btn primary block" data-act="rej-next">Next</button></div>`, 'reject');
  }

  function openRegret(code) {
    const h = BY[code], p = PROF[code], total = S.scores[code].total, why = L.whyYes(h, U, 3);
    openSheet(`<div class="result"><p class="kicker">${bullet(h.borough, 'sm')}Hold on</p><h2>${esc(p.d)} was into you.</h2>
      <p class="r-line">${esc(p.reg)}</p>
      ${why.length ? `<h4>Why it could work</h4><ul class="why">${why.map((w) => `<li>${esc(w.text)}</li>`).join('')}</ul>` : ''}
      <p class="score"><b>${total}%</b> compatible.</p></div>
      <div class="sheet-cta row"><button class="btn ghost" data-act="keepno" data-code="${code}">Still no</button><button class="btn primary" data-act="reconsider" data-code="${code}">Fine, yes</button></div>`, 'regret');
  }

  // ------------------------------------------------------------------ chat with a match
  const CHAT = window.NYC_CHAT;
  const CHAT_KEY = 'swiperight-nyc.chats.v1';   // { [uhf code]: { ts, msgs: [{ role: 'user'|'model', text }] } }
  let chats = {};
  try { chats = JSON.parse(localStorage.getItem(CHAT_KEY) || '{}') || {}; } catch (e) { /* private mode */ }
  const saveChats = () => { try { localStorage.setItem(CHAT_KEY, JSON.stringify(chats)); } catch (e) { /* ignore */ } };
  let chatCode = null, chatFrom = null, chatHist = [], chatBusy = false;

  function bubble(role, text) { return `<div class="msg ${role}">${esc(role === 'them' ? noEmoji(text) : text)}</div>`; }
  function openChat(code, from) {
    const p = PROF[code], h_ = BY[code], total = (S ? S.scores[code] : L.score(h_, U)).total;
    chatCode = code; chatFrom = from;
    chatHist = (chats[code] || { msgs: [] }).msgs;
    openSheet(`<div class="chead"><button class="ibtn" data-act="chat-back" aria-label="Back">${ICON.back}</button><div class="av">${thumb(code)}</div><div class="t"><strong>${esc(p.d)}</strong><small>${total}% compatible · AI playing a neighborhood</small></div></div>
      <div class="chat-log" id="chat-log" aria-live="polite"><div class="matchcard"><p class="kicker">${bullet(h_.borough, 'sm')}Matched</p><p>Ask about rent, rats, the commute, or what it's really like before you sign.</p><div class="tiles"><div class="tile"><small>Rent</small><b>${esc(rentShort(h_))}</b></div><div class="tile"><small>${U.work === 'remote' ? 'Stations' : 'To work'}</small><b>${U.work === 'remote' ? h_.stations : esc(L.rawValue('commute', h_, U))}</b></div><div class="tile"><small>Rat signs</small><b>${h_.rat_active_pct == null ? 'n/a' : h_.rat_active_pct.toFixed(0) + '%'}</b></div></div></div>${bubble('them', `Hey ${U.name}. ${p.tag}`)}${chatHist.map((m) => bubble(m.role === 'model' ? 'them' : 'me', m.text)).join('')}</div>
      <div class="qchips"><button data-q="Best coffee spot?">Coffee</button><button data-q="What's the typical rent?">Rent</button><button data-q="How is the commute?">Commute</button><button data-q="Any rat problems?">Rats</button></div>
      <form class="chat-form" id="chat-form"><input id="chat-in" autocomplete="off" maxlength="300" placeholder="Message ${esc(p.d)}" aria-label="Message"><button class="send" type="submit" aria-label="Send">${ICON.up}</button></form>`, 'chat', true);
    $('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
    const log = $('#chat-log'); log.scrollTop = log.scrollHeight;
    $('#chat-in').focus({ preventScroll: true });
  }
  async function sendChat() {
    const input = $('#chat-in'), log = $('#chat-log'), text = input.value.trim();
    if (!text || chatBusy) return;
    const code = chatCode, total = (S ? S.scores[code] : L.score(BY[code], U)).total;
    input.value = ''; chatBusy = true;
    chatHist.push({ role: 'user', text });
    chats[code] = { ts: Date.now(), msgs: chatHist }; saveChats();
    log.insertAdjacentHTML('beforeend', bubble('me', text) + '<div class="msg them typing" id="typing">…</div>');
    log.scrollTop = log.scrollHeight;
    try {
      const reply = noEmoji(await CHAT.send(code, U, total, chatHist));
      chatHist.push({ role: 'model', text: reply });
      chats[code].ts = Date.now(); saveChats();
      if (chatCode === code && $('#typing')) $('#typing').outerHTML = bubble('them', reply);
    } catch (err) {
      chatHist.pop(); if (!chatHist.length) delete chats[code]; saveChats();
      if ($('#typing')) $('#typing').outerHTML = `<div class="msg err">${esc(err.message)}</div>`;
    }
    chatBusy = false;
    const l = $('#chat-log'); if (l) l.scrollTop = l.scrollHeight;
  }

  // ------------------------------------------------------------------ tabs: Swipe / Matches / Chats
  const matchRow = (c, right, sub, act = 'view', top = false) => `<button class="match-row${top ? ' top' : ''}" data-act="${act}" data-code="${c}" data-from="view"><div class="th">${thumb(c)}</div><div class="mr-t"><b>${esc(PROF[c].d)}</b><span>${sub}</span></div><div class="pc">${right}</div></button>`;

  function showChats() {
    closeSheet(); view = 'chats'; setTop({ back: false, right: meBtn() });
    const codes = Object.keys(chats).filter((c) => PROF[c] && chats[c].msgs.length).sort((a, b) => chats[b].ts - chats[a].ts);
    screen(`<div class="res-hero"><p class="kicker">Chats</p><h1>Messages.</h1></div>
      ${codes.length ? `<div class="stack">${codes.map((c) => { const last = chats[c].msgs[chats[c].msgs.length - 1]; return matchRow(c, bullet(BY[c].borough, 'sm'), (last.role === 'user' ? 'You: ' : '') + esc(noEmoji(last.text)), 'chat'); }).join('')}</div>`
        : '<p class="q-sub">Nothing yet. Match with a neighborhood and say something.</p>'}`);
    setTabs('chats');
  }
  function sortedMatches(r) {
    return Object.keys(r).filter((c) => r[c].accepted && r[c].dir !== 'nope').sort((a, b) => r[b].total - r[a].total);
  }
  function showMatchesTab() {
    if (S && S.idx >= S.deck.length) { showResults(); return setTabs('matches'); }
    const r = S ? S.results : {}, matches = sortedMatches(r);
    closeSheet(); view = 'matches'; setTop({ back: false, right: meBtn() });
    screen(`<div class="res-hero"><p class="kicker">Matches</p><h1>${matches.length ? matches.length + ' so far.' : 'None yet.'}</h1></div>
      ${matches.length ? `<div class="stack">${matches.map((c) => matchRow(c, r[c].total + '%', esc(PROF[c].tag))).join('')}</div>`
        : '<p class="q-sub">Keep swiping. Somebody out there has a short commute.</p>'}`);
    setTabs('matches');
  }
  function goTab(tab) {
    if (tab === 'chats') return showChats();
    if (tab === 'matches') return showMatchesTab();
    if (S && S.idx < S.deck.length) return renderDeck();
    startDeck();
  }

  // ------------------------------------------------------------------ results
  function showResults() {
    closeSheet(); view = 'results'; setTop({ back: false, right: meBtn() });
    const r = S.results, matches = sortedMatches(r);
    const rejected = Object.keys(r).filter((c) => !r[c].accepted && r[c].dir !== 'nope');
    const gotAway = Object.keys(r).filter((c) => r[c].accepted && r[c].dir === 'nope');
    if (!matches.length) {
      screen(`<div class="single"><p class="kicker">End of the line</p><h1 class="q-title">Still single.</h1>
        <p class="q-sub">${rejected.length ? `${rejected.length} said no. ` : ''}You passed on the rest. Rent is still high, the rats are thriving, and the L is delayed.</p>
        <p class="q-sub">Loosen one dealbreaker. Even Park Slope compromised once.</p>
        <div class="q-actions"><button class="btn primary block" data-act="again">Swipe again</button><button class="btn ghost block" data-act="refine">Change my answers</button></div></div>`);
      return setTabs('matches');
    }
    const chips = (list) => list.map((c) => `<span class="tag">${esc(PROF[c].d)} · ${r[c].total}%</span>`).join('');
    screen(`<div class="res-hero"><p class="kicker">End of the line</p><h1>${matches.length === 1 ? 'One match.' : matches.length + ' matches.'}</h1><p class="q-sub">Best fit: <b>${esc(PROF[matches[0]].d)}</b>, at ${r[matches[0]].total}%.</p></div>
      <div class="stack">${matches.map((c, i) => matchRow(c, r[c].total + '%', esc(PROF[c].tag), 'view', i === 0)).join('')}</div>
      ${rejected.length ? `<h4 class="list-h">They passed</h4><div class="tagrow">${chips(rejected)}</div>` : ''}
      ${gotAway.length ? `<h4 class="list-h">You passed. They wouldn't have.</h4><div class="tagrow">${chips(gotAway)}</div>` : ''}
      <div class="q-actions"><button class="btn primary block" data-act="again">Swipe again</button><button class="btn ghost block" data-act="refine">Change my answers</button></div>`);
    setTabs('matches');
  }

  // ------------------------------------------------------------------ sources + popovers
  function openSources() {
    const stash = sheetWrap.hidden ? null : { html: sheet.innerHTML, mode: sheetMode, cls: sheet.className, top: sheet.scrollTop };
    const src = Object.values(META.sources);
    openSheet(`<div class="sheet-body"><p class="kicker">Data sources</p><h2>Where the numbers come from.</h2>
      <p class="bio">Pulled once from public data and saved in this page. Nothing is fetched while you swipe. Last pulled <b>${META.data_pulled_at}</b>.</p>
      ${src.map((s) => `<div class="qa"><small>${esc(s.dataset)}</small><p>${esc(s.label)}</p><p class="fine">${esc(s.note)}</p></div>`).join('')}
      <div class="qa"><small>Windows</small><p class="fine">${Object.entries(META.windows).map(([k, v]) => `<b>${esc(k)}</b>: ${esc(v)}`).join('<br>')}</p></div>
      <div class="qa"><small>How commute is estimated</small><p class="fine">${esc(META.commute_method)}</p></div>
      <p class="fine">Neighborhoods are the 42 United Hospital Fund (UHF) areas used by NYC Health. Ranks compare these 42 areas only. ${META.nulls.length} values are missing and shown as "n/a", never guessed. Profile jokes are not data.</p></div>
      <div class="sheet-cta"><button class="btn primary block" data-act="sheet-x">Close</button></div>`, 'sources', true);
    sheetStash = stash;
  }

  function showPop(target, f, code) {
    const d = L.describe(f, BY[code], U);
    pop.innerHTML = `<b>${esc(d.title)}</b>${esc(d.what)}${d.rank ? `<small>Rank: ${esc(d.rank)}</small>` : ''}<small>Source: ${esc(d.source)}</small><small>${esc(d.note || '')}</small>`;
    pop.hidden = false;
    const a = app.getBoundingClientRect(), r = target.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    let left = r.left - a.left + r.width / 2 - pw / 2; left = Math.max(10, Math.min(a.width - pw - 10, left));
    let top = r.bottom - a.top + 8; if (top + ph > a.height - 10) top = r.top - a.top - ph - 8;
    pop.style.left = left + 'px'; pop.style.top = Math.max(10, top) + 'px';
  }
  function hidePop() { pop.hidden = true; }

  // ------------------------------------------------------------------ events
  app.addEventListener('click', (e) => {
    const t = e.target;
    const stat = t.closest('[data-stat]');
    if (stat) { e.stopPropagation(); return showPop(stat, stat.dataset.stat, stat.dataset.code); }
    if (!t.closest('#pop')) hidePop();

    const tap = t.closest('[data-tap]');
    if (tap && S) {
      const card = tap.closest('.card'), code = card.dataset.code;
      const nSlides = mediaList(code).length;
      S.photo[code] = (S.photo[code] + Number(tap.dataset.tap) + nSlides) % nSlides;
      $('[data-slide]', card).innerHTML = photo(code, S.photo[code]);
      $$('.bars i', card).forEach((b, i) => b.classList.toggle('on', i === S.photo[code]));
      return;
    }

    const qc = t.closest('[data-q]');
    if (qc && $('#chat-in')) { $('#chat-in').value = qc.dataset.q; return sendChat(); }
    const imp = t.closest('[data-imp]');
    if (imp) { U.imp[imp.dataset.imp] = Number(imp.dataset.v); $$('button', imp.parentElement).forEach((b) => b.setAttribute('aria-pressed', String(b === imp))); return; }
    const vibe = t.closest('[data-vibe]');
    if (vibe) return pickAndGo(() => { U.vibe = Number(vibe.dataset.vibe); }, vibe);
    const bud = t.closest('[data-budget]');
    if (bud) return pickAndGo(() => { U.budget = bud.dataset.budget; }, bud);
    const work = t.closest('[data-work]');
    if (work) return pickAndGo(() => { U.work = work.dataset.work; }, work);

    const tab = t.closest('[data-tab]');
    if (tab) return goTab(tab.dataset.tab);

    const act = t.closest('[data-act]'); if (!act) return;
    const a = act.dataset.act, code = act.dataset.code;
    switch (a) {
      case 'start': S = null; return showStep(QUICK, 0);
      case 'quick': return showLoading();
      case 'next': return nextStep();
      case 'refine': closeSheet(); return showStep(REFINE, 0);
      case 'me': return showMe();
      case 'resume': return renderDeck();
      case 'deck': case 'again': return startDeck();
      case 'sources': return openSources();
      case 'nope': case 'like': return swipeButton(a);
      case 'view': return openSheet(`${profileBody(code, true)}<div class="sheet-cta"><button class="btn primary block" data-act="chat" data-code="${code}" data-from="view">Send a message</button><button class="btn ghost block" data-act="sheet-x">Back</button></div>`, 'view', true);
      case 'undo': return undoSwipe();
      case 'info': return S && S.deck[S.idx] && openProfile(S.deck[S.idx]);
      case 'sheet-pass': closeSheet(); return swipeButton('nope');
      case 'sheet-like': closeSheet(); return swipeButton('like');
      case 'match-profile': return openMatchProfile(code);
      case 'chat': return openChat(code, act.dataset.from);
      case 'chat-back': return chatFrom === 'match' ? closeAndAdvance() : closeSheet();
      case 'sheet-x': {
        if (sheetMode === 'sources' && sheetStash) {
          const st = sheetStash; sheetStash = null; sheetMode = st.mode;
          sheet.className = st.cls; sheet.innerHTML = st.html; sheet.scrollTop = st.top; return;
        }
        if (sheetMode === 'match' || sheetMode === 'reject') return closeAndAdvance();
        if (sheetMode === 'chat') return chatFrom === 'match' ? closeAndAdvance() : closeSheet();
        if (sheetMode === 'regret') return keepNo(S.deck[S.idx]);
        return closeSheet();
      }
      case 'match-next': case 'rej-next': return closeAndAdvance();
      case 'reconsider': { S.reconsidered.add(code); closeSheet(); return onSwipe(code, 'like'); }
      case 'keepno': return keepNo(code);
    }
  });
  $('#scrim').addEventListener('click', () => { const x = $('[data-act="sheet-x"]', sheet); if (x) x.click(); });
  btnBack.addEventListener('click', () => {
    if (view === 'step') {
      if (step > 0) return showStep(flow, step - 1);
      return flow === REFINE ? showMe() : showWelcome();
    }
    if (view === 'me') return S && S.idx < S.deck.length ? renderDeck() : S ? showResults() : showWelcome();
    showWelcome();
  });

  function keepNo(code) {
    S.results[code] = { dir: 'nope', accepted: true, total: S.scores[code].total };
    closeSheet(); advance(); toast(`Passed on ${PROF[code].d}`, true);
  }
  function closeAndAdvance() { closeSheet(); advance(); }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !sheetWrap.hidden) { const x = $('[data-act="sheet-x"]', sheet); if (x) x.click(); return; }
    if (!S || !$('#deck') || !sheetWrap.hidden || e.target.closest('input')) return;
    if (e.key === 'ArrowRight') swipeButton('like');
    else if (e.key === 'ArrowLeft') swipeButton('nope');
    else if (e.key === 'z' || e.key === 'Backspace') undoSwipe();
  });

  showWelcome();
})();
