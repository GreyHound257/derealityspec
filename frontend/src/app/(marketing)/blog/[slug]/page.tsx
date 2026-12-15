"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useCms } from "@/components/landing/CmsProvider";
import { fmtDate } from "@/lib/format";
import { sanitizeHtmlClient } from "@/lib/sanitize";

export default function BlogArticlePage({
  params,
}: {
  params: { slug: string };
}) {
  const { posts, loaded } = useCms();
  const post = posts.find((p) => p.slug === params.slug);

  return (
    <main className="pt-28 pb-20 px-6 max-w-3xl mx-auto min-h-[75vh]">
      <Link
        href="/blog"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-brand hover:underline mb-6"
      >
        <ArrowLeft size={14} /> Back to All Articles
      </Link>

      {!loaded ? (
        <div className="h-48 rounded-xl bg-border-faint animate-pulse" />
      ) : !post ? (
        <div className="p-10 rounded-xl border border-border-light bg-canvas-subtle text-center">
          <h1 className="text-xl font-semibold text-charcoal mb-2">
            Article Not Found
          </h1>
          <p className="text-sm text-charcoal-muted">
            This article may still be a draft or has been removed.
          </p>
        </div>
      ) : (
        <article className="bg-canvas rounded-2xl border border-border-light p-8 space-y-5 shadow-sm">
          {post.cover_image_url && (
            <img
              src={post.cover_image_url}
              alt={post.title}
              className="w-full max-h-80 object-cover rounded-xl"
            />
          )}
          <div>
            {post.created_at && (
              <p className="text-xs text-charcoal-faint mb-2">
                Published {fmtDate(post.created_at)}
              </p>
            )}
            <h1 className="font-display text-3xl text-charcoal">
              {post.title}
            </h1>
            {post.summary && (
              <p className="text-sm text-charcoal-muted mt-2 leading-relaxed">
                {post.summary}
              </p>
            )}
          </div>
          <div
            className="prose prose-sm max-w-none text-charcoal-muted leading-relaxed border-t border-border-faint pt-5"
            dangerouslySetInnerHTML={{ __html: sanitizeHtmlClient(post.content_html) }}
          />
        </article>
      )}
    </main>
  );
}
