import { describeTrace, type RedirectTrace } from "@/lib/redirect-checker";

/* Shared by the tool page and the saved-report view. Holds no state. */

const TONE = {
  good: "border-[var(--green)] bg-[var(--green-light)] text-[var(--green)]",
  warn: "border-[var(--amber)] bg-[var(--amber-light)] text-[var(--amber)]",
  bad: "border-[var(--red)] bg-[var(--red-light)] text-[var(--red)]",
};

const END_BADGE: Record<RedirectTrace["outcome"], string> = {
  ok: "OK",
  "http-error": "Error",
  loop: "Loop",
  "too-many": "Stopped",
  blocked: "Not followed",
  timeout: "Timeout",
  unreachable: "Unreachable",
};

function Step({ label, url, badge, tone }: { label: string; url: string; badge: string; tone: keyof typeof TONE }) {
  return (
    <li className="flex items-center gap-3 px-6 py-4">
      <span className="w-14 flex-shrink-0 text-xs font-semibold uppercase text-[var(--text-3)]">{label}</span>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 flex-1 break-all font-mono text-[13px] text-[var(--text)] hover:text-[var(--accent)] hover:underline"
      >
        {url}
      </a>
      <span className={`flex-shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${TONE[tone]}`}>{badge}</span>
    </li>
  );
}

export function RedirectResult({
  trace,
}: {
  trace: Pick<RedirectTrace, "redirects" | "finalUrl" | "finalStatus" | "outcome">;
}) {
  const verdict = describeTrace(trace);
  const reachedPage = trace.outcome === "ok" || trace.outcome === "http-error";

  return (
    <div className="space-y-6">
      <div className={`rounded-2xl border p-6 ${TONE[verdict.tone]}`}>
        <h2 className="text-lg font-bold">{verdict.title}</h2>
        <p className="mt-1 text-sm text-[var(--text)]">{verdict.detail}</p>
      </div>

      <ol className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-raised)] shadow-sm">
        {trace.redirects.map((hop, index) => (
          <Step key={index} label={`Hop ${index + 1}`} url={hop.url} badge={String(hop.status)} tone="warn" />
        ))}
        <Step
          label={reachedPage ? "Final" : "Next"}
          url={trace.finalUrl}
          badge={trace.finalStatus !== null ? String(trace.finalStatus) : END_BADGE[trace.outcome]}
          tone={trace.outcome === "ok" ? "good" : "bad"}
        />
      </ol>
    </div>
  );
}
