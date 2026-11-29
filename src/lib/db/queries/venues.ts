import { db } from "@/lib/db";
import {
  venues,
  venueImages,
  reviews,
  calendarEvents,
  partnerOrganizations,
  venueHalls,
} from "@/lib/db/schema";
import { eq, and, desc, asc, sql, gte, lte, ilike, isNull, or } from "drizzle-orm";
import { isMultiHallEnabled } from "@/lib/feature-flags";
import {
  getFeaturedVenuesMultiHall,
  getVenueBySlugMultiHall,
  getVenuesMultiHall,
} from "@/lib/venues/catalog-query";
import { catalogSortForPrices } from "@/lib/venues/catalog-filters";

export interface VenueFilters {
  capacityMin?: number;
  capacityMax?: number;
  priceMax?: number;
  city?: string;
  /** M2 — alternate spellings for SEO landing pages, matched case-insensitively. */
  cityKeywords?: string[];
  featured?: boolean;
  /** Exclude venues that are booked/blocked on this date. Format: YYYY-MM-DD */
  availableDate?: string;
  startTime?: string;
  endTime?: string;
  guestCount?: number;
  sort?: "popular" | "price_asc" | "price_desc" | "rating" | "capacity";
  page?: number;
  limit?: number;
  revealPrices?: boolean;
}

/**
 * Minimal, fail-closed public projection for the dynamic Open Graph route.
 *
 * The flag-off branch deliberately touches only the legacy `venues` table so
 * the rollout kill switch remains usable before the multi-Hall migrations are
 * present. Once enabled, publication is decided atomically in one statement:
 * the Venue must be active, an organization-backed Venue must belong to an
 * active organization, and at least one approved Hall must remain.
 */
export async function getPublicVenueOgBySlug(slug: string) {
  const projection = {
    nameRo: venues.nameRo,
    city: venues.city,
    capacityMin: venues.capacityMin,
    capacityMax: venues.capacityMax,
  };
  const legacyWhere = and(eq(venues.slug, slug), eq(venues.isActive, true));

  if (!isMultiHallEnabled()) {
    const [venue] = await db
      .select(projection)
      .from(venues)
      .where(legacyWhere)
      .limit(1);
    return venue ?? null;
  }

  const [venue] = await db
    .select(projection)
    .from(venues)
    .innerJoin(
      venueHalls,
      and(
        eq(venueHalls.venueId, venues.id),
        eq(venueHalls.status, "active"),
      ),
    )
    .leftJoin(
      partnerOrganizations,
      eq(partnerOrganizations.id, venues.organizationId),
    )
    .where(
      and(
        legacyWhere,
        or(
          isNull(venues.organizationId),
          eq(partnerOrganizations.status, "active"),
        ),
      ),
    )
    .limit(1);

  return venue ?? null;
}

export async function getVenues(filters: VenueFilters = {}) {
  if (isMultiHallEnabled()) {
    return getVenuesMultiHall(filters);
  }
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 12;
  const offset = (page - 1) * limit;
  const sort = catalogSortForPrices(filters.sort ?? "popular", filters.revealPrices === true);

  const conditions = [eq(venues.isActive, true)];

  if (filters.capacityMin) {
    conditions.push(gte(venues.capacityMax, filters.capacityMin));
  }
  if (filters.capacityMax) {
    conditions.push(lte(venues.capacityMin, filters.capacityMax));
  }
  if (filters.priceMax) {
    conditions.push(lte(venues.pricePerPerson, filters.priceMax));
  }
  // City filter: use ILIKE OR over a list of keywords so vendors' free-form
  // city entries ("Chișinău", "mun. Chisinau", "Кишинёв") all match.
  const cityNeedles: string[] = [];
  if (filters.cityKeywords?.length) cityNeedles.push(...filters.cityKeywords);
  if (filters.city) cityNeedles.push(filters.city);
  if (cityNeedles.length) {
    const unique = Array.from(new Set(cityNeedles.map((s) => s.trim()).filter(Boolean)));
    const ilikeConds = unique.map((needle) => ilike(venues.city, `%${needle}%`));
    const combined = ilikeConds.length === 1 ? ilikeConds[0] : or(...ilikeConds);
    if (combined) conditions.push(combined);
  }
  if (filters.featured) {
    conditions.push(eq(venues.isFeatured, true));
  }
  if (filters.availableDate) {
    // Exclude venues booked or blocked on this date. Uses the shared
    // calendar_events table where entity_type='venue'.
    conditions.push(
      sql`${venues.id} NOT IN (
        SELECT ${calendarEvents.entityId} FROM ${calendarEvents}
        WHERE ${calendarEvents.entityType} = 'venue'
        AND ${calendarEvents.date} = ${filters.availableDate}
        AND ${calendarEvents.status} IN ('booked', 'blocked')
      )`,
    );
  }

  let orderBy;
  switch (sort) {
    case "price_asc":
      orderBy = asc(venues.pricePerPerson);
      break;
    case "price_desc":
      orderBy = desc(venues.pricePerPerson);
      break;
    case "rating":
      orderBy = desc(venues.ratingAvg);
      break;
    case "capacity":
      orderBy = desc(venues.capacityMax);
      break;
    default:
      orderBy = desc(venues.isFeatured);
  }

  const where = conditions.length > 1 ? and(...conditions) : conditions[0];

  const [items, countResult] = await Promise.all([
    db.select().from(venues).where(where).orderBy(orderBy).limit(limit).offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(venues).where(where),
  ]);

  const ids = items.map((venue) => venue.id);
  const covers = ids.length
    ? await db
        .select({
          venueId: venueImages.venueId,
          url: venueImages.url,
          isCover: venueImages.isCover,
          sortOrder: venueImages.sortOrder,
        })
        .from(venueImages)
        .innerJoin(venues, eq(venues.id, venueImages.venueId))
        .where(and(
          sql`${venueImages.venueId} IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
          isNull(venueImages.hallId),
          eq(venues.isActive, true),
        ))
        .orderBy(desc(venueImages.isCover), asc(venueImages.sortOrder))
    : [];
  const coverMap = new Map<number, string>();
  for (const image of covers) {
    if (!coverMap.has(image.venueId)) coverMap.set(image.venueId, image.url);
  }

  return {
    items: items.map((venue) => ({
      ...venue,
      coverImageUrl: coverMap.get(venue.id) ?? null,
    })),
    total: Number(countResult[0]?.count ?? 0),
    page,
    totalPages: Math.ceil(Number(countResult[0]?.count ?? 0) / limit),
  };
}

export async function getVenueBySlug(slug: string, filters: VenueFilters = {}) {
  if (isMultiHallEnabled()) {
    return getVenueBySlugMultiHall(slug, filters);
  }
  const results = await db
    .select()
    .from(venues)
    .where(and(eq(venues.slug, slug), eq(venues.isActive, true)))
    .limit(1);

  const venue = results[0];
  if (!venue) return null;

  const [images, venueReviews] = await Promise.all([
    db
      .select({
        id: venueImages.id,
        venueId: venueImages.venueId,
        hallId: venueImages.hallId,
        url: venueImages.url,
        altRo: venueImages.altRo,
        altRu: venueImages.altRu,
        altEn: venueImages.altEn,
        sortOrder: venueImages.sortOrder,
        isCover: venueImages.isCover,
      })
      .from(venueImages)
      .innerJoin(venues, eq(venues.id, venueImages.venueId))
      .where(and(
        eq(venueImages.venueId, venue.id),
        isNull(venueImages.hallId),
        eq(venues.isActive, true),
      ))
      .orderBy(asc(venueImages.sortOrder)),
    db
      .select()
      .from(reviews)
      .where(and(eq(reviews.venueId, venue.id), eq(reviews.isApproved, true)))
      .orderBy(desc(reviews.createdAt))
      .limit(20),
  ]);

  return { ...venue, images, reviews: venueReviews };
}

export async function getFeaturedVenues(limit = 6, revealPrices = false) {
  if (isMultiHallEnabled()) {
    return getFeaturedVenuesMultiHall(limit, revealPrices);
  }
  const items = await db
    .select()
    .from(venues)
    .where(eq(venues.isActive, true))
    .orderBy(desc(venues.isFeatured), asc(venues.id))
    .limit(limit);

  const ids = items.map((venue) => venue.id);
  if (!ids.length) return [];

  const covers = await db
    .select({
      venueId: venueImages.venueId,
      url: venueImages.url,
      isCover: venueImages.isCover,
      sortOrder: venueImages.sortOrder,
    })
    .from(venueImages)
    .innerJoin(venues, eq(venues.id, venueImages.venueId))
    .where(and(
      sql`${venueImages.venueId} IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
      isNull(venueImages.hallId),
      eq(venues.isActive, true),
    ))
    .orderBy(desc(venueImages.isCover), asc(venueImages.sortOrder));

  const coverMap = new Map<number, string>();
  for (const image of covers) {
    if (!coverMap.has(image.venueId)) coverMap.set(image.venueId, image.url);
  }

  return items.map((venue) => ({
    ...venue,
    coverImageUrl: coverMap.get(venue.id) ?? null,
  }));
}
