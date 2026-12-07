"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { MapPin, Maximize2, Tag, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";

interface PublicEstate {
  id: string;
  name: string;
  location?: string;
  total_land_size_sqm: number;
  size_unit: string;
  title_document?: string;
  features?: string[];
  image_url?: string;
  total_plots: number;
  available_plots: number;
  starting_price: number;
}

const fallbackEstates: PublicEstate[] = [
  {
    id: "royal-gardens",
    name: "Royal Gardens Estate",
    location: "Ibeju-Lekki, Lagos",
    total_land_size_sqm: 60000,
    size_unit: "SQM",
    title_document: "Governor's Consent",
    starting_price: 8500000,
    available_plots: 24,
    total_plots: 24,
    image_url: "/images/estate-showcase.jpg",
    features: ["Gated Community", "Perimeter Fencing", "Survey-Backed", "Road Network"],
  },
  {
    id: "emerald-city",
    name: "Emerald City Estate",
    location: "Epe, Lagos",
    total_land_size_sqm: 100000,
    size_unit: "SQM",
    title_document: "Government Allocation / C of O",
    starting_price: 5200000,
    available_plots: 24,
    total_plots: 24,
    image_url: "/images/hero-estate.jpg",
    features: ["Dry Land", "Instant Allocation", "Drainage System", "Near Expressway"],
  },
];

export default function EstateShowcase() {
  const [estates, setEstates] = useState<PublicEstate[]>(fallbackEstates);

  useEffect(() => {
    apiFetch("/estates/public")
      .then((data: PublicEstate[]) => {
        if (Array.isArray(data) && data.length > 0) {
          setEstates(data);
        }
      })
      .catch(() => {
        // fallback already loaded
      });
  }, []);

  return (
    <section id="estates" className="py-24 bg-canvas">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mb-14"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-purple-brand mb-3">
            Featured Estates
          </p>
          <h2 className="font-display text-3xl sm:text-4xl text-charcoal mb-4">
            Premium Land Opportunities
          </h2>
          <p className="text-charcoal-muted font-light max-w-xl leading-relaxed">
            Explore our curated selection of verified estates with clear title documentation
            and strategic positioning for long-term value appreciation.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-2 gap-6">
          {estates.map((estate, i) => {
            const total = Math.max(estate.total_plots, 1);
            const pct = Math.round((estate.available_plots / total) * 100);
            return (
              <motion.div
                key={estate.id}
                initial={{ opacity: 0, y: 25 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: i * 0.1 }}
                className="group bg-canvas rounded-xl border border-border-light overflow-hidden hover:shadow-lg hover:shadow-charcoal/5 transition-shadow duration-300"
              >
                <div className="relative h-56 overflow-hidden">
                  <img
                    src={estate.image_url || "/images/estate-showcase.jpg"}
                    alt={estate.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute top-4 left-4 flex gap-2">
                    <span className="px-2.5 py-1 text-xs font-medium bg-canvas/95 backdrop-blur-sm rounded-md text-charcoal">
                      {estate.title_document || "Verified Title"}
                    </span>
                    <span className="px-2.5 py-1 text-xs font-medium bg-green-stat/90 text-canvas rounded-md">
                      Selling
                    </span>
                  </div>
                  <Link
                    href={`/register?estate=${estate.id}`}
                    className="absolute top-4 right-4 p-2 bg-canvas/90 backdrop-blur-sm rounded-md hover:bg-canvas transition-colors"
                    aria-label={`Invest in ${estate.name}`}
                  >
                    <ArrowUpRight size={16} className="text-charcoal" />
                  </Link>
                </div>

                <div className="p-6">
                  <h3 className="font-display text-xl text-charcoal mb-1">
                    {estate.name}
                  </h3>
                  <div className="flex items-center gap-1.5 text-charcoal-muted mb-5">
                    <MapPin size={13} />
                    <span className="text-sm">
                      {estate.location || "Nigeria"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 mb-5">
                    <div className="p-3 bg-canvas-subtle rounded-lg border border-border-faint">
                      <div className="flex items-center gap-1.5 text-charcoal-faint mb-1">
                        <Maximize2 size={12} />
                        <span className="text-[11px] uppercase tracking-wider font-medium">
                          Land Size
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-charcoal">
                        {estate.total_land_size_sqm.toLocaleString()}{" "}
                        {estate.size_unit}
                      </p>
                    </div>
                    <div className="p-3 bg-canvas-subtle rounded-lg border border-border-faint">
                      <div className="flex items-center gap-1.5 text-charcoal-faint mb-1">
                        <Tag size={12} />
                        <span className="text-[11px] uppercase tracking-wider font-medium">
                          Starting At
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-purple-brand">
                        {estate.starting_price > 0
                          ? fmtNgn(estate.starting_price)
                          : "Contact Sales"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 mb-5">
                    {(estate.features || []).slice(0, 4).map((f) => (
                      <span
                        key={f}
                        className="inline-flex items-center gap-1 text-xs text-charcoal-muted"
                      >
                        <CheckCircle2 size={11} className="text-green-stat" />
                        {f}
                      </span>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-border-faint">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs text-charcoal-muted">
                        {estate.available_plots} of {estate.total_plots} plots
                        available
                      </span>
                      <span className="text-xs font-medium text-charcoal">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-border-faint rounded-full overflow-hidden mb-4">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-purple-brand rounded-full"
                      />
                    </div>
                    <Link
                      href={`/register?estate=${estate.id}`}
                      className="inline-flex items-center justify-center w-full py-2.5 text-xs font-semibold text-white bg-purple-brand hover:bg-purple-deep rounded-lg transition-colors"
                    >
                      Reserve Plot in {estate.name}
                    </Link>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
