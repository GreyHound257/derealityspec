import Link from "next/link";
import { CalendarDays, ArrowRight, Clock, Sparkles } from "lucide-react";
import { normalizeBackendOrigin } from "@/lib/backendUrl";
import { fmtNgn } from "@/lib/format";
import type { EventCampaignItem } from "@/lib/eventThemes";

export const dynamic = "force-dynamic";

async function fetchPublicEvents(): Promise<EventCampaignItem[]> {
  try {
    const res = await fetch(
      `${normalizeBackendOrigin(process.env.BACKEND_INTERNAL_URL)}/api/v1/events/public`,
      { cache: "no-store", signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async function PublicEventsPage() {
  const events = await fetchPublicEvents();

  return (
    <main className="pt-28 pb-20 px-6 max-w-6xl mx-auto min-h-[75vh]">
      <div className="mb-12 max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-purple-brand mb-2">
          Events, Webinars & Special Offers
        </p>
        <h1 className="font-display text-3xl sm:text-5xl text-charcoal mb-4">
          Upcoming Sessions & Campaigns
        </h1>
        <p className="text-sm sm:text-base text-charcoal-muted leading-relaxed">
          Reserve a seat for our investor briefings, estate site inspections, or limited-time property offers.
        </p>
      </div>

      {events.length === 0 ? (
        <div className="bg-canvas rounded-2xl border border-border-light p-12 text-center space-y-3">
          <CalendarDays size={36} className="mx-auto text-purple-brand/60" />
          <h2 className="text-lg font-semibold text-charcoal">
            No upcoming public events right now
          </h2>
          <p className="text-sm text-charcoal-muted max-w-md mx-auto">
            New webinars, site inspections, and investment campaigns will appear here soon. You can still register for land inquiries anytime.
          </p>
          <Link
            href="/register"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg mt-2"
          >
            Register Interest <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {events.map((ev) => (
            <Link
              key={ev.id}
              href={`/events/${ev.slug}`}
              className="group bg-canvas rounded-2xl border border-border-light overflow-hidden hover:border-purple-brand/50 hover:shadow-lg transition-all flex flex-col"
            >
              {ev.cover_image_url ? (
                <div className="h-48 relative overflow-hidden bg-slate-900/90 flex items-center justify-center">
                  <img
                    src={ev.cover_image_url}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover blur-xl opacity-35 scale-110"
                  />
                  <img
                    src={ev.cover_image_url}
                    alt={ev.title}
                    className="relative z-10 max-w-full max-h-full object-contain group-hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>
              ) : (
                <div
                  className="h-32 p-5 flex items-end justify-between text-white"
                  style={{
                    background: `linear-gradient(135deg, ${ev.accent_color || "#6B21A8"} 0%, #111827 100%)`,
                  }}
                >
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-white/15 backdrop-blur-sm">
                    {ev.badge_text}
                  </span>
                  <Sparkles size={18} className="text-white/70" />
                </div>
              )}

              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        ev.is_paid
                          ? "bg-amber-stat/10 text-amber-stat"
                          : "bg-green-stat/10 text-green-stat"
                      }`}
                    >
                      {ev.is_paid ? fmtNgn(ev.ticket_price) : "Free Admission"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-canvas-subtle text-charcoal-muted capitalize">
                      {ev.entry_type}
                    </span>
                  </div>

                  <h2 className="font-display text-xl text-charcoal group-hover:text-purple-brand transition-colors">
                    {ev.title}
                  </h2>

                  {ev.event_date_label && (
                    <p className="text-xs font-medium text-charcoal-muted flex items-center gap-1.5">
                      <Clock size={12} className="text-purple-brand" />
                      {ev.event_date_label}
                    </p>
                  )}

                  {ev.subtitle && (
                    <p className="text-xs text-charcoal-muted line-clamp-3 leading-relaxed">
                      {ev.subtitle}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-border-faint flex items-center justify-between text-xs font-semibold text-purple-brand">
                  <span>
                    {ev.remaining_slots !== null && ev.remaining_slots !== undefined
                      ? `${ev.remaining_slots} slots left`
                      : "Open registration"}
                  </span>
                  <span className="inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                    {ev.is_paid ? "Book Seat" : "Register Now"} <ArrowRight size={13} />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
