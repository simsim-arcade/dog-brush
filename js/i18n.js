// 한국어 / English
const STRINGS = {
  ko: {
    title: '보리 빗질',
    titleOf: '{name} 빗질',
    eyebrow: 'GROOMING TIME',
    lede: '산책하고 돌아온 {nameI} 털이 엉망진창이에요.<br>털 결을 따라 살살 빗어 주세요. 빠진 털은 빗에 모여요.',
    pick: '오늘은 누구를 빗겨 줄까요?',
    dogs: {
      bori: { name: '보리', breed: '골든 리트리버', note: '털이 길고 엄청 빠져요' },
      janggun: { name: '장군', breed: '저먼 셰퍼드', note: '속털이 북슬북슬해요' },
      nurungji: { name: '누룽지', breed: '황구', note: '털이 짧고 반질반질해요' },
    },
    pullHint: '털 뭉치를 꼭 집어서 쭉 잡아당겨 보세요 · ESC를 누르면 돌아가요',
    pullHintTouch: '털 뭉치를 꼭 집어서 쭉 잡아당겨 보세요',
    pullMore: '조금만 더 세게 당겨 보세요',
    tossHint: '쏙 빠졌어요! 손을 놓으면 털 더미에 던져요',
    back: '돌아가기',
    otherDog: '다른 친구 빗겨 주기',
    sound: '🎧 소리를 켜면 사각사각 빗질 소리가 들려요',
    loading: '불러오는 중…', start: '빗질 시작하기', loadFail: '불러오지 못했어요',
    credits: '강아지 스캔: SALT21 · thuberchs · db4 · 손: davidfischer (Sketchfab, CC BY 4.0) · 방·소품: Poly Haven (CC0) · 털은 코드로 한 올씩 심었어요 · <a href="CREDITS.md" target="_blank" rel="noopener">자세히</a>',
    hintDesktop: '강아지를 누른 채 쓱 끌면 빗질 · 빈 곳이나 오른쪽 버튼으로 끌면 둘러보기 · 휠로 확대',
    hintTouch: '강아지를 문지르면 빗질 · 빈 곳을 끌면 둘러보기 · 두 손가락으로 확대',
    groomed: '털 정리', shed: '빠진 털',
    against: '털이 거꾸로 섰어요. 머리에서 꼬리 쪽으로 빗어 주세요',
    full: '빗에 털이 가득 찼어요. 손으로 떼어 볼까요?',
    clean: '털 떼기',
    sweet: '앗, 거기가 시원한가 봐요!',
    happy: '{nameI}가 기분이 좋은가 봐요',
    tailHint: '꼬리털도 빗어 줄까요?',
    doneTitle: '{nameI} 털이 반짝반짝해졌어요!',
    doneBody: '빠진 털이 무려 <b>{g}g</b>이나 나왔어요.<br>이 정도면 강아지 한 마리를 더 만들 수 있겠어요.',
    keep: '더 쓰다듬기', again: '처음부터 다시',
    grams: '{g}g',
  },

  en: {
    title: 'Brush Bori',
    titleOf: 'Brush {name}',
    eyebrow: 'GROOMING TIME',
    lede: '{nameI} just got back from a walk and that coat is a mess.<br>Brush along the grain — the loose fur collects on the brush.',
    pick: 'Who’s getting brushed today?',
    dogs: {
      bori: { name: 'Bori', breed: 'Golden Retriever', note: 'Long coat, sheds a ton' },
      janggun: { name: 'Janggun', breed: 'German Shepherd', note: 'Thick undercoat' },
      nurungji: { name: 'Nurungji', breed: 'Korean yellow dog', note: 'Short and sleek' },
    },
    pullHint: 'Pinch the fur clump and pull it off · ESC to go back',
    pullHintTouch: 'Pinch the fur clump and pull it off',
    pullMore: 'Pull a bit harder to tear it off',
    tossHint: 'Got it! Let go to toss it on the pile',
    back: 'Back',
    otherDog: 'Brush another dog',
    sound: '🎧 Sound on — the brushing is very scritchy',
    loading: 'Loading…', start: 'Pick up the brush', loadFail: 'Couldn’t load',
    credits: 'Dog scans: SALT21 · thuberchs · db4 · Hands: davidfischer (Sketchfab, CC BY 4.0) · Room & props: Poly Haven (CC0) · Fur grown strand by strand in code · <a href="CREDITS.md" target="_blank" rel="noopener">Details</a>',
    hintDesktop: 'Hold and drag on the dog to brush · drag empty space or right-drag to look around · scroll to zoom',
    hintTouch: 'Rub the dog to brush · drag empty space to look around · pinch to zoom',
    groomed: 'Groomed', shed: 'Shed fur',
    against: 'Brushing against the grain makes the fur stand up. Try head → tail',
    full: 'The brush is full of fur! Pull it off',
    clean: 'Clean brush',
    sweet: 'Oh — that’s the spot',
    happy: '{nameI} is loving this',
    tailHint: 'How about the tail too?',
    doneTitle: 'Shiny {nameI}!',
    doneBody: 'That’s <b>{g}g</b> of loose fur.<br>Enough to build a whole second dog.',
    keep: 'Keep petting', again: 'Start over',
    grams: '{g}g',
  },
};

// 주소의 ?lang= (심심풀이닷컴이 넘겨줌, 한국어 말고는 영어로) → 저장된 선택 → 브라우저 언어
const urlLang = (new URLSearchParams(location.search).get('lang') || '').toLowerCase().slice(0, 2);
let lang = (urlLang ? (urlLang === 'ko' ? 'ko' : 'en') : null) || localStorage.getItem('bori-lang') || ((navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en');
if (!STRINGS[lang]) lang = 'ko';
const listeners = new Set();

export const t = (key, vars) => {
  let s = key.split('.').reduce((o, k) => (o ? o[k] : undefined), STRINGS[lang]) ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
};
export const getLang = () => lang;
export function setLang(next) {
  if (!STRINGS[next] || next === lang) return;
  lang = next; localStorage.setItem('bori-lang', next);
  document.documentElement.lang = next;
  listeners.forEach(fn => fn(next));
}
export const onLang = fn => listeners.add(fn);

let vars = {};
// 받침 있는 이름은 부를 때 '이'를 붙임 (장군 → 장군이) — 한국어만
export function callName(name) {
  const c = name.charCodeAt(name.length - 1);
  return lang === 'ko' && c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? name + '이' : name;
}
export function setVars(v) { vars = v; }
export function applyStatic() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n-var]').forEach(el => { el.innerHTML = t(el.dataset.i18nVar, vars); });
  document.title = lang === 'ko' ? '보리 빗질 — 강아지 털 빗어 주기' : 'Brush Bori — groom a fluffy dog';
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}
