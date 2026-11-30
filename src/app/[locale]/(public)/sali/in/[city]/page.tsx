import { notFound } from "next/navigation";
import Link from "@/components/shared/locale-link";
import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { getVenuePresentations } from "@/lib/venues/presentation";
import { VenuePresentationCard } from "@/components/public/venue-presentation";
import { getVenues } from "@/lib/db/queries/venues";
import { generateMeta } from "@/lib/seo/generate-meta";
import { breadcrumbJsonLd, safeJsonLd } from "@/lib/seo/jsonld";
import { getCityBySlug, getCityLocalizedName } from "@/lib/seo/cities";
import { cityNameAfterIn } from "@/lib/seo/city-grammar";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/routing";
import { plural } from "@/lib/i18n/plural";
import { t } from "@/i18n";
import { VenueCard } from "@/components/public/venue-card";
import { catalogSortForPrices, parseCatalogFilters } from "@/lib/venues/catalog-filters";

// Search parameters and authenticated price visibility make the response
// request-specific. Never put this HTML in the shared Full Route Cache.
export const dynamic = "force-dynamic";

// M2 — SEO landing page for venues in a specific Moldovan city.
// URL: /sali/in/[city]   e.g. /sali/in/chisinau

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://epetrecere.md";

/** The count in the title has to agree with its noun in each language. */
const LOCATIONS = {
  ro: { one: "locație", few: "locații", many: "locații" },
  ru: { one: "площадка", few: "площадки", many: "площадок" },
  en: { one: "location", other: "locations" },
};

interface Props {
  params: Promise<{ locale: string; city: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, city: citySlug } = await params;
  const city = getCityBySlug(citySlug);
  if (!city) return {};

  const { total: active } = await getVenues({ cityKeywords: city.keywords, limit: 1 });
  const total = active + (await getVenuePresentations()).filter((venue) =>
    city.keywords.includes(venue.city?.toLocaleLowerCase() ?? "")).length;

  // The city comes from the whitelist in the visitor's language (Russian
  // declines it after "в"); everything around it is translated copy.
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const cityName = cityNameAfterIn(city, locale);
  const count = plural(total, locale, LOCATIONS);
  const copy = {
    ro: {
      title: `Săli și restaurante pentru nuntă în ${cityName} — ${count}`,
      description: `Săli și restaurante pentru nuntă, cumătrie și evenimente corporate în ${cityName}. Capacitate, preț pe persoană, galerie foto și rezervare online.`,
    },
    ru: {
      title: `Залы и рестораны для свадьбы в ${cityName} — ${count}`,
      description: `Залы и рестораны для свадьбы, крестин и корпоратива в ${cityName}. Вместимость, цена на человека, фотогалерея и бронирование онлайн.`,
    },
    en: {
      title: `Wedding Venues and Restaurants in ${cityName} — ${count}`,
      description: `Wedding venues, restaurants and event halls in ${cityName}. Capacity, price per guest, photo galleries and online booking.`,
    },
  }[locale];

  return generateMeta({
    title: copy.title,
    description: copy.description,
    path: `/sali/in/${citySlug}`,
    locale,
  });
}

export async function generateStaticParams() {
  // Deliberately empty: nothing in this route is enumerated at build time.
  //
  // Building every one of these up front meant 1537 pages, each opening
  // queries against a database in another region, on a two-core builder.
  // Whichever page happened to be rendering when the shared connection pool
  // ran dry would wait rather than fail — postgres.js queues instead of
  // erroring — and Next.js would eventually kill it and take the whole
  // deploy with it. The page that died moved every attempt, which is how the
  // contention gave itself away.
  //
  // `dynamicParams` defaults to true, so every slug still resolves. The page
  // is request-rendered because its filters and authenticated price visibility
  // are request-specific; returning no params merely keeps that work out of the
  // build.
  return [];
}

export default async function VenuesByCityPage({ params, searchParams }: Props) {
  const { locale: rawLocale, city: citySlug } = await params;
  const city = getCityBySlug(citySlug);
  if (!city) notFound();

  // Same split as generateMetadata: the plain name labels the city, the
  // declined form is what a sentence after "în" / "в" needs.
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const cityName = getCityLocalizedName(city, locale);
  const cityIn = cityNameAfterIn(city, locale);

  const sp = await searchParams;
  const { userId } = await auth();
  const revealPrices = Boolean(userId);
  const parsed = parseCatalogFilters({ sort: sp.sort, page: sp.page, limit: 24 });

  const { items, total: active, totalPages } = await getVenues({
    cityKeywords: city.keywords,
    sort: catalogSortForPrices(parsed.sort, revealPrices),
    page: parsed.page,
    limit: parsed.limit,
    revealPrices,
  });

  const presentations = (await getVenuePresentations()).filter((venue) =>
    city.keywords.includes(venue.city?.toLocaleLowerCase() ?? ""));
  const total = active + presentations.length;
  const visiblePresentations = parsed.page === Math.max(totalPages, 1) ? presentations : [];

  // M0a #8 — redact pricePerPerson for anonymous visitors.
  const safeVenues = publicCatalogData(items, revealPrices);

  const breadcrumbs = [
    { name: t("nav.home", locale), url: "/" },
    { name: t("venues.breadcrumb", locale), url: "/sali" },
    { name: cityName, url: `/sali/in/${citySlug}` },
  ];

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: t("venues.city.itemListName", locale, { city: cityIn }),
    numberOfItems: total,
    itemListElement: [...safeVenues, ...visiblePresentations].slice(0, 10).map((v, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${BASE_URL}/sali/${v.slug}`,
      name: v.nameRo,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd(breadcrumbs)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(itemList) }}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
        <nav className="mb-4 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-gold">{t("nav.home", locale)}</Link>
          <span className="mx-2">/</span>
          <Link href="/sali" className="hover:text-gold">{t("venues.breadcrumb", locale)}</Link>
          <span className="mx-2">/</span>
          <span className="text-foreground">{cityName}</span>
        </nav>

        <header className="mb-8">
          <h1 className="font-heading text-3xl font-bold md:text-4xl">
            {t("venues.city.h1", locale, { city: cityIn })}
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground md:text-base">
            {total > 0
              ? t("venues.city.intro", locale, { count: total, city: cityIn })
              : t("venues.city.noneListed", locale, { city: cityIn })}
          </p>
        </header>

        {safeVenues.length === 0 && visiblePresentations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/40 bg-card py-16 text-center">
            <p className="text-muted-foreground">
              {t("venues.city.empty", locale, { city: cityIn })}
            </p>
            <Link href="/sali" className="mt-4 inline-block text-sm text-gold hover:underline">
              {t("venues.city.viewAll", locale)}
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {safeVenues.map((v) => (
              <VenueCard key={v.id} venue={v} />
            ))}
            {visiblePresentations.map((venue) => <VenuePresentationCard key={venue.id} venue={venue} locale={locale} />)}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-10 flex items-center justify-center gap-2">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <Link
                key={p}
                href={`/sali/in/${citySlug}?page=${p}`}
                className={`rounded-md border px-3 py-1.5 text-sm ${p === parsed.page ? "border-gold bg-gold text-[#0D0D0D]" : "border-border/40 hover:border-gold/40"}`}
              >
                {p}
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
import { publicCatalogData } from "@/lib/privacy/public-catalog";
