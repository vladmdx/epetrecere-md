import { HeroSection } from "@/components/public/sections/hero";
import { publicCatalogData } from "@/lib/privacy/public-catalog";
import { FeatureHighlightsSection } from "@/components/public/sections/feature-highlights";
import { CategoriesSection } from "@/components/public/sections/categories";
import { FeaturedArtistsSection } from "@/components/public/sections/featured-artists";
import { FeaturedVenuesSection } from "@/components/public/sections/featured-venues";
import { ProcessSection } from "@/components/public/sections/process";
import { CommunitySection } from "@/components/public/sections/community";
import { CTASection } from "@/components/public/sections/cta";
import { FloatingCTA } from "@/components/shared/floating-cta";
import { websiteJsonLd, organizationJsonLd, safeJsonLd } from "@/lib/seo/jsonld";
import { getFeaturedArtists } from "@/lib/db/queries/artists";
import { getFeaturedVenues } from "@/lib/db/queries/venues";
import { getVenuePresentations, type VenuePresentation } from "@/lib/venues/presentation";
import { getSupplyCounts } from "@/lib/db/queries/supply-counts";
import { metaForPath } from "@/lib/seo/page-meta";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/routing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  // All three languages up front: metaForPath serves the one named by the
  // route segment, so /ru and /en get their own title, description,
  // og:locale and canonical instead of the Romanian ones.
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  return metaForPath("/", {
    ro: {
      title: "Marketplace pentru Evenimente din Moldova",
      description:
        "Profiluri cu calendar de disponibilitate, prețuri transparente, rezervare online.",
    },
    ru: {
      title: "Маркетплейс мероприятий в Молдове",
      description:
        "Профили с календарём доступности, прозрачные цены и онлайн-бронирование.",
    },
    en: {
      title: "Moldova's Event Marketplace",
      description:
        "Profiles with availability calendars, transparent prices and online booking.",
    },
  }, locale);
}

// Section type → wrapper style mapping. Light sections own their background,
// so they get no
// dark wrapper here.
const sectionStyles: Record<string, string> = {
  categories: "section-dark relative",
  featured_artists: "section-navy relative",
  community: "section-navy relative",
};

// Default section config used when DB is empty or unreachable. Matches the
// redesigned homepage order. NOTE: the search now lives inside the hero, so
// the standalone "search_bar" section is dropped; "clients"/"blog"/"packages"
// are no longer part of the homepage layout.
const defaultSectionOrder = [
  "hero", "features", "categories", "featured_venues", "featured_artists",
  "process", "community", "cta",
];

export default async function HomePage() {
  let featuredArtists: Awaited<ReturnType<typeof getFeaturedArtists>> = [];
  let featuredVenues: Awaited<ReturnType<typeof getFeaturedVenues>> = [];
  let presentations: VenuePresentation[] = [];
  let supply: Awaited<ReturnType<typeof getSupplyCounts>> | null = null;
  // The redesigned homepage renders a FIXED section order. The legacy
  // DB-driven `homepageSections` config predates the new section types
  // (features / recommendations / community), so using it for ordering here
  // would drop those sections on prod. Ordering is intentionally code-owned now.
  const visibleSections: string[] = defaultSectionOrder;

  // Keep database work serial. The runtime client deliberately has a small
  // connection pool, so starting all three fetchers together only creates a
  // queue of further queries behind the same sockets during ISR. Each section
  // has its own fallback so one failed optional query does not suppress later
  // sections or prevent the homepage from rendering.
  try {
    const artists = await getFeaturedArtists(5);
    featuredArtists = publicCatalogData(artists);
  } catch {
    // Optional public data — keep the featured-artists section empty.
  }

  try {
    const venues = await getFeaturedVenues(3);
    featuredVenues = publicCatalogData(venues);
    if (venues.length < 3) presentations = (await getVenuePresentations()).slice(0, 3 - venues.length);
  } catch {
    // Optional public data — keep the featured-venues section empty.
  }

  try {
    supply = await getSupplyCounts();
  } catch {
    // Defensive in case the query helper changes: counters are optional too.
  }

  // Map section type to React element
  function renderSection(type: string) {
    switch (type) {
      case "hero":
        return <HeroSection key={type} />;
      case "features":
        return <FeatureHighlightsSection key={type} />;
      case "categories":
        return <CategoriesSection key={type} counts={supply?.categories} />;
      case "featured_venues":
        return <FeaturedVenuesSection key={type} venues={featuredVenues} presentations={presentations} />;
      case "featured_artists":
        return <FeaturedArtistsSection key={type} artists={featuredArtists} />;
      case "process":
        return <ProcessSection key={type} />;
      case "community":
        return (
          <CommunitySection
            key={type}
            stats={
              supply
                ? {
                    activeArtists: supply.activeArtists,
                    activeVenues: supply.activeVenues,
                    serviceCategories: supply.serviceCategories,
                    completedRequests: supply.completedRequests,
                  }
                : undefined
            }
          />
        );
      case "cta":
        return <CTASection key={type} />;
      default:
        return null;
    }
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(websiteJsonLd()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(organizationJsonLd()) }}
      />
      <div className="noise-overlay">
        {visibleSections.map((type) => {
          const style = sectionStyles[type];
          const el = renderSection(type);
          if (!el) return null;
          return style ? (
            <div key={type} className={style}>
              {el}
            </div>
          ) : (
            el
          );
        })}
        <FloatingCTA />
      </div>
    </>
  );
}
