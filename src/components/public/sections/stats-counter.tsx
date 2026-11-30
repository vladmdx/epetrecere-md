"use client";

import { useEffect, useState } from "react";
import { Users, Calendar, Award, Building2 } from "lucide-react";
import { useLocale } from "@/hooks/use-locale";

const statDefs = [
  { icon: Users, key: "artists", label: "statVendors" },
  { icon: Building2, key: "venues", label: "statVenues" },
  { icon: Calendar, key: "events", label: "statConfirmedEvents" },
  { icon: Award, key: "clients", label: "statBookingClients" },
];

export function StatsCounterSection() {
  const { t } = useLocale();
  const [values, setValues] = useState<Record<string, number>>({});

  useEffect(() => {
    fetch("/api/public/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setValues(data);
      })
      .catch(() => {});
  }, []);

  const visible = statDefs.filter(({ key }) => Number.isInteger(values[key]) && values[key] > 0);
  if (!visible.length) return null;

  return (
    <section className="bg-card py-20 relative">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <img
          src="/images/backgrounds/concert-lights.jpg"
          alt=""
          className="w-full h-full object-cover opacity-[0.06] blur-[2px] parallax-bg"
          loading="lazy"
        />
      </div>
      <div className="relative z-10 mx-auto max-w-5xl px-4 lg:px-8">
        <div className="flex flex-wrap justify-center gap-8">
          {visible.map(({ key, icon: Icon, label }) => (
            <div key={key} className="text-center">
              <Icon className="mx-auto mb-3 h-8 w-8 text-gold" />
              <p className="font-accent text-4xl font-semibold text-gold md:text-5xl">{values[key]}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t(`home.community.${label}`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
