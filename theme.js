// F-08 화면 모드 버튼 (자동 · 밝게 · 어둡게) — 첫 화면(index.html)과 기록 보기(records.html)가 같이 쓴다
// 처음 그릴 때의 모드는 각 HTML <head>의 짧은 스크립트가 CSS보다 먼저 정한다 (깜빡임 방지).
// 이 파일은 버튼을 눌렀을 때 바꾸고, 고른 값을 저장하는 일을 맡는다.
const KEY = 'hwangi.theme'; // localStorage 이름 — <head> 스크립트와 같아야 한다
const media = window.matchMedia('(prefers-color-scheme: dark)'); // 컴퓨터(시스템)가 어두운 모드인지

// 저장된 선택 읽기: 'light' | 'dark' | 'auto' (저장이 막힌 브라우저면 'auto')
function readChoice() {
  try {
    const c = localStorage.getItem(KEY);
    return c === 'light' || c === 'dark' ? c : 'auto';
  } catch {
    return 'auto';
  }
}

// 선택을 화면에 적용: '자동'이면 시스템 설정을 따르고, 아니면 고른 대로
function apply(choice) {
  const dark = choice === 'dark' || (choice === 'auto' && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'; // style.css의 :root[data-theme="dark"]가 이 값을 본다
  document.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === choice)));
}

document.querySelectorAll('[data-theme-set]').forEach((b) => {
  b.addEventListener('click', () => {
    const choice = b.dataset.themeSet;
    try {
      if (choice === 'auto') localStorage.removeItem(KEY); // 자동 = 저장값 없음
      else localStorage.setItem(KEY, choice);
    } catch {
      /* 저장이 막혀도 이번 화면에는 적용한다 */
    }
    apply(choice);
  });
});

// '자동'인 동안 시스템 설정이 바뀌면(예: 저녁에 윈도우가 어두운 모드로) 바로 따라간다
media.addEventListener('change', () => readChoice() === 'auto' && apply('auto'));

apply(readChoice());
