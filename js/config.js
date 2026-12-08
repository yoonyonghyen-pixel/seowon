// 서원 서버(Supabase) 설정 — 공개용 값만(anon key 는 RLS 가 막아 주는 공개 키). service_role 키는 절대 넣지 않는다.
// 출처: docs/SUPABASE_VALUES.md (2026-12-08, 프로젝트 bjehnuoxhyjcfqhjvoqa · 서울)
export const SUPABASE = {
  url: 'https://bjehnuoxhyjcfqhjvoqa.supabase.co',
  // 초대·비밀번호 재설정 메일의 링크가 돌아올 주소(4차). 개발 컴퓨터(127.0.0.1·localhost)에서는 지금 연 주소로 돌아온다(app.js).
  // Supabase 대시보드 Authentication → URL Configuration 의 Redirect URLs 에 이 주소와 http://127.0.0.1:5180/** 가 있어야 한다.
  siteUrl: 'https://yoonyonghyen-pixel.github.io/seowon/',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJqZWhudW94aHlqY2ZxaGp2b3FhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3MTUzMDIsImV4cCI6MjExMjI5MTMwMn0.KVV9exbQ-NscUhknTqE6Xw15BICsZhmz6RLuYCW7icY',
};
