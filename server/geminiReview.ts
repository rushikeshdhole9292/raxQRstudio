import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { ReviewAssistantResponse, ReviewSuggestion } from '../src/types.ts';
import { dedupeAndFilterReviews } from '../src/lib/packages.ts';
import { sanitizeReviewChatMessage } from '../src/lib/qrLogic.ts';
import { resolveBusinessReviewContext } from '../src/lib/businessProfile.ts';
import {
  buildHinglishSystemInstruction,
  parseReviewAssistantJson,
} from './geminiReviewParser.ts';

export class GeminiServiceError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export interface ReviewAssistantInput {
  businessName: string;
  landingTitle?: string;
  headline?: string;
  subheadline?: string;
  landingDescription?: string;
  address?: string;
  websiteUrl?: string;
  googleReviewUrl?: string;
  upiPayeeName?: string;
  hospitalityName?: string;
  hospitalityCategory?: string;
  hospitalityMenuTitle?: string;
  destinations?: Array<{
    platform_name?: string;
    custom_label?: string;
    url?: string;
    is_active?: number | boolean;
  }>;
  userMessage?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  previousReviews?: string[];
  previousFingerprints?: string[];
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'AI Review Assistant requires GEMINI_API_KEY in Settings > Secrets.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const status = statusMatch ? Number.parseInt(statusMatch[1], 10) : 502;

  if (status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return new GeminiServiceError(
      'Review Assistant could not authenticate with Gemini. Please check GEMINI_API_KEY in Settings > Secrets.',
      403
    );
  }
  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return new GeminiServiceError(
      'Review Assistant is temporarily busy. Please try again in a moment.',
      429
    );
  }
  return new GeminiServiceError(
    'Unable to generate review suggestions right now. Please try again.',
    status >= 400 ? status : 502
  );
}

const REVIEW_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'A brief, warm assistant response in friendly Hinglish (1 short sentence).',
    },
    reviews: {
      type: Type.ARRAY,
      description: '6 distinct, copy-ready positive 5-star Google reviews written in natural Hinglish (Roman Hindi + English) with totally different openings and angles.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short label for this Hinglish review option (e.g. Ekdum Mast, Paisa Vasool, Friendly Staff).',
          },
          tone: {
            type: Type.STRING,
            description: 'Tone tag (e.g. Warm, Crisp, Enthusiastic, Dil Se, Local Favorite).',
          },
          text: {
            type: Type.STRING,
            description: 'Ready-to-copy positive 5-star Google review in natural Roman-script Hinglish (1-2 crisp sentences), with zero placeholders and zero Devanagari script.',
          },
        },
        required: ['title', 'tone', 'text'],
      },
    },
  },
  required: ['reply', 'reviews'],
};

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function invokeModelFast(
  ai: GoogleGenAI,
  systemInstruction: string,
  prompt: string
): Promise<string> {
  const model = 'gemini-4-hydrogen';
  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: REVIEW_RESPONSE_SCHEMA,
        },
      }),
      18000,
      model
    );
    return (response.text ?? '{}').trim();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[GeminiReview] ${model} error:`, msg);
    throw err;
  }
}

export async function generatePositiveReviews(input: ReviewAssistantInput): Promise<ReviewAssistantResponse> {
  const ai = getGeminiClient();
  const resolved = resolveBusinessReviewContext({
    business_name: input.businessName,
    landing_title: input.landingTitle,
    headline: input.headline,
    subheadline: input.subheadline,
    landing_description: input.landingDescription,
    address: input.address,
    website_url: input.websiteUrl,
    google_review_url: input.googleReviewUrl,
    upi_payee_name: input.upiPayeeName,
    hospitality_name: input.hospitalityName,
    hospitality_category: input.hospitalityCategory,
    hospitality_menu_title: input.hospitalityMenuTitle,
    destinations: input.destinations,
  });

  const safeBusiness = sanitizeReviewChatMessage(resolved.targetBusinessName, 120);
  const safeBranch = sanitizeReviewChatMessage(resolved.branchOrTitle, 120);
  const safeCategory = sanitizeReviewChatMessage(resolved.categoryHint, 80);
  const safeHeadline = sanitizeReviewChatMessage(resolved.headline, 160);
  const safeDescription = sanitizeReviewChatMessage(resolved.description, 360);
  const safeAddress = sanitizeReviewChatMessage(resolved.address, 160);
  const safeHighlights = resolved.highlights
    .map((h) => sanitizeReviewChatMessage(h, 160))
    .filter(Boolean)
    .slice(0, 4);
  const safeUserMessage = sanitizeReviewChatMessage(input.userMessage || '', 500);
  const previousReviews = Array.isArray(input.previousReviews)
    ? input.previousReviews
        .map((t) => sanitizeReviewChatMessage(String(t || ''), 280))
        .filter(Boolean)
        .slice(-45)
    : [];
  const previousFingerprints = Array.isArray(input.previousFingerprints)
    ? input.previousFingerprints.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : [];

  const systemInstruction = buildHinglishSystemInstruction(safeBusiness);

  const businessContext = [
    safeBusiness ? `Business Name: ${safeBusiness}` : 'Business Name: Local Business (do not mention any QR/NFC platform name)',
    safeBranch ? `Branch / Title: ${safeBranch}` : '',
    safeCategory ? `Business Category: ${safeCategory}` : '',
    safeHeadline ? `Tagline: ${safeHeadline}` : '',
    safeDescription ? `About the Business: ${safeDescription}` : '',
    safeAddress ? `Location: ${safeAddress}` : '',
    ...safeHighlights,
  ]
    .filter(Boolean)
    .join('\n');

  const historyLines = (input.history || [])
    .slice(-4)
    .map((turn) => `${turn.role === 'user' ? 'Customer' : 'Assistant'}: ${sanitizeReviewChatMessage(turn.text, 220)}`)
    .join('\n');

  const avoidBlock =
    previousReviews.length > 0
      ? `\n\nFORBIDDEN REPEATS — already given to earlier customers (DO NOT reuse openings or close paraphrases):\n${previousReviews
          .slice(-25)
          .map((r, i) => `${i + 1}. "${r.slice(0, 120)}"`)
          .join('\n')}`
      : '';

  const targetLabel = safeBusiness ? `"${safeBusiness}"` : 'this local business';
  const basePrompt = safeUserMessage
    ? `${businessContext}\n${historyLines ? `Recent chat:\n${historyLines}\n` : ''}Customer request: "${safeUserMessage}"${avoidBlock}\n\nWrite a concise 1-sentence Hinglish reply and 6 completely fresh, unique copy-paste 5-star Hinglish Google reviews strictly about ${targetLabel} (never mention RaxQR or QR/NFC cards).`
    : `${businessContext}${avoidBlock}\n\nWrite a concise 1-sentence Hinglish greeting and 6 completely fresh, unique copy-paste 5-star Hinglish Google reviews strictly about ${targetLabel} (never mention RaxQR or QR/NFC cards) covering distinct angles (Mast Service, Friendly Staff, Top Quality & Vibe, Family/Friends Ke Liye Best, Paisa Vasool, Short & Sweet).`;

  let collected: ReviewSuggestion[] = [];
  let replyText = '';
  let lastErr: unknown;

  for (let pass = 0; pass < 2 && collected.length < 5; pass++) {
    try {
      const passAvoid = [...previousReviews, ...collected.map((c) => c.text)];
      const remaining = 5 - collected.length;
      const passPrompt =
        pass === 0
          ? basePrompt
          : `${businessContext}\n\nGenerate ${Math.max(5, remaining + 1)} MORE completely unique 5-star HINGLISH positive reviews strictly about ${targetLabel} (Roman Hindi + English, never mentioning RaxQR or QR/NFC stands) with totally fresh first sentences that have never been used before. Avoid all of these:\n${passAvoid
              .slice(-25)
              .map((r, i) => `${i + 1}. "${r.slice(0, 110)}"`)
              .join('\n')}`;

      const rawText = await invokeModelFast(ai, systemInstruction, passPrompt);
      const parsed = parseReviewAssistantJson(rawText);
      if (!replyText && typeof parsed.reply === 'string' && parsed.reply.trim()) {
        const candidateReply = parsed.reply.trim();
        if (!/raxqr|onetapflow/i.test(candidateReply)) {
          replyText = candidateReply;
        }
      }

      const businessOnlyReviews = parsed.reviews.filter(
        (r) => !/rax\s*qr|onetapflow/i.test(`${r.title} ${r.text}`)
      );
      const fresh = dedupeAndFilterReviews(businessOnlyReviews, passAvoid, previousFingerprints);
      collected = [...collected, ...fresh];
    } catch (err) {
      lastErr = err;
      console.error(`[GeminiReview] pass ${pass} failed:`, err instanceof Error ? err.message : String(err));
      const mapped = mapGeminiError(err);
      if (mapped.status === 400 || mapped.status === 403 || mapped.status === 404) {
        throw mapped;
      }
    }
  }

  if (collected.length === 0) {
    throw mapGeminiError(lastErr || new GeminiServiceError('Model returned no review suggestions.', 502));
  }

  const finalReviews = collected.slice(0, 5);
  return {
    reply:
      replyText ||
      `${safeBusiness ? `${safeBusiness} ke liye` : 'Aapke visit ke liye'} ${finalReviews.length} fresh Hinglish 5-star Google review options ready hain — ek tap mein copy karke paste karein!`,
    reviews: finalReviews,
  };
}
