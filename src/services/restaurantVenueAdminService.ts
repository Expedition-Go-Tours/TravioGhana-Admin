import api from "@/lib/axios";
import { BRAND_KEY } from "@/lib/brand";

/**
 * Admin moderation queues for restaurant venues — photos, reviews and owner
 * replies — plus the venue typeahead the offers tab uses.
 *
 * Every moderation route is mounted on the shared
 * `/api/admin/restaurant-venues` router, not the Ghana-branded
 * `/api/travioghana/admin/*` router. `resolveApiUrl` in `@/lib/axios` has an
 * explicit bypass for this prefix, so the paths below are used verbatim.
 */

const BASE = "/admin/restaurant-venues";

// ── Photos ─────────────────────────────────────────────────────────────────

export type RestaurantPhotoStatus = "PENDING" | "PUBLISHED" | "REJECTED";
export type RestaurantPhotoAction = "publish" | "reject";

export interface RestaurantVenuePhoto {
  id: string;
  url: string;
  caption: string | null;
  position: number;
  status: RestaurantPhotoStatus;
  source: string;
  createdAt: string;
  moderatedAt: string | null;
  flagReason: string | null;
  venueName: string | null;
  venueSlug: string | null;
}

export interface PendingRestaurantPhotos {
  photos: RestaurantVenuePhoto[];
}

export interface ModeratePhotoInput {
  photoId: string;
  action: RestaurantPhotoAction;
  reason?: string;
}

export const RESTAURANT_PENDING_PHOTOS_QUERY_KEY = [
  "admin",
  "restaurant-photos",
  "pending",
] as const;

/**
 * The queue endpoint has no cursor and caps at 100 rows (the API schema's
 * maximum). A cap-sized page is reported as "100+" in the tab count rather
 * than pretending it is the whole backlog.
 */
export const PENDING_PHOTOS_MAX = 100;

export function listPendingRestaurantPhotos({
  limit = PENDING_PHOTOS_MAX,
  signal,
}: { limit?: number; signal?: AbortSignal } = {}): Promise<PendingRestaurantPhotos> {
  return api
    .get(`${BASE}/photos/pending`, { params: { limit }, signal })
    .then((response) => response.data?.data as PendingRestaurantPhotos);
}

export function moderateRestaurantPhoto({
  photoId,
  action,
  reason,
}: ModeratePhotoInput): Promise<RestaurantVenuePhoto> {
  const body: { action: RestaurantPhotoAction; reason?: string } = { action };
  const trimmed = reason?.trim();
  if (trimmed) body.reason = trimmed;

  return api
    .patch(
      `${BASE}/photos/${encodeURIComponent(photoId)}/moderate`,
      body,
      { skipGlobalErrorHandler: true },
    )
    .then((response) => {
      const data = response.data?.data as
        | { photo?: RestaurantVenuePhoto }
        | RestaurantVenuePhoto
        | undefined;
      return (data && "photo" in data ? data.photo : data) as RestaurantVenuePhoto;
    });
}

// ── Reviews ────────────────────────────────────────────────────────────────

export type RestaurantReviewAction = "approve" | "reject" | "flag";

export interface PendingRestaurantReview {
  id: string;
  venueId: string;
  venueName: string | null;
  venueSlug: string | null;
  authorName: string | null;
  rating: number;
  title: string | null;
  body: string;
  createdAt: string;
}

export interface QueuePagination {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface PendingRestaurantReviews {
  reviews: PendingRestaurantReview[];
  pagination: QueuePagination;
}

export interface ModerateReviewInput {
  reviewId: string;
  action: RestaurantReviewAction;
  reason?: string;
}

export const RESTAURANT_PENDING_REVIEWS_QUERY_KEY = [
  "admin",
  "restaurant-reviews",
  "pending",
] as const;

export function listPendingRestaurantReviews({
  limit = 20,
  cursor,
  signal,
}: { limit?: number; cursor?: string; signal?: AbortSignal } = {}): Promise<PendingRestaurantReviews> {
  const params: Record<string, string | number> = { limit };
  if (cursor) params.cursor = cursor;

  return api
    .get(`${BASE}/reviews/pending`, { params, signal })
    .then((response) => response.data?.data as PendingRestaurantReviews);
}

export function moderateRestaurantReview({
  reviewId,
  action,
  reason,
}: ModerateReviewInput): Promise<unknown> {
  const body: { action: RestaurantReviewAction; reason?: string } = { action };
  const trimmed = reason?.trim();
  if (trimmed) body.reason = trimmed;

  return api
    .patch(
      `${BASE}/reviews/${encodeURIComponent(reviewId)}/moderate`,
      body,
      { skipGlobalErrorHandler: true },
    )
    .then((response) => response.data?.data?.review);
}

// ── Owner replies ──────────────────────────────────────────────────────────

export type RestaurantResponseAction = "publish" | "reject";

export interface PendingRestaurantResponse {
  id: string;
  reviewId: string;
  body: string;
  status: string;
  authorRole: string | null;
  authorName: string | null;
  authorPhoto: string | null;
  authorEmail: string | null;
  createdAt: string;
  updatedAt: string;
  moderatedAt: string | null;
  flagReason: string | null;
  venueName: string | null;
  venueSlug: string | null;
  review: { id: string; rating: number; title: string | null; body: string } | null;
}

export interface PendingRestaurantResponses {
  responses: PendingRestaurantResponse[];
  pagination: QueuePagination;
}

export interface ModerateResponseInput {
  responseId: string;
  action: RestaurantResponseAction;
  reason?: string;
}

export const RESTAURANT_PENDING_RESPONSES_QUERY_KEY = [
  "admin",
  "restaurant-responses",
  "pending",
] as const;

export function listPendingRestaurantResponses({
  limit = 20,
  cursor,
  signal,
}: { limit?: number; cursor?: string; signal?: AbortSignal } = {}): Promise<PendingRestaurantResponses> {
  const params: Record<string, string | number> = { limit };
  if (cursor) params.cursor = cursor;

  return api
    .get(`${BASE}/responses/pending`, { params, signal })
    .then((response) => response.data?.data as PendingRestaurantResponses);
}

export function moderateRestaurantResponse({
  responseId,
  action,
  reason,
}: ModerateResponseInput): Promise<unknown> {
  const body: { action: RestaurantResponseAction; reason?: string } = { action };
  const trimmed = reason?.trim();
  if (trimmed) body.reason = trimmed;

  return api
    .patch(
      `${BASE}/responses/${encodeURIComponent(responseId)}/moderate`,
      body,
      { skipGlobalErrorHandler: true },
    )
    .then((response) => response.data?.data?.response);
}

// ── Venue typeahead (offers tab) ───────────────────────────────────────────

export interface RestaurantVenueOption {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  region: string | null;
}

interface RestaurantVenueSearchPayload {
  venues?: RestaurantVenueOption[];
}

export const RESTAURANT_VENUE_SEARCH_QUERY_KEY = [
  "admin",
  "restaurant-venue-search",
] as const;

/**
 * Typeahead over the public venue directory. The admin offers routes are
 * keyed by venue id, and paste-an-id was the only way to find one; this backs
 * the searchable picker instead. Two characters minimum, same rule as the
 * storefront search.
 */
export function searchRestaurantVenues({
  q,
  limit = 8,
  signal,
}: { q: string; limit?: number; signal?: AbortSignal }): Promise<RestaurantVenueOption[]> {
  const query = q.trim();
  if (query.length < 2) return Promise.resolve([]);

  return api
    .get("/restaurant-venues", {
      params: { brand: BRAND_KEY, q: query, limit, page: 1 },
      signal,
      skipGlobalErrorHandler: true,
    })
    .then((response) => {
      const payload = response.data?.data as RestaurantVenueSearchPayload | undefined;
      return payload?.venues ?? [];
    });
}

// ── Error helpers ──────────────────────────────────────────────────────────

/** Server message first, so a 409 ("already moderated") stays meaningful. */
export function getRestaurantVenueAdminErrorMessage(error: unknown, fallback: string): string {
  const e = error as {
    message?: string;
    response?: { data?: { message?: string; error?: { message?: string } } };
  };
  return (
    e?.response?.data?.message ||
    e?.response?.data?.error?.message ||
    e?.message ||
    fallback
  );
}

export function getRestaurantVenueAdminErrorStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } })?.response?.status;
}
/* ── Draft venue listings (owner-submitted, not yet public) ─────────────── */

export type RestaurantVenueStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CLOSED';
export type RestaurantVenuePublishAction = 'publish' | 'reject' | 'pause' | 'close';

export interface AdminRestaurantVenue {
  id: string;
  slug: string;
  name: string;
  status: RestaurantVenueStatus;
  city: string | null;
  region: string | null;
  addressLine: string | null;
  phone: string | null;
  website: string | null;
  cuisines: string[];
  createdAt: string;
  updatedAt: string;
  listings: { brand: string; isActive: boolean }[];
  owners: { id: string; name: string | null; email: string | null }[];
  pendingClaim: {
    id: string;
    businessName: string | null;
    role: string | null;
    contactEmail: string;
    phone: string | null;
    message: string | null;
    evidenceUrl: string | null;
    createdAt: string;
  } | null;
}

export interface AdminRestaurantVenueList {
  venues: AdminRestaurantVenue[];
  pagination: { limit: number; hasMore: boolean; nextCursor: string | null };
}

export const RESTAURANT_DRAFTS_QUERY_KEY = ['admin', 'restaurant-venues', 'drafts'] as const;

export function listAdminRestaurantVenues({
  status = 'DRAFT',
  brand,
  q,
  limit = 20,
  cursor,
  signal,
}: {
  status?: RestaurantVenueStatus;
  brand?: string;
  q?: string;
  limit?: number;
  cursor?: string;
  signal?: AbortSignal;
} = {}): Promise<AdminRestaurantVenueList> {
  const params: Record<string, string | number> = { limit, status };
  if (brand) params.brand = brand;
  if (q) params.q = q;
  if (cursor) params.cursor = cursor;
  return api
    .get(`${BASE}/venues`, { params, signal })
    .then((response) => response.data?.data as AdminRestaurantVenueList);
}

export function publishRestaurantVenue({
  venueId,
  action,
  note,
}: {
  venueId: string;
  action: RestaurantVenuePublishAction;
  note?: string;
}): Promise<{ venue: { id: string; slug: string; name: string; status: string } }> {
  const body: { action: RestaurantVenuePublishAction; note?: string } = { action };
  const trimmed = note?.trim();
  if (trimmed) body.note = trimmed;
  return api
    .patch(`${BASE}/venues/${encodeURIComponent(venueId)}/publish`, body, { skipGlobalErrorHandler: true })
    .then((response) => response.data?.data as { venue: { id: string; slug: string; name: string; status: string } });
}
