import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import { API_BASE_URL } from '../../services/api';
import { fetchWithHandling, handleResponse } from '../../services/handle-response';
import { langFor, usePrefs } from '../../lib/i18n';
import { tr } from '../../lib/tr';
import { TutorMarkdown } from './TutorMarkdown';

/** NCERT chapter revision notes, same API as the app (lib/features/notes/notes.dart): GET /notes?group=&lang= lists
 *  a subject's chapters in syllabus order, GET /notes/{topic_id}?lang= returns one note (English if not translated).
 *  The language is the "explanation" language. */
export interface NoteInfo { topic_id: number; title: string; book: string; lang: string; langs: string[] }
export interface Note extends NoteInfo { markdown: string; topic?: string | null }

const listCache = new Map<string, NoteInfo[]>();
const noteCache = new Map<string, Note>();

const NotesAPI = {
  async list(group: string, lang: string): Promise<NoteInfo[]> {
    const k = `${lang}:${group}`;
    const hit = listCache.get(k);
    if (hit) return hit;
    const r = await fetchWithHandling(`${API_BASE_URL}/notes?group=${encodeURIComponent(group)}&lang=${encodeURIComponent(lang)}`);
    const l = (await handleResponse<NoteInfo[]>(r)) ?? [];
    listCache.set(k, l);
    return l;
  },
  async note(id: number, lang: string): Promise<Note> {
    const k = `${lang}:${id}`;
    const hit = noteCache.get(k);
    if (hit) return hit;
    const r = await fetchWithHandling(`${API_BASE_URL}/notes/${id}?lang=${encodeURIComponent(lang)}`);
    const n = await handleResponse<Note>(r);
    if (!n) throw new Error(tr('No notes for this chapter yet'));
    noteCache.set(k, n);
    return n;
  },
};

/** One subject's chapters; picking one opens the reader. Back from a chapter returns to the list. */
export function NotesReader({ group, title, onBack, initialTopic }: { group: string; title: string; onBack: () => void; initialTopic?: number }) {
  const lang = langFor(usePrefs(), 'explain');
  const [items, setItems] = useState<NoteInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(initialTopic ?? null);

  useEffect(() => {
    let live = true;
    setItems(null); setError(null);
    NotesAPI.list(group, lang).then((l) => live && setItems(l))
      .catch((e) => live && setError(e instanceof Error ? e.message : tr('Could not load the notes')));
    return () => { live = false; };
  }, [group, lang]);

  useEffect(() => { window.scrollTo({ top: 0 }); }, [open]);

  if (open !== null && items) {
    const i = items.findIndex((n) => n.topic_id === open);
    return <NoteView id={open} lang={lang} onBack={() => setOpen(null)}
      prev={i > 0 ? items[i - 1] : undefined} next={i >= 0 && i < items.length - 1 ? items[i + 1] : undefined}
      onGo={setOpen} />;
  }

  return (
    <div className="max-w-3xl mx-auto px-4 pt-4 pb-8 space-y-4" data-testid="notes-list">
      <BackBar onBack={onBack} label={tr('Exams')} />
      <header>
        <h1 className="text-2xl font-bold text-primary">{tr('{subject} notes', { subject: title })}</h1>
        <p className="text-sm text-muted-foreground">{tr('NCERT revision notes, chapter by chapter.')}</p>
      </header>
      {error && !items ? <p className="text-sm text-destructive">{error}</p>
        : items === null ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          : items.length === 0 ? <p className="text-sm text-muted-foreground">{tr('Notes for this subject are on their way.')}</p>
            : (
              <ol className="divide-y divide-border rounded-xl border border-border bg-card">
                {items.map((n, i) => (
                  <li key={n.topic_id}>
                    <button type="button" onClick={() => setOpen(n.topic_id)} data-testid={`note-${n.topic_id}`}
                      className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-secondary/50">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs text-primary">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{n.title}</span>
                        <span className="block text-xs text-muted-foreground">{n.book}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
    </div>
  );
}

function NoteView({ id, lang, onBack, prev, next, onGo }: {
  id: number; lang: string; onBack: () => void; prev?: NoteInfo; next?: NoteInfo; onGo: (id: number) => void;
}) {
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setNote(null); setError(null);
    NotesAPI.note(id, lang).then((n) => live && setNote(n))
      .catch((e) => live && setError(e instanceof Error ? e.message : tr('Could not load the notes')));
    return () => { live = false; };
  }, [id, lang, tick]);

  return (
    <article className="max-w-3xl mx-auto px-4 pt-4 pb-10 space-y-3" data-testid="note-view">
      <BackBar onBack={onBack} label={tr('Chapters')} />
      {error ? (
        <div className="py-10 text-center space-y-3">
          <p className="text-sm">{error}</p>
          <button type="button" onClick={() => setTick((t) => t + 1)} className="rounded-full border border-border px-4 py-1.5 text-sm hover:border-primary">{tr('Try again')}</button>
        </div>
      ) : !note ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div> : <>
        <header>
          <p className="text-xs text-muted-foreground">{note.book}</p>
          <h1 className="text-2xl font-bold">{note.title}</h1>
          {note.lang !== lang && <p className="text-xs text-muted-foreground">{tr('Not translated yet, showing English.')}</p>}
        </header>
        <div className="text-[15px] leading-relaxed"><TutorMarkdown text={note.markdown} /></div>
        <nav className="grid grid-cols-2 gap-2 pt-4">
          {prev ? <button type="button" onClick={() => onGo(prev.topic_id)} className="rounded-xl border border-border bg-card p-3 text-left hover:border-primary">
            <span className="block text-xs text-muted-foreground">{tr('Previous')}</span><span className="block text-sm font-medium">{prev.title}</span>
          </button> : <span />}
          {next && <button type="button" onClick={() => onGo(next.topic_id)} className="rounded-xl border border-border bg-card p-3 text-right hover:border-primary">
            <span className="block text-xs text-muted-foreground">{tr('Next')}</span><span className="block text-sm font-medium">{next.title}</span>
          </button>}
        </nav>
      </>}
    </article>
  );
}

function BackBar({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="w-4 h-4" />{label}
    </button>
  );
}
