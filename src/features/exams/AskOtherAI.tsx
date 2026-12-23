import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { OTHER_AI, otherAIPrompt, otherAIUrl } from '../../lib/askOtherAI';
import { tr } from '../../lib/tr';
import type { ShuffledQuestion, UserAnswer } from './types';

/** Under a missed question when studying without an account: open it in the student's own AI app. */
export function AskOtherAI({ q, a, lang }: { q: ShuffledQuestion; a?: UserAnswer; lang: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="space-y-2" data-testid="ask-other-ai">
      <p className="text-xs font-semibold">{tr('Still stuck? Ask your own AI app')}</p>
      <div className="flex flex-wrap gap-2">
        {OTHER_AI.map((ai) => (
          <a key={ai.id} href={otherAIUrl(ai, q, a, lang)} target="_blank" rel="noopener noreferrer" data-testid={`ask-${ai.id}`}
            className="inline-flex items-center gap-1.5 h-11 px-4 rounded-md border border-border text-sm font-medium hover:bg-secondary"
            onClick={() => { navigator.clipboard?.writeText(otherAIPrompt(q, a, lang)).then(() => setCopied(ai.label), () => setCopied(null)); }}>
            {ai.label} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ))}
      </div>
      {copied && <p role="status" className="text-xs text-primary">{tr('Question copied. If {app} opens empty, paste it there.', { app: copied })}</p>}
      <p className="text-xs text-muted-foreground">
        {tr("It gets this question, your answer and the explanation. These apps have their own rules: under 18, use them with a parent's permission, and don't share personal details.")}{' '}
        {tr('Claude is for adults (18+), so open it with a parent.')}
      </p>
    </div>
  );
}
