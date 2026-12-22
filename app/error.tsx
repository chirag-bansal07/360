'use client';
import { useEffect } from 'react';

// Shown when a screen fails. Saved work is safe: layouts are stored as they are made.
export default function ScreenError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="oops"><h1>This screen ran into a problem</h1><p>Your saved work is safe. Try again, or go back to the dashboard.</p>
      <div className="row" style={{ justifyContent: 'center' }}><button className="btn primary" onClick={reset}>Try again</button><a className="btn" href="/">Dashboard</a></div></div>
  );
}
