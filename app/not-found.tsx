import Link from 'next/link';

export default function NotFound() {
  return <div className="oops"><h1>This page does not exist</h1><p>The link may be old, or was typed with a mistake.</p><Link className="btn primary" href="/">Dashboard</Link></div>;
}
