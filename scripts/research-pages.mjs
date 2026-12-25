// Builds the static pages of research.turon.one into dist/research/ (called by assemble.mjs).
// One place for the header, footer and text, so the pages can't drift apart. The application,
// "My paper", the parent's page and the helper form are in the React app
// (apps/mun/src/pages/research); both use apps/research/assets/research.css.
//
// Links are relative ("about", "apply", "./"), so the same page works at research.turon.one/about
// and at /research/about on preview addresses.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const TG = 'https://t.me/TuronMUN';
const MAIL = 'contact@turon.one';
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests";
const ext = 'target="_blank" rel="noopener noreferrer"';

/** ?v= for a file, from its content: a changed file always gets a new address. */
export const version = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);

const MARK = '<svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M8 7h48v11H40l-4 24h-8l-4-24H8z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="32" cy="53" r="7.5" fill="#3BC9DB"/></svg>';
const logo = (home) => `<a class="logo" href="${home}" aria-label="Turon Research, home">${MARK}<span>turon <b>research</b></span></a>`;

const row = (p, n = '') => `<section class="row"><div class="p">${p}</div><div class="n">${n}</div></section>`;
const note = (b, t, x = '') => `<p><b>${b}</b>${t}${x ? `<br>${x}` : ''}</p>`;
const tg = (label, c = 'b') => `<a class="${c}" href="${TG}" ${ext}>${label}</a>`;

/** The one thing to do now. site.js replaces it when a round has dates (/research/round.json). */
const NOW = `<div class="now" id="now"><h2>The first Research School opens soon</h2><p>Dates aren’t set yet. We’ll post them on Telegram first.</p><div class="bs">${tg('Get the start date on Telegram')}</div></div>`;

const RULER = `<div class="ruler" role="img" aria-label="One cycle is 25 weeks: Research School 8, Competition 7, Mentored Program 10">${[['Research School', 8], ['Competition', 7], ['Mentored Program', 10]]
  .map(([n, c]) => `<div><div class="ticks">${'<i></i>'.repeat(c)}</div><span>${n}</span></div>`).join('')}</div>`;

// ── Text ────────────────────────────────────────────────────────────────
const PHASES = [
  { k: 'School paper', s: '3–4 pages, with a team', pages: 4, name: 'Research School', who: 'Grades 8–11. Chosen for curiosity and effort, not grades or English.', time: '8 weeks. One 90-minute online session and 2–3 hours of homework a week, plus two days in Fergana.', end: 'A practice paper with your team, comments on it, and a certificate.', w: [
    ['Week 1', 'Thinking like a researcher, in Fergana', 'Your question'], ['Week 2', 'Finding and reading sources', 'Introduction'], ['Week 3', 'Methods and ethics', 'Methods'], ['Week 4', 'Making sense of data', 'Results, with a chart'], ['Week 5', 'Writing the paper', 'Full first draft'], ['Week 6', 'Improving and presenting', 'Better draft'], ['Week 7', 'Feedback clinic', 'Last changes'], ['Week 8', 'Closing day, in Fergana', 'Finished paper']] },
  { k: 'Competition paper', s: '2–4 pages, your own', pages: 4, name: 'Research Competition', who: 'Anyone from grade 8 up, adults too. You don’t need the School first.', time: '7 weeks. Four small steps, a weekly online support group and a Friday question hour.', end: 'Your own answer to a claim, tested with evidence you collected.', w: [
    ['Week 1', 'Question, method and prediction', 'Safety check within 3 days'], ['Week 2', 'Collect your data', 'Data'], ['Week 3', 'Analyse it', 'Main finding'], ['Week 4', 'Write and send', 'Paper'], ['Weeks 5–6', 'Reviewers read', '10–12 finalists'], ['Week 7', 'Live final', 'Answers and awards']] },
  { k: 'Full paper', s: '8–12 pages, with a mentor', pages: 12, name: 'Mentored Program', who: 'The 4–6 competition winners.', time: '10 weeks. An hour with your mentor, an hour with the group, and 4–6 hours of your own work a week.', end: 'A full paper, reviewed by an outside reader, and a public talk.', w: [
    ['Week 1', 'Meet your mentor', 'Better question'], ['Weeks 2–3', 'Read sources, plan the method', 'Approved plan'], ['Weeks 4–6', 'Collect data', 'Full dataset'], ['Week 7', 'Analyse', 'Main results'], ['Week 8', 'Write', 'Full draft'], ['Week 9', 'Answer the outside reader', 'Second draft'], ['Week 10', 'Finish and present', 'Paper and talk']] },
];

const CLAIMS = ['The bazaar is always cheaper than the supermarket.', 'Students with private tutors get better marks.', 'Boys spend more time on their phones than girls.', 'Students in the front row get better marks.', 'Nobody reads books any more.', 'The minibus comes more often in the morning.'];

const FAQ = [
  ['Do I need experience or good English?', 'No. We start from the beginning and teach in Uzbek, with key terms in English too. Competition papers can be in Uzbek or English.'],
  ['What if I don’t get into the School?', 'You can still enter the competition. It has no limit on entries, and School graduates get no extra points.'],
  ['What if my answer is “no”?', 'That counts just as much. Judges score your evidence, not whether the claim was true.'],
  ['My internet is weak. Can I join?', 'Yes. We share recordings and slides after each session. Tell us in the form, and we’ll look for a partner school you can join from.'],
  ['Can I use AI?', 'For wording and formatting, if you say so. Never to make data or results.'],
  ['Will my paper be published?', 'Papers from the Mentored Program go into Turon’s own free online collection after an outside review. We can’t promise that a journal will accept them.'],
];

const PARENTS = [
  ['Time', 'One 90-minute online session a week, at the weekend, and 2–3 hours of homework. The School lasts 8 weeks.'],
  ['In person', 'Two days in Fergana, the first and the last. We send the address and times before.'],
  ['Who they talk to', 'Messages stay in a group chat with a Turon coordinator. In the competition, adults and under-18s have separate support groups.'],
  ['Who works with them', 'We interview every mentor and volunteer first.'],
  ['Meetings with a mentor', 'Online, on a schedule you receive. You may join any of them.'],
  ['What they study', 'Nothing about health conditions, family income, religion, politics or violence. No risky experiments.'],
];

// ── Drawings ────────────────────────────────────────────────────────────
/** A pile of paper, one sheet per page. */
const stack = (n) => {
  let o = '';
  for (let i = Math.min(n, 12) - 1; i >= 0; i--) o += `<path d="M${8 + i * 6} ${(6 + i * 3.2).toFixed(1)}h62l14 14v72h-76z" fill="#fff" stroke="#013399" stroke-width="1.6"/>`;
  return `<svg viewBox="0 0 166 130" aria-hidden="true">${o}<path d="M18 26h42M18 32h30" stroke="#013399" stroke-width="4"/><path d="M18 44h54M18 51h54M18 58h40" stroke="#9DB2DE" stroke-width="2.5"/><path d="M20 82v-8M30 82v-14M40 82v-10M50 82v-17" stroke="#0B7285" stroke-width="6"/></svg>`;
};
const PICTURE = '<svg class="pic" viewBox="0 0 430 470" role="img" aria-label="A student’s paper with a handwritten question in the margin"><path d="M96 40l292-14 24 420-292 16z" fill="#C6D2EA"/><path d="M52 26h284l46 46v386H52z" fill="#fff" stroke="#013399" stroke-width="2.5"/><path d="M336 26v46h46" fill="#E3F6F8" stroke="#013399" stroke-width="2.5" stroke-linejoin="round"/><g font-family="STIX Two Text,serif" font-weight="700" font-size="25" fill="#013399"><text x="82" y="82">Is the bazaar</text><text x="82" y="112">always cheaper?</text></g><path d="M82 138h252M82 154h268M82 170h214" stroke="#9DB2DE" stroke-width="4"/><path d="M80 196h196" stroke="#BDEFF5" stroke-width="18"/><path d="M82 196h190M82 212h262" stroke="#9DB2DE" stroke-width="4"/><path d="M82 384h262" stroke="#013399" stroke-width="2.5"/><g fill="#013399"><path d="M98 384v-92h24v92zM162 384v-124h24v124zM226 384v-66h24v66zM290 384v-104h24v104z"/></g><g fill="#3BC9DB"><path d="M124 384v-72h24v72zM188 384v-134h24v134zM252 384v-84h24v84zM316 384v-86h24v86z"/></g><path d="M82 412h230M82 428h180" stroke="#9DB2DE" stroke-width="4"/><path d="M306 236c-2-14-10-26-22-34" fill="none" stroke="#0B7285" stroke-width="3" stroke-linecap="round"/><g font-family="Shantell Sans,cursive" font-weight="600" font-size="21" fill="#0B7285"><text x="234" y="262" transform="rotate(-4 234 262)">Who says so?</text></g></svg>';

// ── Pages ───────────────────────────────────────────────────────────────
const door = (href, h, t) => `<li><a href="${href}"><b>${h}</b><span>${t}</span></a></li>`;

const home = `<section class="p land"><div><h1>What if you’re the one who finds out?</h1><p class="lead">Turon Research is a free programme. You take a question from your own village, school or town, and answer it with real evidence.</p>${NOW}</div>${PICTURE}</section>
<section class="p doors"><h2>What brings you here?</h2><ul>${door('about', 'I want to do research', 'How it works, who can join and how long it takes')}${door('parents', 'My child wants to join', 'Safety, time and your permission')}${door('help', 'I want to help', 'Mentor a student, lead a group or review papers')}${door('claims', 'I’m just curious', 'Things people say, and how to find out')}</ul></section>`;

const phases = `<fieldset class="pick"><legend class="vh">The three papers</legend>${PHASES.map((_, i) => `<input type="radio" name="ph" id="ph${i + 1}"${i ? '' : ' checked'}>`).join('')}
<div class="papers">${PHASES.map((x, i) => `<label for="ph${i + 1}">${stack(x.pages)}<span>${x.k}<small>${x.s}</small></span></label>`).join('')}</div>
${PHASES.map((p, i) => `<div class="phase" id="p${i + 1}"><h3>${p.name}</h3><p><b>Who:</b> ${p.who}</p><p><b>Time:</b> ${p.time}</p><p><b>You finish with:</b> ${p.end}</p><ol class="wk">${p.w.map(w => `<li><b>${w[0]}</b><span>${w[1]}</span><span>${w[2]}</span></li>`).join('')}</ol></div>`).join('\n')}</fieldset>`;

const about =
  row(`<h1 class="sm">How Turon Research works</h1><p class="lead top14">You learn research by doing it. Start with a short paper in a team, then test a claim on your own. The best go on to write a full paper with a mentor.</p><div class="jump">${[['how', 'The three stages'], ['who', 'Who can join'], ['rules', 'Rules'], ['faq', 'Questions']].map(x => `<a class="t" href="#${x[0]}">${x[1]}</a>`).join('')}</div>`,
    note('Is it really free?', 'Yes, all of it. Places are earned, never paid for.')) +
  row(`<h2 id="how">Three papers, one after another</h2><p>Each stage ends with a paper you wrote. Choose one to see how it works.</p>${phases}<p class="small top14"><b>Figure 1.</b> The paper grows with you. You can also start at the competition.</p>`,
    note('Where do I start?', 'Grades 8–11: the School. Anyone else, or in a hurry: the competition.') + note('How long is it?', '25 weeks if you go all the way. You can stop after any stage and keep your paper.')) +
  row(`<h2 id="who">Who can join</h2><ul class="wk who"><li><b>Grades 8–11</b><span>Research School, then the competition</span></li><li><b>Students and adults</b><span>The competition, with no upper age limit</span></li><li><b>Competition winners</b><span>The Mentored Program</span></li></ul><div class="bs" id="main">${tg('Get the start date on Telegram')}</div>`,
    note('Do I need good English?', 'No. We teach in Uzbek, with key terms in English.') + note('Not in Fergana?', 'Most of it is online. The School’s first and last days are in Fergana.')) +
  row('<h2 id="rules">Rules that protect people</h2><ul class="rules"><li>Everyone you ask agrees first. Under 18, a parent agrees too.</li><li>No names, phone numbers or faces without consent.</li><li>Nothing about health conditions, family income, religion, politics or violence.</li><li>No risky experiments. A reviewer approves your method before you collect data.</li><li>Invented data or copied text means disqualification.</li></ul>',
    note('Who can message me?', 'If you’re under 18, messages stay in group chats with a Turon coordinator.')) +
  row(`<h2 id="faq">Questions</h2>${FAQ.map(f => `<details name="faq"><summary>${f[0]}</summary><p>${f[1]}</p></details>`).join('')}<p class="top14">Something else? Write to <a href="mailto:${MAIL}">${MAIL}</a>.</p>`);

const claims = row(`<h1 class="sm">Things people say. Are they true?</h1><p class="lead top14">In the competition you pick one, collect your own evidence and answer it. These are examples. The real wall opens with the competition.</p>
<ul class="claims">${CLAIMS.map(c => `<li><q>${c}</q></li>`).join('')}</ul><div class="bs">${tg('Tell me when it opens')}<a class="t" href="about">See how it works</a></div>`,
  note('How do I enter?', 'When the competition opens, each claim gets a button. You can also bring your own.') + note('What if it turns out false?', 'Then you found something out. A clear “no” scores as well as a “yes”.'));

const papers = row(`<h1 class="sm">Papers by our students</h1><p class="lead top14">The first papers appear here when the first cycle ends. Every one is reviewed before we publish it, and all of them are free to read.</p><div class="bs"><a class="b o" href="about">See how it works</a></div>`,
  note('Want to write one?', 'It starts with the Research School, or with the competition.'));

const parents = row(`<h1 class="sm">For parents</h1><p class="lead top14">Your child learns to ask a good question, collect real information and write down what they found. It’s free.</p>
<dl class="gap">${PARENTS.map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl>
<h2 class="gap">Your permission</h2><p>If your child gets a place and is under 18, they send you a link. You read one page and write your name. You need no account, and you can change your mind at any time.</p><div class="bs"><a class="b o" href="parent/example">See the permission page</a><a class="t" href="mailto:${MAIL}">Write to us</a></div>`,
  note('Will it hurt their school marks?', 'It’s a few hours a week, planned outside exam periods.') + note('Do I need to help?', 'No. An adult should know when they go out to collect data. That’s all.'));

const missing = row('<h1 class="sm">This page doesn’t exist</h1><p class="lead top14">It may have moved, or the link has a typo.</p><div class="bs"><a class="b" href="/research/">Go to the front page</a></div>', note('A “no result”', 'is a result too.'));

/** file, title and description (the head is finished by share-cards.mjs), body, ruler above the sheet. */
const PAGES = {
  'index.html': { title: 'Turon Research', body: home },
  'about.html': { title: 'About · Turon Research', body: about, ruler: true, nav: 'about' },
  'claims.html': { title: 'Claims · Turon Research', body: claims, nav: 'claims' },
  'papers.html': { title: 'Papers · Turon Research', body: papers, nav: 'papers' },
  'parents.html': { title: 'For parents · Turon Research', body: parents },
  '404.html': { title: 'Page not found · Turon Research', body: missing, abs: true, noindex: true },
};

function render({ title, body, ruler, nav, abs, noindex }, v) {
  // The 404 page can be served at any depth, so its links are absolute.
  const to = (p) => (abs ? `/research/${p === './' ? '' : p}` : p);
  const item = (p, label) => `<a href="${to(p)}"${nav === p ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${title}</title>
<meta name="theme-color" content="#013399">${noindex ? '\n<meta name="robots" content="noindex">' : ''}
<link rel="icon" href="/research/assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/research/assets/apple-touch-icon.png">
<link rel="preload" href="/research/assets/fonts/stix-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/research/assets/research.css?v=${v.css}">
<script defer src="/research/assets/site.js?v=${v.js}"></script>
<script src="/_vercel/insights/script.js" defer></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<div class="wrap">
<header class="top">${logo(to('./'))}<nav class="main" aria-label="Main">${item('about', 'About')}${item('claims', 'Claims')}${item('papers', 'Papers')}${item('help', 'Help out')}<a href="${to('me')}" class="me" id="me">Sign in</a></nav></header>
${ruler ? RULER : ''}
<main id="content">
${body}
</main>
<footer class="foot">${logo(to('./'))}<span>Fergana, Uzbekistan</span><div>${item('parents', 'For parents')}<a href="${TG}" ${ext}>Telegram</a><a href="https://www.instagram.com/turon.mun/" ${ext}>Instagram</a><a href="mailto:${MAIL}">${MAIL}</a><a href="https://turon.one/privacy">Privacy</a></div></footer>
</div>
</body>
</html>
`;
}

export function buildResearchPages(dir) {
  const v = { css: version(`${dir}/assets/research.css`), js: version(`${dir}/assets/site.js`) };
  for (const [file, page] of Object.entries(PAGES)) writeFileSync(`${dir}/${file}`, render(page, v));
}
