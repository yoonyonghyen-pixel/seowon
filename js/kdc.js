// 한국십진분류법(KDC) 대분류 10개 — 출처: docs/SEOWON_MASTER_PROMPT.txt §22 표.
// 중·소분류는 공식 자료(이용 권한)를 확보하지 못해 넣지 않는다(§22 "미확인 세부 분류를 공식인 것처럼 표시하지 않는다").
export const KDC_EDITION = '미확인 (대분류 10개만 사용)';

export const KDC_MAIN = [
  { code: '000', name: '총류', examples: '지식, 정보, 독서, 도서관' },
  { code: '100', name: '철학', examples: '사상, 심리, 윤리' },
  { code: '200', name: '종교', examples: '신학, 신앙, 영성' },
  { code: '300', name: '사회과학', examples: '교육, 사회, 공동체' },
  { code: '400', name: '자연과학', examples: '생명, 과학, 자연' },
  { code: '500', name: '기술과학', examples: '농업, 건강, 생활' },
  { code: '600', name: '예술', examples: '음악, 미술, 예술 활동' },
  { code: '700', name: '언어', examples: '언어, 어휘, 문법' },
  { code: '800', name: '문학', examples: '시, 소설, 수필' },
  { code: '900', name: '역사', examples: '역사, 지리, 인물' },
];

const CODES = new Set(KDC_MAIN.map((k) => k.code));

export function isValidKdcMain(code) {
  return typeof code === 'string' && CODES.has(code);
}

export function kdcName(code) {
  const k = KDC_MAIN.find((x) => x.code === code);
  return k ? `${k.code} ${k.name}` : '미분류';
}
