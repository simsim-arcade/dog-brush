// 한국어 / English
const STRINGS = {
  ko: {
    title: '보리 빗질',
    titleOf: '{name} 빗질',
    eyebrow: 'GROOMING TIME',
    lede: '산책 다녀온 {name} 털이 엉망이에요.<br>털 결 따라 슥슥 빗어 주세요. 빠진 털은 빗에 모여요.',
    pick: '오늘 빗겨 줄 아이',
    dogs: {
      bori: { name: '보리', breed: '골든 리트리버', note: '털이 길고 엄청 빠져요' },
      janggun: { name: '장군', breed: '저먼 셰퍼드', note: '속털이 두툼해요' },
      nurungji: { name: '누룽지', breed: '황구', note: '짧고 반질반질' },
    },
    pullHint: '털 뭉치를 꾹 집어서 쭉 당겨 떼어 내세요 · ESC 돌아가기',
    pullHintTouch: '털 뭉치를 꾹 집어서 쭉 당겨 떼어 내세요',
    pullMore: '조금 더 세게 당겨야 떨어져요',
    tossHint: '떼어 냈어요! 놓으면 털 더미로 던져요',
    back: '돌아가기',
    otherDog: '다른 아이 빗기기',
    sound: '🎧 소리를 켜면 사각사각 빗질 소리가 들려요',
    loading: '불러오는 중…', start: '빗 들기', loadFail: '불러오지 못했어요',
    credits: '강아지 스캔: SALT21 · thuberchs · db4 · 손: davidfischer (Sketchfab, CC BY 4.0) · 방·소품: Poly Haven (CC0) · 털은 코드로 한 올씩 · <a href="CREDITS.md" target="_blank" rel="noopener">자세히</a>',
    hintDesktop: '보리 몸 위를 꾹 누른 채 끌면 빗질 · 빈 곳을 끌면 둘러보기 · 휠로 가까이',
    hintTouch: '보리 몸 위를 문지르면 빗질 · 빈 곳을 끌면 둘러보기 · 두 손가락으로 가까이',
    groomed: '털 정리', shed: '빠진 털',
    against: '결 반대로 빗으면 털이 일어나요. 머리에서 꼬리 쪽으로 빗어 보세요',
    full: '빗에 털이 가득 찼어요! 털을 떼어 주세요',
    clean: '털 떼기',
    sweet: '앗, 거기가 시원한가 봐요',
    happy: '보리가 기분 좋은가 봐요',
    tailHint: '꼬리털도 빗어 줄까요?',
    doneTitle: '반짝반짝 {name} 완성!',
    doneBody: '빠진 털이 <b>{g}g</b>이나 나왔어요.<br>이 정도면 강아지 한 마리 더 만들겠는데요?',
    keep: '계속 쓰다듬기', again: '처음부터 다시',
    grams: '{g}g',
  },
  en: {
    title: 'Brush Bori',
    titleOf: 'Brush {name}',
    eyebrow: 'GROOMING TIME',
    lede: '{name} just got back from a walk and that coat is a mess.<br>Brush along the grain — the loose fur collects on the brush.',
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
    hintDesktop: 'Hold and drag on Bori to brush · drag empty space to look around · scroll to zoom',
    hintTouch: 'Rub Bori to brush · drag empty space to look around · pinch to zoom',
    groomed: 'Groomed', shed: 'Shed fur',
    against: 'Brushing against the grain makes the fur stand up. Try head → tail',
    full: 'The brush is full of fur! Pull it off',
    clean: 'Clean brush',
    sweet: 'Oh — that’s the spot',
    happy: 'Bori is loving this',
    tailHint: 'How about the tail too?',
    doneTitle: 'Shiny {name}!',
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
export function setVars(v) { vars = v; }
export function applyStatic() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n-var]').forEach(el => { el.innerHTML = t(el.dataset.i18nVar, vars); });
  document.title = lang === 'ko' ? '보리 빗질 — 강아지 털 빗어 주기' : 'Brush Bori — groom a fluffy dog';
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}
