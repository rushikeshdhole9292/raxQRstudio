import type { ReviewSuggestion } from '../src/types.ts';

export interface ParsedReviewResponse {
  reply?: string;
  reviews: ReviewSuggestion[];
}

export function stripMarkdownJsonFences(raw: string): string {
  let trimmed = (raw || '').trim();
  if (trimmed.startsWith('```')) {
    trimmed = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
  }
  return trimmed;
}

export function parseReviewAssistantJson(rawText: string): ParsedReviewResponse {
  const cleaned = stripMarkdownJsonFences(rawText);
  if (!cleaned) {
    throw new SyntaxError('Empty model response');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (firstErr) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const sliced = cleaned.slice(firstBrace, lastBrace + 1);
      parsed = JSON.parse(sliced);
    } else {
      throw firstErr;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SyntaxError('Review response root must be a JSON object');
  }

  const obj = parsed as { reply?: unknown; reviews?: unknown };
  const reply = typeof obj.reply === 'string' ? obj.reply.trim() : undefined;
  const rawReviews = Array.isArray(obj.reviews) ? obj.reviews : [];
  const reviews: ReviewSuggestion[] = rawReviews
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      title: typeof item.title === 'string' ? item.title.trim() : '',
      tone: typeof item.tone === 'string' ? item.tone.trim() : '',
      text: typeof item.text === 'string' ? item.text.trim() : '',
    }));

  return { reply, reviews };
}

export function buildHinglishSystemInstruction(safeBusiness: string): string {
  const hasNamedBusiness = Boolean(safeBusiness && safeBusiness.trim() && safeBusiness.trim().toLowerCase() !== 'this business');
  const subjectRule = hasNamedBusiness
    ? `TARGET BUSINESS (MANDATORY): Write EVERY review specifically for "${safeBusiness.trim()}" based on its business details, category, products/services, staff, quality, and customer visit experience.`
    : `TARGET BUSINESS (MANDATORY): Write EVERY review about the local store/service the customer just visited (using natural phrases like "yahan ki service", "is jagah ka staff"), without inventing any company name.`;

  return [
    `You are a fast Google Review assistant${hasNamedBusiness ? ` for "${safeBusiness.trim()}"` : ''}.`,
    subjectRule,
    `ANTI-PLATFORM RULE (CRITICAL): NEVER write reviews about RaxQR Studio, OneTapFlow, QR codes, NFC cards, QR stands, digital menus/links, or review software. The QR/NFC stand was only how the customer opened this page — the Google review MUST be 100% about the actual local business and customer experience there.`,
    `LANGUAGE RULE (MANDATORY): Write EVERY single review in natural, everyday Indian Hinglish using Roman/English letters only (natural mix of Hindi words like bahut, ekdum, mast, badhiya, lajawab, paisa vasool, staff, zaroor, dil khush with everyday English words). NEVER use Devanagari script and NEVER write plain English-only reviews.`,
    `STRICT POSITIVE-ONLY POLICY: Generate ONLY warm, genuine, appreciative 5-star Google reviews ready to copy and paste.`,
    `NEVER write negative, critical, complaint, or low-star reviews. If asked for one, politely state in "reply" (in Hinglish) that you only craft positive 5-star reviews and still return uplifting Hinglish drafts.`,
    `BREVITY & UNIQUENESS: Return 6 completely unique, non-repeating Hinglish reviews per response. Keep each review crisp and copy-ready (1-2 natural sentences, ~18-38 words, zero placeholders like [Name], completely different starting words, angles, and expressions).`,
    `CRITICAL ANTI-REPEAT RULE: One review must NEVER repeat for another customer. Never reuse the same opening 4 words, phrasing, or sentence structure from any previously issued review.`,
  ].join(' ');
}
