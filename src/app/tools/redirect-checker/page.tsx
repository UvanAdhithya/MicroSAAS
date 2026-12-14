"use client";

import { useState } from "react";
import Link from "next/link";
import { RedirectResult } from "@/components/redirect-result";
import { SaveReportButton } from "@/components/save-report-button";
import { FaqSection, RelatedTools, ToolSchema } from "@/components/tool-extras";
import type { RedirectTrace } from "@/lib/redirect-checker";

const STATUS_CODES = [
  { title: "301 and 308: permanent", desc: "The page has moved for good. Search engines treat the new address as the one to show." },
  { title: "302, 303 and 307: temporary", desc: "The move is short-term. Search engines may keep showing the old address." },
  { title: "307 and 308: same method", desc: "The browser must repeat the same kind of request, which matters for forms and APIs." },
];

export default function RedirectCheckerPage() {
  const [targetUrl, setTargetUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RedirectTrace | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUrl.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/check-redirects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to check redirects.");
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 md:py-20">
      <nav className="mb-8 flex w-fit items-center space-x-3 rounded-lg bg-[var(--bg-subtle)] px-4 py-2.5 text-[14px] font-medium text-[var(--text-2)]">
        <Link href="/" className="transition-colors hover:text-[var(--accent)]">Home</Link>
        <span aria-hidden="true">›</span>
        <span>Tools</span>
        <span aria-hidden="true">›</span>
        <span className="text-[var(--text)]">Redirect Checker</span>
      </nav>

      <div className="mb-12 text-center">
        <h1 className="mb-4 text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
          Free Redirect Checker
        </h1>
        <p className="mx-auto max-w-2xl text-[var(--text-2)]">
          See every hop between a URL and its final page, with the status code of each one
          and a plain answer on whether anything needs fixing.
        </p>
      </div>

      <div className="mb-12 rounded-2xl border border-[var(--border)] bg-[var(--bg-raised)] p-6 shadow-sm sm:p-8">
        <form onSubmit={handleCheck} className="flex flex-col gap-4 sm:flex-row">
          <input
            type="text"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-label="URL to check"
            placeholder="http://example.com"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3 text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center rounded-xl bg-[var(--accent)] px-8 py-3 font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Checking…" : "Check Redirects"}
          </button>
        </form>
        <p className="mt-3 text-xs text-[var(--text-3)]">
          If you leave out http:// or https://, we check the https version.
        </p>

        {error && (
          <div role="alert" className="mt-6 rounded-xl border border-[var(--red-light)] bg-[var(--red-light)] p-4 text-[var(--red)]">
            <p className="font-semibold">Check failed</p>
            <p className="text-sm opacity-90">{error}</p>
          </div>
        )}
      </div>

      {result && !loading && (
        <>
          <SaveReportButton toolName="Redirect Checker" data={result} />
          <RedirectResult trace={result} />
        </>
      )}

      <article className="prose-custom mx-auto mt-16 max-w-3xl pb-20">
        <h2 className="mb-4 text-2xl font-bold tracking-tight text-[var(--text)]">
          What a redirect checker shows you
        </h2>
        <p className="mb-4 leading-relaxed text-[var(--text-2)]">
          A browser hides redirects: you type one address and land on another. This tool requests
          each address in turn, so you see every stop on the way and the status code each server
          sent.
        </p>

        <h2 className="mb-4 mt-10 text-2xl font-bold tracking-tight text-[var(--text)]">
          Redirect status codes, explained
        </h2>
        <ul className="mb-6 list-none space-y-3 pl-0">
          {STATUS_CODES.map((item) => (
            <li key={item.title} className="rounded-lg border border-[var(--border)] bg-[var(--bg-raised)] px-4 py-3 text-[var(--text-2)]">
              <strong className="text-[var(--text)]">{item.title}.</strong> {item.desc}
            </li>
          ))}
        </ul>

        <h2 className="mb-4 mt-10 text-2xl font-bold tracking-tight text-[var(--text)]">
          How to fix a redirect chain
        </h2>
        <p className="mb-4 leading-relaxed text-[var(--text-2)]">
          Chains usually build up one rule at a time: http to https, then the bare domain to www,
          then an old page to a new one. Change the first rule so it points straight at the final
          address, then update your own links and sitemap to use that address too.
        </p>
        <ToolSchema slug="redirect-checker" />
        <FaqSection slug="redirect-checker" />
      </article>
      <RelatedTools current="redirect-checker" />
    </div>
  );
}
