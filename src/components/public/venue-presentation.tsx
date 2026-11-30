import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, MapPin } from "lucide-react";
import { getLocalized, t } from "@/i18n";
import { localizePath } from "@/lib/i18n/routing";
import type { VenuePresentation } from "@/lib/venues/presentation";
import type { Locale } from "@/types";

type Props = { venue: VenuePresentation; locale: Locale };

export function VenuePresentationCard({ venue, locale }: Props) {
  return (
    <Link href={localizePath(`/sali/${venue.slug}`, locale)}
      className="group block overflow-hidden rounded-2xl border border-border bg-card text-card-foreground">
      <div className="relative aspect-[16/10]">
        <Image src={venue.images[0]} alt={venue.nameRo} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
      </div>
      <div className="space-y-2 p-4">
        <h3 className="flex items-center justify-between font-heading text-xl">{venue.nameRo}<ArrowUpRight aria-hidden className="size-4 text-gold" /></h3>
        <p className="text-sm text-muted-foreground">{venue.city}</p>
        <p className="text-sm">{t("venuesPage.presentationBooking", locale)}</p>
      </div>
    </Link>
  );
}

export function VenuePresentationDetail({ venue, locale }: Props) {
  return (
    <article className="mx-auto max-w-5xl space-y-6 px-4 py-10 md:py-16">
      <Link href={localizePath("/sali", locale)} className="inline-flex items-center gap-2 text-sm text-muted-foreground">
        <ArrowLeft aria-hidden className="size-4" />{t("venuesPage.breadcrumb", locale)}
      </Link>
      <header className="space-y-3">
        <h1 className="font-heading text-4xl md:text-6xl">{venue.nameRo}</h1>
        <p className="flex items-center gap-2 text-muted-foreground"><MapPin aria-hidden className="size-4" />{venue.city}</p>
      </header>
      <p className="max-w-3xl text-lg">{getLocalized(venue, "description", locale)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {venue.images.map((url, index) => (
          <div key={url} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted">
            <Image src={url} alt={t("venuesPage.presentationPhoto", locale, { name: venue.nameRo, n: index + 1 })}
              fill sizes="(max-width: 640px) 100vw, 480px" priority={index === 0} className="object-cover" />
          </div>
        ))}
      </div>
      <p className="border-l-2 border-gold pl-3 text-sm text-muted-foreground">{t("venuesPage.presentationBooking", locale)}</p>
    </article>
  );
}
