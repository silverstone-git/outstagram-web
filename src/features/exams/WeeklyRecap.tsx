import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Headphones, Loader2, Pause, Play, RefreshCw, SkipBack, SkipForward } from 'lucide-react';
import { toast } from 'sonner';
import { Latex } from './Latex';
import { MeAPI, RecapNotReady, type PodcastInfo, type QuestionShow } from '../me/meApi';
import { tr } from '../../lib/tr';

/** The Mistake Podcast on the web (app: outstagram_mobile lib/features/podcast). The server's weekly script is read
 *  aloud with the browser's own voices (Web Speech API) instead of the app's rendered audio, and shown as a
 *  read-along: spoken lines as text, questions rendered with LaTeX (never the spoken-maths words). */
interface Item { chapter: number; speak: string; text?: string; show?: QuestionShow }

/** Chrome stops long utterances after ~15 s: speak at most ~220 chars at a time, split at sentence ends. */
const chunks = (s: string, max = 220): string[] => {
  const out: string[] = [];
  let cur = '';
  for (const part of s.split(/(?<=[.!?।])\s+/)) {
    if ((cur + ' ' + part).trim().length > max && cur) { out.push(cur.trim()); cur = part; } else cur = `${cur} ${part}`;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

function itemsOf(p: PodcastInfo): { items: Item[]; chapters: string[] } {
  const items: Item[] = [];
  const chapters: string[] = [];
  for (const seg of p.script?.segments ?? []) {
    const chapter = chapters.length;
    chapters.push(seg.kind === 'intro' ? tr('Intro') : seg.kind === 'outro' ? tr('Wrap-up') : seg.topic || tr('Topic'));
    if (seg.text?.trim()) items.push({ chapter, speak: seg.text, text: seg.text });
    for (const part of seg.parts ?? []) if (part.text?.trim()) items.push({ chapter, speak: part.text, show: part.show, text: part.show ? undefined : part.text });
  }
  return { items, chapters };
}

function pickVoice(locale: string): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis?.getVoices() ?? [];
  const norm = (s: string) => s.toLowerCase().replace('_', '-');
  return all.find((v) => norm(v.lang) === norm(locale)) ?? all.find((v) => norm(v.lang).startsWith(norm(locale).split('-')[0])) ?? null;
}

export function WeeklyRecap({ onBack }: { onBack: () => void }) {
  const [pod, setPod] = useState<PodcastInfo | null>(null);
  const [notReady, setNotReady] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playRef = useRef(false);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const load = (refresh = false) => {
    setLoading(true);
    stop();
    MeAPI.weeklyRecap(refresh)
      .then((p) => { setPod(p); setAt(0); setNotReady(null); })
      .catch((e) => {
        if (e instanceof RecapNotReady) setNotReady(e.code === 'cold_start'
          ? tr('Answer at least 8 questions this week and your recap will be ready.')
          : tr('Nothing to review this week. Get a few questions wrong and come back!'));
        else setError(e instanceof Error ? e.message : tr('Could not load your recap'));
      })
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); return () => window.speechSynthesis?.cancel(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { items, chapters } = useMemo(() => (pod ? itemsOf(pod) : { items: [], chapters: [] }), [pod]);
  const locale = pod?.script?.voice_locale ?? 'en-IN';

  function stop() { playRef.current = false; setPlaying(false); window.speechSynthesis?.cancel(); }

  const speakFrom = (i: number) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    if (i >= items.length) { stop(); setAt(0); return; }
    setAt(i);
    itemRefs.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const parts = chunks(items[i].speak);
    const voice = pickVoice(locale);
    parts.forEach((text, k) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = locale;
      if (voice) u.voice = voice;
      u.rate = 0.95;
      if (k === parts.length - 1) u.onend = () => { if (playRef.current) speakFrom(i + 1); };
      u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') { stop(); toast.error(tr('Your browser could not read this aloud.')); } };
      synth.speak(u);
    });
  };
  const play = (i = at) => { playRef.current = true; setPlaying(true); speakFrom(i); };
  const jump = (i: number) => { const n = Math.max(0, Math.min(items.length - 1, i)); if (playRef.current) speakFrom(n); else setAt(n); };
  const chapterStart = (c: number) => items.findIndex((x) => x.chapter === c);
  const cur = items[at]?.chapter ?? 0;

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-4" data-testid="weekly-recap-screen">
      <button type="button" onClick={() => { stop(); onBack(); }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" />{tr('Review')}
      </button>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-primary">{pod?.script?.title || tr('Weekly recap')}</h1>
          <p className="text-sm text-muted-foreground">
            {pod ? tr('{p0} questions · about {p1} min', { p0: pod.script?.questions ?? 0, p1: Math.max(1, Math.round((pod.est_seconds ?? pod.script?.est_seconds ?? 0) / 60)) })
              : tr('Your mistakes of the week, talked through.')}
          </p>
        </div>
        {pod && (
          <button type="button" onClick={() => load(true)} title={tr('Rebuild with this week\'s newest answers')}
            className="shrink-0 inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary">
            <RefreshCw className="w-3.5 h-3.5" />{tr('Update')}
          </button>
        )}
      </header>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        : notReady ? (
          <div className="flex flex-col items-center text-center gap-3 py-10 px-6" data-testid="recap-not-ready">
            <Headphones className="w-10 h-10 text-primary" /><p>{notReady}</p>
          </div>
        ) : error ? <p className="text-sm text-destructive">{error}</p>
          : (
            <>
              {chapters.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {chapters.map((c, i) => (
                    <button key={i} type="button" onClick={() => jump(chapterStart(i))}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${i === cur ? 'border border-primary bg-primary/10 text-primary' : 'border border-transparent bg-secondary text-muted-foreground hover:text-foreground'}`}>
                      {c}
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-3">
                {items.map((it, i) => (
                  <div key={i} ref={(el) => { itemRefs.current[i] = el; }} onClick={() => jump(i)}
                    className={`cursor-pointer rounded-2xl border p-4 transition-colors ${i === at ? 'border-primary bg-card' : 'border-border bg-card/60 opacity-80 hover:opacity-100'}`}>
                    {it.show ? <ShowCard s={it.show} /> : <p className="text-sm leading-relaxed">{it.text}</p>}
                  </div>
                ))}
              </div>
              {!canSpeak && <p className="text-xs text-muted-foreground">{tr('This browser can\'t read aloud. You can still read along.')}</p>}
            </>
          )}

      {pod && items.length > 0 && canSpeak && (
        <div className="fixed bottom-20 md:bottom-6 inset-x-0 z-20 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-card shadow-lg px-3 py-2">
            <button type="button" aria-label={tr('Previous topic')} onClick={() => jump(chapterStart(Math.max(0, cur - 1)))} className="p-2 rounded-full hover:bg-secondary"><SkipBack className="w-4 h-4" /></button>
            <button type="button" aria-label={playing ? tr('Pause') : tr('Play')} onClick={() => (playing ? stop() : play())} data-testid="recap-play"
              className="p-3 rounded-full bg-primary text-primary-foreground hover:opacity-90">
              {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
            </button>
            <button type="button" aria-label={tr('Next topic')} onClick={() => { const n = chapterStart(cur + 1); if (n >= 0) jump(n); }} className="p-2 rounded-full hover:bg-secondary"><SkipForward className="w-4 h-4" /></button>
            <span className="pl-1 pr-2 text-xs tabular-nums text-muted-foreground">{at + 1}/{items.length}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function ShowCard({ s }: { s: QuestionShow }) {
  const isNat = (s.qtype ?? '').toUpperCase() === 'NAT';
  const picked = isNat ? (s.picked_value ? [s.picked_value] : []) : s.picked ?? [];
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs font-medium text-muted-foreground">{tr('Question {n}', { n: s.n ?? '' })}</p>
      {s.stem && <div className="leading-relaxed"><Latex>{s.stem}</Latex></div>}
      {picked.length > 0 && <div><span className="text-xs text-muted-foreground">{tr('You answered')}: </span><span className="text-destructive"><Latex>{picked.join(', ')}</Latex></span></div>}
      {(s.right?.length ?? 0) > 0 && <div><span className="text-xs text-muted-foreground">{tr('Correct answer')}: </span><span className="font-medium"><Latex>{s.right!.join(', ')}</Latex></span></div>}
      {s.misconception && <p className="text-xs text-muted-foreground">{tr('The slip: {m}', { m: s.misconception })}</p>}
      {s.explanation && <div className="rounded-xl bg-secondary/60 p-3 leading-relaxed"><Latex>{s.explanation}</Latex></div>}
      {(s.equations ?? []).map((e, i) => (
        <div key={i} className="overflow-x-auto">{e.name && <span className="text-xs text-muted-foreground">{e.name}: </span>}<Latex>{`$${e.latex}$`}</Latex></div>
      ))}
    </div>
  );
}
