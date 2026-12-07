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

  const { ZONES, COMPS, ZONE_BY_ID, SEED_ITEMS, NOTES_DEFAULT, emojiFor, esc, shortName, cubeColor } = window.FRIDGE_DATA;

  /* ---------------- 상태 ---------------- */
  const state = {
    items: [],
    notes: Object.assign({}, NOTES_DEFAULT),
    cubes: [],
    openComp: null,
    mode: null,            // 'comp' | 'search'
    term: '',
    sheetTerm: '',
    sheetExpanded: false,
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
    el('fridge').dataset.open = comp || '';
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

  /* ---------------- 시트 높이 (기본 ↔ 전체 화면) ---------------- */
  const sheetGrab = el('sheetGrab');
  const sheetSize = el('sheetSize');

  function viewportH() {
    // 시트는 fixed라 레이아웃 뷰포트 기준 (키보드가 올라와도 흔들리지 않게)
    return Math.round(window.innerHeight || (window.visualViewport && window.visualViewport.height) || 640);
  }
  // 펼쳤을 때: 화면 위쪽 6% 만 남기고 거의 전체
  function maxSheetH() {
    return Math.max(320, Math.round(viewportH() * 0.94));
  }
  // 기본: 냉장고 그림 아래로 남는 만큼
  function baseSheetH() {
    try {
      const r = el('fridge').getBoundingClientRect();
      const free = window.innerHeight - Math.max(r.bottom, 0) - 12;
      return Math.max(300, Math.min(free, window.innerHeight * 0.72));
    } catch (e) { return Math.round(window.innerHeight * 0.56); }
  }
  function setSheetH(h) {
    sheet.style.setProperty('--sheet-h', Math.round(h) + 'px');
  }
  function fitSheet() {
    setSheetH(state.sheetExpanded ? maxSheetH() : baseSheetH());
  }

  function applyExpanded(on) {
    state.sheetExpanded = !!on;
    sheet.classList.toggle('expanded', state.sheetExpanded);
    sheetSize.setAttribute('aria-expanded', state.sheetExpanded ? 'true' : 'false');
    sheetSize.setAttribute('aria-label', state.sheetExpanded ? '기본 크기로 줄이기' : '전체 화면으로 펼치기');
    sheetSize.querySelector('.size-ic').textContent = state.sheetExpanded ? '⤡' : '⤢';
    sheetSize.querySelector('.size-tx').textContent = state.sheetExpanded ? '축소' : '전체';
    fitSheet();
  }
  function toggleExpanded() {
    if (sheet.hidden) return;
    applyExpanded(!state.sheetExpanded);
    if (navigator.vibrate) { try { navigator.vibrate(6); } catch (e) {} }
  }
  sheetSize.addEventListener('click', e => { e.stopPropagation(); toggleExpanded(); });

  // 핸들(—) 위로 밀어 펼치기 · 아래로 내려 접기 · 톡 누르면 전환
  const SNAP_GAP = 6;
  let drag = null;
  sheetGrab.addEventListener('pointerdown', e => {
    if (e.button) return;
    drag = { y: e.clientY, h: sheet.getBoundingClientRect().height, cur: null, moved: false };
    try { sheetGrab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  sheetGrab.addEventListener('pointermove', e => {
    if (!drag) return;
    const dy = drag.y - e.clientY;
    if (!drag.moved && Math.abs(dy) < SNAP_GAP) return;
    drag.moved = true;
    sheet.classList.add('dragging');
    const h = Math.max(150, Math.min(maxSheetH(), drag.h + dy));
    drag.cur = h;
    setSheetH(h);
    e.preventDefault();
  });
  function endDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    sheet.classList.remove('dragging');
    if (!d.moved) { toggleExpanded(); return; }
    const base = baseSheetH();
    const max = maxSheetH();
    const h = d.cur != null ? d.cur : sheet.getBoundingClientRect().height;
    if (h < base * 0.68) { closeAll(); return; }
    applyExpanded(h > base + (max - base) * 0.4);
  }
  sheetGrab.addEventListener('pointerup', endDrag);
  sheetGrab.addEventListener('pointercancel', endDrag);

  function openSheet() {
    if (sheet.hidden) applyExpanded(false);
    else fitSheet();
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add('show'));
  }
  function closeSheet() {
    drag = null;
    sheet.classList.remove('show');
    setTimeout(() => {
      if (!sheet.classList.contains('show')) {
        sheet.hidden = true;
        applyExpanded(false);
      }
    }, 380);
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
        const shown = cubes.slice(0, 5);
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
      const shown = cubes.slice(0, 10);
      inner = cubes.length
        ? `<div class="rows">${shown.map(cubeRowHtml).join('')}</div>` +
          (cubes.length > shown.length
            ? `<div class="section-note">나머지 ${cubes.length - shown.length}종은 큐브 재고판에서 봐요</div>`
            : '')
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
    const cubeN = state.cubes.filter(c => (c.qty | 0) > 0).length;
    el('sheetSub').textContent = comp === 'freezerR'
      ? `${info.sub} · 큐브 ${cubeN}종 · ${all.length}개 품목`
      : `${info.sub} · ${all.length}개 품목${lowN ? ` · 수량 적음 ${lowN}` : ''}`;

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

  el('sheetSearch').addEventListener('focus', () => {
    if (!state.sheetExpanded) applyExpanded(true);
  });

  el('sheetClose').addEventListener('click', closeAll);
  el('sheetAdd').addEventListener('click', () => {
    const comp = state.openComp || 'fridge';
    const first = ZONES.find(z => z.comp === comp && !z.cube);
    openEditor({ zone: first ? first.id : 'f_shelf1' });
  });

  /* ---------------- 검색 ---------------- */
  function openSearch() {
    el('searchBar').hidden = false;
    state.mode = 'search';
    state.term = '';
    el('searchInput').value = '';
    if (sheet.hidden) openSheet();
    applyExpanded(true);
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
    e.stopPropagation();          // 문 여닫기 클릭으로 번지지 않게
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
    window.addEventListener('resize', () => { if (!sheet.hidden && !drag) fitSheet(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { if (!sheet.hidden && !drag) fitSheet(); }, 220));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => { if (!sheet.hidden && !drag) fitSheet(); });
    }
  }

  boot();
})();
