'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, apiRecent } from './client';
import { imageryInfo } from './imageryInfo';
import { allModules } from './catalog';
import { isStale } from './geometry';
import type { Design, Project, Results, Settings } from './types';

// Loads one design with its project and settings. With "share" it loads what a shared link shows instead.
export function useDesign(id: string | undefined, share?: string) {
  const [design, setDesign] = useState<Design | null>(null);
  const [project, setProject] = useState<Omit<Project, 'designs'> | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [calcBusy, setCalcBusy] = useState(false);
  const [calcError, setCalcError] = useState('');
  const [sharedAt, setSharedAt] = useState('');

  useEffect(() => {
    (share ? api(`/api/share/${share}`) : apiRecent(`/api/designs/${id}`)).then((r) => {
      // the satellite source is asked for now, so it is known by the time the 3D scene starts
      if (r.project && !r.project.noMap) imageryInfo(share ? `/api/share/${share}` : '/api', r.project.lat, r.project.lng).catch(() => {});
      setDesign(r.design); setProject(r.project); setSettings(r.settings); setSharedAt(r.createdAt || '');
    }).catch((e) => setError(e.message));
  }, [id, share]);

  const mods = useMemo(() => allModules(settings), [settings]);
  const stale = useMemo(() => !share && !!design && isStale(design, mods, settings?.losses), [share, design, mods, settings]); // a shared link is checked by the server

  // beforeCalc lets the editor finish saving first
  const calculate = useCallback(async (beforeCalc?: () => Promise<void>) => {
    if (!id) return null;
    setCalcBusy(true); setCalcError('');
    try {
      if (beforeCalc) await beforeCalc();
      const r = await api<{ results: Results }>(`/api/designs/${id}/calculate`, 'POST');
      setDesign((d) => (d ? { ...d, results: r.results } : d));
      return r.results;
    } catch (e: any) { setCalcError(e.message); return null; } finally { setCalcBusy(false); }
  }, [id]);

  return { design, setDesign, project, setProject, settings, mods, error, stale, calculate, calcBusy, calcError, sharedAt };
}
