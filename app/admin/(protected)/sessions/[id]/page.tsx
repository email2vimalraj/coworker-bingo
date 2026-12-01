"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { rpc } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { getAppOrigin } from "@/lib/appUrl";
import { joinUrl } from "@/lib/codes";
import { describeDomains } from "@/lib/domains";
import { downloadCsv, leaderboardCsv } from "@/lib/csv";
import { isRevealed } from "@/lib/results";
import { effectiveStatus, useSessionDashboard } from "@/lib/useSessionDashboard";
import { formatClock, useCountdown } from "@/lib/useCountdown";
import { ActivityFeed } from "@/components/ActivityFeed";
import { CopyButton } from "@/components/CopyButton";
import { DeleteSessionDialog } from "@/components/DeleteSessionDialog";
import { Leaderboard } from "@/components/Leaderboard";
import { PlayerAdminSheet } from "@/components/PlayerAdminSheet";
import type { LeaderboardRow } from "@/lib/supabase/types";
import { QRCode } from "@/components/QRCode";
import { Button, Card, ErrorBox, Spinner } from "@/components/ui";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-center">
      <p className="text-3xl font-extrabold tabular-nums">{value}</p>
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
    </div>
  );
}

export default function SessionDashboard() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { session, rows, pending, activity, offsetMs, error, loading, reload } = useSessionDashboard(id);
  const [origin, setOrigin] = useState("");
  const [promptCount, setPromptCount] = useState(24);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [managed, setManaged] = useState<LeaderboardRow | null>(null);
  const remaining = useCountdown(session?.ends_at ?? null, offsetMs, session?.paused_at ?? null);

  useEffect(() => setOrigin(getAppOrigin()), []);
  useEffect(() => {
    getSupabase()
      .from("session_prompts")
      .select("id", { count: "exact", head: true })
      .eq("session_id", id)
      .then(({ count }) => {
        if (count) setPromptCount(count);
      });
  }, [id]);

  if (loading) return <Spinner />;
  if (!session) {
    return (
      <div className="space-y-3">
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <p>Session not found.</p>
        <Link href="/admin" className="font-semibold text-accent">
          &larr; All sessions
        </Link>
      </div>
    );
  }

  const status = effectiveStatus(session, Date.now() + offsetMs);
  const url = origin ? joinUrl(origin, session.code) : "";
  const paused = status === "live" && !!session.paused_at;

  async function action(
    name: "start_session" | "end_session" | "pause_session" | "resume_session" | "extend_session" | "admin_reveal_results",
    extra: Record<string, unknown> = {},
  ) {
    setBusy(true);
    setActionError(null);
    try {
      await rpc(name, { p_session_id: id, ...extra });
      setConfirmEnd(false);
      setConfirmReveal(false);
    } catch (e) {
      setActionError(friendlyError(e));
    } finally {
      await reload();
      setBusy(false);
    }
  }

  // Live Top 10 on the Present screen. Off hides names and scores until the winners reveal.
  const showOnPresent = session.present_show_leaderboard === true;
  async function togglePresentLeaderboard() {
    setBusy(true);
    setActionError(null);
    try {
      const { error: upErr } = await getSupabase()
        .from("sessions")
        .update({ present_show_leaderboard: !showOnPresent })
        .eq("id", id);
      if (upErr) throw upErr;
    } catch (e) {
      setActionError(friendlyError(e));
    } finally {
      await reload();
      setBusy(false);
    }
  }

  const joined = rows.length;
  const submitted = rows.filter((r) => r.submitted_at).length;
  const squares = rows.reduce((n, r) => n + r.correct, 0);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="text-sm font-semibold text-accent">
          &larr; All sessions
        </Link>
        <h1 className="break-words text-2xl font-extrabold">{session.name}</h1>
      </div>

      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {actionError ? <ErrorBox>{actionError}</ErrorBox> : null}

      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`rounded-full px-3 py-1 text-sm font-bold uppercase ${
                status === "live"
                  ? "bg-emerald-100 text-emerald-800"
                  : status === "ended"
                    ? "bg-slate-200 text-slate-700"
                    : "bg-amber-100 text-amber-800"
              }`}
            >
              {status === "lobby" ? "Not started" : status}
            </span>
            {paused ? (
              <span className="rounded-full bg-amber-200 px-3 py-1 text-sm font-bold uppercase text-amber-900">
                Paused
              </span>
            ) : null}
            <span
              className={`font-mono text-5xl font-extrabold tabular-nums ${status === "live" && !paused && remaining !== null && remaining <= 60_000 ? "timer-warning text-red-600" : ""} ${paused ? "text-amber-600" : ""}`}
            >
              {(status === "live" || paused) && remaining !== null
                ? formatClock(remaining)
                : status === "lobby"
                  ? formatClock(session.duration_seconds * 1000)
                  : "00:00"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {status === "lobby" ? (
              <Button disabled={busy} onClick={() => action("start_session")}>
                Start game
              </Button>
            ) : null}
            {status === "live" ? (
              <>
                {paused ? (
                  <Button disabled={busy} onClick={() => action("resume_session")}>
                    Resume
                  </Button>
                ) : (
                  <Button variant="secondary" disabled={busy} onClick={() => action("pause_session")}>
                    Pause
                  </Button>
                )}
                {[1, 2, 5].map((m) => (
                  <Button
                    key={m}
                    variant="secondary"
                    disabled={busy}
                    onClick={() => action("extend_session", { p_seconds: m * 60 })}
                  >
                    +{m} min
                  </Button>
                ))}
              </>
            ) : null}
            {status === "live" && !confirmEnd ? (
              <Button variant="secondary" disabled={busy} onClick={() => setConfirmEnd(true)}>
                End early
              </Button>
            ) : null}
            {status === "live" && confirmEnd ? (
              <>
                <Button variant="danger" disabled={busy} onClick={() => action("end_session")}>
                  Yes, end now
                </Button>
                <Button variant="secondary" onClick={() => setConfirmEnd(false)}>
                  Keep running
                </Button>
              </>
            ) : null}
            {status === "ended" && session.status === "live" ? (
              <Button variant="secondary" disabled={busy} onClick={() => action("end_session")}>
                Finalize
              </Button>
            ) : null}
            {status === "ended" && !isRevealed(session) && !confirmReveal ? (
              <Button className="min-h-11" disabled={busy} onClick={() => setConfirmReveal(true)}>
                Reveal winners
              </Button>
            ) : null}
            {status === "ended" && !isRevealed(session) && confirmReveal ? (
              <>
                <Button className="min-h-11" disabled={busy} onClick={() => action("admin_reveal_results")}>
                  Yes, reveal now
                </Button>
                <Button variant="secondary" onClick={() => setConfirmReveal(false)}>
                  Not yet
                </Button>
              </>
            ) : null}
            {status === "lobby" && session.status === "lobby" ? (
              <Link
                href={`/admin/sessions/${id}/edit`}
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 font-semibold"
              >
                Edit
              </Link>
            ) : null}
            <Link
              href={`/admin/sessions/${id}/present`}
              target="_blank"
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 font-semibold"
            >
              Present
            </Link>
            <Link
              href={`/admin/sessions/${id}/stats`}
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 font-semibold"
            >
              Stats
            </Link>
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </div>
          {confirmDelete ? (
            <DeleteSessionDialog
              sessionId={id}
              sessionName={session.name}
              onCancel={() => setConfirmDelete(false)}
              onDeleted={() => router.replace("/admin")}
            />
          ) : null}
          {status === "ended" && !isRevealed(session) ? (
            <p className="text-sm text-slate-600">Shows the winners on the projector and on players&apos; phones.</p>
          ) : null}
          {status === "ended" && session.results_revealed_at ? (
            <p className="text-sm font-semibold text-emerald-700">
              Winners revealed at{" "}
              {new Date(session.results_revealed_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
            </p>
          ) : null}
          <p className="text-sm text-slate-600">
            {session.ranking_mode === "lines"
              ? `First to ${session.lines_to_win} bingo line${session.lines_to_win === 1 ? "" : "s"}`
              : session.ranking_mode === "full_card_fastest"
                ? "First full card wins"
                : "Most squares, then fastest"}
            {session.require_full_card && session.ranking_mode !== "lines" ? ", full card required" : ""} &middot; {session.winners_count} winner
            {session.winners_count === 1 ? "" : "s"} &middot; {session.max_squares_per_coworker} square
            {session.max_squares_per_coworker === 1 ? "" : "s"} per coworker
            {promptCount > 24 ? ` · ${promptCount} prompts, 24 per board` : ""}
          </p>
          <p className="text-sm text-slate-600">
            {session.allowed_email_domains?.length
              ? `Email domains: ${describeDomains(session.allowed_email_domains)}`
              : "Any email domain can join"}
            {" "}&middot; {session.allow_username_claims === false ? "Squares by code or QR only" : "Squares by code, QR, username or email"}
            {" "}&middot; {session.submit_requires_full_card === false ? "Submit any time" : "Submit needs a full card"}
          </p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-indigo-600"
              checked={showOnPresent}
              disabled={busy}
              onChange={() => void togglePresentLeaderboard()}
            />
            <span className="text-sm">
              <span className="font-semibold">Show live Top 10 on the Present screen</span>
              <span className="block text-slate-500">
                {showOnPresent
                  ? "The projector shows names and scores during the game."
                  : "Hidden: the projector shows only totals until you reveal the winners at the end."}
                {" "}Turning this on also reveals the results as soon as the game ends.
              </span>
            </span>
          </label>
        </Card>

        <Card className="flex flex-col items-center gap-2">
          <p className="text-sm font-semibold text-slate-500">Session code</p>
          <p className="font-mono text-4xl font-extrabold tracking-widest">{session.code}</p>
          {url ? <QRCode value={url} size={180} className="border border-slate-200" /> : null}
          <p className="max-w-[16rem] break-all text-center text-xs text-slate-500">{url}</p>
          <div className="flex gap-2">
            <CopyButton text={session.code} label="Copy code" />
            <CopyButton text={url} label="Copy link" />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Joined" value={joined} />
        <Stat label="Playing" value={joined - submitted} />
        <Stat label="Submitted" value={submitted} />
        <Stat label="Confirmed squares" value={squares} />
        <Stat label="Pending" value={pending} />
      </div>

      <Card className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-0">
          <h2 className="text-lg font-bold">Leaderboard</h2>
          <Button
            variant="secondary"
            disabled={rows.length === 0}
            onClick={() =>
              downloadCsv(`${session.name.replace(/[^\w-]+/g, "_")}-${session.code}-results.csv`, leaderboardCsv(rows, session.ranking_mode === "lines"))
            }
          >
            Export CSV
          </Button>
        </div>
        <Leaderboard rows={rows} mode={session.ranking_mode} onManage={setManaged} />
        {managed ? (
          <PlayerAdminSheet
            player={managed}
            onClose={() => setManaged(null)}
            onChanged={() => void reload()}
          />
        ) : null}
      </Card>

      <Card className="p-0">
        <h2 className="p-4 pb-1 text-lg font-bold">Latest confirmations</h2>
        <ActivityFeed items={activity} />
      </Card>
    </div>
  );
}
