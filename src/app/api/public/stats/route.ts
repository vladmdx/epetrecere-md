import { NextResponse } from "next/server";
import { getSupplyCounts } from "@/lib/db/queries/supply-counts";

export const revalidate = 300;

export async function GET() {
  const counts = await getSupplyCounts();
  return NextResponse.json({
    artists: counts.activeArtists,
    venues: counts.activeVenues,
    events: counts.confirmedEvents,
    clients: counts.bookingClients,
  });
}
