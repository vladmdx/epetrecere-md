"use client";

import { Sparkles } from "lucide-react";
import Link from "@/components/shared/locale-link";
import { useLocale } from "@/hooks/use-locale";

export function CatalogEmptyState({ catalogEmpty, onReset }: {
  catalogEmpty: boolean;
  onReset: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="rounded-xl border border-white/10 px-6 py-16 text-center">
      <Sparkles aria-hidden="true" className="mx-auto h-8 w-8 text-gold" />
      <p className="mx-auto mt-4 max-w-md text-sm text-white/75">
        {t(catalogEmpty ? "catalog.pendingPartners" : "common.noResults")}
      </p>
      {catalogEmpty ? (
        <Link href="/planifica" className="mt-5 inline-flex rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-black">
          {t("catalog.planEvent")}
        </Link>
      ) : (
        <button type="button" onClick={onReset} className="mt-4 text-sm text-gold">{t("catalog.reset")}</button>
      )}
    </div>
  );
}
