import fs from 'fs';
import path from 'path';
import type { CSSProperties, ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import marksJson from '@/lib/guideMarks.json';
import { CHAPTERS, EDITION, SECTIONS, type Part } from '@/lib/guideContent';
import './guide.css';

// The customer guide. It needs no sign-in and reads nothing from the database.
export const dynamic = 'force-static';
export const metadata = { title: 'User guide · SunCraft3D', description: 'How to use SunCraft3D, step by step' };

type Mark = { x: number; y: number; w: number; h: number; at?: string } | null; // per cent of the picture
const SHOTS = marksJson as unknown as Record<string, { width: number; height: number; marks: Mark[] }>;
const PDF = '/guide/SunCraft3D-User-Guide.pdf';
const hasPdf = fs.existsSync(path.join(process.cwd(), 'public', PDF));

// Sections are numbered inside their chapter (2.3), pictures through the whole guide.
const BOOK = CHAPTERS.map((c, k) => ({ ...c, n: k + 1, sections: c.ids.map((id, i) => { const s = SECTIONS.find((x) => x.id === id); if (!s) throw new Error('No guide section: ' + id); return { ...s, no: `${k + 1}.${i + 1}` }; }) }));
if (SECTIONS.length !== BOOK.flatMap((c) => c.ids).length) throw new Error('A guide section is in no chapter');
const FIGURES = new Map(BOOK.flatMap((c) => c.sections).flatMap((s) => s.parts).flatMap((p) => (p.kind === 'shot' && SHOTS[p.id] ? [p.id] : [])).map((id, i) => [id, i + 1]));

const rich = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/g).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t));

function Shot({ p }: { p: Extract<Part, { kind: 'shot' }> }) {
  const s = SHOTS[p.id];
  if (!s) return null;
  return (
    <figure className={`g-shot${p.side ? ' g-side' : ''}`} style={{ '--ratio': s.width / s.height, '--tall': `${p.tall || 104}mm` } as CSSProperties}>
      <div className="g-pic">
        <img src={`/guide/${p.id}.jpg`} width={s.width} height={s.height} alt={p.caption} />
        {s.marks.map((m, i) => m && (
          <span key={i} className="g-box" style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}><i className={`${m.at || 'tl'}`}>{i + 1}</i></span>
        ))}
      </div>
      <figcaption>
        <div className="g-cap"><span>Figure {FIGURES.get(p.id)}</span>{p.caption}</div>
        {p.notes.length > 0 && <ol className="g-notes">{p.notes.map((n, i) => <li key={i}><i>{i + 1}</i><div><b>{n.t}.</b> {rich(n.d)}</div></li>)}</ol>}
      </figcaption>
    </figure>
  );
}

function Piece({ p }: { p: Part }) {
  switch (p.kind) {
    case 'text': return <p>{rich(p.text)}</p>;
    case 'head': return <h4>{p.text}</h4>;
    case 'steps': return <ol className="g-steps">{p.items.map((t, i) => <li key={i}>{rich(t)}</li>)}</ol>;
    case 'flow': return <ol className="g-flow">{p.items.map((n, i) => <li key={i}><b>{n.t}</b><span>{n.d}</span></li>)}</ol>;
    case 'checks': return <ul className="g-checks">{p.items.map((t, i) => <li key={i}><i />{rich(t)}</li>)}</ul>;
    case 'list': return <ul className="g-list">{p.items.map((t, i) => <li key={i}>{rich(t)}</li>)}</ul>;
    case 'shot': return <Shot p={p} />;
    case 'important': case 'tip': return <aside className={`g-note ${p.kind}`}><b>{p.kind === 'tip' ? 'Tip' : 'Important'}: {p.title}</b><p>{rich(p.text)}</p></aside>;
    case 'table': return (
      <div className="g-scroll"><table className="g-table"><thead><tr>{p.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{p.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{rich(c)}</td>)}</tr>)}</tbody></table></div>
    );
    case 'faq': return <dl className="g-faq">{p.items.map((f, i) => <div key={i}><dt>{f.q}</dt><dd>{rich(f.a)}</dd></div>)}</dl>;
  }
}

const Toc = () => (
  <ol className="g-chapters">{BOOK.map((c) => (
    <li key={c.n}><b><a href={`#chapter-${c.n}`}><i>{c.n}</i><span>{c.title}</span><em data-page={`chapter-${c.n}`} /></a></b>
      <ol>{c.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}><i>{s.no}</i><span>{s.title}</span><em data-page={s.id} /></a></li>)}</ol>
    </li>
  ))}</ol>
);

export default function GuidePage() {
  return (
    <div className="guide">
      <div className="g-bar no-print">
        <a href="/">← Back to the app</a>
        <span />
        {hasPdf && <a className="g-get" href={PDF} download>Download PDF</a>}
      </div>
      <header className="g-cover">
        <div className="g-title">
          <div className="g-brand"><Logo /></div>
          <h1>User Guide</h1>
          <p>Plan solar plants on one shed or many, estimate what they generate, and deliver a report under your own name.</p>
          <div className="g-edition">{EDITION.number}<span>{EDITION.date}</span></div>
        </div>
        {SHOTS.cover && <img src="/guide/cover.jpg" width={SHOTS.cover.width} height={SHOTS.cover.height} alt="A solar plant layout in SunCraft3D" />}
      </header>
      <div className="g-body">
        <nav className="g-side-nav no-print" aria-label="Sections"><Toc /></nav>
        <main className="g-main">
          <nav className="g-toc" aria-label="Contents">
            <h2>Contents</h2>
            <Toc />
            <div className="g-about">
              <h3>About this guide</h3>
              <p>It is written for companies that design and sell rooftop solar plants. No earlier experience with SunCraft3D is needed.</p>
              <p><b>Bold words</b> are the exact words on the screen. Numbers in a picture belong to the notes below it. All lengths are in metres.</p>
              <p>The projects, companies and people in the pictures are made-up examples.</p>
            </div>
          </nav>
          {BOOK.map((c) => (
            <div key={c.n} className={`g-chapter ch${c.n}`} id={`chapter-${c.n}`}>
              <h2 className="g-ch"><span>{c.n}</span>{c.title}</h2>
              {c.sections.map((s) => (
                <section key={s.id} id={s.id}>
                  <h3 className="g-h"><span>{s.no}</span>{s.title}</h3>
                  <p className="g-lead">{rich(s.lead)}</p>
                  {s.parts.map((p, i) => <Piece key={i} p={p} />)}
                </section>
              ))}
              {c.n === BOOK.length && <p className="g-end">SunCraft3D User Guide, {EDITION.number}, {EDITION.date}. Generation figures in SunCraft3D are estimates; see section {BOOK.flatMap((x) => x.sections).find((s) => s.id === 'accuracy')!.no}.</p>}
            </div>
          ))}
        </main>
      </div>
    </div>
  );
}
