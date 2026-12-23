import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Loader2, PartyPopper, Sigma } from 'lucide-react';
import { toast } from 'sonner';
import { ExamAPI, type EquationCard } from './examApi';
import { Latex } from './Latex';
import { EquationZone } from './EquationPicker';
import { studyOnly } from '../../lib/age';
import { tr } from '../../lib/tr';

type Grade = 'again' | 'hard' | 'good';

const due = (c: EquationCard) => !c.learnt && new Date(c.due_at + (c.due_at.endsWith('Z') ? '' : 'Z')).getTime() <= Date.now();

/** Daily Review 2.0 Phase 3 on the web, same cards as the app's Equations tab (outstagram_mobile
 *  lib/features/exams/equation_cards.dart): formulas from questions you got wrong (their key_equations) and equations
 *  you saved. The front asks for the formula by name, the back shows it; you grade yourself Again / Hard / Good. */
export function FormulaCards({ onBack }: { onBack: () => void }) {
  const [queue, setQueue] = useState<EquationCard[] | null>(null);
  const [counts, setCounts] = useState({ total: 0, learnt: 0 });
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);

  useEffect(() => {
    ExamAPI.equationCards()
      .then((l) => {
        setCounts({ total: l.total, learnt: l.learnt });
        setQueue(l.cards.filter(due).sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 20));
      })
      .catch((e) => setError(e instanceof Error ? e.message : tr('Could not load your formulas')));
  }, []);

  const grade = (g: Grade) => {
    if (!queue?.length) return;
    const [c, ...rest] = queue;
    setQueue(g === 'again' ? [...rest, c] : rest); // "again": once more later in this session
    if (g !== 'again') setDone((d) => d + 1);
    setShown(false);
    ExamAPI.gradeRecall(c.id, g).catch(() => toast.error(tr('Could not save that grade. Check your connection.')));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!queue?.length || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true); }
      else if (shown && ['1', '2', '3'].includes(e.key)) grade((['again', 'hard', 'good'] as Grade[])[+e.key - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const c = queue?.[0];
  const name = c?.data?.name ?? null;
  const when = c?.data?.when ?? null;
  const open = !!c && !name && !when; // nothing to ask by: show it and ask what it means
  const back = shown || open;

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-8 space-y-4" data-testid="formula-cards-screen">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" />{studyOnly() ? tr('Study') : tr('Exams')}
      </button>
      <header>
        <h1 className="text-2xl font-bold text-primary">{tr('Formulas to revise')}</h1>
        <p className="text-sm text-muted-foreground">{tr('Recall each formula, then check and grade yourself.')}</p>
      </header>

      {error && !queue ? <p className="text-sm text-destructive">{error}</p>
        : queue === null ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          : counts.total === 0 ? (
            <Note icon={<Sigma className="w-10 h-10 text-primary" />}
              text={studyOnly() ? tr('No saved equations yet. Press and hold an equation in an explanation to save it here.') : tr('No formulas yet. When you miss a question, the formulas it needed show up here. Equations you save do too.')} />
          ) : !c ? (
            <Note icon={<PartyPopper className="w-10 h-10 text-primary" />}
              text={done > 0 ? tr('Well done! {p0} formulas revised. Come back later for the next round.', { p0: done })
                : tr('No formulas due right now. Come back later for the next round.')}
              footer={tr('{p0} formulas · {p1} learnt', { p0: counts.total, p1: counts.learnt })} />
          ) : (
            <>
              <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                <div className="h-full bg-primary transition-all" style={{ width: `${(100 * done) / (done + queue.length)}%` }} />
              </div>
              <div className="rounded-2xl border border-border bg-card p-5 space-y-4" data-testid="formula-card">
                <p className="text-xs text-muted-foreground">
                  {c.data?.source === 'saved' ? tr('Saved equation') : tr('From a question you missed')}
                </p>
                <h2 className="text-xl font-semibold leading-snug">
                  {name ? tr('Formula for {name}?', { name }) : open ? tr('Do you know what this means and when to use it?') : tr('Which equation fits?')}
                </h2>
                {when && <p className="text-sm text-muted-foreground">{tr('When: {when}', { when })}</p>}
                <div className="rounded-xl bg-secondary/60 px-4 py-6 min-h-24 flex items-center justify-center overflow-x-auto">
                  {back ? <div className="text-lg" data-testid="formula-back"><EquationZone meta={{}}><Latex>{`$$${c.latex}$$`}</Latex></EquationZone></div>
                    : <p className="text-sm text-muted-foreground">{tr('Say it or write it down, then check.')}</p>}
                </div>
              </div>
              {!back ? (
                <button type="button" onClick={() => setShown(true)} data-testid="formula-show"
                  className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold hover:opacity-90">
                  {tr('Show formula')}
                </button>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <GradeButton onClick={() => grade('again')} label={tr('Again')} k="1" testid="formula-again" />
                  <GradeButton onClick={() => grade('hard')} label={tr('Hard')} k="2" testid="formula-hard" />
                  <GradeButton onClick={() => grade('good')} label={tr('Good')} k="3" testid="formula-good" primary />
                </div>
              )}
            </>
          )}
    </div>
  );
}

function GradeButton({ onClick, label, k, testid, primary }: { onClick: () => void; label: string; k: string; testid: string; primary?: boolean }) {
  return (
    <button type="button" onClick={onClick} data-testid={testid}
      className={`rounded-xl py-3 font-semibold ${primary ? 'bg-primary text-primary-foreground hover:opacity-90' : 'border border-border bg-card hover:border-primary'}`}>
      {label} <span className="hidden sm:inline text-xs opacity-60">({k})</span>
    </button>
  );
}

function Note({ icon, text, footer }: { icon: ReactNode; text: string; footer?: string }) {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-10 px-6">
      {icon}
      <p>{text}</p>
      {footer && <p className="text-xs text-muted-foreground">{footer}</p>}
    </div>
  );
}
