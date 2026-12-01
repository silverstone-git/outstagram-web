// Language UI: menu, AI-translated badge + disclaimer, report dialog, settings (logic: lib/i18n.ts).
import { useState } from 'react';
import { Flag, Languages } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Textarea } from './ui/textarea';
import { disclaimerOf, languageOf, reportTranslation, savePrefs, shortName, useLanguages, usePrefs } from '../lib/i18n';

/** Translate icon + current language; picks among the enabled languages. */
export function LanguageMenu({ value, onChange, label = 'Language' }: { value: string; onChange: (code: string) => void; label?: string }) {
  const all = useLanguages();
  const cur = languageOf(all, value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={label} title={label} data-testid="language-menu" className="gap-1 px-2">
          <Languages className="w-4 h-4" /><span className="text-xs font-semibold">{shortName(cur)}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={cur.code} onValueChange={onChange}>
          {all.map((l) => <DropdownMenuRadioItem key={l.code} value={l.code}>{l.native}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Amber "AI-translated" pill on translations of official papers; opens the disclaimer in the reader's language. */
export function AiTranslatedBadge({ lang, onShowOriginal, onReport }: { lang: string; onShowOriginal: () => void; onReport: () => void }) {
  const all = useLanguages();
  const d = disclaimerOf(languageOf(all, lang));
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="ai-translated-badge"
        className="inline-flex items-center gap-1 rounded-full border border-amber-500/60 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
        <Languages className="w-3 h-3" />{d.badge}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{d.title}</DialogTitle>
            <DialogDescription className="text-base text-foreground/90">{d.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => { setOpen(false); onReport(); }}>{d.report}</Button>
            <Button onClick={() => { setOpen(false); onShowOriginal(); }}>{d.show_original}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Small flag button + dialog with an optional note. */
export function ReportTranslationButton({ entityId, lang, field }: { entityId: string; lang: string; field: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Report translation" aria-label="Report translation"
        data-testid={`report-${field}`} className="inline-flex text-muted-foreground hover:text-foreground">
        <Flag className="w-3.5 h-3.5" />
      </button>
      <ReportTranslationDialog open={open} onOpenChange={setOpen} entityId={entityId} lang={lang} field={field} />
    </>
  );
}

export function ReportTranslationDialog({ open, onOpenChange, entityId, lang, field }: {
  open: boolean; onOpenChange: (o: boolean) => void; entityId: string; lang: string; field?: string;
}) {
  const all = useLanguages();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await reportTranslation(entityId, lang, field, note);
      toast.success('Thanks! We will check it.');
      onOpenChange(false); setNote('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not send the report');
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{disclaimerOf(languageOf(all, lang)).report}</DialogTitle>
          <DialogDescription>What is wrong with this translation? (optional)</DialogDescription>
        </DialogHeader>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} data-testid="report-note" />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={send} disabled={busy}>Send</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Profile → Languages: the main language and per-surface defaults, synced to the account (the app too). */
export function LanguageSettings() {
  const all = useLanguages();
  const p = usePrefs();
  const save = (patch: Record<string, string | null>) =>
    savePrefs(patch).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not save'));
  const row = (title: string, hint: string, key: string, main: boolean) => (
    <label className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <select className="rounded-md border border-border bg-background px-2 py-1 text-sm" data-testid={`lang-${key}`}
        value={main ? (p[key] || 'en') : (p[key] || '')} onChange={(e) => save({ [key]: e.target.value || null })}>
        {!main && <option value="">Same as main</option>}
        {all.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
      </select>
    </label>
  );
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label="Languages">
      <h3 className="flex items-center gap-2 font-semibold"><Languages className="w-4 h-4 text-primary" /> Languages</h3>
      <div className="divide-y divide-border">
        {row('Language', 'Questions, explanations and the AI tutor', 'lang', true)}
        {row('Explanations and hints', 'On the results page', 'explain_lang', false)}
        {row('AI tutor', 'The language the tutor answers in', 'tutor_lang', false)}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Saved to your account, so the Android app uses them too. Translations are made by AI; anything not translated yet is shown in English.</p>
    </section>
  );
}
