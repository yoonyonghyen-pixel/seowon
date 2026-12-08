// 로컬 어댑터 — 이 브라우저의 localStorage 에 저장한다(D1: Supabase 연결 전 개발·검증용).
// 데이터 모양은 supabase/schema.sql 의 records(kind, id, data) 와 같다.
const KEY = 'seowon.v1';

export function createLocalAdapter(storage = window.localStorage) {
  let db = load();

  function load() {
    const raw = storage.getItem(KEY);
    if (!raw) return { version: 1, records: {} };
    const parsed = JSON.parse(raw); // 손상된 데이터면 예외를 그대로 올린다(조용히 비우지 않는다)
    if (!parsed.records) parsed.records = {};
    return parsed;
  }

  function persist() {
    // 용량 초과 등 실패 시 예외가 호출자에게 전달된다.
    storage.setItem(KEY, JSON.stringify(db));
  }

  return {
    name: 'local',
    isFresh: () => storage.getItem(KEY) === null,
    list(kind) {
      return Object.values(db.records[kind] || {});
    },
    get(kind, id) {
      return (db.records[kind] || {})[id] || null;
    },
    put(kind, rec) {
      const before = JSON.stringify(db);
      db.records[kind] = db.records[kind] || {};
      db.records[kind][rec.id] = rec;
      try {
        persist();
      } catch (e) {
        db = JSON.parse(before); // 메모리 상태도 되돌린다
        throw e;
      }
      return rec;
    },
    remove(kind, id) {
      if (db.records[kind]) delete db.records[kind][id];
      persist();
    },
    dump() {
      return JSON.parse(JSON.stringify(db));
    },
    replaceAll(next) {
      const before = db;
      db = next;
      try {
        persist();
      } catch (e) {
        db = before;
        throw e;
      }
    },
    usageBytes() {
      return (storage.getItem(KEY) || '').length * 2;
    },
  };
}
