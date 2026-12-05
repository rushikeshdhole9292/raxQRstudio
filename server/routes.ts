import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { sanitizeReviewChatMessage } from '../src/lib/qrLogic.ts';
import { canUseAiReviews, normalizePlanTier } from '../src/lib/packages.ts';
import { GeminiServiceError, generatePositiveReviews } from './geminiReview.ts';
import type { CardStatus, PlanTier } from '../src/types.ts';

const reviewRateWindow = new Map<string, { count: number; resetAt: number }>();
function checkReviewRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = reviewRateWindow.get(key);
  if (!entry || now > entry.resetAt) {
    reviewRateWindow.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 25) return false;
  entry.count += 1;
  return true;
}

const UPLOADS_DIR = process.env.UPLOADS_DIR?.trim()
  ? path.resolve(process.env.UPLOADS_DIR.trim())
  : path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DAILY_VISITOR_SALT = crypto.randomBytes(16).toString('hex');

function getVisitorHash(req: express.Request): string {
  const forwarded = (req.headers['x-forwarded-for'] as string) || '';
  const ip = forwarded.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
  const ua = req.headers['user-agent'] || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  // Privacy-conscious: never store raw IP, only an anonymous one-way hash
  return crypto.createHash('sha256').update(`${DAILY_VISITOR_SALT}:${day}:${ip}:${ua}`).digest('hex').slice(0, 20);
}

export function createApiRouter() {
  const router = express.Router();

  // Disabled legacy SQLite auth/admin/owner/public endpoints (all portal auth and data
  // now run exclusively through verified Firebase Auth + Firestore Security Rules).
  router.use(['/auth', '/owner', '/admin'], (_req, res) => {
    res.status(410).json({
      error: 'Legacy SQLite portal endpoints are disabled. Authentication is handled exclusively by verified Google Sign-In.',
    });
  });

  // Live Gemini AI Positive Review Assistant (server-side proxy so GEMINI_API_KEY never leaves server)
  router.post('/public/review-assistant', async (req, res) => {
    const { serialId, message, history, previousReviews } = req.body || {};
    if (!serialId || typeof serialId !== 'string') {
      return res.status(400).json({ error: 'serialId is required.' });
    }

    const visitorKey = getVisitorHash(req);
    if (!checkReviewRateLimit(visitorKey)) {
      return res.status(429).json({ error: 'Too many review requests. Please wait a minute and try again.' });
    }

    const cleanSerial = serialId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanSerial) {
      return res.status(400).json({ error: 'Invalid serialId.' });
    }

    let firebaseCfg: { projectId?: string; firestoreDatabaseId?: string } = {};
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      firebaseCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch {
      return res.status(500).json({ error: 'Firebase configuration is missing.' });
    }

    const projectId = firebaseCfg.projectId;
    const databaseId = firebaseCfg.firestoreDatabaseId || '(default)';
    if (!projectId) {
      return res.status(500).json({ error: 'Firebase projectId is missing.' });
    }

    type FirestoreVal = {
      stringValue?: string;
      integerValue?: string;
      doubleValue?: number;
      booleanValue?: boolean;
      arrayValue?: {
        values?: Array<{
          stringValue?: string;
          mapValue?: { fields?: Record<string, { stringValue?: string; integerValue?: string; booleanValue?: boolean }> };
        }>;
      };
    };
    const fsStr = (f: Record<string, FirestoreVal> | undefined, k: string) =>
      typeof f?.[k]?.stringValue === 'string' ? f[k].stringValue : '';
    const fsNum = (f: Record<string, FirestoreVal> | undefined, k: string) => {
      const v = f?.[k];
      if (v?.integerValue !== undefined) return Number(v.integerValue);
      if (v?.doubleValue !== undefined) return Number(v.doubleValue);
      return 0;
    };
    const fsStrArr = (f: Record<string, FirestoreVal> | undefined, k: string): string[] => {
      const vals = f?.[k]?.arrayValue?.values;
      if (!Array.isArray(vals)) return [];
      return vals
        .map((item) => (typeof item?.stringValue === 'string' ? item.stringValue : ''))
        .filter(Boolean);
    };
    const fsDestinations = (f: Record<string, FirestoreVal> | undefined, k: string) => {
      const vals = f?.[k]?.arrayValue?.values;
      if (!Array.isArray(vals)) return [];
      return vals
        .map((item) => {
          const mf = item?.mapValue?.fields;
          if (!mf) return null;
          const isActiveRaw = mf.is_active;
          const isActive =
            isActiveRaw?.booleanValue !== undefined
              ? isActiveRaw.booleanValue
              : isActiveRaw?.integerValue !== undefined
                ? Number(isActiveRaw.integerValue) !== 0
                : true;
          return {
            platform_name: typeof mf.platform_name?.stringValue === 'string' ? mf.platform_name.stringValue : '',
            custom_label: typeof mf.custom_label?.stringValue === 'string' ? mf.custom_label.stringValue : '',
            url: typeof mf.url?.stringValue === 'string' ? mf.url.stringValue : '',
            is_active: isActive,
          };
        })
        .filter((d): d is NonNullable<typeof d> => Boolean(d));
    };

    let card: {
      plan_tier: PlanTier;
      business_name: string;
      landing_title: string;
      headline: string;
      subheadline: string;
      landing_description: string;
      address: string;
      website_url: string;
      google_review_url: string;
      upi_payee_name: string;
      hospitality_name: string;
      hospitality_category: string;
      hospitality_menu_title: string;
      destinations: Array<{ platform_name: string; custom_label: string; url: string; is_active: boolean }>;
      status: CardStatus;
      is_deleted: number;
    } | null = null;
    let persistedRecentReviews: string[] = [];
    let persistedFingerprints: string[] = [];

    try {
      const baseDocPath = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(databaseId)}/documents`;
      const [cardRes, histRes] = await Promise.all([
        fetch(`${baseDocPath}/public_cards/${encodeURIComponent(cleanSerial)}`, {
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`${baseDocPath}/public_review_history/${encodeURIComponent(cleanSerial)}`, {
          signal: AbortSignal.timeout(2000),
        }).catch(() => null),
      ]);

      if (cardRes.ok) {
        const docJson = (await cardRes.json()) as { fields?: Record<string, FirestoreVal> };
        if (docJson?.fields) {
          card = {
            plan_tier: normalizePlanTier(fsStr(docJson.fields, 'plan_tier')),
            business_name: fsStr(docJson.fields, 'business_name'),
            landing_title: fsStr(docJson.fields, 'landing_title'),
            headline: fsStr(docJson.fields, 'headline'),
            subheadline: fsStr(docJson.fields, 'subheadline'),
            landing_description: fsStr(docJson.fields, 'landing_description'),
            address: fsStr(docJson.fields, 'address'),
            website_url: fsStr(docJson.fields, 'website_url'),
            google_review_url: fsStr(docJson.fields, 'google_review_url'),
            upi_payee_name: fsStr(docJson.fields, 'upi_payee_name'),
            hospitality_name: fsStr(docJson.fields, 'hospitality_name'),
            hospitality_category: fsStr(docJson.fields, 'hospitality_category'),
            hospitality_menu_title: fsStr(docJson.fields, 'hospitality_menu_title'),
            destinations: fsDestinations(docJson.fields, 'destinations'),
            status: (fsStr(docJson.fields, 'status') || 'active') as CardStatus,
            is_deleted: fsNum(docJson.fields, 'is_deleted'),
          };
        }
      }

      if (histRes && histRes.ok) {
        const histJson = (await histRes.json()) as { fields?: Record<string, FirestoreVal> };
        if (histJson?.fields) {
          persistedRecentReviews = fsStrArr(histJson.fields, 'recent_reviews')
            .map((t) => sanitizeReviewChatMessage(t, 280))
            .filter(Boolean);
          persistedFingerprints = fsStrArr(histJson.fields, 'fingerprints').slice(-600);
        }
      }
    } catch {
      return res.status(502).json({ error: 'Unable to verify card status right now.' });
    }

    if (!card || card.is_deleted || ['inactive', 'archived', 'draft'].includes(card.status)) {
      return res.status(404).json({ error: 'Active QR card not found.' });
    }

    if (!canUseAiReviews(card.plan_tier)) {
      return res.status(403).json({
        error: 'AI Positive Review Assistant is included with Premium (₹1,499) and Customize (₹1,999) plans only.',
      });
    }

    const safeMessage = typeof message === 'string' ? sanitizeReviewChatMessage(message, 500) : '';
    const safeHistory: Array<{ role: 'user' | 'model'; text: string }> = Array.isArray(history)
      ? history
          .slice(-6)
          .filter(
            (item): item is { role: 'user' | 'model'; text: string } =>
              Boolean(item) &&
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0
          )
          .map((item) => ({
            role: item.role,
            text: sanitizeReviewChatMessage(item.text, 300),
          }))
      : [];

    const clientPrevReviews: string[] = Array.isArray(previousReviews)
      ? previousReviews
          .slice(-45)
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => sanitizeReviewChatMessage(item, 280))
      : [];

    const mergedPrevReviews: string[] = [];
    const seenPrev = new Set<string>();
    for (const r of [...persistedRecentReviews, ...clientPrevReviews]) {
      if (r && !seenPrev.has(r)) {
        seenPrev.add(r);
        mergedPrevReviews.push(r);
      }
    }

    try {
      const result = await generatePositiveReviews({
        businessName: card.business_name,
        landingTitle: card.landing_title,
        headline: card.headline,
        subheadline: card.subheadline,
        landingDescription: card.landing_description,
        address: card.address,
        websiteUrl: card.website_url,
        googleReviewUrl: card.google_review_url,
        upiPayeeName: card.upi_payee_name,
        hospitalityName: card.hospitality_name,
        hospitalityCategory: card.hospitality_category,
        hospitalityMenuTitle: card.hospitality_menu_title,
        destinations: card.destinations,
        userMessage: safeMessage,
        history: safeHistory,
        previousReviews: mergedPrevReviews.slice(-45),
        previousFingerprints: persistedFingerprints,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.status).json({ error: err.message });
      }
      console.error('Review assistant error:', err);
      res.status(500).json({ error: 'Unable to generate positive review suggestions right now.' });
    }
  });

  // Return JSON 404 for any other API route so unknown endpoints fail closed cleanly
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}

export function getUploadsDir() {
  return UPLOADS_DIR;
}
