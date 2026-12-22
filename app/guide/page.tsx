import fs from 'fs';
import path from 'path';
import type { CSSProperties, ReactNode } from 'react';
import marksJson from '@/lib/guideMarks.json';
import { SECTIONS, type Part } from '@/lib/guideContent';
import './guide.css';

// The customer guide. It needs no sign-in and reads nothing from the database.
export const dynamic = 'force-static';
export const metadata = { title: 'User guide · SunCraft3D', description: 'How to use SunCraft3D, step by step' };

type Mark = { x: number; y: number; w: number; h: number; at?: string } | null; // per cent of the picture
const SHOTS = marksJson as unknown as Record<string, { width: number; height: number; marks: Mark[] }>;
const PDF = '/guide/SunCraft3D-User-Guide.pdf';
const hasPdf = fs.existsSync(path.join(process.cwd(), 'public', PDF));

const rich = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/g).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t));

function Shot({ p }: { p: Extract<Part, { kind: 'shot' }> }) {
  const s = SHOTS[p.id];
  if (!s) return null;
  return (
    <figure className={`g-shot${p.side ? ' g-side' : ''}`} style={{ '--ratio': s.width / s.height } as CSSProperties}>
      <div className="g-pic">
        <img src={`/guide/${p.id}.jpg`} width={s.width} height={s.height} alt={p.caption} />
        {s.marks.map((m, i) => m && (
          <span key={i} className="g-box" style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}><i className={`${m.at || 'tl'}${m.x < 1.5 && !/r/.test(m.at || '') ? ' edge' : ''}`}>{i + 1}</i></span>
        ))}
      </div>
      <figcaption>
        <div className="g-cap">{p.caption}</div>
        {p.notes.length > 0 && <ol className="g-notes">{p.notes.map((n, i) => <li key={i}><i>{i + 1}</i><div><b>{n.t}.</b> {rich(n.d)}</div></li>)}</ol>}
      </figcaption>
    </figure>
  );
}

function Piece({ p }: { p: Part }) {
  switch (p.kind) {
    case 'text': return <p>{rich(p.text)}</p>;
    case 'head': return <h3>{p.text}</h3>;
    case 'steps': return <ol className="g-steps">{p.items.map((t, i) => <li key={i}>{rich(t)}</li>)}</ol>;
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

export default function GuidePage() {
  return (
    <div className="guide">
      <div className="g-bar no-print">
        <a href="/">← Back to the app</a>
        <span />
        {hasPdf && <a className="g-get" href={PDF} download>Download PDF</a>}
      </div>
      <main className="g-main">
        <header className="g-cover">
          <div className="g-brand"><span className="brand-mark" />SunCraft3D</div>
          <h1>User guide</h1>
          <p>How to plan a solar plant on one shed or many, work out what it will generate, and send your customer a report with your logo.</p>
          {SHOTS.cover && <img src="/guide/cover.jpg" width={SHOTS.cover.width} height={SHOTS.cover.height} alt="A solar plant layout in SunCraft3D" />}
          <p className="g-fine">The projects, companies and people in the pictures are made-up examples.</p>
        </header>
        <nav className="g-toc" aria-label="Contents">
          <h2>Contents</h2>
          <ol>{SECTIONS.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
        </nav>
        {SECTIONS.map((s, n) => (
          <section key={s.id} id={s.id}>
            <h2><span>{n + 1}</span>{s.title}</h2>
            <p className="g-lead">{rich(s.lead)}</p>
            {s.parts.map((p, i) => <Piece key={i} p={p} />)}
          </section>
        ))}
      </main>
    </div>
  );
}
