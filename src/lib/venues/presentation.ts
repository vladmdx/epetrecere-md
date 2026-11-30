import { cache } from "react";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { venues } from "@/lib/db/schema";
import { isMultiHallEnabled } from "@/lib/feature-flags";
import { publishedVenuePredicateSql } from "./public-publication";

// An admin can publish a version of a venue for display before it can take
// bookings. Only the reviewed location fields and selected general photos
// are public. Editing or withdrawing the venue invalidates that version.
const settingKey = sql`'catalog_venue_presentation:' || ${venues.id}::text`;
const reviewedImage = sql`i.venue_id = ${venues.id} AND i.hall_id IS NULL
  AND (s.value->'images') @> jsonb_build_array(i.id)`;

export function venuePresentationPredicateSql() {
  if (!isMultiHallEnabled()) return sql`false`;
  return sql`(NOT ${venues.isActive} AND NOT ${venues.isTestProfile}
    AND EXISTS (SELECT 1 FROM partner_organizations o
      WHERE o.id = ${venues.organizationId} AND o.status = 'active')
    AND EXISTS (SELECT 1 FROM venue_halls h
      WHERE h.venue_id = ${venues.id} AND h.status IN ('draft', 'pending'))
    AND EXISTS (SELECT 1 FROM site_settings s
      WHERE s.key = ${settingKey} AND s.value->>'revision' = ${venues.updatedAt}::text
        AND EXISTS (SELECT 1 FROM venue_images i WHERE ${reviewedImage})))`;
}

/** For editorial discovery only. Reservation handlers use the approved-venue predicate. */
export function directoryVenuePredicateSql() {
  return sql`(${publishedVenuePredicateSql()} OR ${venuePresentationPredicateSql()})`;
}

export const getVenuePresentations = cache(async (slug?: string) => {
  if (!isMultiHallEnabled()) return [];
  return db.select({
    id: venues.id, slug: venues.slug, nameRo: venues.nameRo,
    city: venues.city, capacityMin: venues.capacityMin, capacityMax: venues.capacityMax,
    descriptionRo: venues.descriptionRo, descriptionRu: venues.descriptionRu,
    descriptionEn: venues.descriptionEn,
    images: sql<string[]>`(SELECT jsonb_agg(i.url ORDER BY i.is_cover DESC, i.sort_order, i.id)
      FROM venue_images i JOIN site_settings s ON s.key = ${settingKey}
      WHERE ${reviewedImage})`,
  }).from(venues)
    .where(and(venuePresentationPredicateSql(), slug ? eq(venues.slug, slug) : undefined))
    .orderBy(asc(venues.nameRo));
});

export type VenuePresentation = Awaited<ReturnType<typeof getVenuePresentations>>[number];
