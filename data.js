/* =========================================================
   우리집 냉장고 — 구역 정의 · 초기 재고 · 공통 helpers
   (app.js 보다 먼저 불러옵니다)
   ========================================================= */
window.FRIDGE_DATA = (() => {
  'use strict';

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

  /* 초기 예시 재고 (실물 사진 기준) — DB 가 비어 있을 때만 사용 */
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

  /* ---------------- 이모지 · 공통 함수 ---------------- */
  const EMOJI_RULES = [
    [/우유/, '🥛'], [/요거트|요구르트/, '🥣'], [/계란|달걀/, '🥚'], [/사과/, '🍎'], [/배(?!추)/, '🍐'],
    [/키위/, '🥝'], [/바나나/, '🍌'], [/김치|반찬|나물/, '🥬'], [/빵|베이커리/, '🍞'], [/멸치/, '🐟'],
    [/새우/, '🦐'], [/가루/, '🥄'], [/한우|육류|고기|닭/, '🥩'], [/생선|가자미|동태|연어/, '🐟'],
    [/마스크/, '🧖'], [/유산균|영양제|비타민/, '💊'], [/생수|음료|주스/, '💧'], [/레몬/, '🍋'],
    [/소스|양념|잼|장아찌/, '🫙'], [/용기|밀폐/, '🫙'], [/간식|과자|떡/, '🍪'], [/보리|쌀|곡류|오트/, '🌾'],
    [/호박/, '🎃'], [/두부/, '⬜'], [/유아식|이유식|레토르트/, '🍲'], [/스틱/, '🍢'], [/버섯/, '🍄'],
    [/오이/, '🥒'], [/당근/, '🥕'], [/브로콜리/, '🥦'], [/양파/, '🧅'], [/감자/, '🥔'],
    [/배추|청경채|시금치|아욱|케일/, '🥬'], [/비트/, '🟣'], [/콜리플라워/, '🥦'], [/메밀|면/, '🍜'],
    [/치즈/, '🧀'], [/버터/, '🧈'], [/어묵/, '🍥'], [/두유/, '🥛']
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
  function cubeColor(cat) {
    const map = { '채소': '#a9c7a4', '단백질': '#e2b3a3', '곡류': '#e6d3a3', '과일': '#f0c9a8', '기타': '#cfd3d8' };
    return map[cat] || '#c9cfd3';
  }

  return { ZONES, COMPS, ZONE_BY_ID, SEED_ITEMS, NOTES_DEFAULT, emojiFor, esc, shortName, cubeColor };
})();
