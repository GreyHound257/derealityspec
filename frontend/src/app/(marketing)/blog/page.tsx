"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Newspaper } from "lucide-react";
import { useCms } from "@/components/landing/CmsProvider";
import { fmtDate } from "@/lib/format";

export default function BlogIndexPage() {
  const { posts, loaded, settings } = useCms();

  return (
    <main className="pt-28 pb-20 px-6 max-w-5xl mx-auto min-h-[75vh]">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-brand hover:underline mb-6"
      >
        <ArrowLeft size={14} /> Back to Homepage
      </Link>

      <div className="mb-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-purple-brand mb-2">
          Insights &amp; Updates
        </p>
        <h1 className="font-display text-3xl sm:text-4xl text-charcoal">
          {settings.company_name} Journal
        </h1>
        <p className="text-sm text-charcoal-muted mt-2 max-w-2xl">
          Land banking guides, estate allocation milestones, and property investment insights.
        </p>
      </div>

      {!loaded ? (
        <div className="grid sm:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <div key={n} className="h-48 rounded-xl bg-border-faint animate-pulse" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="p-12 rounded-xl border border-border-light bg-canvas-subtle text-center">
          <Newspaper size={28} className="mx-auto text-charcoal-faint mb-3" />
          <p className="text-sm text-charcoal-muted">
            No articles published yet. Check back soon for land banking guides, estate news, and investment updates.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-6">
          {posts.map((post) => (
            <Link
              key={post.id}
              href={`/blog/${post.slug}`}
              className="group bg-canvas rounded-xl border border-border-light overflow-hidden hover:border-purple-brand/30 transition-all flex flex-col"
            >
              {post.cover_image_url && (
                <img
                  src={post.cover_image_url}
                  alt={post.title}
                  className="w-full h-44 object-cover"
                />
              )}
              <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  {post.created_at && (
                    <p className="text-[11px] text-charcoal-faint mb-1">
                      {fmtDate(post.created_at)}
                    </p>
                  )}
                  <h2 className="text-base font-semibold text-charcoal group-hover:text-purple-brand transition-colors">
                    {post.title}
                  </h2>
                  {post.summary && (
                    <p className="text-xs text-charcoal-muted mt-1.5 leading-relaxed">
                      {post.summary}
                    </p>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-purple-brand">
                  Read Article <ArrowRight size={13} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
