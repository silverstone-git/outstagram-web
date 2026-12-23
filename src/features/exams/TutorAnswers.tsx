import { useEffect, useState } from 'react';
import { ChevronRight, MessageCircleReply, X } from 'lucide-react';
import { MeAPI, utc, type TutorAnswer } from '../me/meApi';
import { tr } from '../../lib/tr';
import { Latex } from './Latex';

const SEEN_KEY = 'tutor_answers_seen';
const seenIds = (): Set<number> => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')); } catch { return new Set(); } };

/** "Your tutor answered" notices (app: outstagram_mobile lib/features/tutor/tutor_answers.dart): answers the tutor
 *  finished in the last 3 days (GET /me/tutor-answers). Opening or dismissing one hides it on this browser. */
export function TutorAnswers({ onOpen }: { onOpen: (attemptId: string, questionId: string) => void }) {
  const [items, setItems] = useState<TutorAnswer[]>([]);
  useEffect(() => {
    MeAPI.tutorAnswers().then((l) => { const seen = seenIds(); setItems(l.filter((a) => !seen.has(a.id))); }).catch(() => setItems([]));
  }, []);
  const hide = (id: number) => {
    const seen = seenIds(); seen.add(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-200)));
    setItems((l) => l.filter((a) => a.id !== id));
  };
  if (items.length === 0) return null;
  return (
    <section className="space-y-2" data-testid="tutor-answers">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><MessageCircleReply className="w-4 h-4 text-primary" />{tr('Your tutor answered')}</h2>
      <ul className="space-y-2">
        {items.slice(0, 5).map((a) => (
          <li key={a.id} className="flex items-stretch rounded-xl border border-primary/40 bg-card">
            <button type="button" onClick={() => { hide(a.id); onOpen(a.attempt_id, a.question_id); }} className="min-w-0 flex-1 flex items-center gap-3 p-3 text-left">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium line-clamp-1"><Latex plain>{a.question || a.exam_title}</Latex></div>
                <div className="text-xs text-muted-foreground line-clamp-2"><Latex plain>{a.preview}</Latex></div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{a.exam_title} · {utc(a.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
            </button>
            <button type="button" aria-label={tr('Dismiss')} onClick={() => hide(a.id)} className="px-2 text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
