import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { errorMessage } from '@/lib/program';
import { parentAnswer, parentPage, type ParentPage } from '@/lib/research';
import { Failed, Loading, MAIL, Now, Paper, Row } from './Paper';

type Lang = 'uz' | 'en';
/** Uzbek first: most parents read this page in it. */
const T = {
  uz: {
    title: (n: string) => `${n} Turon Research maktabida o‘qishni xohlaydi`,
    about: 'Bu 8 haftalik bepul tadqiqot maktabi. Darslar haftada bir marta, onlayn, 90 daqiqa. Birinchi va oxirgi kun yuzma-yuz o‘tishi mumkin. Joyini oldindan aytamiz.',
    to: 'Siz nimaga ruxsat berasiz',
    list: (n: string) => [`${n} darslarda, jumladan birinchi va oxirgi kunda qatnashadi.`, `${n} ismlar yozilmaydigan so‘rovnomada qatnashadi.`, 'Yozishmalar faqat Turon koordinatori bor guruhda bo‘ladi.'],
    change: 'Fikringiz o‘zgarsa, istalgan vaqtda shu sahifada ruxsatni qaytarib olishingiz mumkin.',
    name: 'Ism va familiyangiz', yes: 'Ruxsat beraman', ask: 'Savolim bor', noName: 'Ism va familiyangizni yozing.',
    done: 'Rahmat! Ruxsatingizni oldik.', doneText: 'Farzandingiz buni o‘z sahifasida ko‘radi. Sahifani yopsangiz bo‘ladi.',
    undo: 'Ruxsatni qaytarib olish', undone: 'Ruxsat qaytarib olindi', undoneText: 'Fikringiz o‘zgarsa, quyida yana ruxsat berishingiz mumkin.',
    bad: 'Bu havola ishlamaydi', badText: 'Farzandingizdan yangi havolani so‘rang yoki bizga yozing.',
    example: 'Bu namuna. Bu yerda hech narsa saqlanmaydi.', privacy: 'Ismingizni faqat ruxsatni tasdiqlash uchun saqlaymiz.',
  },
  en: {
    title: (n: string) => `${n} wants to join the Turon Research School`,
    about: 'It’s a free, eight-week research school. Sessions are online, once a week, for 90 minutes. The first and last days may be in person. We tell you where beforehand.',
    to: 'What you are agreeing to',
    list: (n: string) => [`${n} joins the sessions, including the first and last days.`, `${n} takes part in a survey that doesn’t record names.`, 'Messages stay in a group that includes a Turon coordinator.'],
    change: 'If you change your mind, you can take your permission back on this page at any time.',
    name: 'Your full name', yes: 'I give permission', ask: 'I have a question', noName: 'Please write your full name.',
    done: 'Thank you. We have your permission.', doneText: 'Your child will see it on their page. You can close this one.',
    undo: 'Take my permission back', undone: 'You took your permission back', undoneText: 'If you change your mind, you can give it again below.',
    bad: 'This link doesn’t work', badText: 'Ask your child for a new one, or write to us.',
    example: 'This is an example. Nothing here is saved.', privacy: 'We keep your name only as proof of your permission.',
  },
} as const;

/** research.turon.one/parent/CODE: a parent's permission, without an account. The code is the key; /parent/example saves nothing. */
export default function ResearchParent() {
  const { code = '' } = useParams();
  const example = code === 'example';
  const [lang, setLang] = useState<Lang>('uz');
  const [page, setPage] = useState<ParentPage | null>();
  const [failed, setFailed] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = T[lang];

  const load = useCallback(async () => {
    setFailed(null);
    if (example) { setPage({ student: 'Madina Karimova', agreed_at: null, withdrawn_at: null }); return; }
    try { setPage(await parentPage(code)); } catch (err) { setFailed(errorMessage(err)); }
  }, [code, example]);
  useEffect(() => { void load(); }, [load]);

  const answer = async (agree: boolean) => {
    if (agree && name.trim().length < 3) { setProblem(t.noName); document.getElementById('parent-name')?.focus(); return; }
    setBusy(true); setProblem(null);
    const now = new Date().toISOString();
    try {
      setPage(example ? { ...page!, agreed_at: agree ? now : null, withdrawn_at: agree ? null : now } : await parentAnswer(code, agree, name.trim()));
      window.scrollTo(0, 0);
    } catch (err) { setProblem(errorMessage(err)); }
    setBusy(false);
  };

  let body: React.ReactNode;
  if (failed) body = <Failed message={failed} retry={load} />;
  else if (page === undefined) body = <Loading />;
  else body = (
    <Row>
      <div lang={lang}>
        <div className="lang" role="group" aria-label="Til / Language">
          {(['uz', 'en'] as const).map(l => <button key={l} type="button" className="t" lang={l} aria-pressed={lang === l} onClick={() => { setLang(l); setProblem(null); }}>{l === 'uz' ? 'O‘zbekcha' : 'English'}</button>)}
        </div>
        {!page ? <><h1 className="sm">{t.bad}</h1><p className="lead top14">{t.badText} <a href={`mailto:${MAIL}`}>{MAIL}</a></p></> : <>
          {example && <p className="small"><b>{t.example}</b></p>}
          <h1 className="sm">{t.title(page.student)}</h1>
          <div aria-live="polite">
            {page.agreed_at && <Now title={t.done} text={t.doneText} />}
            {page.withdrawn_at && <Now title={t.undone} text={t.undoneText} />}
          </div>
          <p className="lead top14">{t.about}</p>
          <h2>{t.to}</h2>
          <ul className="rules">{t.list(page.student.split(/\s+/)[0]).map(x => <li key={x}>{x}</li>)}</ul>
          <p>{t.change}</p>
          {page.agreed_at
            ? <div className="bs"><button type="button" className="t" disabled={busy} onClick={() => void answer(false)}>{t.undo}</button></div>
            : (
              <form noValidate className="top14" onSubmit={e => { e.preventDefault(); void answer(true); }}>
                <div className="fld"><label className="f" htmlFor="parent-name">{t.name}</label>
                  <input id="parent-name" value={name} maxLength={120} autoComplete="name" onChange={e => setName(e.target.value)} className={problem ? 'bad' : ''} aria-invalid={!!problem} aria-describedby={problem ? 'parent-e' : undefined} />
                  <p className="small">{t.privacy}</p></div>
                <div className="bs"><button className="b" disabled={busy}>{t.yes}</button><a className="t" href={`mailto:${MAIL}`}>{t.ask}</a></div>
              </form>
            )}
          {problem && <p className="err" id="parent-e" role="alert">{problem}</p>}
        </>}
      </div>
    </Row>
  );
  return <Paper title="Parent permission" noindex>{body}</Paper>;
}
