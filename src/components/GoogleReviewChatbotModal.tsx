import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, Send, Sparkles, Star, X } from 'lucide-react';
import { dedupeAndFilterReviews } from '../lib/packages';
import { fetchPublicReviewHistory, recordIssuedPublicReviews } from '../lib/firestoreStore';
import type { ReviewAssistantResponse, ReviewSuggestion } from '../types';

interface GoogleReviewChatbotModalProps {
  open: boolean;
  serialId: string;
  businessName: string;
  googleReviewUrl: string;
  onClose: () => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  reviews?: ReviewSuggestion[];
}

const QUICK_PROMPTS = [
  'Short & sweet Hinglish review',
  'Ekdum mast service & friendly staff',
  'Paisa vasool quality & vibe',
  'Family & friends ke liye best',
];

export function GoogleReviewChatbotModal({
  open,
  serialId,
  businessName,
  googleReviewUrl,
  onClose,
}: GoogleReviewChatbotModalProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const initializedForRef = useRef<string | null>(null);
  const shownReviewsRef = useRef<string[]>([]);
  const persistedFingerprintsRef = useRef<string[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  function readLocalSeenReviews(sid: string): string[] {
    try {
      const raw = localStorage.getItem(`raxqr_seen_reviews_${sid}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  function writeLocalSeenReviews(sid: string, texts: string[]) {
    try {
      localStorage.setItem(`raxqr_seen_reviews_${sid}`, JSON.stringify(texts.slice(-60)));
    } catch {
      // Ignore storage quota errors
    }
  }

  async function requestSuggestions(userPrompt?: string) {
    setLoading(true);
    setError(null);

    const trimmed = (userPrompt || '').trim();
    const historySnapshot = turns.map((t) => ({ role: t.role, text: t.text }));

    // Merge synchronous local history immediately so /api/public/review-assistant starts with zero delay;
    // the server also reads public_review_history via REST, and we hydrate client fingerprints in parallel.
    const localPrev = readLocalSeenReviews(serialId);
    if (localPrev.length > 0) {
      const merged = Array.from(new Set([...localPrev, ...shownReviewsRef.current]));
      shownReviewsRef.current = merged.slice(-60);
    }

    const remoteHistPromise =
      persistedFingerprintsRef.current.length === 0
        ? fetchPublicReviewHistory(serialId).catch(() => ({ recentReviews: [], fingerprints: [] }))
        : Promise.resolve({ recentReviews: [] as string[], fingerprints: [] as string[] });

    const priorReviewTexts = [...shownReviewsRef.current];

    if (trimmed) {
      setTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: trimmed },
      ]);
    }

    try {
      const res = await fetch('/api/public/review-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serialId,
          message: trimmed,
          history: historySnapshot,
          previousReviews: priorReviewTexts,
        }),
      });
      const json = (await res.json()) as ReviewAssistantResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not generate review suggestions.');
      }

      const remoteHist = await Promise.race([
        remoteHistPromise,
        new Promise<{ recentReviews: string[]; fingerprints: string[] }>((resolve) =>
          setTimeout(() => resolve({ recentReviews: [], fingerprints: [] }), 600)
        ),
      ]);
      if (remoteHist.recentReviews.length > 0) {
        shownReviewsRef.current = Array.from(
          new Set([...remoteHist.recentReviews, ...shownReviewsRef.current])
        ).slice(-60);
      }
      if (remoteHist.fingerprints.length > 0) {
        persistedFingerprintsRef.current = Array.from(
          new Set([...persistedFingerprintsRef.current, ...remoteHist.fingerprints])
        ).slice(-600);
      }

      const uniqueReviews = dedupeAndFilterReviews(
        json.reviews || [],
        shownReviewsRef.current,
        persistedFingerprintsRef.current
      ).slice(0, 5);

      const newTexts = uniqueReviews.map((r) => r.text);
      if (newTexts.length > 0) {
        shownReviewsRef.current = [...shownReviewsRef.current, ...newTexts].slice(-60);
        writeLocalSeenReviews(serialId, shownReviewsRef.current);
        recordIssuedPublicReviews(serialId, newTexts).catch(() => {});
      }

      setTurns((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: json.reply,
          reviews: uniqueReviews,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Review Assistant.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    if (initializedForRef.current !== serialId) {
      initializedForRef.current = serialId;
      shownReviewsRef.current = readLocalSeenReviews(serialId);
      persistedFingerprintsRef.current = [];
      setTurns([]);
      setError(null);
      requestSuggestions('');
    }
  }, [open, serialId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, loading]);

  if (!open) return null;

  async function copyReviewText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      // Clipboard API fallback
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedKey(key);
        setTimeout(() => {
          setCopiedKey((curr) => (curr === key ? null : curr));
        }, 2200);
      } finally {
        ta.remove();
      }
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const msg = input.trim();
    setInput('');
    requestSuggestions(msg);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-bot-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white sm:rounded-2xl rounded-t-2xl border border-zinc-200 shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-amber-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 id="review-bot-title" className="text-sm font-semibold text-zinc-950 truncate">
                Google Review Assistant
              </h2>
              <p className="text-xs text-zinc-500 truncate">
                5 unique Hinglish 5-star drafts for {businessName} — never repeated
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Review Assistant"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Chat & Review Suggestions */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 bg-zinc-50/70">
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-3">
              {turn.role === 'user' ? (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-zinc-950 px-3.5 py-2 text-xs text-white">
                    {turn.text}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-2xl rounded-tl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs text-zinc-700 leading-relaxed">
                    {turn.text}
                  </div>

                  {turn.reviews && turn.reviews.length > 0 && (
                    <div className="space-y-2.5">
                      {turn.reviews.map((rev, idx) => {
                        const key = `${turn.id}-${idx}`;
                        const isCopied = copiedKey === key;
                        return (
                          <div
                            key={key}
                            className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <div className="flex items-center text-amber-500" aria-label="5 stars">
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                                </div>
                                <span className="text-xs font-semibold text-zinc-950 truncate">{rev.title}</span>
                              </div>
                              <span className="text-[11px] font-medium text-amber-800 shrink-0">{rev.tone}</span>
                            </div>

                            <p className="text-xs sm:text-sm text-zinc-800 leading-relaxed select-all">
                              {rev.text}
                            </p>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => copyReviewText(rev.text, key)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                                  isCopied
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50'
                                }`}
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>Copy Review</span>
                                  </>
                                )}
                              </button>

                              <a
                                href={googleReviewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => copyReviewText(rev.text, key)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                              >
                                <span>Copy &amp; Open Google Reviews</span>
                                <ExternalLink className="h-3.5 w-3.5 text-amber-400" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs text-zinc-600">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-700" />
                <span>Writing 5 fresh Hinglish Google reviews...</span>
              </div>
              <div className="h-3 w-3/4 rounded bg-zinc-100 animate-pulse" />
              <div className="h-3 w-full rounded bg-zinc-100 animate-pulse" />
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 space-y-2.5">
              <p>{error}</p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => requestSuggestions('')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3 text-amber-400" />
                  <span>Try Again</span>
                </button>
                <a
                  href={googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-zinc-950 underline"
                >
                  <span>Open Google Reviews directly</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Quick Style Chips + Chat Input */}
        <div className="border-t border-zinc-200 bg-white px-5 py-3.5 space-y-3 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={loading}
                onClick={() => requestSuggestions(qp)}
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-amber-500/60 hover:bg-amber-50/40 disabled:opacity-50"
              >
                {qp}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Tell the assistant what you loved"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. Khaana aur staff ekdum mast tha..."
              className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Generate positive reviews"
              className="inline-flex items-center justify-center rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
            >
              <Send className="h-4 w-4 text-amber-400" />
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <button
              type="button"
              disabled={loading}
              onClick={() => requestSuggestions('Generate 5 completely new Hinglish 5-star review variations')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              <span>5 More Fresh Hinglish Reviews</span>
            </button>
            <a
              href={googleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 font-medium text-zinc-800 hover:underline"
            >
              <span>Go to Google Reviews</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
