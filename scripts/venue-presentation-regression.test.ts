import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../src/lib/db";
import { partnerOrganizations, venueHalls, venueImages, venues } from "../src/lib/db/schema";
import { directoryVenuePredicateSql } from "../src/lib/venues/presentation";
import { publishedVenuePredicateSql } from "../src/lib/venues/public-publication";

test("a reviewed public presentation never opens bookings and only exposes its approved revision", async () => {
  assert.equal(process.env.E2E_RUNTIME, "1", "Run through scripts/run-guarded-db-test.ts");
  process.env.FEATURE_MULTI_HALL = "1";
  const rollback = new Error("End of fixture transaction");
  await assert.rejects(db.transaction(async (tx) => {
    const slug = `qa-venue-presentation-${randomUUID()}`;
    const [org] = await tx.insert(partnerOrganizations).values({ displayName: slug }).returning();
    const [venue] = await tx.insert(venues).values({
      nameRo: slug, slug, organizationId: org.id, isActive: false,
    }).returning();
    const [hall] = await tx.insert(venueHalls).values({
      nameRo: "Sala", slug: "sala", venueId: venue.id, status: "draft",
    }).returning();
    const [photo] = await tx.insert(venueImages).values({
      venueId: venue.id, url: "https://example.invalid/venue.jpg",
    }).returning();
    const where = eq(venues.id, venue.id);
    async function expectVisibility(listed: boolean, bookable: boolean) {
      const [row] = await tx.select({
        listed: directoryVenuePredicateSql(), bookable: publishedVenuePredicateSql(),
      }).from(venues).where(where);
      assert.deepEqual(row, { listed, bookable });
    }
    await expectVisibility(false, false);
    await tx.execute(sql`INSERT INTO site_settings (key, value)
      SELECT 'catalog_venue_presentation:' || id::text,
        jsonb_build_object('revision', updated_at::text, 'images', jsonb_build_array(${photo.id}::int))
      FROM venues WHERE id = ${venue.id}`);
    await expectVisibility(true, false);
    await tx.update(venueHalls).set({ status: "rejected" }).where(eq(venueHalls.id, hall.id));
    await expectVisibility(false, false);
    await tx.update(venueHalls).set({ status: "draft" }).where(eq(venueHalls.id, hall.id));
    await tx.update(venues).set({ isTestProfile: true }).where(where);
    await expectVisibility(false, false);
    await tx.update(venues).set({ isTestProfile: false }).where(where);
    await tx.update(venues).set({ updatedAt: sql`updated_at + interval '1 second'` }).where(where);
    await expectVisibility(false, false);
    throw rollback;
  }), (error: unknown) => error === rollback);
});
