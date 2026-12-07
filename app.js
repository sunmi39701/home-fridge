/* =========================================================
   우리집 냉장고 — 앱 로직
   · Supabase public.binder_state (id = 'home_fridge') 에 재고 저장
   · public.cube_inventory 를 읽어 오른쪽 냉동고에 큐브 재고 표시
   · 개인정보 없음 (품목 이름만)
   ========================================================= */
(() => {
  'use strict';

  const SUPABASE_URL = 'https://zmxbmyapzquqqnquoypk.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_wN82hV7R8YlYukhieM42XQ_gfwHWV05';
  const BINDER_URL = `${SUPABASE_URL}/rest/v1/binder_state`;
  const CUBE_URL = `${SUPABASE_URL}/rest/v1/cube_inventory`;
  const DOC_ID = 'home_fridge';
  const CUBE_APP = 'https://sunmi39701.github.io/cube-fridge/';
  const CACHE_KEY = 'home-fridge-cache-v1';
  const POLL_MS = 5000;

  /* ---------------- 구역 정의 ---------------- */
  const ZONES = [
    // 냉장실
    { id: 'f_shelf1', comp: 'fridge', label: '선반 1', kind: 'shelf', mount: 'fridgeMain' },
    { id: 'f_shelf2', comp: 'fridge', label: '선반 2', kind: 'shelf', mount: 'fridgeMain' },
    { id: 'f_shelf3', comp: 'fridge', label: '선반 3', kind: 'shelf', mount: 'fridgeMain' },
    { id: 'f_fresh_top', comp: 'fridge', label: '신선실 상', kind: 'drawer', mount: 'fridgeFresh' },
    { id: 'f_fresh_bot', comp: 'fridge', label: '신선실 하', kind: 'drawer', mount: 'fridgeFresh' },
    { id: 'f_door_l', comp: 'fridge', label: '왼쪽 도어포켓', kind: 'pocket', mount: 'fridgeDoorL' },
    { id: 'f_door_r', comp: 'fridge', label: '오른쪽 도어포켓', kind: 'pocket', mount: 'fridgeDoorR' },
    // 왼쪽 냉동고
    { id: 'fl_shelf', comp: 'freezerL', label: '본체 상단 선반', kind: 'shelf', mount: 'freezerLMain' },
    { id: 'fl_box1', comp: 'freezerL', label: 'Big Box 1', kind: 'bigbox', mount: 'freezerLMain' },
    { id: 'fl_box2', comp: 'freezerL', label: 'Big Box 2', kind: 'bigbox', mount: 'freezerLMain' },
    { id: 'fl_door_top', comp: 'freezerL', label: '도어 상단', kind: 'pocket', mount: 'freezerLDoor' },
    { id: 'fl_door_mid', comp: 'freezerL', label: '도어 중단', kind: 'pocket', mount: 'freezerLDoor' },
    { id: 'fl_door_bot', comp: 'freezerL', label: '도어 하단', kind: 'pocket', mount: 'freezerLDoor' },
    // 오른쪽 냉동고 (이유식)
    { id: 'fr_cube', comp: 'freezerR', label: '큐브 선반', kind: 'shelf', mount: 'freezerRMain', cube: true },
    { id: 'fr_box', comp: 'freezerR', label: 'Big Box', kind: 'bigbox', mount: 'freezerRMain' },
    { id: 'fr_door_top', comp: 'freezerR', label: '도어 상단', kind: 'pocket', mount: 'freezerRDoor' },
    { id: 'fr_door_mid', comp: 'freezerR', label: '도어 중단', kind: 'pocket', mount: 'freezerRDoor' },
    { id: 'fr_door_bot', comp: 'freezerR', label: '도어 하단', kind: 'pocket', mount: 'freezerRDoor' }
  ];

  const COMPS = {
    fridge: { label: '냉장실', sub: '상단 · 화이트 글래스', doors: ['doorFridgeL', 'doorFridgeR'] },
    freezerL: { label: '왼쪽 냉동고', sub: '하단 좌 · 웜그레이', doors: ['doorFreezerL'] },
    freezerR: { label: '오른쪽 냉동고', sub: '하단 우 · 이유식 전용', doors: ['doorFreezerR'] }
  };

  const ZONE_BY_ID = {};
  ZONES.forEach(z => { ZONE_BY_ID[z.id] = z; });

  /* 초기 예시 재고 (사진 기준) — DB 가 비어 있을 때만 사용 */
  const SEED_ITEMS = [
    ['f_shelf1', '김치·밑반찬 밀폐용기', 4, '통', '김치·나물·장아찌'],
    ['f_shelf1', '잼·소스병', 3, '병', ''],
    ['f_shelf2', '신선한 1A 우유', 1, '팩', ''],
    ['f_shelf2', '그릭요거트', 3, '개', ''],
    ['f_shelf2', '초록 소포장 팩', 3, '개', ''],
    ['f_shelf3', '계란', 1, '판', ''],
    ['f_shelf3', '더 슬로우 베이커리 박스', 1, '개', ''],
    ['f_fresh_top', '골드키위', 6, '개', ''],
    ['f_fresh_bot', '사과', 2, '개', ''],
    ['f_fresh_bot', '배', 1, '개', ''],
    ['f_door_l', '레몬즙(Polimoni)', 1, '병', ''],
    ['f_door_l', '소스·밀폐용기', 3, '개', ''],
    ['f_door_r', '피지오겔 마스크팩', 1, '박스', ''],
    ['f_door_r', '셀티(CELLTI) 유산균', 1, '박스', ''],
    ['f_door_r', '와이즈맘', 1, '박스', ''],
    ['f_door_r', '생수·음료수', 4, '병', ''],
    ['fl_door_top', '남해안 어린이 멸치', 1, '봉', ''],
    ['fl_door_top', '냉동 소분 팩', 2, '봉', ''],
    ['fl_door_mid', '어린이 밥새우', 1, '봉', ''],
    ['fl_door_mid', '지퍼백 소분', 2, '봉', ''],
    ['fl_door_bot', '냉동 바나나', 1, '팩', ''],
    ['fl_door_bot', '간식 팩', 2, '봉', ''],
    ['fl_shelf', '멸치·다시마 가루', 1, '통', ''],
    ['fl_shelf', '건어물 팩', 2, '팩', ''],
    ['fl_box1', '냉동 육류 소분', 3, '팩', ''],
    ['fl_box1', '생선 소분', 2, '팩', ''],
    ['fl_box2', '냉동 식재료 소분', 4, '팩', ''],
    ['fr_door_top', '유아식 간편식(레토르트)', 4, '팩', ''],
    ['fr_door_mid', '유아식 간편식', 3, '팩', ''],
    ['fr_door_bot', '이유식 소스·육수 팩', 2, '팩', ''],
    ['fr_box', '비상 냉동식품', 3, '팩', '']
  ];

  const NOTES_DEFAULT = {
    fr_door_mid: '큐브데이 스틱: 고구마·당근·가지·오이·새송이·애호박 — 낱개로 꺼내 쓰는 스틱큐브'
  };

  /* ---------------- 이모지 ---------------- */
  const EMOJI_RULES = [
    [/우유/, '🥛'], [/요거트|요구르트/, '🥣'], [/계란|달걀/, '🥚'], [/사과/, '🍎'], [/배(?!추)/, '🍐'],
    [/키위/, '🥝'], [/바나나/, '🍌'], [/김치|반찬|나물/, '🥬'], [/빵|베이커리/, '🍞'], [/멸치/, '🐟'],
    [/새우/, '🦐'], [/가루/, '🥄'], [/한우|육류|고기|닭/, '🥩'], [/생선|가자미|동태|연어/, '🐟'],
    [/마스크/, '🧖'], [/유산균|영양제|비타민/, '💊'], [/생수|음료|주스/, '💧'], [/레몬/, '🍋'],
    [/소스|양념|잼|장아찌/, '🫙'], [/용기|밀폐/, '🫙'], [/간식|과자|떡/, '🍪'], [/보리|쌀|곡류|오트/, '🌾'],
    [/호박/, '🎃'], [/두부/, '⬜'], [/유아식|이유식|레토르트/, '🍲'], [/스틱/, '🍢'], [/버섯/, '🍄'],
    [/오이/, '🥒'], [/당근/, '🥕'], [/브로콜리/, '🥦'], [/양파/, '🧅'], [/감자/, '🥔'], [/배추|청경채|시금치|아욱|케일/, '🥬'],
    [/비트/, '🟣'], [/콜리플라워/, '🥦'], [/메밀|면/, '🍜'], [/치즈/, '🧀'], [/버터/, '🧈'], [/어묵/, '🍥']
  ];
  function emojiFor(name) {
    for (const [re, em] of EMOJI_RULES) if (re.test(name)) return em;
    return '📦';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function shortName(name) {
    const n = String(name || '').replace(/\([^)]*\)/g, '').trim();
    return n.length > 6 ? n.slice(0, 6) : n;
  }

  /* ---------------- 상태 ---------------- */
  const state = {
    items: [],
    notes: Object.assign({}, NOTES_DEFAULT),
    cubes: [],
    openComp: null,
    mode: null,            // 'comp' | 'search'
    term: '',
    sheetTerm: '',
    editId: null,
    editZone: null,
    dirtyUntil: 0,
    saveTimer: null,
    cubeAt: 0,
    editing: false
  };

  const el = id => document.getElementById(id);
  const doors = document.querySelectorAll('.door');
  const sheet = el('sheet');
  const editor = el('editor');
  const backdrop = el('backdrop');
  const sheetBody = el('sheetBody');
  const syncBadge = el('syncBadge');
  const syncText = el('syncText');

  /* ---------------- 동기화 ---------------- */
  function setSync(kind, text) {
    syncBadge.dataset.state = kind;
    syncText.textContent = text;
  }
  function hhmm() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function fingerprint(items) {
    return items.map(i => `${i.id}:${i.z}:${i.name}:${i.qty}:${i.unit}:${i.note || ''}`).join('|');
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const doc = JSON.parse(raw);
      if (!doc || !Array.isArray(doc.items)) return false;
      state.items = doc.items;
      state.notes = Object.assign({}, NOTES_DEFAULT, doc.notes || {});
      return true;
    } catch (e) { return false; }
  }
  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ items: state.items, notes: state.notes, savedAt: new Date().toISOString() }));
    } catch (e) { /* ignore */ }
  }

  async function api(url, opts) {
    const h = Object.assign({
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json'
    }, (opts && opts.headers) || {});
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(url, Object.assign({}, opts, { headers: h, cache: 'no-store', signal: ctrl.signal }));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      if (res.status === 204) return null;
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  }

  let lastPullFp = null;
  async function pull() {
    try {
      const rows = await api(`${BINDER_URL}?id=eq.${DOC_ID}&select=data,updated_at`);
      const doc = rows && rows[0] && rows[0].data;
      if (doc && Array.isArray(doc.items)) {
        const fp = fingerprint(doc.items);
        if (fp !== lastPullFp) {
          lastPullFp = fp;
          if (Date.now() > state.dirtyUntil) {
            state.items = doc.items;
            state.notes = Object.assign({}, NOTES_DEFAULT, doc.notes || {});
            saveCache();
            renderAll();
          }
        }
      } else {
        // 아직 DB 에 문서가 없음 → 이 기기 기본값으로 만들어 둔다
        await persist(true);
      }
      setSync('ok', '실시간 동기화 · ' + hhmm());
      loadCubes();
      return true;
    } catch (e) {
      setSync('off', '오프라인 · 이 기기 저장');
      return false;
    }
  }

  async function loadCubes(force) {
    if (!force && Date.now() - state.cubeAt < 20000) return;
    state.cubeAt = Date.now();
    try {
      const rows = await api(`${CUBE_URL}?select=name,category,qty,grams&order=sort_order.asc,name.asc`);
      if (Array.isArray(rows)) {
        state.cubes = rows;
        renderInterior();
        if (state.mode === 'comp' && state.openComp === 'freezerR') renderSheet();
      }
    } catch (e) { /* 큐브 연동은 실패해도 앱은 동작 */ }
  }

  async function persist(immediate) {
    saveCache();
    state.dirtyUntil = Date.now() + 2500;
    setSync('busy', '저장 중…');
    clearTimeout(state.saveTimer);
    const run = async () => {
      try {
        const body = [{
          id: DOC_ID,
          section: 'home_fridge',
          data: { version: 1, items: state.items, notes: state.notes, updatedAt: new Date().toISOString() },
          updated_at: new Date().toISOString()
        }];
        await api(`${BINDER_URL}?on_conflict=id`, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(body)
        });
        lastPullFp = fingerprint(state.items);
        setSync('ok', '저장됨 · ' + hhmm());
      } catch (e) {
        setSync('off', '오프라인 · 이 기기 저장');
      }
    };
    if (immediate) return run();
    state.saveTimer = setTimeout(run, 320);
  }

  /* ---------------- 데이터 조작 ---------------- */
  function itemsIn(zoneId) {
    return state.items.filter(i => i.z === zoneId);
  }
  function compItems(comp) {
    const ids = new Set(ZONES.filter(z => z.comp === comp).map(z => z.id));
    return state.items.filter(i => ids.has(i.z));
  }
  function newId() {
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }
  function addItem({ z, name, qty, unit, note }) {
    state.items.push({ id: newId(), z, name, qty: Math.max(0, qty | 0), unit: unit || '개', note: note || '', ts: Date.now() });
    persist(); renderAll();
  }
  function updateItem(id, patch) {
    const it = state.items.find(i => i.id === id);
    if (!it) return;
    Object.assign(it, patch);
    persist(); renderAll();
  }
  function removeItem(id) {
    state.items = state.items.filter(i => i.id !== id);
    persist(); renderAll();
    toast('삭제했어요');
  }
  function bump(id, delta) {
    const it = state.items.find(i => i.id === id);
    if (!it) return;
    const next = Math.max(0, (it.qty | 0) + delta);
    if (next === it.qty) return;
    it.qty = next;
    persist(); renderAll();
    if (next === 0) toast(`${it.name} 다 썼어요 · 0${it.unit}`);
  }

  /* ---------------- 냉장고 문 ---------------- */
  function setDoors(comp) {
    doors.forEach(d => {
      const g = d.dataset.group;
      const shouldOpen = comp && COMPS[comp].doors.includes(d.id);
      d.classList.toggle('open', !!shouldOpen);
      d.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
      d.setAttribute('aria-label', (shouldOpen ? '닫기: ' : '열기: ') + COMPS[g].label);
    });
    el('fridge').classList.toggle('is-open', !!comp);
    el('closeAllBtn').hidden = !comp;
    el('stageHint').textContent = comp
      ? '문을 다시 누르면 닫혀요'
      : '문을 눌러 안을 들여다보세요';
    document.querySelectorAll('.quick').forEach(q => q.classList.toggle('active', q.dataset.comp === comp));
  }

  function openComp(comp) {
    state.openComp = comp;
    state.mode = 'comp';
    state.sheetTerm = '';
    state.term = '';
    el('sheetSearch').value = '';
    el('searchBar').hidden = true;
    el('searchInput').value = '';
    setDoors(comp);
    openSheet();
    renderSheet();
    loadCubes();
    if (navigator.vibrate) { try { navigator.vibrate(6); } catch (e) {} }
  }

  function closeAll() {
    state.openComp = null;
    state.mode = null;
    setDoors(null);
    closeSheet();
    renderSheet();
  }

  function fitSheet() {
    try {
      const r = document.getElementById('fridge').getBoundingClientRect();
      const free = window.innerHeight - Math.max(r.bottom, 0) - 12;
      const h = Math.max(300, Math.min(free, window.innerHeight * 0.72));
      sheet.style.height = Math.round(h) + 'px';
    } catch (e) { /* 기본 height 사용 */ }
  }

  function openSheet() {
    fitSheet();
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add('show'));
  }
  function closeSheet() {
    sheet.classList.remove('show');
    setTimeout(() => { if (!sheet.classList.contains('show')) sheet.hidden = true; }, 380);
  }

  /* ---------------- 렌더: 냉장고 안쪽 ---------------- */
  function chipHtml(item, compact) {
    const low = item.qty <= 1;
    return `<button class="chip${low ? ' low' : ''}" data-chip="${esc(item.id)}" data-zone="${esc(item.z)}" title="${esc(item.name)}">
      <span class="em">${emojiFor(item.name)}</span><span class="nm">${esc(shortName(item.name))}</span><b>${item.qty}</b>
    </button>`;
  }

  function renderInterior() {
    ZONES.forEach(zone => {
      const slot = document.querySelector(`[data-mount="${zone.mount}"]`);
      if (!slot) return;
      let zoneEl = slot.querySelector(`.zone[data-zone="${zone.id}"]`);
      if (!zoneEl) {
        zoneEl = document.createElement('div');
        zoneEl.className = `zone kind-${zone.kind}`;
        zoneEl.dataset.zone = zone.id;
        zoneEl.innerHTML = `<span class="zone-tag">${esc(zone.label)}</span><div class="chips"></div>`;
        slot.appendChild(zoneEl);
      }
      const chips = zoneEl.querySelector('.chips');
      if (zone.cube) {
        const cubes = state.cubes.filter(c => (c.qty | 0) > 0);
        const shown = cubes.slice(0, 9);
        let html = shown.map(c => `<span class="chip cube" title="${esc(c.name)}">
            <span class="cdot" style="background:${cubeColor(c.category)}"></span>
            <span class="nm">${esc(shortName(c.name))}</span><b>${c.qty}</b></span>`).join('');
        if (cubes.length > shown.length) html += `<span class="chip more">+${cubes.length - shown.length}</span>`;
        if (!cubes.length) html = `<span class="zone-empty">큐브 재고 없음</span>`;
        chips.innerHTML = html;
      } else {
        const items = itemsIn(zone.id);
        if (!items.length) {
          chips.innerHTML = `<span class="zone-empty">비어 있음</span>`;
        } else {
          const shown = items.slice(0, 6);
          let html = shown.map(i => chipHtml(i)).join('');
          if (items.length > shown.length) html += `<span class="chip more">+${items.length - shown.length}</span>`;
          chips.innerHTML = html;
        }
      }
    });
  }

  function cubeColor(cat) {
    const map = { '채소': '#a9c7a4', '단백질': '#e2b3a3', '곡류': '#e6d3a3', '과일': '#f0c9a8', '기타': '#cfd3d8' };
    return map[cat] || '#c9cfd3';
  }

  /* ---------------- 렌더: 요약 ---------------- */
  function renderQuick() {
    const set = (id, comp) => {
      const box = el(id);
      const n = compItems(comp).length;
      box.dataset.comp = comp;
      box.querySelector('b').innerHTML = `${n}<small>품목</small>`;
    };
    set('qFridge', 'fridge');
    set('qFreezerL', 'freezerL');
    set('qFreezerR', 'freezerR');
  }

  /* ---------------- 렌더: 시트 ---------------- */
  function rowHtml(it, zone) {
    const low = it.qty <= 1;
    return `<div class="row${low ? ' low' : ''}" data-id="${esc(it.id)}">
      <span class="ri">${emojiFor(it.name)}</span>
      <div class="rmain" role="button" data-edit="${esc(it.id)}">
        <div class="rname">${esc(it.name)}</div>
        <div class="rmeta">${esc(zone.label)}${it.note ? ` · <span class="rnote">${esc(it.note)}</span>` : ''}</div>
      </div>
      <div class="stepper">
        <button data-step="-1" data-id="${esc(it.id)}" aria-label="하나 빼기">−</button>
        <b>${it.qty}</b><span class="unit">${esc(it.unit)}</span>
        <button data-step="1" data-id="${esc(it.id)}" aria-label="하나 더하기">+</button>
      </div>
      <span class="go">›</span>
    </div>`;
  }

  function cubeRowHtml(c) {
    return `<div class="row" data-cube="1">
      <span class="ri">🧊</span>
      <div class="rmain">
        <div class="rname">${esc(c.name)}</div>
        <div class="rmeta">${esc(c.category || '큐브')}${c.grams ? ` · ${c.grams}g` : ''} · 냉동실 큐브 재고판</div>
      </div>
      <b style="font-size:13px;font-weight:800;color:#6b6355">${c.qty}</b>
    </div>`;
  }

  function zoneBlock(zone, items) {
    const isCube = !!zone.cube;
    const note = state.notes[zone.id];
    let inner = '';
    if (isCube) {
      const cubes = state.cubes.filter(c => (c.qty | 0) > 0);
      inner = cubes.length
        ? `<div class="rows">${cubes.map(cubeRowHtml).join('')}</div>`
        : `<div class="empty-note">연동된 큐브가 없어요</div>`;
    } else if (!items.length) {
      inner = `<div class="empty-note">아직 비어 있어요 — 아래 +로 추가해 보세요</div>`;
    } else {
      inner = `<div class="rows">${items.map(it => rowHtml(it, zone)).join('')}</div>`;
    }
    return `<section class="zone-block" id="zb-${zone.id}" data-zone-block="${zone.id}">
      <div class="zone-head">
        <h3>${esc(zone.label)}</h3>
        <span class="cnt">${isCube ? state.cubes.filter(c => (c.qty | 0) > 0).length : items.length}</span>
        ${isCube ? '' : `<button class="add-zone" data-add-zone="${zone.id}" aria-label="${esc(zone.label)}에 품목 추가">+</button>`}
      </div>
      ${note ? `<div class="section-note">📝 ${esc(note)}</div>` : ''}
      ${inner}
      ${isCube ? `<a class="cube-link" href="${CUBE_APP}" target="_blank" rel="noopener">🍼 이유식 냉장고 바로가기 →</a>` : ''}
    </section>`;
  }

  function renderSheet() {
    if (!state.mode) return;
    if (state.mode === 'search') return renderSearchSheet();
    const comp = state.openComp;
    if (!comp) return;
    const info = COMPS[comp];
    const all = compItems(comp);
    const lowN = all.filter(i => i.qty <= 1).length;
    el('sheetTitle').textContent = info.label;
    el('sheetSub').textContent = `${info.sub} · ${all.length}개 품목${lowN ? ` · 수량 적음 ${lowN}` : ''}`;

    const term = state.sheetTerm.trim();
    const zones = ZONES.filter(z => z.comp === comp);
    let html = '';
    if (term) {
      const hits = all.filter(i => (i.name + ' ' + (i.note || '')).toLowerCase().includes(term.toLowerCase()));
      html = hits.length
        ? `<div class="rows">${hits.map(it => rowHtml(it, ZONE_BY_ID[it.z] || { label: '' })).join('')}</div>`
        : `<div class="empty-note">'${esc(term)}' 품목이 없어요</div>`;
    } else {
      html = zones.map(z => zoneBlock(z, itemsIn(z.id))).join('');
    }
    sheetBody.innerHTML = html;
  }

  function renderSearchSheet() {
    const term = state.term.trim().toLowerCase();
    el('sheetTitle').textContent = term ? `검색 · ${state.term.trim()}` : '전체 재고';
    const zones = ZONES.filter(z => !z.cube);
    let hits = state.items.filter(i => !term || (i.name + ' ' + (i.note || '')).toLowerCase().includes(term));
    el('sheetSub').textContent = `${hits.length}개 품목 · 구역을 눌러 바로 열 수 있어요`;
    let html = '';
    ['fridge', 'freezerL', 'freezerR'].forEach(comp => {
      const list = hits.filter(i => ZONE_BY_ID[i.z] && ZONE_BY_ID[i.z].comp === comp);
      if (!list.length) return;
      html += `<section class="zone-block"><div class="zone-head"><h3>${COMPS[comp].label}</h3><span class="cnt">${list.length}</span></div>
        <div class="rows">${list.map(it => rowHtml(it, ZONE_BY_ID[it.z])).join('')}</div></section>`;
    });
    if (term && !hits.length) html = `<div class="empty-note">'${esc(state.term)}' 품목이 없어요</div>`;
    sheetBody.innerHTML = html;
  }

  function renderAll() {
    renderInterior();
    renderQuick();
    if (state.mode) renderSheet();
  }

  /* ---------------- 시트 조작 ---------------- */
  sheetBody.addEventListener('click', e => {
    const stepBtn = e.target.closest('[data-step]');
    if (stepBtn) {
      bump(stepBtn.dataset.id, Number(stepBtn.dataset.step));
      return;
    }
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) { openEditor({ id: editBtn.dataset.edit }); return; }
    const addBtn = e.target.closest('[data-add-zone]');
    if (addBtn) { openEditor({ zone: addBtn.dataset.addZone }); return; }
    const row = e.target.closest('.row');
    if (row && row.dataset.id) { openEditor({ id: row.dataset.id }); return; }
  });

  el('sheetSearch').addEventListener('input', e => {
    state.sheetTerm = e.target.value;
    renderSheet();
  });

  el('sheetClose').addEventListener('click', closeAll);
  el('sheetAdd').addEventListener('click', () => {
    const comp = state.openComp || 'fridge';
    const first = ZONES.find(z => z.comp === comp && !z.cube);
    openEditor({ zone: first ? first.id : 'f_shelf1' });
  });
  el('sheetGrab').addEventListener('click', closeAll);

  /* ---------------- 검색 ---------------- */
  function openSearch() {
    el('searchBar').hidden = false;
    state.mode = 'search';
    state.term = '';
    el('searchInput').value = '';
    if (sheet.hidden) openSheet();
    renderSearchSheet();
    setTimeout(() => el('searchInput').focus(), 60);
  }
  function closeSearch() {
    el('searchBar').hidden = true;
    el('searchInput').value = '';
    state.term = '';
    if (state.openComp) { state.mode = 'comp'; renderSheet(); }
    else { state.mode = null; closeSheet(); }
  }
  el('searchBtn').addEventListener('click', () => {
    if (el('searchBar').hidden) openSearch(); else closeSearch();
  });
  el('searchInput').addEventListener('input', e => {
    state.term = e.target.value;
    state.mode = 'search';
    if (sheet.hidden) openSheet();
    renderSearchSheet();
  });
  el('searchCancel').addEventListener('click', closeSearch);

  /* ---------------- 냉장고 클릭 ---------------- */
  doors.forEach(d => {
    d.addEventListener('click', () => {
      const comp = d.dataset.group;
      if (state.openComp === comp && d.classList.contains('open')) closeAll();
      else openComp(comp);
    });
    d.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.click(); }
    });
  });

  el('closeAllBtn').addEventListener('click', closeAll);
  document.querySelectorAll('.quick').forEach(q => {
    q.addEventListener('click', () => {
      if (state.openComp === q.dataset.comp) closeAll();
      else openComp(q.dataset.comp);
    });
  });

  // 안쪽 칩을 누르면 그 구역으로 이동
  document.querySelector('.fridge').addEventListener('click', e => {
    const chip = e.target.closest('.chip[data-zone]');
    if (!chip) return;
    const zone = ZONE_BY_ID[chip.dataset.zone];
    if (!zone) return;
    if (state.openComp !== zone.comp) openComp(zone.comp);
    focusZone(zone.id, chip.dataset.chip);
  }, true);

  function focusZone(zoneId, itemId) {
    if (state.mode !== 'comp') return;
    if (state.sheetTerm) { state.sheetTerm = ''; el('sheetSearch').value = ''; renderSheet(); }
    setTimeout(() => {
      const block = document.getElementById('zb-' + zoneId);
      if (!block) return;
      block.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (itemId) {
        const row = block.querySelector(`.row[data-id="${itemId}"]`);
        if (row) {
          row.style.background = '#eef6f1';
          setTimeout(() => { row.style.background = ''; }, 1200);
        }
      }
    }, 60);
  }

  /* ---------------- 편집 시트 ---------------- */
  const edZone = el('edZone');
  function fillZoneSelect(comp) {
    edZone.innerHTML = '';
    ['fridge', 'freezerL', 'freezerR'].forEach(c => {
      const g = document.createElement('optgroup');
      g.label = COMPS[c].label;
      ZONES.filter(z => z.comp === c).forEach(z => {
        if (z.cube) return;
        const o = document.createElement('option');
        o.value = z.id;
        o.textContent = `${COMPS[c].label} · ${z.label}`;
        g.appendChild(o);
      });
      edZone.appendChild(g);
    });
    void comp;
  }

  function openEditor({ id, zone }) {
    state.editing = true;
    fillZoneSelect();
    const del = el('edDelete');
    del.hidden = true;
    del.dataset.confirm = '';
    del.textContent = '이 품목 삭제';
    if (id) {
      const it = state.items.find(i => i.id === id);
      if (!it) return;
      state.editId = id;
      el('editorTitle').textContent = '품목 수정';
      el('edName').value = it.name;
      el('edQty').value = it.qty;
      el('edQtyEcho').textContent = it.qty;
      el('edUnit').value = it.unit || '개';
      el('edNote').value = it.note || '';
      edZone.value = it.z;
      del.hidden = false;
    } else {
      state.editId = null;
      state.editZone = zone;
      el('editorTitle').textContent = '품목 추가';
      el('edName').value = '';
      el('edQty').value = 1;
      el('edQtyEcho').textContent = 1;
      el('edUnit').value = '개';
      el('edNote').value = '';
      edZone.value = zone;
    }
    editor.hidden = false;
    backdrop.hidden = false;
    requestAnimationFrame(() => {
      editor.classList.add('show');
      backdrop.classList.add('show');
    });
    setTimeout(() => el('edName').focus(), 260);
  }

  function closeEditor() {
    state.editing = false;
    editor.classList.remove('show');
    backdrop.classList.remove('show');
    setTimeout(() => {
      if (!editor.classList.contains('show')) { editor.hidden = true; }
      if (!backdrop.classList.contains('show')) backdrop.hidden = true;
    }, 360);
  }

  el('editorClose').addEventListener('click', closeEditor);
  backdrop.addEventListener('click', () => { if (state.editing) closeEditor(); });

  el('edStepper').addEventListener('click', e => {
    const btn = e.target.closest('[data-step]');
    if (!btn) return;
    const next = Math.max(0, (Number(el('edQty').value) || 0) + Number(btn.dataset.step));
    el('edQty').value = next;
    el('edQtyEcho').textContent = next;
  });
  el('edQty').addEventListener('input', () => {
    el('edQtyEcho').textContent = Math.max(0, Number(el('edQty').value) || 0);
  });

  el('edSave').addEventListener('click', () => {
    const name = el('edName').value.trim();
    if (!name) { toast('이름을 적어 주세요'); el('edName').focus(); return; }
    const qty = Math.max(0, Number(el('edQty').value) || 0);
    const unit = el('edUnit').value.trim() || '개';
    const note = el('edNote').value.trim();
    const z = edZone.value;
    if (state.editId) {
      updateItem(state.editId, { name, qty, unit, note, z });
      toast('수정했어요');
    } else {
      const zone = ZONE_BY_ID[z];
      if (zone && zone.cube) { toast('큐브는 재고판에서 추가해 주세요'); return; }
      addItem({ z, name, qty, unit, note });
      toast(`${name} ${qty}${unit} 추가`);
    }
    if (state.mode === 'comp' && state.openComp !== (ZONE_BY_ID[z] || {}).comp) {
      // 다른 칸으로 옮겼으면 그 칸을 보여 준다
    }
    closeEditor();
  });

  el('edDelete').addEventListener('click', () => {
    const btn = el('edDelete');
    if (!state.editId) return;
    if (btn.dataset.confirm !== '1') {
      btn.dataset.confirm = '1';
      btn.textContent = '정말 삭제할까요? 한 번 더 누르세요';
      setTimeout(() => {
        if (btn.dataset.confirm === '1') { btn.dataset.confirm = ''; btn.textContent = '이 품목 삭제'; }
      }, 4000);
      return;
    }
    const id = state.editId;
    closeEditor();
    setTimeout(() => removeItem(id), 180);
  });

  /* ---------------- 토스트 ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const t = el('toast');
    t.textContent = msg;
    t.hidden = false;
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => { t.hidden = true; }, 260);
    }, 1900);
  }

  /* ---------------- 시작 ---------------- */
  function boot() {
    fillZoneSelect();
    const cached = loadCache();
    if (!cached) {
      state.items = SEED_ITEMS.map(([z, name, qty, unit, note]) => ({
        id: newId(), z, name, qty, unit, note, ts: Date.now()
      }));
    }
    renderAll();
    setDoors(null);
    pull();
    setInterval(() => {
      if (document.visibilityState === 'visible' && !state.editing) pull();
    }, POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { pull(); loadCubes(true); }
    });
    window.addEventListener('online', () => pull());
    window.addEventListener('resize', () => { if (!sheet.hidden) fitSheet(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { if (!sheet.hidden) fitSheet(); }, 220));
  }

  boot();
})();
