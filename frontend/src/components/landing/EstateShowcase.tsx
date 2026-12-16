"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { MapPin, Maximize2, Tag, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { fmtNgn } from "@/lib/format";
import { useCms } from "./CmsProvider";

export default function EstateShowcase() {
  const { estates, loaded, settings } = useCms();
  const currency = settings.currency_symbol || "₦";

  return (
    <section id="estates" className="py-14 sm:py-20 lg:py-24 bg-canvas">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mb-10 sm:mb-14"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-purple-brand mb-2.5 sm:mb-3">
            Featured Estates
          </p>
          <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl text-charcoal mb-3 sm:mb-4">
            Premium Land Opportunities
          </h2>
          <p className="text-sm sm:text-base text-charcoal-muted font-light max-w-xl leading-relaxed">
            Explore our curated selection of verified estates with clear title documentation
            and strategic positioning for long-term value appreciation.
          </p>
        </motion.div>

        {!loaded ? (
          <div className="grid md:grid-cols-2 gap-6">
            {[1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="bg-canvas rounded-xl border border-border-light overflow-hidden animate-pulse"
              >
                <div className="h-56 bg-border-faint" />
                <div className="p-6 space-y-4">
                  <div className="h-5 w-48 bg-border-faint rounded" />
                  <div className="h-4 w-32 bg-border-faint rounded" />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="h-16 bg-border-faint rounded-lg" />
                    <div className="h-16 bg-border-faint rounded-lg" />
                  </div>
                  <div className="h-9 bg-border-faint rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        ) : estates.length === 0 ? (
          <div className="p-10 text-center rounded-xl border border-border-light bg-canvas-subtle text-sm text-charcoal-muted">
            No public estates available right now. Please contact our sales desk for upcoming allocations.
          </div>
        ) : (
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
                <div className="relative h-48 sm:h-56 overflow-hidden">
                  <img
                    src={estate.image_url || "/images/estate-showcase.jpg"}
                    alt={estate.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-wrap gap-1.5 sm:gap-2 max-w-[75%]">
                    <span className="px-2.5 py-1 text-[11px] sm:text-xs font-medium bg-canvas/95 backdrop-blur-sm rounded-md text-charcoal">
                      {estate.title_document || "Verified Title"}
                    </span>
                    <span className="px-2.5 py-1 text-[11px] sm:text-xs font-medium bg-green-stat/90 text-white rounded-md">
                      Selling
                    </span>
                  </div>
                  <Link
                    href={`/register?estate=${estate.id}`}
                    className="absolute top-3 right-3 sm:top-4 sm:right-4 p-2 bg-canvas/90 backdrop-blur-sm rounded-md hover:bg-canvas transition-colors"
                    aria-label={`Invest in ${estate.name}`}
                  >
                    <ArrowUpRight size={16} className="text-charcoal" />
                  </Link>
                </div>

                <div className="p-4 sm:p-6">
                  <h3 className="font-display text-lg sm:text-xl text-charcoal mb-1">
                    {estate.name}
                  </h3>
                  <div className="flex items-center gap-1.5 text-charcoal-muted mb-4 sm:mb-5">
                    <MapPin size={13} className="flex-shrink-0" />
                    <span className="text-xs sm:text-sm truncate">
                      {estate.location || "Nigeria"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3 mb-4 sm:mb-5">
                    <div className="p-2.5 sm:p-3 bg-canvas-subtle rounded-lg border border-border-faint min-w-0">
                      <div className="flex items-center gap-1.5 text-charcoal-faint mb-1">
                        <Maximize2 size={12} className="flex-shrink-0" />
                        <span className="text-[10px] sm:text-[11px] uppercase tracking-wider font-medium truncate">
                          Land Size
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-charcoal break-words">
                        {estate.total_land_size_sqm.toLocaleString()}{" "}
                        {estate.size_unit}
                      </p>
                    </div>
                    <div className="p-2.5 sm:p-3 bg-canvas-subtle rounded-lg border border-border-faint min-w-0">
                      <div className="flex items-center gap-1.5 text-charcoal-faint mb-1">
                        <Tag size={12} className="flex-shrink-0" />
                        <span className="text-[10px] sm:text-[11px] uppercase tracking-wider font-medium truncate">
                          Starting At
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-purple-brand break-words">
                        {estate.starting_price > 0
                          ? fmtNgn(estate.starting_price, currency)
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
        )}
      </div>
    </section>
  );
}
