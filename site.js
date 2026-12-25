(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

  const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
  const pick = list => list[rand(0, list.length - 1)];
  const icon = name => `<svg class="i"><use href="#i-${name}"/></svg>`;

  // only ticks while el is on screen and the tab is in front
  function loop(el, ms, fn) {
    if (reduceMotion || !el) return;
    let timer = null;
    let onScreen = false;
    const sync = () => {
      const run = onScreen && !document.hidden;
      if (run && !timer) timer = setInterval(fn, ms);
      if (!run && timer) { clearInterval(timer); timer = null; }
    };
    new IntersectionObserver(entries => {
      onScreen = entries[0].isIntersecting;
      sync();
    }, { rootMargin: '-8% 0px' }).observe(el);
    document.addEventListener('visibilitychange', sync);
  }

  function swapText(el, text) {
    if (!el || el.textContent === String(text)) return;
    if (reduceMotion) { el.textContent = text; return; }
    el.classList.add('swap');
    setTimeout(() => { el.textContent = text; el.classList.remove('swap'); }, 240);
  }

  function setTheme(theme, remember) {
    root.dataset.theme = theme;
    const meta = $('#themeColor');
    if (meta) meta.content = theme === 'dark' ? '#0b0b0c' : '#ffffff';
    if (remember) { try { localStorage.setItem('wikiscout_theme', theme); } catch (e) {} }
  }

  $('#themeBtn')?.addEventListener('click', () => {
    setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true);
  });

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    let saved = null;
    try { saved = localStorage.getItem('wikiscout_theme'); } catch (err) {}
    if (saved !== 'light' && saved !== 'dark') setTheme(e.matches ? 'dark' : 'light', false);
  });

  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('is-stuck', window.scrollY > 4);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  const menuBtn = $('#menuBtn');
  const menu = $('#mobileMenu');
  const setMenu = open => {
    menu.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  matchMedia('(min-width: 961px)').addEventListener('change', e => { if (e.matches) setMenu(false); });

  if (reduceMotion || !('IntersectionObserver' in window)) {
    $$('.reveal').forEach(el => el.classList.add('in'));
  } else {
    const seen = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        seen.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach(el => seen.observe(el));
  }

  // live latency, straight from the mirror
  const MIRROR = { ftc: 'ftcapi.org', frc: 'frcapi.org' };
  const latCache = {};
  let latProgram = 'ftc';

  function fetchLatency(program) {
    if (!latCache[program]) {
      const opts = 'timeout' in AbortSignal ? { signal: AbortSignal.timeout(10000) } : {};
      latCache[program] = fetch(`https://${MIRROR[program]}/v1/latency?program=${program}`, opts)
        .then(res => {
          if (!res.ok) throw new Error(`latency ${res.status}`);
          return res.json();
        });
      latCache[program].catch(() => { delete latCache[program]; });
    }
    return latCache[program];
  }

  const ms = n => (n == null ? '–' : n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)));

  function niceMax(value) {
    const steps = [10, 20, 50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000];
    return steps.find(s => s >= value) || Math.ceil(value / 1000) * 1000;
  }

  function drawLatency(data) {
    const first = data.series?.first || [];
    const ours = data.series?.ours || [];
    const svg = $('#latChart');
    if (!first.length || !ours.length) { svg.replaceChildren(); return false; }

    // scale to p95 so one slow minute doesn't flatten everything else
    const sorted = first.map(p => p.p50).sort((a, b) => a - b);
    const top = niceMax(sorted[Math.floor(sorted.length * 0.95)] * 1.15);
    const W = 600, H = 180;
    const t0 = Math.min(first[0].t, ours[0].t);
    const t1 = Math.max(first[first.length - 1].t, ours[ours.length - 1].t);
    const x = t => ((t - t0) / (t1 - t0 || 1)) * W;
    const y = v => H - (Math.min(v, top) / top) * (H - 6) - 1;
    const line = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.p50).toFixed(1)}`).join('');

    const firstLine = line(first);
    svg.innerHTML =
      `<path class="grid" d="M0,${y(top)}H${W}M0,${y(top / 2)}H${W}M0,${H - 1}H${W}"/>` +
      `<path class="a-first" d="${firstLine}L${x(first[first.length - 1].t).toFixed(1)},${H}L${x(first[0].t).toFixed(1)},${H}Z"/>` +
      `<path class="s-first" d="${firstLine}"/>` +
      `<path class="s-ours" d="${line(ours)}"/>`;

    $('#latY').innerHTML = [top, top / 2, 0]
      .map(v => `<span style="top:${(y(v) / H) * 100}%">${v}${v ? ' ms' : ''}</span>`).join('');
    return true;
  }

  function showLatency(program) {
    latProgram = program;
    $$('#lat [data-program]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.program === program)));
    $('#latOursHost').textContent = MIRROR[program];
    const state = $('#latState');

    fetchLatency(program).then(data => {
      if (latProgram !== program) return;
      const s = data.summary || {};
      $('#latFirst').textContent = ms(s.first?.p50);
      $('#latOurs').textContent = ms(s.ours?.p50);
      $('#latFirst90').textContent = s.first?.p90 == null ? '–' : `${ms(s.first.p90)} ms`;
      $('#latOurs90').textContent = s.ours?.p90 == null ? '–' : `${ms(s.ours.p90)} ms`;
      const speedup = s.speedup ?? (s.first?.p50 && s.ours?.p50 ? s.first.p50 / s.ours.p50 : null);
      $('#latSpeed').textContent = speedup == null ? '–' : speedup >= 10 ? String(Math.round(speedup)) : speedup.toFixed(1);
      const drawn = drawLatency(data);
      state.hidden = drawn;
      if (!drawn) state.innerHTML = '<span>No measurements in the last hour.</span>';
      $('#lat').classList.add('is-live');
      $('#lat').classList.remove('is-down');
    }).catch(() => {
      if (latProgram !== program) return;
      ['#latFirst', '#latOurs', '#latSpeed', '#latFirst90', '#latOurs90'].forEach(id => { $(id).textContent = '–'; });
      $('#latChart').replaceChildren();
      $('#latY').replaceChildren();
      state.hidden = false;
      state.innerHTML = `<span>The live measurements could not be loaded just now. They are always on show at <a href="https://${MIRROR[program]}" target="_blank" rel="noopener">${MIRROR[program]}</a>.</span>`;
      $('#lat').classList.remove('is-live');
      $('#lat').classList.add('is-down');
    });
  }

  if ($('#lat')) {
    $$('#lat [data-program]').forEach(btn => btn.addEventListener('click', () => showLatency(btn.dataset.program)));
    showLatency('ftc');

    // hero number is a typical value until the real one lands
    fetchLatency('ftc').then(data => {
      const p50 = data.summary?.ours?.p50;
      if (p50 == null) return;
      $('[data-lat="hero"]').textContent = ms(p50);
      const note = $('#heroLatNote');
      note.textContent = 'Median response over the last hour from the';
      note.insertAdjacentHTML('beforebegin', '<span class="live-dot" aria-hidden="true"></span>');
    }).catch(() => {});
  }

  const ticks = $('#pollTicks');
  if (ticks) {
    const SLOTS = 48, HOT_FROM = 27;
    let html = '';
    for (let i = 0; i < SLOTS; i++) {
      const cls = i === SLOTS - 1 ? 'hit' : i >= HOT_FROM ? 'hot' : i % 6 === 2 ? '' : 'gap';
      html += `<i class="${cls}"></i>`;
    }
    ticks.innerHTML = html;
  }

  // hero dashboard, a fake event that plays itself
  function dashboard() {
    const upEl = $('#dUp');
    if (!upEl) return;
    const recentEl = $('#dRecent');
    const ranksEl = $('#dRanks');
    const YOU = '9415';
    const NUMBERS = [YOU, '5962', '6699', '7897', '8101', '11175', '12591', '13076', '15295', '14091', '13247', '17017',
      '20032', '22349', '7898', '18457', '8962', '7896', '16340', '10331', '21087', '9281', '22351', '16072'];
    const VISIBLE_RANKS = 7;
    const MATCH_GAP_MIN = 7;

    let teams, upcoming, results, nextQ, clock, entries;
    const rowEls = new Map();

    const timeLabel = mins => {
      const h = Math.floor(mins / 60) % 24;
      return `~${((h + 11) % 12) + 1}:${String(mins % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    };

    // withYou undefined = give 9415 a match whenever they have none queued
    function draft(withYou) {
      const busy = new Set(upcoming.length ? upcoming[upcoming.length - 1].all : []);
      const pool = NUMBERS.filter(n => !busy.has(n) && n !== YOU).sort(() => Math.random() - 0.5);
      const four = pool.slice(0, 4);
      if (withYou ?? (!upcoming.some(m => m.all.includes(YOU)) && !busy.has(YOU))) four[rand(0, 3)] = YOU;
      const match = { q: nextQ++, time: timeLabel(clock), red: four.slice(0, 2), blue: four.slice(2), all: four };
      clock += MATCH_GAP_MIN;
      return match;
    }

    function play(match) {
      const score = side => Math.round(side.reduce((sum, n) => sum + teams[n].rating, 0) * (0.82 + Math.random() * 0.36));
      match.r = score(match.red);
      match.b = score(match.blue);
      if (match.r === match.b) match.r += 1;
      const redWon = match.r > match.b;
      for (const n of match.red) { teams[n].gp++; teams[n][redWon ? 'w' : 'l']++; teams[n].pts += match.r; }
      for (const n of match.blue) { teams[n].gp++; teams[n][redWon ? 'l' : 'w']++; teams[n].pts += match.b; }
      results.unshift(match);
    }

    const ranked = () => Object.values(teams).sort((a, b) =>
      (b.gp ? b.w / b.gp : 0) - (a.gp ? a.w / a.gp : 0) || b.w - a.w || (b.gp ? b.pts / b.gp : 0) - (a.gp ? a.pts / a.gp : 0));

    const chip = n => `<span class="tn${n === YOU ? ' you' : ''}">${n}</span>`;

    function upcomingCard(m) {
      const el = document.createElement('div');
      el.className = 'mc' + (m.all.includes(YOU) ? ' mine' : '');
      el.innerHTML = `<div class="mc-top"><b>Qualifier ${m.q}</b><span>${m.time}</span></div>` +
        `<div class="ally">${m.red.map(chip).join('')}</div><div class="ally b">${m.blue.map(chip).join('')}</div>`;
      return el;
    }

    function resultCard(m) {
      const el = document.createElement('div');
      const mine = m.all.includes(YOU);
      const won = mine && (m.red.includes(YOU) ? m.r > m.b : m.b > m.r);
      el.className = 'rc' + (mine ? ' mine' : '');
      el.innerHTML = `<div class="mc-top"><b>Q${m.q}</b>${mine ? `<span class="pill ${won ? 'pill-green' : 'pill-red'}">${won ? 'Win' : 'Loss'}</span>` : '<span>Final</span>'}</div>` +
        `<div class="ally${m.r < m.b ? ' lost' : ''}">${m.red.map(chip).join('')}<span class="sc">${m.r}</span></div>` +
        `<div class="ally b${m.b < m.r ? ' lost' : ''}">${m.blue.map(chip).join('')}<span class="sc">${m.b}</span></div>`;
      return el;
    }

    function renderRanks(animate) {
      const order = ranked().slice(0, VISIBLE_RANKS);
      const before = new Map();
      if (animate) rowEls.forEach((el, n) => { if (el.isConnected) before.set(n, el.getBoundingClientRect().top); });
      const frag = document.createDocumentFragment();
      order.forEach((t, i) => {
        let el = rowEls.get(t.n);
        if (!el) { el = document.createElement('div'); rowEls.set(t.n, el); }
        el.className = 'rk-row' + (t.n === YOU ? ' you' : '');
        el.dataset.rank = i + 1;
        el.innerHTML = `<span>${i + 1}</span><span>${t.n}</span><span>${t.w}</span><span>${t.l}</span><span>0</span><span>${t.gp}</span>`;
        frag.appendChild(el);
      });
      ranksEl.replaceChildren(frag);
      if (!animate) return;
      for (const t of order) {
        const el = rowEls.get(t.n);
        const was = before.get(t.n);
        const now = el.getBoundingClientRect().top;
        if (was == null) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
        else if (Math.abs(was - now) > 1) el.animate([{ transform: `translateY(${was - now}px)` }, { transform: 'none' }], { duration: 520, easing: EASE });
      }
    }

    function renderStats() {
      const order = ranked();
      const me = teams[YOU];
      $('#dRank').textContent = `#${order.findIndex(t => t.n === YOU) + 1}`;
      $('#dRecord').textContent = `${me.w}–${me.l}–0 record`;
      $('#dPlayed').textContent = me.gp;
      $('#dEntries').textContent = entries;

      const mineIdx = upcoming.findIndex(m => m.all.includes(YOU));
      if (mineIdx >= 0) {
        const mins = 2 + mineIdx * MATCH_GAP_MIN;
        $('#dNext').textContent = `Next up: Q${upcoming[mineIdx].q}`;
        $('#dBannerLabel').textContent = mineIdx === 0 ? 'Queue now' : mineIdx === 1 ? 'Queuing soon' : 'Next match';
        $('#dBanner').innerHTML = `Q<span class="b-long">ualifier </span>${upcoming[mineIdx].q} in ~${mins} min`;
      }

      const scores = results.flatMap(m => [m.r, m.b]);
      const avg = list => Math.round(list.reduce((a, b) => a + b, 0) / (list.length || 1));
      const redAvg = avg(results.map(m => m.r));
      const blueAvg = avg(results.map(m => m.b));
      const redWins = results.filter(m => m.r > m.b).length;
      $('#dAvg').textContent = avg(scores);
      $('#dHigh').textContent = Math.max(...scores);
      $('#dLow').textContent = Math.min(...scores);
      $('#dCount').textContent = results.length;
      $('#dRedAvg').textContent = redAvg;
      $('#dBlueAvg').textContent = blueAvg;
      $('#dRedWins').textContent = redWins;
      $('#dBlueWins').textContent = results.length - redWins;
      $('#dAvgBar').style.flexBasis = `${(redAvg / (redAvg + blueAvg)) * 100}%`;
      $('#dWinBar').style.flexBasis = `${Math.max(8, Math.min(92, (redWins / results.length) * 100))}%`;
    }

    function start() {
      teams = {};
      for (const n of NUMBERS) teams[n] = { n, rating: n === YOU ? 86 : rand(34, 76), w: 0, l: 0, gp: 0, pts: 0 };
      upcoming = [];
      results = [];
      nextQ = 1;
      clock = 12 * 60 + 30;
      entries = 14;
      for (let i = 0; i < 12; i++) {
        const m = draft([1, 4, 7, 10].includes(i));
        upcoming = [m];
        play(m);
      }
      upcoming = [];
      for (let i = 0; i < 4; i++) upcoming.push(draft());
      upEl.replaceChildren(...upcoming.map(upcomingCard));
      recentEl.replaceChildren(...results.slice(0, 4).map(resultCard));
      rowEls.clear();
      renderRanks(false);
      renderStats();
    }

    function advance() {
      if (nextQ > 64) { start(); return; }
      const finished = upcoming.shift();
      play(finished);
      const added = draft();
      upcoming.push(added);
      if (entries < NUMBERS.length && Math.random() < 0.6) entries++;

      const leaving = upEl.firstElementChild;
      const gap = parseFloat(getComputedStyle(upEl).columnGap) || 0;
      const shift = leaving.getBoundingClientRect().width + gap;
      upEl.appendChild(upcomingCard(added));
      leaving.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'forwards' });
      upEl.animate([{ transform: 'none' }, { transform: `translateX(${-shift}px)` }], { duration: 620, easing: EASE })
        .onfinish = () => leaving.remove();

      const card = resultCard(finished);
      recentEl.prepend(card);
      const rowGap = parseFloat(getComputedStyle(recentEl).rowGap) || 0;
      recentEl.animate([{ transform: `translateY(${-(card.getBoundingClientRect().height + rowGap)}px)` }, { transform: 'none' }], { duration: 520, easing: EASE });
      card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520 });
      while (recentEl.children.length > 4) recentEl.lastElementChild.remove();

      renderRanks(true);
      renderStats();
    }

    start();
    loop($('.frame'), 4200, advance);
  }

  function scoutForm() {
    const typed = $('#typed');
    if (!typed) return;
    const SCOUTED = [
      { team: '5962', rank: 'Rank #1', start: 'Near goal', auto: '4', cycle: '3', drive: 'Mecanum', note: 'Fast cycle times, rarely misses from the near goal.' },
      { team: '6699', rank: 'Rank #2', start: 'Far goal', auto: '3', cycle: '3', drive: 'Swerve', note: 'Consistent auto, scores the preload plus two more.' },
      { team: '7897', rank: 'Rank #4', start: 'Near goal', auto: '2', cycle: '2', drive: 'Tank', note: 'Strong defence under pressure, a good alliance partner.' },
      { team: '8101', rank: 'Rank #5', start: 'Far goal', auto: '3', cycle: '2', drive: 'Mecanum', note: 'Parks every match and the driver stays calm in traffic.' },
    ];
    const HOLD_TICKS = 44;
    let index = 0, chars = 0, hold = 0, deleting = false;

    const fill = entry => {
      for (const key of ['start', 'auto', 'cycle', 'drive']) {
        const input = $(`[data-f="${key}"]`);
        const label = input.firstChild;
        if (label.nodeValue !== entry[key]) {
          input.classList.add('swap');
          setTimeout(() => { label.nodeValue = entry[key]; input.classList.remove('swap'); }, 240);
        }
        swapText($(`[data-p="${key}"]`), entry[key]);
      }
      swapText($('[data-p="team"]'), entry.team);
      swapText($('[data-p="rank"]'), entry.rank);
    };

    if (reduceMotion) { typed.textContent = SCOUTED[0].note; return; }

    loop($('#scouting'), 46, () => {
      const note = SCOUTED[index].note;
      if (!deleting) {
        if (chars < note.length) typed.textContent = note.slice(0, ++chars);
        else if (++hold > HOLD_TICKS) { deleting = true; hold = 0; }
      } else if (chars > 0) {
        chars = Math.max(0, chars - 3);
        typed.textContent = note.slice(0, chars);
      } else {
        deleting = false;
        index = (index + 1) % SCOUTED.length;
        fill(SCOUTED[index]);
      }
    });
  }

  function matchScouting() {
    const name = $('#msName');
    if (!name) return;
    const MATCHES = [
      { q: 30, r: 88, b: 132, red: ['13076', '6699'], blue: ['9415', '5962'],
        priv: 'Potential alliance partner. Auto complements ours well, they run the far side.',
        pub: 'Strong autonomous routine, consistently scores high. Fast cycle times averaging ~15 seconds.' },
      { q: 32, r: 76, b: 103, red: ['7897', '15295'], blue: ['9415', '8101'],
        priv: 'Watch their endgame, they sometimes miss the park under pressure.',
        pub: 'Impressive endgame, both robots fully in base with seconds to spare.' },
      { q: 27, r: 121, b: 97, red: ['9415', '12591'], blue: ['11175', '14091'],
        priv: 'Good partner for eliminations if 5962 is taken. Ask about their far side auto.',
        pub: 'Reliable launcher, slowed down by defence in the last thirty seconds.' },
    ];
    let index = 0;
    const chips = list => list.map(n => `<span class="chip${n === '9415' ? ' you' : ''}">${n}</span>`).join('');
    const side = (el, label, score, list, lost) => {
      el.classList.toggle('lost', lost);
      el.innerHTML = `<small>${label}</small><b>${score}</b><div>${chips(list)}</div>`;
    };

    loop($('#match-scouting'), 5600, () => {
      index = (index + 1) % MATCHES.length;
      const m = MATCHES[index];
      const card = name.closest('.m-card');
      const parts = [$('.versus', card), $('#msPrivate'), $('#msPublic')];
      parts.forEach(el => el.classList.add('swap'));
      parts[0].style.transition = 'opacity 240ms';
      setTimeout(() => {
        name.textContent = `Qualifier ${m.q}`;
        side($('#msRed'), 'Red', m.r, m.red, m.r < m.b);
        side($('#msBlue'), 'Blue', m.b, m.blue, m.b < m.r);
        $('#msPrivate').textContent = m.priv;
        $('#msPublic').textContent = m.pub;
        parts.forEach(el => el.classList.remove('swap'));
      }, 260);
    });
  }

  function liveFeed() {
    const feed = $('#feed');
    if (!feed) return;
    const TEAMS = ['5962', '6699', '7897', '8101', '11175', '12591', '13076', '15295', '16072', '10331', '9281'];
    const SCOUTS = ['Brighton', 'William', 'Mihr', 'Charlie'];
    const ROWS = 6;
    let q = 33;
    let count = 142;
    const items = [];

    const opr = () => (36 + Math.random() * 12).toFixed(1);
    const makers = [
      () => ['check', `<b>Q${q++} completed</b> Red ${rand(72, 148)}, Blue ${rand(72, 148)}`],
      () => ['trophy', `<b>Rankings updated</b> ${pick(TEAMS)} moves to #${rand(2, 9)}`],
      () => { const from = opr(); return ['bars', `<b>Team ${pick(TEAMS)}</b> OPR rose from ${from} to ${(+from + 0.4 + Math.random() * 1.6).toFixed(1)}`]; },
      () => ['clock', `<b>Q${q + 1} queuing</b> Teams heading to the field`],
      () => ['edit', `<b>${pick(SCOUTS)} scouted ${pick(TEAMS)}</b> Entry synced to all devices`],
      () => ['layout', `<b>Trading card refreshed</b> Team ${pick(TEAMS)}`],
    ];

    const age = created => {
      const s = Math.round((Date.now() - created) / 1000);
      return s < 4 ? 'just now' : `${s}s ago`;
    };

    function add(animate, createdAt) {
      const [iconName, html] = pick(makers)();
      const el = document.createElement('div');
      el.className = 'ev';
      el.innerHTML = `${icon(iconName)}<p>${html}</p><time></time>`;
      const item = { el, created: createdAt || Date.now() };
      items.unshift(item);
      feed.prepend(el);
      if (animate) {
        const h = el.getBoundingClientRect().height;
        feed.animate([{ transform: `translateY(${-h}px)` }, { transform: 'none' }], { duration: 480, easing: EASE });
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480 });
      }
      while (items.length > ROWS + 1) items.pop().el.remove();
      for (const it of items) $('time', it.el).textContent = age(it.created);
    }

    for (let i = ROWS; i > 0; i--) add(false, Date.now() - i * 7000);

    loop($('#realtime'), 2600, () => {
      add(true);
      count += rand(1, 2);
      $('#feedCount').textContent = `${count} updates today`;
    });
  }

  function members() {
    const card = $('#members');
    if (!card) return;
    const chips = $$('.assign .chip', card);
    chips.forEach(chip => chip.insertAdjacentHTML('beforeend', icon('check')));
    chips.slice(0, 2).concat(chips[5], chips[12]).forEach(chip => chip.classList.add('done'));

    loop($('#team-members'), 1700, () => {
      const open = chips.filter(chip => !chip.classList.contains('done'));
      if (!open.length) { chips.forEach(chip => chip.classList.remove('done')); return; }
      if (Math.random() < 0.65) pick(open).classList.add('done');
    });
  }

  // rankings chart + trading card numbers wander a bit
  function drift() {
    const bars = $$('#distBars i');
    const shape = [14, 32, 58, 100, 84, 46, 22, 10];
    loop($('#rankings'), 3200, () => {
      bars.forEach((bar, i) => { bar.style.height = `${Math.max(6, Math.min(100, shape[i] + rand(-9, 9)))}%`; });
    });

    let oprValue = 48.2, avgValue = 142, high = 166;
    loop($('#trading-cards'), 4200, () => {
      oprValue = Math.max(46.5, Math.min(50.5, oprValue + (Math.random() - 0.45) * 0.8));
      avgValue = Math.max(138, Math.min(148, avgValue + rand(-1, 2)));
      if (Math.random() < 0.2) high += rand(1, 3);
      swapText($('#tcOpr'), oprValue.toFixed(1));
      swapText($('#tcAvg'), avgValue);
      swapText($('#tcHigh'), high);
    });
  }

  dashboard();
  scoutForm();
  matchScouting();
  liveFeed();
  members();
  drift();
})();
