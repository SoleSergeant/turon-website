// Two things a static page can't know: whether you're signed in, and the application dates.
(() => {
  // Same address as the app's pages, so its saved session shows someone is signed in here.
  let signedIn = false;
  try { signedIn = Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch { /* storage blocked */ }
  const me = document.getElementById('me');
  if (signedIn && me) me.textContent = 'My paper';

  const box = document.getElementById('now');
  const main = document.getElementById('main');
  if (!box && !main) return;

  const TG = 'https://t.me/TuronMUN';
  const when = iso => {
    const d = new Date(iso), z = { timeZone: 'Asia/Tashkent' };
    return `${d.toLocaleDateString('en-GB', { ...z, weekday: 'long', day: 'numeric', month: 'long' })}, ${d.toLocaleTimeString('en-GB', { ...z, hour: '2-digit', minute: '2-digit' })}`;
  };
  const link = ([label, href], cls) => {
    const a = document.createElement('a');
    a.className = cls;
    a.href = href;
    a.textContent = label;
    if (href.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return a;
  };
  const show = (title, text, first, second) => {
    if (box) {
      box.querySelector('h2').textContent = title;
      box.querySelector('p').textContent = text;
      box.querySelector('.bs').replaceChildren(link(first, 'b'), link(second, 't'));
    }
    if (main) main.replaceChildren(link(first, 'b'));
  };

  fetch('/research/round.json').then(r => (r.ok ? r.json() : null)).then(round => {
    const opens = Date.parse(round?.opens_at), closes = Date.parse(round?.closes_at), now = Date.now();
    if (Number.isNaN(opens) || Number.isNaN(closes)) return;
    if (now < opens) {
      show(`Applications open on ${when(opens)}`, 'For the Research School, grades 8–11. The form takes about 10 minutes.', ['Remind me on Telegram', TG], ['See how it works', 'about']);
    } else if (now < closes) {
      show('Applications for the Research School are open', `For grades 8–11. It takes about 10 minutes, and you can stop and come back. Open until ${when(closes)}.`, ['Apply to the School', 'apply'], ['Ask a question on Telegram', TG]);
    } else {
      show('Applications for the School are closed', 'The competition comes next. Anyone from grade 8 up can enter it.', ['Tell me when it opens', TG], ['I applied: see my answer', 'me']);
    }
  }).catch(() => { /* the text already on the page is right without dates */ });
})();
