"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useCms } from "@/components/landing/CmsProvider";

export default function CustomCmsPage({ params }: { params: { slug: string } }) {
  const { pages, loaded } = useCms();
  const page = pages.find((p) => p.slug === params.slug);

  const [lead, setLead] = useState({ name: "", email: "", phone: "", message: "" });
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiFetch(`/cms/pages/${params.slug}/submit`, {
        method: "POST",
        body: JSON.stringify(lead),
      });
      setSent(true);
      setLead({ name: "", email: "", phone: "", message: "" });
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : "Failed to submit inquiry");
    }
  };

  return (
    <main className="pt-28 pb-20 px-6 max-w-4xl mx-auto min-h-[70vh]">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-brand hover:underline mb-6"
      >
        <ArrowLeft size={14} /> Back to Homepage
      </Link>

      {!loaded ? (
        <div className="h-40 rounded-xl bg-border-faint animate-pulse" />
      ) : !page ? (
        <div className="p-10 rounded-xl border border-border-light bg-canvas-subtle text-center">
          <h1 className="text-xl font-semibold text-charcoal mb-2">Page Not Found</h1>
          <p className="text-sm text-charcoal-muted mb-4">
            This CMS page is either unpublished or does not exist.
          </p>
          <Link
            href="/"
            className="inline-flex px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
          >
            Return Home
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          <article className="bg-canvas rounded-2xl border border-border-light p-8">
            <h1 className="font-display text-3xl text-charcoal mb-4">{page.title}</h1>
            <div className="text-charcoal-muted leading-relaxed whitespace-pre-line text-sm">
              {page.content_html.replace(/<[^>]+>/g, " ").trim()}
            </div>
          </article>

          <form
            onSubmit={handleSubmit}
            className="bg-canvas-subtle rounded-2xl border border-border-light p-8 space-y-4"
          >
            <h2 className="text-lg font-semibold text-charcoal">Request Information</h2>
            {sent && (
              <div className="p-3 rounded-lg bg-green-stat/10 text-green-stat text-xs flex items-center gap-2">
                <Check size={14} /> Your inquiry has been received!
              </div>
            )}
            {err && (
              <div className="p-3 rounded-lg bg-red-stat/10 text-red-stat text-xs">{err}</div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Full Name *"
                value={lead.name}
                onChange={(e) => setLead({ ...lead, name: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
              <input
                required
                type="email"
                placeholder="Email Address *"
                value={lead.email}
                onChange={(e) => setLead({ ...lead, email: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
            </div>
            <input
              placeholder="Phone Number"
              value={lead.phone}
              onChange={(e) => setLead({ ...lead, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            />
            <textarea
              rows={3}
              placeholder="Your message or inquiry..."
              value={lead.message}
              onChange={(e) => setLead({ ...lead, message: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            />
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg"
            >
              Submit Inquiry
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
