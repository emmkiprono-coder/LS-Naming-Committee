import { useState, useEffect } from "react";

/* ───────── JSONBin config ───────── */
const JSONBIN_API_KEY = "$2a$10$M6W9ulyMKcxTdIcDcjhuVOm12ccNO2UeYG9e581pkl4mA3aX5Dvu.";
const SUBMISSIONS_BIN = "69ae1210ae596e708f6e5f1e";
const VOTES_BIN = "69ae121e43b1c97be9c29727";
/* Committee votes stored in localStorage since we don't have a 3rd bin yet */
const COMMITTEE_STORAGE_KEY = "unity_committee_votes";

interface Submission {
  proposedName: string;
  fullName: string;
  department: string;
  rationale: string;
  unification: string;
  realWorldTest: string;
  culturalSignificance: string;
  tagline: string;
  submittedAt: string;
}

interface Vote {
  voterName: string;
  pick1: string;
  pick2: string;
  comment: string;
  votedAt: string;
}

interface IndividualSubmission {
  submitter: string;
  department: string;
  rationale: string;
  unification: string;
  realWorldTest: string;
  culturalSignificance: string;
  tagline: string;
  submittedAt: string;
}

interface RankedName {
  name: string;
  submissions: IndividualSubmission[];
  firstPickVotes: number;
  secondPickVotes: number;
  totalPoints: number;
  voters: { name: string; rank: number; comment: string }[];
}

interface CommitteeVote {
  memberName: string;
  pick1: string;
  pick2: string;
  notes: string;
  votedAt: string;
}

/* ── normalize name for grouping ── */
function normalizeForGrouping(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[''"""\-]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\b(the|team|services?|department|dept|group|unit)\b/g, "")
    .replace(/s\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchBin(binId: string) {
  let res = await fetch(`https://api.jsonbin.io/v3/b/${binId}/latest`);
  if (!res.ok) {
    res = await fetch(`https://api.jsonbin.io/v3/b/${binId}/latest`, {
      headers: { "X-Access-Key": JSONBIN_API_KEY },
    });
  }
  if (!res.ok) throw new Error(`Failed to load: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.record) ? data.record : [];
}

function buildRankings(submissions: Submission[], votes: Vote[]): RankedName[] {
  const nameMap = new Map<string, RankedName>();
  const voteKeyMap = new Map<string, string>();

  for (const s of submissions) {
    if (!s.proposedName || ("_init" in s)) continue;
    const key = normalizeForGrouping(s.proposedName);
    const sub: IndividualSubmission = {
      submitter: s.fullName || "Anonymous",
      department: s.department || "",
      rationale: s.rationale || "",
      unification: s.unification || "",
      realWorldTest: s.realWorldTest || "",
      culturalSignificance: s.culturalSignificance || "",
      tagline: s.tagline || "",
      submittedAt: s.submittedAt || "",
    };
    if (nameMap.has(key)) {
      nameMap.get(key)!.submissions.push(sub);
    } else {
      nameMap.set(key, {
        name: s.proposedName,
        submissions: [sub],
        firstPickVotes: 0,
        secondPickVotes: 0,
        totalPoints: 0,
        voters: [],
      });
      voteKeyMap.set(s.proposedName.trim().toLowerCase(), key);
    }
    voteKeyMap.set(s.proposedName.trim().toLowerCase(), key);
  }

  for (const v of votes) {
    if ("_init" in v) continue;
    const p1raw = v.pick1?.trim().toLowerCase();
    const p2raw = v.pick2?.trim().toLowerCase();
    const p1key = p1raw ? (voteKeyMap.get(p1raw) ?? normalizeForGrouping(v.pick1)) : "";
    const p2key = p2raw ? (voteKeyMap.get(p2raw) ?? normalizeForGrouping(v.pick2)) : "";
    if (p1key && nameMap.has(p1key)) {
      const entry = nameMap.get(p1key)!;
      entry.firstPickVotes++;
      entry.totalPoints += 2;
      entry.voters.push({ name: v.voterName, rank: 1, comment: v.comment || "" });
    }
    if (p2key && nameMap.has(p2key)) {
      const entry = nameMap.get(p2key)!;
      entry.secondPickVotes++;
      entry.totalPoints += 1;
      entry.voters.push({ name: v.voterName, rank: 2, comment: v.comment || "" });
    }
  }

  return Array.from(nameMap.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.firstPickVotes !== a.firstPickVotes) return b.firstPickVotes - a.firstPickVotes;
    return a.name.localeCompare(b.name);
  });
}

/* ── Committee vote tallying ── */
function buildCommitteeResults(votes: CommitteeVote[]) {
  const tally = new Map<string, { first: number; second: number; total: number; voters: { name: string; rank: number; notes: string }[] }>();
  for (const v of votes) {
    if (v.pick1) {
      if (!tally.has(v.pick1)) tally.set(v.pick1, { first: 0, second: 0, total: 0, voters: [] });
      const e = tally.get(v.pick1)!;
      e.first++;
      e.total += 2;
      e.voters.push({ name: v.memberName, rank: 1, notes: v.notes });
    }
    if (v.pick2) {
      if (!tally.has(v.pick2)) tally.set(v.pick2, { first: 0, second: 0, total: 0, voters: [] });
      const e = tally.get(v.pick2)!;
      e.second++;
      e.total += 1;
      e.voters.push({ name: v.memberName, rank: 2, notes: v.notes });
    }
  }
  return Array.from(tally.entries())
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.total - a.total || b.first - a.first);
}

/* ── Local storage helpers for committee votes ── */
function loadCommitteeVotes(): CommitteeVote[] {
  try {
    const raw = localStorage.getItem(COMMITTEE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}
function saveCommitteeVotes(votes: CommitteeVote[]) {
  localStorage.setItem(COMMITTEE_STORAGE_KEY, JSON.stringify(votes));
}

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif';

/* ─── Pastel palette ─── */
const C = {
  bg: "linear-gradient(180deg, #fdf6f0 0%, #fef0e8 20%, #fce8e4 40%, #f3e8f4 60%, #e8f0e8 80%, #fdf6f0 100%)",
  nav: "rgba(255,255,255,0.82)",
  navBorder: "rgba(180,120,100,0.15)",
  card: "rgba(255,255,255,0.7)",
  cardBorder: "rgba(210,160,140,0.2)",
  cardHigh: "rgba(255,255,255,0.85)",
  cardHighBorder: "rgba(210,120,100,0.3)",
  accent: "#8b3a4a",
  accentLight: "#c76a7a",
  accentBg: "rgba(139,58,74,0.08)",
  accentBorder: "rgba(139,58,74,0.2)",
  coral: "#d4726a",
  peach: "#e8976e",
  gold: "#c49a4e",
  mint: "#6ba08a",
  lavender: "#9a7bb5",
  rose: "#c77a8a",
  textPrimary: "#3d2a2a",
  textSecondary: "#6b5050",
  textMuted: "#9a7a7a",
  textLight: "#b89a9a",
  inputBg: "rgba(255,255,255,0.6)",
  inputBorder: "rgba(180,120,100,0.2)",
  inputFocus: "#c76a7a",
  bar1: "linear-gradient(90deg, #d4726a, #e8976e)",
  bar2: "linear-gradient(90deg, #9a7bb5, #c77a8a)",
  barBg: "rgba(180,120,100,0.12)",
  tagBg1: "rgba(212,114,106,0.15)",
  tagColor1: "#b05050",
  tagBg2: "rgba(154,123,181,0.15)",
  tagColor2: "#7a5a9a",
  footerBg: "rgba(255,255,255,0.4)",
  footerBorder: "rgba(180,120,100,0.1)",
  selection: "rgba(200,120,140,0.1)",
  selectionBorder: "rgba(200,120,140,0.35)",
  success: "#4a9a6a",
  successBg: "rgba(74,154,106,0.08)",
  successBorder: "rgba(74,154,106,0.25)",
};

type Tab = "overview" | "details" | "vote" | "results" | "toolkit";

export default function App() {
  const [rankings, setRankings] = useState<RankedName[]>([]);
  const [totalVoters, setTotalVoters] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [committeeNotes, setCommitteeNotes] = useState<Record<string, string>>({});

  /* Committee voting state */
  const [committeeVotes, setCommitteeVotes] = useState<CommitteeVote[]>([]);
  const [memberName, setMemberName] = useState("");
  const [committeePick1, setCommitteePick1] = useState("");
  const [committeePick2, setCommitteePick2] = useState("");
  const [committeeVoteNotes, setCommitteeVoteNotes] = useState("");
  const [voteSubmitted, setVoteSubmitted] = useState(false);
  const [voteError, setVoteError] = useState("");

  useEffect(() => {
    Promise.all([fetchBin(SUBMISSIONS_BIN), fetchBin(VOTES_BIN)])
      .then(([subs, votes]) => {
        const ranked = buildRankings(subs as Submission[], votes as Vote[]);
        setRankings(ranked);
        const uniqueVoters = new Set((votes as Vote[]).filter((v: any) => !("_init" in v)).map((v: Vote) => v.voterName));
        setTotalVoters(uniqueVoters.size);
        setCommitteeVotes(loadCommitteeVotes());
        setLoading(false);
      })
      .catch((err) => { setError(err.message); setLoading(false); });
  }, []);

  const toggleCard = (name: string) => setExpandedCards(prev => ({ ...prev, [name]: !prev[name] }));
  const maxPoints = rankings.length > 0 ? rankings[0].totalPoints : 1;

  const handleCommitteeVote = () => {
    if (!memberName.trim()) { setVoteError("Please enter your name."); return; }
    if (!committeePick1) { setVoteError("Please select your 1st choice."); return; }
    if (!committeePick2) { setVoteError("Please select your 2nd choice."); return; }
    if (committeePick1 === committeePick2) { setVoteError("Your 1st and 2nd choices must be different."); return; }
    /* Check for duplicate voter */
    const existing = committeeVotes.find(v => v.memberName.trim().toLowerCase() === memberName.trim().toLowerCase());
    if (existing) { setVoteError(`${memberName} has already voted. Each committee member may vote once.`); return; }

    setVoteError("");
    const newVote: CommitteeVote = {
      memberName: memberName.trim(),
      pick1: committeePick1,
      pick2: committeePick2,
      notes: committeeVoteNotes.trim(),
      votedAt: new Date().toISOString(),
    };
    const updated = [...committeeVotes, newVote];
    setCommitteeVotes(updated);
    saveCommitteeVotes(updated);
    setVoteSubmitted(true);
  };

  const resetVoteForm = () => {
    setMemberName("");
    setCommitteePick1("");
    setCommitteePick2("");
    setCommitteeVoteNotes("");
    setVoteSubmitted(false);
    setVoteError("");
  };

  const committeeResults = buildCommitteeResults(committeeVotes);
  const maxCommitteePoints = committeeResults.length > 0 ? committeeResults[0].total : 1;

  if (loading) {
    return (
      <div style={{ fontFamily: FONT, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg }}>
        <div style={{ textAlign: "center" }}>
          <svg width="40" height="40" viewBox="0 0 24 24" style={{ animation: "spin 1s linear infinite", marginBottom: 16 }}>
            <circle cx="12" cy="12" r="10" stroke={C.coral} strokeWidth="3" fill="none" strokeDasharray="31.4 31.4" strokeLinecap="round" />
          </svg>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ color: C.accent, fontWeight: 600, fontSize: 16 }}>Loading data…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ fontFamily: FONT, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg, padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 400 }}>
          <p style={{ color: C.coral, fontWeight: 700, fontSize: 18, marginBottom: 8 }}>Error loading data</p>
          <p style={{ color: C.textSecondary, fontSize: 14 }}>{error}</p>
          <button onClick={() => window.location.reload()} style={{ marginTop: 20, padding: "10px 24px", borderRadius: 100, background: C.accent, color: "white", border: "none", fontWeight: 600, cursor: "pointer" }}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ fontFamily: FONT, minHeight: "100vh", background: C.bg, color: C.textPrimary }}>
      {/* nav */}
      <nav style={{ position: "sticky", top: 0, zIndex: 50, background: C.nav, backdropFilter: "blur(24px)", borderBottom: `1px solid ${C.navBorder}` }}>
        <div style={{ maxWidth: 960, margin: "0 auto", padding: "0 24px", height: 52, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.accent, boxShadow: `0 0 8px ${C.accentLight}` }} />
            <span style={{ fontSize: 11, fontWeight: 700, color: C.accent, letterSpacing: 1.5, textTransform: "uppercase" }}>Unity Committee</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {committeeVotes.length > 0 && (
              <span style={{ fontSize: 11, fontWeight: 600, color: C.mint, background: C.successBg, padding: "3px 10px", borderRadius: 100 }}>
                {committeeVotes.length} committee vote{committeeVotes.length !== 1 ? "s" : ""}
              </span>
            )}
            <span style={{ fontSize: 11, color: C.textLight, fontWeight: 500 }}>Confidential</span>
          </div>
        </div>
      </nav>

      {/* hero */}
      <header style={{ paddingTop: 48, paddingBottom: 32, textAlign: "center", padding: "48px 24px 32px" }}>
        <div style={{ display: "inline-block", fontSize: 10, fontWeight: 700, background: C.accentBg, color: C.accent, padding: "5px 14px", borderRadius: 100, marginBottom: 16, letterSpacing: 2, textTransform: "uppercase", border: `1px solid ${C.accentBorder}` }}>
          Decision Portal
        </div>
        <h1 style={{ fontSize: "clamp(28px, 5vw, 42px)", fontWeight: 800, color: C.textPrimary, letterSpacing: -1, marginBottom: 12, lineHeight: 1.1 }}>
          Language Services Naming Decision
        </h1>
        <p style={{ color: C.textSecondary, fontSize: 15, maxWidth: 520, margin: "0 auto", lineHeight: 1.6 }}>
          {rankings.length} name{rankings.length !== 1 ? "s" : ""} submitted · {totalVoters} team member{totalVoters !== 1 ? "s" : ""} voted
        </p>
      </header>

      {/* stats */}
      <div style={{ maxWidth: 960, margin: "0 auto 32px", padding: "0 24px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12 }}>
          {[
            { label: "Names Submitted", value: rankings.length, color: C.coral },
            { label: "Team Voters", value: totalVoters, color: C.lavender },
            { label: "Team Votes", value: rankings.reduce((sum, r) => sum + r.firstPickVotes + r.secondPickVotes, 0), color: C.mint },
            { label: "Committee Votes", value: committeeVotes.length, color: C.accent },
            { label: "Leading Name", value: rankings[0]?.name || "—", color: C.gold, isText: true },
          ].map((stat, i) => (
            <div key={i} style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 16, padding: "14px 16px", textAlign: "center", backdropFilter: "blur(8px)" }}>
              <p style={{ fontSize: 9, color: C.textMuted, textTransform: "uppercase", letterSpacing: 1.5, fontWeight: 700, marginBottom: 4 }}>{stat.label}</p>
              <p style={{ fontSize: (stat as any).isText ? 14 : 26, fontWeight: 800, color: stat.color }}>{stat.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* tabs */}
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "0 24px", marginBottom: 32 }}>
        <div style={{ display: "flex", gap: 3, background: C.card, borderRadius: 14, padding: 4, border: `1px solid ${C.cardBorder}`, overflowX: "auto" }}>
          {([
            { id: "overview" as Tab, label: "Team Rankings" },
            { id: "details" as Tab, label: "Full Proposals" },
            { id: "vote" as Tab, label: "Cast Your Vote" },
            { id: "results" as Tab, label: "Committee Results" },
            { id: "toolkit" as Tab, label: "Toolkit" },
          ]).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: 1, padding: "10px 12px", borderRadius: 10, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap",
                background: tab === t.id ? C.accentBg : "transparent",
                color: tab === t.id ? C.accent : C.textMuted,
                transition: "all 0.2s",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "0 24px", paddingBottom: 80 }}>

        {/* ═══ TAB: TEAM RANKINGS (OVERVIEW) ═══ */}
        {tab === "overview" && (
          <div>
            <p style={{ fontSize: 12, color: C.textMuted, marginBottom: 20, lineHeight: 1.6 }}>
              Team voting results. Scoring: 1st pick = 2 points, 2nd pick = 1 point. Names ranked by total points, then 1st-pick count.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {rankings.map((r, idx) => {
                const isTop = idx < 2;
                return (
                  <div key={r.name} style={{ background: isTop ? C.cardHigh : C.card, border: `1px solid ${isTop ? C.cardHighBorder : C.cardBorder}`, borderRadius: 16, padding: "20px 24px", position: "relative", overflow: "hidden", backdropFilter: "blur(8px)" }}>
                    {isTop && <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: idx === 0 ? C.bar1 : C.bar2 }} />}
                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                      <div style={{ width: 40, height: 40, borderRadius: "50%", background: idx === 0 ? C.bar1 : idx === 1 ? C.bar2 : "rgba(180,160,160,0.3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800, fontSize: 16, flexShrink: 0 }}>
                        {idx + 1}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                          <p style={{ fontSize: 18, fontWeight: 700, color: C.textPrimary }}>{r.name}</p>
                          <p style={{ fontSize: 12, color: C.textMuted }}>by {r.submissions.map(s => s.submitter).join(", ")}{r.submissions.length > 1 ? ` (${r.submissions.length} submissions)` : ""}</p>
                        </div>
                        <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 12 }}>
                          <div style={{ flex: 1, height: 8, background: C.barBg, borderRadius: 100, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${maxPoints > 0 ? (r.totalPoints / maxPoints) * 100 : 0}%`, background: idx === 0 ? C.bar1 : C.bar2, borderRadius: 100, transition: "width 0.5s ease" }} />
                          </div>
                          <span style={{ fontSize: 14, fontWeight: 700, color: C.accent, minWidth: 44, textAlign: "right" }}>{r.totalPoints} pts</span>
                        </div>
                        <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 12, color: C.textSecondary }}>
                          <span>1st picks: <strong style={{ color: C.textPrimary }}>{r.firstPickVotes}</strong></span>
                          <span>2nd picks: <strong style={{ color: C.textPrimary }}>{r.secondPickVotes}</strong></span>
                          <span>Total votes: <strong style={{ color: C.textPrimary }}>{r.firstPickVotes + r.secondPickVotes}</strong></span>
                        </div>
                      </div>
                    </div>
                    {r.voters.length > 0 && (
                      <>
                        <button onClick={() => toggleCard(r.name)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 11, fontWeight: 600, color: C.accentLight, padding: "8px 0 0", display: "flex", alignItems: "center", gap: 4 }}>
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expandedCards[r.name] ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                          {expandedCards[r.name] ? "Hide voters" : `Show ${r.voters.length} voter${r.voters.length > 1 ? "s" : ""}`}
                        </button>
                        {expandedCards[r.name] && (
                          <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.cardBorder}` }}>
                            {r.voters.map((v, vi) => (
                              <div key={vi} style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 4, fontSize: 12 }}>
                                <span style={{ background: v.rank === 1 ? C.tagBg1 : C.tagBg2, color: v.rank === 1 ? C.tagColor1 : C.tagColor2, borderRadius: 4, padding: "1px 6px", fontWeight: 700, fontSize: 10 }}>#{v.rank}</span>
                                <span style={{ color: C.textPrimary, fontWeight: 500 }}>{v.name}</span>
                                {v.comment && <span style={{ color: C.textMuted, fontStyle: "italic" }}>— "{v.comment}"</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ TAB: FULL PROPOSALS ═══ */}
        {tab === "details" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {rankings.map((r, idx) => (
              <div key={r.name} style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 28, position: "relative", backdropFilter: "blur(8px)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                  <div style={{ width: 32, height: 32, borderRadius: "50%", background: idx < 2 ? C.bar2 : "rgba(180,160,160,0.3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800, fontSize: 14 }}>{idx + 1}</div>
                  <div>
                    <h3 style={{ fontSize: 20, fontWeight: 700, color: C.textPrimary, marginBottom: 2 }}>
                      {r.name}
                      {r.submissions.length > 1 && (
                        <span style={{ fontSize: 11, fontWeight: 600, background: C.accentBg, color: C.accent, borderRadius: 100, padding: "2px 8px", marginLeft: 8, verticalAlign: "middle" }}>
                          {r.submissions.length} submissions
                        </span>
                      )}
                    </h3>
                    {r.submissions.find(s => s.tagline)?.tagline && <p style={{ fontSize: 13, color: C.lavender, fontStyle: "italic" }}>"{r.submissions.find(s => s.tagline)!.tagline}"</p>}
                  </div>
                  <div style={{ marginLeft: "auto", textAlign: "right" }}>
                    <p style={{ fontSize: 20, fontWeight: 800, color: C.accent }}>{r.totalPoints}</p>
                    <p style={{ fontSize: 10, color: C.textMuted, textTransform: "uppercase", letterSpacing: 1 }}>points</p>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 16 }}>
                  Submitted by {r.submissions.map((s, si) => (
                    <span key={si}>{si > 0 ? ", " : ""}<span style={{ color: C.textPrimary, fontWeight: 600 }}>{s.submitter}</span>{s.department ? ` (${s.department})` : ""}</span>
                  ))}
                </div>

                {r.submissions.map((sub, si) => (
                  <div key={si} style={{ marginBottom: r.submissions.length > 1 && si < r.submissions.length - 1 ? 20 : 0 }}>
                    {r.submissions.length > 1 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, marginTop: si > 0 ? 12 : 0 }}>
                        <div style={{ width: 20, height: 20, borderRadius: "50%", background: C.accentBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, color: C.accent }}>{si + 1}</div>
                        <span style={{ fontSize: 12, fontWeight: 600, color: C.textPrimary }}>{sub.submitter}'s perspective</span>
                      </div>
                    )}
                    {[
                      { label: "Meaning & Rationale", value: sub.rationale, color: C.coral },
                      { label: "How It Unifies", value: sub.unification, color: C.mint },
                      { label: "Real-World Test", value: sub.realWorldTest, color: C.peach },
                      { label: "Cultural Significance", value: sub.culturalSignificance, color: C.lavender },
                    ].filter(s => s.value).map((section, ssi) => (
                      <div key={ssi} style={{ marginBottom: 14 }}>
                        <p style={{ fontSize: 11, fontWeight: 700, color: section.color, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>{section.label}</p>
                        <p style={{ fontSize: 14, color: C.textSecondary, lineHeight: 1.7, paddingLeft: 12, borderLeft: `2px solid ${section.color}40` }}>{section.value}</p>
                      </div>
                    ))}
                    {r.submissions.length > 1 && si < r.submissions.length - 1 && (
                      <div style={{ borderBottom: `1px dashed ${C.cardBorder}`, marginTop: 8 }} />
                    )}
                  </div>
                ))}

                <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.cardBorder}` }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4, display: "block" }}>Committee Notes</label>
                  <textarea
                    value={committeeNotes[r.name] || ""}
                    onChange={(e) => setCommitteeNotes(prev => ({ ...prev, [r.name]: e.target.value }))}
                    rows={2}
                    placeholder="Add private notes for committee discussion…"
                    style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, color: C.textPrimary, outline: "none", resize: "none" as const, lineHeight: 1.5, boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.inputFocus; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ═══ TAB: CAST YOUR VOTE ═══ */}
        {tab === "vote" && (
          <div>
            {!voteSubmitted ? (
              <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 32, backdropFilter: "blur(8px)", maxWidth: 640, margin: "0 auto" }}>
                <h3 style={{ fontSize: 20, fontWeight: 700, color: C.textPrimary, marginBottom: 4 }}>Committee Vote</h3>
                <p style={{ fontSize: 13, color: C.textSecondary, marginBottom: 24, lineHeight: 1.6 }}>
                  Select your top 2 names from the team's ranked list. 1st choice = 2 points, 2nd choice = 1 point.
                  Review the "Full Proposals" tab for context before voting.
                </p>

                {/* Name */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.textSecondary, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 1 }}>Your Name</label>
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Enter your full name"
                    style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 10, padding: "12px 14px", fontSize: 14, color: C.textPrimary, outline: "none", boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.inputFocus; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                </div>

                {/* 1st Choice */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.coral, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 1 }}>1st Choice (2 points)</label>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {rankings.map((r, idx) => {
                      const isSelected = committeePick1 === r.name;
                      const isDisabled = committeePick2 === r.name;
                      return (
                        <button
                          key={r.name}
                          onClick={() => !isDisabled && setCommitteePick1(r.name)}
                          disabled={isDisabled}
                          style={{
                            display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 12,
                            background: isSelected ? C.selection : isDisabled ? "rgba(180,160,160,0.08)" : "rgba(255,255,255,0.5)",
                            border: `2px solid ${isSelected ? C.accentLight : isDisabled ? "rgba(180,160,160,0.15)" : C.cardBorder}`,
                            cursor: isDisabled ? "not-allowed" : "pointer",
                            opacity: isDisabled ? 0.5 : 1,
                            textAlign: "left" as const,
                            transition: "all 0.15s",
                          }}
                        >
                          <div style={{ width: 28, height: 28, borderRadius: "50%", background: isSelected ? C.bar1 : "rgba(180,160,160,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: isSelected ? "white" : C.textMuted, fontWeight: 800, fontSize: 12, flexShrink: 0 }}>
                            {idx + 1}
                          </div>
                          <div style={{ flex: 1 }}>
                            <p style={{ fontSize: 15, fontWeight: 600, color: isDisabled ? C.textMuted : C.textPrimary }}>{r.name}</p>
                            <p style={{ fontSize: 11, color: C.textMuted }}>{r.totalPoints} pts from team · {r.firstPickVotes + r.secondPickVotes} votes</p>
                          </div>
                          {isSelected && (
                            <div style={{ background: C.accent, color: "white", borderRadius: 100, padding: "2px 10px", fontSize: 10, fontWeight: 700 }}>1ST</div>
                          )}
                          {isDisabled && (
                            <div style={{ background: C.tagBg2, color: C.tagColor2, borderRadius: 100, padding: "2px 10px", fontSize: 10, fontWeight: 700 }}>2ND</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2nd Choice */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.lavender, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 1 }}>2nd Choice (1 point)</label>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {rankings.map((r, idx) => {
                      const isSelected = committeePick2 === r.name;
                      const isDisabled = committeePick1 === r.name;
                      return (
                        <button
                          key={r.name}
                          onClick={() => !isDisabled && setCommitteePick2(r.name)}
                          disabled={isDisabled}
                          style={{
                            display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderRadius: 12,
                            background: isSelected ? C.tagBg2 : isDisabled ? "rgba(180,160,160,0.08)" : "rgba(255,255,255,0.5)",
                            border: `2px solid ${isSelected ? C.lavender : isDisabled ? "rgba(180,160,160,0.15)" : C.cardBorder}`,
                            cursor: isDisabled ? "not-allowed" : "pointer",
                            opacity: isDisabled ? 0.5 : 1,
                            textAlign: "left" as const,
                            transition: "all 0.15s",
                          }}
                        >
                          <div style={{ width: 28, height: 28, borderRadius: "50%", background: isSelected ? C.bar2 : "rgba(180,160,160,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: isSelected ? "white" : C.textMuted, fontWeight: 800, fontSize: 12, flexShrink: 0 }}>
                            {idx + 1}
                          </div>
                          <div style={{ flex: 1 }}>
                            <p style={{ fontSize: 15, fontWeight: 600, color: isDisabled ? C.textMuted : C.textPrimary }}>{r.name}</p>
                            <p style={{ fontSize: 11, color: C.textMuted }}>{r.totalPoints} pts from team · {r.firstPickVotes + r.secondPickVotes} votes</p>
                          </div>
                          {isSelected && (
                            <div style={{ background: C.lavender, color: "white", borderRadius: 100, padding: "2px 10px", fontSize: 10, fontWeight: 700 }}>2ND</div>
                          )}
                          {isDisabled && (
                            <div style={{ background: C.tagBg1, color: C.tagColor1, borderRadius: 100, padding: "2px 10px", fontSize: 10, fontWeight: 700 }}>1ST</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notes */}
                <div style={{ marginBottom: 24 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.textSecondary, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 1 }}>Your Notes (optional)</label>
                  <textarea
                    value={committeeVoteNotes}
                    onChange={(e) => setCommitteeVoteNotes(e.target.value)}
                    rows={3}
                    placeholder="Share your reasoning, concerns, or enthusiasm about your choices…"
                    style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 10, padding: "10px 14px", fontSize: 13, color: C.textPrimary, outline: "none", resize: "none" as const, lineHeight: 1.6, boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.inputFocus; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                </div>

                {voteError && (
                  <div style={{ background: "rgba(212,114,106,0.1)", border: "1px solid rgba(212,114,106,0.3)", borderRadius: 10, padding: "10px 14px", marginBottom: 16 }}>
                    <p style={{ fontSize: 13, color: C.coral, fontWeight: 500 }}>{voteError}</p>
                  </div>
                )}

                {/* Summary + Submit */}
                {committeePick1 && committeePick2 && memberName.trim() && (
                  <div style={{ background: C.accentBg, border: `1px solid ${C.accentBorder}`, borderRadius: 14, padding: 16, marginBottom: 20 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: C.accent, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 8 }}>Your Vote Summary</p>
                    <p style={{ fontSize: 14, color: C.textPrimary, marginBottom: 4 }}><strong>{memberName.trim()}</strong></p>
                    <p style={{ fontSize: 13, color: C.textSecondary }}>1st: <strong style={{ color: C.coral }}>{committeePick1}</strong> · 2nd: <strong style={{ color: C.lavender }}>{committeePick2}</strong></p>
                  </div>
                )}

                <button
                  onClick={handleCommitteeVote}
                  style={{
                    width: "100%", padding: "14px 24px", borderRadius: 12, border: "none", cursor: "pointer",
                    background: C.accent, color: "white", fontSize: 15, fontWeight: 700, letterSpacing: 0.5,
                    transition: "all 0.2s",
                  }}
                  onMouseOver={(e) => { (e.target as HTMLElement).style.background = "#6b2a3a"; }}
                  onMouseOut={(e) => { (e.target as HTMLElement).style.background = C.accent; }}
                >
                  Submit My Vote
                </button>
              </div>
            ) : (
              /* Success state */
              <div style={{ background: C.successBg, border: `1px solid ${C.successBorder}`, borderRadius: 20, padding: 40, textAlign: "center", maxWidth: 500, margin: "0 auto" }}>
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: C.success, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 700, color: C.textPrimary, marginBottom: 8 }}>Vote Recorded!</h3>
                <p style={{ fontSize: 14, color: C.textSecondary, lineHeight: 1.6, marginBottom: 20 }}>
                  Thank you, <strong>{memberName}</strong>. Your selections have been recorded.<br />
                  1st: <strong style={{ color: C.coral }}>{committeePick1}</strong> · 2nd: <strong style={{ color: C.lavender }}>{committeePick2}</strong>
                </p>
                <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
                  <button onClick={() => setTab("results")} style={{ padding: "10px 20px", borderRadius: 10, border: `1px solid ${C.accentBorder}`, background: C.accent, color: "white", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    View Results
                  </button>
                  <button onClick={resetVoteForm} style={{ padding: "10px 20px", borderRadius: 10, border: `1px solid ${C.cardBorder}`, background: "white", color: C.textSecondary, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    Next Committee Member
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ TAB: COMMITTEE RESULTS ═══ */}
        {tab === "results" && (
          <div>
            {committeeVotes.length === 0 ? (
              <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 40, textAlign: "center" }}>
                <p style={{ fontSize: 16, fontWeight: 600, color: C.textSecondary, marginBottom: 8 }}>No committee votes yet</p>
                <p style={{ fontSize: 13, color: C.textMuted, marginBottom: 20 }}>Committee members can cast their votes in the "Cast Your Vote" tab.</p>
                <button onClick={() => setTab("vote")} style={{ padding: "10px 20px", borderRadius: 10, background: C.accent, color: "white", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Go to Voting</button>
              </div>
            ) : (
              <>
                <p style={{ fontSize: 12, color: C.textMuted, marginBottom: 20, lineHeight: 1.6 }}>
                  Committee voting: {committeeVotes.length} of 10–15 members voted. 1st choice = 2 points, 2nd choice = 1 point.
                </p>

                {/* Committee Rankings */}
                <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 28 }}>
                  {committeeResults.map((cr, idx) => (
                    <div key={cr.name} style={{ background: idx === 0 ? C.cardHigh : C.card, border: `1px solid ${idx === 0 ? C.cardHighBorder : C.cardBorder}`, borderRadius: 16, padding: "18px 22px", position: "relative", overflow: "hidden", backdropFilter: "blur(8px)" }}>
                      {idx === 0 && <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: C.bar1 }} />}
                      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <div style={{ width: 36, height: 36, borderRadius: "50%", background: idx === 0 ? C.bar1 : idx === 1 ? C.bar2 : "rgba(180,160,160,0.3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800, fontSize: 15, flexShrink: 0 }}>
                          {idx + 1}
                        </div>
                        <div style={{ flex: 1 }}>
                          <p style={{ fontSize: 18, fontWeight: 700, color: C.textPrimary }}>{cr.name}</p>
                          <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 12 }}>
                            <div style={{ flex: 1, height: 7, background: C.barBg, borderRadius: 100, overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${maxCommitteePoints > 0 ? (cr.total / maxCommitteePoints) * 100 : 0}%`, background: idx === 0 ? C.bar1 : C.bar2, borderRadius: 100, transition: "width 0.5s" }} />
                            </div>
                            <span style={{ fontSize: 14, fontWeight: 700, color: C.accent, minWidth: 44, textAlign: "right" }}>{cr.total} pts</span>
                          </div>
                          <div style={{ display: "flex", gap: 16, marginTop: 6, fontSize: 12, color: C.textSecondary }}>
                            <span>1st picks: <strong style={{ color: C.textPrimary }}>{cr.first}</strong></span>
                            <span>2nd picks: <strong style={{ color: C.textPrimary }}>{cr.second}</strong></span>
                          </div>
                        </div>
                      </div>
                      {/* Show individual committee voters */}
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.cardBorder}` }}>
                        {cr.voters.map((v, vi) => (
                          <div key={vi} style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 4, fontSize: 12 }}>
                            <span style={{ background: v.rank === 1 ? C.tagBg1 : C.tagBg2, color: v.rank === 1 ? C.tagColor1 : C.tagColor2, borderRadius: 4, padding: "1px 6px", fontWeight: 700, fontSize: 10 }}>#{v.rank}</span>
                            <span style={{ color: C.textPrimary, fontWeight: 500 }}>{v.name}</span>
                            {v.notes && <span style={{ color: C.textMuted, fontStyle: "italic" }}>— "{v.notes}"</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Individual vote log */}
                <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 24, backdropFilter: "blur(8px)" }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: C.textPrimary, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.mint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
                    All Committee Votes ({committeeVotes.length})
                  </h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
                    {committeeVotes.map((cv, i) => (
                      <div key={i} style={{ background: "rgba(255,255,255,0.5)", border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: "12px 14px" }}>
                        <p style={{ fontSize: 14, fontWeight: 600, color: C.textPrimary, marginBottom: 6 }}>{cv.memberName}</p>
                        <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: cv.notes ? 6 : 0 }}>
                          <span>1st: <strong style={{ color: C.coral }}>{cv.pick1}</strong></span>
                          <span style={{ margin: "0 8px", color: C.textLight }}>·</span>
                          <span>2nd: <strong style={{ color: C.lavender }}>{cv.pick2}</strong></span>
                        </div>
                        {cv.notes && <p style={{ fontSize: 12, color: C.textMuted, fontStyle: "italic", lineHeight: 1.5 }}>"{cv.notes}"</p>}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ═══ TAB: DECISION TOOLKIT ═══ */}
        {tab === "toolkit" && (
          <div>
            {/* Evaluation Criteria */}
            <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 28, marginBottom: 20, backdropFilter: "blur(8px)" }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: C.textPrimary, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.coral} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" /><path d="m9 12 2 2 4-4" /></svg>
                Evaluation Criteria
              </h3>
              <p style={{ fontSize: 13, color: C.textSecondary, marginBottom: 16, lineHeight: 1.6 }}>
                Score each finalist on these criteria to ensure an objective, transparent decision.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12 }}>
                {[
                  { title: "Mission Alignment", desc: "Does it reflect bridging languages & cultures for LEP, Deaf, HoH, literacy-challenged, and sensory-impaired patients?", color: C.coral },
                  { title: "Unification Power", desc: "Does it create shared ownership without favoring any legacy team or group?", color: C.peach },
                  { title: "Real-World Usability", desc: "Is it easy to say, remember, and use in everyday healthcare contexts?", color: C.gold },
                  { title: "Cultural Resonance", desc: "Does it resonate across the diverse languages and cultures the team serves?", color: C.mint },
                  { title: "Team Enthusiasm", desc: "Does the voting data show genuine excitement from the team?", color: C.lavender },
                  { title: "External Perception", desc: "How will patients, families, and hospital leadership perceive this name?", color: C.rose },
                ].map((c, i) => (
                  <div key={i} style={{ background: "rgba(255,255,255,0.5)", border: `1px solid ${C.cardBorder}`, borderRadius: 14, padding: "16px 18px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: c.color }} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: C.textPrimary }}>{c.title}</span>
                    </div>
                    <p style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.5 }}>{c.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Head-to-Head */}
            {committeeResults.length >= 2 ? (
              <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 28, marginBottom: 20, backdropFilter: "blur(8px)" }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: C.textPrimary, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.lavender} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                  Head-to-Head: Committee Top 2
                </h3>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  {committeeResults.slice(0, 2).map((cr, idx) => (
                    <div key={cr.name} style={{ background: "rgba(255,255,255,0.5)", border: `1px solid ${idx === 0 ? C.cardHighBorder : "rgba(154,123,181,0.3)"}`, borderRadius: 16, padding: 20 }}>
                      <div style={{ textAlign: "center", marginBottom: 12 }}>
                        <p style={{ fontSize: 10, fontWeight: 700, color: idx === 0 ? C.coral : C.lavender, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 4 }}>{idx === 0 ? "1st Place" : "2nd Place"}</p>
                        <p style={{ fontSize: 22, fontWeight: 800, color: C.textPrimary }}>{cr.name}</p>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textSecondary }}>Committee Points</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{cr.total}</span></div>
                        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textSecondary }}>1st Picks</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{cr.first}</span></div>
                        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textSecondary }}>2nd Picks</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{cr.second}</span></div>
                        {/* Also show team ranking */}
                        {(() => {
                          const teamRank = rankings.findIndex(r => r.name === cr.name);
                          const teamEntry = rankings[teamRank];
                          return teamEntry ? (
                            <div style={{ borderTop: `1px solid ${C.cardBorder}`, paddingTop: 8, marginTop: 4 }}>
                              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textMuted, fontSize: 12 }}>Team Rank</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>#{teamRank + 1}</span></div>
                              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textMuted, fontSize: 12 }}>Team Points</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{teamEntry.totalPoints}</span></div>
                            </div>
                          ) : null;
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : rankings.length >= 2 && (
              <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 28, marginBottom: 20, backdropFilter: "blur(8px)" }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: C.textPrimary, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.lavender} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                  Head-to-Head: Team Top 2
                </h3>
                <p style={{ fontSize: 13, color: C.textMuted, marginBottom: 16 }}>Committee votes not yet cast. Showing team voting results.</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  {rankings.slice(0, 2).map((r, idx) => (
                    <div key={r.name} style={{ background: "rgba(255,255,255,0.5)", border: `1px solid ${idx === 0 ? C.cardHighBorder : "rgba(154,123,181,0.3)"}`, borderRadius: 16, padding: 20 }}>
                      <div style={{ textAlign: "center", marginBottom: 12 }}>
                        <p style={{ fontSize: 10, fontWeight: 700, color: idx === 0 ? C.coral : C.lavender, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 4 }}>{idx === 0 ? "1st Place" : "2nd Place"}</p>
                        <p style={{ fontSize: 22, fontWeight: 800, color: C.textPrimary }}>{r.name}</p>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textSecondary }}>Total Points</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{r.totalPoints}</span></div>
                        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textSecondary }}>1st Pick Votes</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{r.firstPickVotes}</span></div>
                        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.textSecondary }}>2nd Pick Votes</span><span style={{ color: C.textPrimary, fontWeight: 700 }}>{r.secondPickVotes}</span></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Discussion Guide */}
            <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 28, backdropFilter: "blur(8px)" }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: C.textPrimary, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.peach} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                Discussion Guide
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {[
                  "Review the team vote rankings — does the team's preference align with mission values?",
                  "For each top name, read the full proposal including rationale and how it unifies.",
                  "Apply the evaluation criteria — score each finalist on all six dimensions.",
                  "Each committee member casts their vote in the \"Cast Your Vote\" tab.",
                  "Review the committee results — where does alignment exist?",
                  "Discuss: Does the leading name work for patients, families, signage, and speech?",
                  "Document the decision rationale for transparent communication to the full team.",
                ].map((step, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                    <div style={{ width: 24, height: 24, borderRadius: "50%", background: C.accentBg, display: "flex", alignItems: "center", justifyContent: "center", color: C.accent, fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{i + 1}</div>
                    <p style={{ fontSize: 13, color: C.textSecondary, lineHeight: 1.6 }}>{step}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <footer style={{ borderTop: `1px solid ${C.footerBorder}`, padding: "32px 24px", background: C.footerBg }}>
        <div style={{ maxWidth: 960, margin: "0 auto", textAlign: "center" }}>
          <p style={{ color: C.textMuted, fontSize: 12, lineHeight: 1.6, marginBottom: 4, fontStyle: "italic" }}>
            At the desired time. In the optimal place. Through appropriate modalities. At no cost.
          </p>
          <p style={{ color: C.textLight, fontSize: 11 }}>
            Advocate Health · Unity Committee · Confidential
          </p>
        </div>
      </footer>
    </div>
  );
}
