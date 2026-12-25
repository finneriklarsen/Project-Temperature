import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import baseQuestions from '../data/questions.json';
import { backend } from '../backend';
import { buildBank, type Bank } from './bank';
import { withDefaultBanks } from './changeImpact';
import type { SurveyQuestion } from './stakeholder';
import { mergeConfig, type AppConfig, type Profile, type Question } from './types';

interface Toast { id: number; text: string; tone?: 'ok' | 'err' | 'info' }

interface Ctx {
  ready: boolean;
  profile: Profile | null;
  config: AppConfig;
  questions: Question[];
  /** Interview questions of every user survey, editable by admins; `survey` says which bank each belongs to. */
  surveyQuestions: SurveyQuestion[];
  bank: Bank;
  live: number; // bumps when a live update arrives
  toast: (text: string, tone?: Toast['tone']) => void;
  toasts: Toast[];
  refreshProfile: () => Promise<void>;
  updateConfig: (c: AppConfig) => Promise<void>;
  adminOpen: boolean;
  setAdminOpen: (o: boolean) => void;
  adminGate: boolean;
  setAdminGate: (o: boolean) => void;
}

const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [config, setConfig] = useState<AppConfig>(mergeConfig(null));
  const [questions, setQuestions] = useState<Question[]>(baseQuestions as Question[]);
  const [surveyQuestions, setSurveyQuestions] = useState<SurveyQuestion[]>(() => withDefaultBanks(null));
  const [live, setLive] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminGate, setAdminGate] = useState(false);
  const tid = useRef(0);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = ++tid.current;
    setToasts(t => [...t, { id, text, tone }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), tone === 'info' && text.length > 60 ? 9000 : 3800);
  }, []);

  const loadConfig = useCallback(async () => setConfig(mergeConfig(await backend.getConfig().catch(() => null))), []);
  const loadQuestions = useCallback(async () => {
    const q = await backend.getQuestions().catch(() => null);
    setQuestions(q && q.length ? q : (baseQuestions as Question[]));
  }, []);

  const loadSurvey = useCallback(async () => {
    setSurveyQuestions(withDefaultBanks(await backend.getSurveyQuestions().catch(() => null)));
  }, []);

  useEffect(() => {
    let first = true;
    Promise.all([backend.getProfile().then(setProfile), loadConfig(), loadQuestions(), loadSurvey()]).finally(() => setReady(true));
    const offA = backend.onAuthChange(p => setProfile(p));
    const offD = backend.subscribe(async w => {
      if (w === 'config') await loadConfig(); else if (w === 'survey') await loadSurvey(); else await loadQuestions();
      if (!first) setLive(n => n + 1);
    });
    first = false;
    return () => { offA(); offD(); };
  }, [loadConfig, loadQuestions, loadSurvey]);

  // Accent color is live-editable from the admin panel.
  useEffect(() => { document.documentElement.style.setProperty('--y', config.accent); }, [config.accent]);

  const bank = useMemo(() => buildBank(questions), [questions]);

  const value: Ctx = {
    ready, profile, config, questions, surveyQuestions, bank, live, toast, toasts,
    refreshProfile: async () => setProfile(await backend.getProfile()),
    updateConfig: async c => { setConfig(c); await backend.setConfig(c); },
    adminOpen, setAdminOpen, adminGate, setAdminGate,
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}

/** Secret gesture: tap the element 5 times within 2 seconds. */
export function useSecretTaps(onUnlock: () => void, n = 5) {
  const taps = useRef<number[]>([]);
  return () => {
    const now = Date.now();
    taps.current = [...taps.current.filter(t => now - t < 2000), now];
    if (taps.current.length >= n) { taps.current = []; onUnlock(); }
  };
}
