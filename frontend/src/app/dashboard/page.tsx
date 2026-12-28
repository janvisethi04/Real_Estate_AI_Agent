"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  Lock,
  LogOut,
  MessageSquare,
  PauseCircle,
  PhoneCall,
  PlayCircle,
  Plus,
  Search,
  Send,
  UserCheck,
  XCircle,
  Zap,
} from "lucide-react";
import VoiceAgentWidget from "@/components/VoiceAgentWidget";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

export default function BrokerDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [username, setUsername] = useState("broker");
  const [password, setPassword] = useState("converse2026");
  const [loginErr, setLoginErr] = useState("");

  const [tab, setTab] = useState<"inbox" | "automations" | "visits" | "inventory">("inbox");
  const [automations, setAutomations] = useState<Record<string, boolean>>({});
  const [aiActions, setAiActions] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [leadSearch, setLeadSearch] = useState("");
  const [scoreFilter, setScoreFilter] = useState("All");
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [chatInput, setChatInput] = useState("");
  const [toast, setToast] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [inventory, setInventory] = useState<{ projects: any[]; units: any[] }>({
    projects: [],
    units: [],
  });
  const [newProjName, setNewProjName] = useState("");
  const [newProjLoc, setNewProjLoc] = useState("");
  const [newProjMin, setNewProjMin] = useState("75");
  const [newProjMax, setNewProjMax] = useState("120");

  const [unitProjectId, setUnitProjectId] = useState("");
  const [unitTitle, setUnitTitle] = useState("");
  const [unitType, setUnitType] = useState("Apartment");
  const [unitBhk, setUnitBhk] = useState("3");
  const [unitArea, setUnitArea] = useState("1450");
  const [unitPrice, setUnitPrice] = useState("85");
  const [unitFacing, setUnitFacing] = useState("Park Facing");

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("converse_broker_jwt") : "";
    if (saved) setToken(saved);
  }, []);

  function authHeaders(): HeadersInit {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr("");
    const res = await fetch(`${API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const d = await res.json();
    if (!res.ok) {
      setLoginErr(d.detail || "Login failed");
      return;
    }
    localStorage.setItem("converse_broker_jwt", d.access_token);
    setToken(d.access_token);
  }

  function logout() {
    localStorage.removeItem("converse_broker_jwt");
    setToken("");
  }

  async function refresh() {
    if (!token) return;
    const [ovRes, lsRes, invRes, autoRes] = await Promise.all([
      fetch(`${API_URL}/api/dashboard/overview`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/leads`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/projects`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/automations`, { headers: authHeaders() }),
    ]);
    if (ovRes.status === 401) {
      logout();
      return;
    }
    const [ov, ls, inv, auto] = await Promise.all([
      ovRes.json(),
      lsRes.json(),
      invRes.json(),
      autoRes.json(),
    ]);
    setOverview(ov);
    setLeads(ls.leads || []);
    setInventory(inv);
    setAutomations(auto.automations || {});
    setAiActions(auto.actions || []);
    if (!unitProjectId && inv.projects?.length) {
      setUnitProjectId(inv.projects[0].id);
    }
    if (!selectedId && ls.leads?.length) {
      setSelectedId(ls.leads[0].id);
    }
  }

  async function loadDetail(id: string) {
    if (!id || !token) return;
    const res = await fetch(`${API_URL}/api/dashboard/leads/${id}`, { headers: authHeaders() });
    if (res.ok) {
      setDetail(await res.json());
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  useEffect(() => {
    if (!token) return;
    refresh();
    const es = new EventSource(`${API_URL}/api/dashboard/events`);
    es.onmessage = () => {
      refresh();
      if (selectedId) loadDetail(selectedId);
    };
    return () => es.close();
  }, [token, selectedId]);

  useEffect(() => {
    if (selectedId && token) loadDetail(selectedId);
  }, [selectedId, token]);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (scoreFilter !== "All" && l.score_label !== scoreFilter) return false;
      if (leadSearch) {
        const q = leadSearch.toLowerCase();
        return (l.name || "").toLowerCase().includes(q) || (l.phone || "").includes(q);
      }
      return true;
    });
  }, [leads, scoreFilter, leadSearch]);

  async function toggleAi(pause: boolean) {
    if (!selectedId) return;
    await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/${pause ? "takeover" : "resume"}`, {
      method: "POST",
      headers: authHeaders(),
    });
    showToast(pause ? "Broker Takeover active (AI paused)" : "AI Automation resumed");
    loadDetail(selectedId);
    refresh();
  }

  async function triggerVoiceCall() {
    if (!selectedId) return;
    const res = await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/call`, {
      method: "POST",
      headers: authHeaders(),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.detail || "Could not place AI call");
      return;
    }
    showToast(`Outbound Gemini S2S Call initiated (${d.call_sid})`);
    loadDetail(selectedId);
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !selectedId) return;
    const text = chatInput;
    setChatInput("");
    // Optimistic append
    setDetail((prev: any) =>
      prev
        ? {
            ...prev,
            messages: [
              ...(prev.messages || []),
              {
                id: `opt-${Date.now()}`,
                direction: "outbound",
                sender: "broker",
                body: text,
              },
            ],
          }
        : prev
    );
    await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/chat`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ body: text }),
    });
    loadDetail(selectedId);
    refresh();
  }

  async function updateVisitStatus(visitId: string, status: "completed" | "no_show") {
    await fetch(`${API_URL}/api/dashboard/visits/${visitId}/status`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    showToast(`Visit marked as ${status.replace("_", " ")}`);
    refresh();
  }

  async function toggleAutomation(key: string) {
    const next = !automations[key];
    setAutomations((prev) => ({ ...prev, [key]: next }));
    await fetch(`${API_URL}/api/dashboard/automations`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ [key]: next }),
    });
    showToast(`${key.replaceAll("_", " ")} ${next ? "enabled" : "paused"}`);
  }

  async function runAutomationsNow() {
    await fetch(`${API_URL}/api/dashboard/automations/run-now`, {
      method: "POST",
      headers: authHeaders(),
    });
    showToast("Automation sweep executed!");
    refresh();
  }

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjName || !newProjLoc) return;
    await fetch(`${API_URL}/api/dashboard/projects`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        name: newProjName,
        locality: newProjLoc,
        min_price_lakhs: Number(newProjMin),
        max_price_lakhs: Number(newProjMax),
      }),
    });
    setNewProjName("");
    setNewProjLoc("");
    showToast("Project added to inventory");
    refresh();
  }

  async function createUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!unitProjectId || !unitTitle) return;
    await fetch(`${API_URL}/api/dashboard/units`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        project_id: unitProjectId,
        title: unitTitle,
        property_type: unitType,
        bhk: Number(unitBhk),
        carpet_area_sqft: Number(unitArea),
        price_lakhs: Number(unitPrice),
        facing: unitFacing,
      }),
    });
    setUnitTitle("");
    showToast("Unit added to inventory");
    refresh();
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-2xl"
        >
          <div className="flex items-center gap-2.5 text-indigo-600">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Broker Dashboard</h1>
              <p className="text-xs text-slate-500">Converse AI Real Estate</p>
            </div>
          </div>
          <div className="mt-5 space-y-3.5">
            <div>
              <label className="text-xs font-semibold text-slate-600">Username</label>
              <input
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Password</label>
              <input
                type="password"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {loginErr && <p className="text-xs font-medium text-rose-600">{loginErr}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Sign In to Dashboard
            </button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Dark Sidebar */}
      <aside className="hidden w-64 flex-col justify-between bg-slate-950 p-5 text-white lg:flex">
        <div>
          <div className="flex items-center gap-2.5 px-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
              <Building2 className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight">Converse AI</span>
          </div>

          <nav className="mt-8 space-y-1.5 text-sm">
            {[
              { id: "inbox", label: "Live Inbox & Funnel", icon: MessageSquare },
              { id: "automations", label: "AI Brain & Automations", icon: Zap },
              { id: "visits", label: "Visits & Callbacks", icon: CalendarCheck },
              { id: "inventory", label: "Inventory (Projects)", icon: Building2 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as any)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 font-medium transition ${
                    tab === item.id
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 px-2 text-xs text-emerald-400">
            <Activity className="h-3.5 w-3.5" /> Live SSE Connected
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Mobile Nav */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <span className="font-bold text-slate-900">Converse AI</span>
          <div className="flex gap-1.5">
            {(["inbox", "automations", "visits", "inventory"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                  tab === t ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <main className="mx-auto max-w-6xl space-y-6 p-6">
          {/* KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-semibold text-slate-500">Lead Intent Breakdown</div>
              <div className="mt-2 flex gap-3 text-sm font-bold">
                <span className="rounded-md bg-rose-50 px-2 py-0.5 text-rose-700">
                  Hot: {overview?.scores?.Hot || 0}
                </span>
                <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-700">
                  Warm: {overview?.scores?.Warm || 0}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
                  Cold: {overview?.scores?.Cold || 0}
                </span>
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-semibold text-slate-500">Upcoming Visits</div>
              <div className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-indigo-700">
                <CalendarCheck className="h-5 w-5" />
                {overview?.upcoming_visits?.length || 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-semibold text-slate-500">Pending Callbacks</div>
              <div className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-amber-700">
                <UserCheck className="h-5 w-5" />
                {overview?.pending_callbacks?.length || 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-semibold text-slate-500">Drop-Off Stages</div>
              <div className="mt-1 text-xs font-medium text-slate-700">
                {overview?.drop_offs && Object.keys(overview.drop_offs).length > 0
                  ? Object.entries(overview.drop_offs).map(([k, v]) => `${k}: ${v}`).join(" • ")
                  : "All leads active"}
              </div>
            </div>
          </div>

          {tab === "inbox" && (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Leads List */}
              <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-4">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                    placeholder="Search name or phone..."
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                  />
                </div>
                <div className="mt-2.5 flex gap-1.5">
                  {["All", "Hot", "Warm", "Cold"].map((s) => (
                    <button
                      key={s}
                      onClick={() => setScoreFilter(s)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        scoreFilter === s
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                <div className="mt-3 max-h-[500px] space-y-2 overflow-y-auto pr-1">
                  {filteredLeads.map((l) => (
                    <div
                      key={l.id}
                      onClick={() => setSelectedId(l.id)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        selectedId === l.id
                          ? "border-indigo-600 bg-indigo-50/70"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">{l.name || l.phone}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            l.score_label === "Hot"
                              ? "bg-rose-100 text-rose-700"
                              : l.score_label === "Warm"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {l.score_label} ({l.score_points})
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {l.phone} • <span className="font-medium text-slate-700">{l.stage}</span>
                      </div>
                      {l.ai_paused && (
                        <span className="mt-1.5 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Broker Takeover Active
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Chat Panel */}
              <div className="flex flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:col-span-8">
                {detail?.lead ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-slate-900">
                            {detail.lead.name || detail.lead.phone}
                          </span>
                          <a
                            href={`/p/${detail.lead.buyer_token}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                          >
                            Buyer Page <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {detail.lead.phone} • Stage: {detail.lead.stage} • Budget:{" "}
                          {detail.lead.budget_lakhs ? `₹${detail.lead.budget_lakhs}L` : "N/A"} • Clicks:{" "}
                          {detail.events?.length || 0}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <VoiceAgentWidget
                          leadId={detail.lead.id}
                          compact
                          onQualified={() => {
                            showToast("Voice AI saved qualification!");
                            loadDetail(detail.lead.id);
                            refresh();
                          }}
                        />
                        <button
                          onClick={triggerVoiceCall}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                        >
                          <PhoneCall className="h-3.5 w-3.5" /> Twilio Call
                        </button>
                        {detail.lead.ai_paused ? (
                          <button
                            onClick={() => toggleAi(false)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                          >
                            <PlayCircle className="h-3.5 w-3.5" /> Resume AI
                          </button>
                        ) : (
                          <button
                            onClick={() => toggleAi(true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-700"
                          >
                            <PauseCircle className="h-3.5 w-3.5" /> Take Over Chat
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="my-4 h-[390px] space-y-3 overflow-y-auto rounded-2xl bg-slate-50 p-4">
                      {detail.messages?.length === 0 && (
                        <div className="flex h-full items-center justify-center text-sm text-slate-400">
                          No messages yet. Send a WhatsApp message below!
                        </div>
                      )}
                      {detail.messages?.map((m: any) => (
                        <div
                          key={m.id}
                          className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                              m.sender === "broker"
                                ? "bg-indigo-600 text-white"
                                : m.sender === "ai"
                                ? "bg-emerald-600 text-white"
                                : "bg-white text-slate-900 ring-1 ring-slate-200"
                            }`}
                          >
                            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold opacity-80">
                              {m.sender === "ai" && <Bot className="h-3 w-3" />}
                              {m.sender.toUpperCase()}
                            </div>
                            <div className="whitespace-pre-wrap">{m.body}</div>
                          </div>
                        </div>
                      ))}
                      <div ref={chatEndRef} />
                    </div>

                    <form onSubmit={sendChat} className="flex gap-2">
                      <input
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm transition focus:border-indigo-500 focus:bg-white focus:outline-none"
                        placeholder="Type a WhatsApp message as Broker (auto-pauses AI)..."
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                      >
                        <Send className="h-4 w-4" /> Send
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="p-12 text-center text-slate-400">Select a lead to view timeline &amp; chat</div>
                )}
              </div>
            </div>
          )}

          {tab === "automations" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-bold text-slate-900">
                    <Zap className="h-4 w-4 text-indigo-600" /> Autonomous Skills
                  </h2>
                  <button
                    onClick={runAutomationsNow}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Run Sweep Now
                  </button>
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    { key: "auto_call_new_leads", label: "Auto Voice Call on New Instagram Leads" },
                    { key: "auto_qualify_whatsapp", label: "Autonomous WhatsApp Qualification (Gemini)" },
                    { key: "auto_send_buyer_page", label: "Auto-Send Personalized Buyer Page Link" },
                    { key: "visit_reminders_24h_2h", label: "24h & 2h Site Visit WhatsApp Reminders" },
                    { key: "voice_fallback_on_no_reply", label: "AI Voice Fallback Call on No-Reply" },
                    { key: "no_show_recovery", label: "1-Hour Post-Visit No-Show Recovery" },
                    { key: "soft_nurture_drip", label: "Soft Nurture Drip (Not Ready Now)" },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3"
                    >
                      <span className="text-xs font-semibold text-slate-800">{item.label}</span>
                      <button
                        onClick={() => toggleAutomation(item.key)}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                          automations[item.key]
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {automations[item.key] ? "ACTIVE" : "PAUSED"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-950 p-6 text-white shadow-sm lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-bold">
                    <Bot className="h-4 w-4 text-emerald-400" /> AI Agent Live Brain Stream
                  </h2>
                  <span className="text-xs text-slate-400">Last {aiActions.length} autonomous actions</span>
                </div>
                <div className="mt-4 max-h-[420px] space-y-2.5 overflow-y-auto pr-1 font-mono text-xs">
                  {aiActions.length === 0 && (
                    <div className="rounded-xl bg-white/5 p-4 text-slate-400">
                      No autonomous actions logged yet. Click &quot;Run Sweep Now&quot; or talk to Voice AI!
                    </div>
                  )}
                  {aiActions.map((a, idx) => (
                    <div key={idx} className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
                      <div className="flex items-center justify-between text-[11px] text-indigo-300">
                        <span className="font-bold">{a.action}</span>
                        <span className="text-slate-400">{new Date(a.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <div className="mt-1 text-slate-200">{a.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "visits" && (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <h2 className="font-bold text-slate-900">Upcoming Site Visits &amp; Google Meets</h2>
                <div className="mt-4 space-y-3">
                  {overview?.upcoming_visits?.length === 0 && (
                    <p className="text-sm text-slate-400">No upcoming visits scheduled.</p>
                  )}
                  {overview?.upcoming_visits?.map((v: any) => (
                    <div key={v.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{v.lead_name || v.lead_phone}</span>
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {v.visit_type === "google_meet" ? "Google Meet" : "In-Person"}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {new Date(v.slot_start).toLocaleString()} • {v.lead_phone}
                      </div>
                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => updateVisitStatus(v.id, "completed")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Completed
                        </button>
                        <button
                          onClick={() => updateVisitStatus(v.id, "no_show")}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <XCircle className="h-3.5 w-3.5" /> No-Show
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <h2 className="font-bold text-slate-900">Pending Broker Callbacks</h2>
                <div className="mt-4 space-y-3">
                  {overview?.pending_callbacks?.length === 0 && (
                    <p className="text-sm text-slate-400">No pending callbacks.</p>
                  )}
                  {overview?.pending_callbacks?.map((c: any) => (
                    <div key={c.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                      <div className="font-bold text-slate-900">{c.lead_name || c.lead_phone}</div>
                      <div className="mt-1 text-xs text-slate-600">
                        Reason: {c.reason} • Scheduled: {new Date(c.scheduled_for).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "inventory" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-4">
                <form onSubmit={createProject} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                  <h2 className="flex items-center gap-2 font-bold text-slate-900">
                    <Plus className="h-4 w-4 text-indigo-600" /> Add Project
                  </h2>
                  <div className="mt-3 space-y-2.5 text-sm">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                      placeholder="Project Name"
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                    />
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                      placeholder="Locality"
                      value={newProjLoc}
                      onChange={(e) => setNewProjLoc(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        className="rounded-xl border border-slate-200 px-3 py-2"
                        placeholder="Min (L)"
                        value={newProjMin}
                        onChange={(e) => setNewProjMin(e.target.value)}
                      />
                      <input
                        className="rounded-xl border border-slate-200 px-3 py-2"
                        placeholder="Max (L)"
                        value={newProjMax}
                        onChange={(e) => setNewProjMax(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-indigo-600 py-2.5 font-semibold text-white hover:bg-indigo-700"
                    >
                      Save Project
                    </button>
                  </div>
                </form>

                <form onSubmit={createUnit} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                  <h2 className="flex items-center gap-2 font-bold text-slate-900">
                    <Plus className="h-4 w-4 text-emerald-600" /> Add Unit / Floor Plan
                  </h2>
                  <div className="mt-3 space-y-2.5 text-sm">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                      value={unitProjectId}
                      onChange={(e) => setUnitProjectId(e.target.value)}
                    >
                      {inventory.projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                      placeholder="Unit Title (e.g. 3 BHK Luxury)"
                      value={unitTitle}
                      onChange={(e) => setUnitTitle(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        className="rounded-xl border border-slate-200 px-3 py-2"
                        value={unitType}
                        onChange={(e) => setUnitType(e.target.value)}
                      >
                        <option>Apartment</option>
                        <option>Villa</option>
                        <option>Penthouse</option>
                        <option>Commercial</option>
                      </select>
                      <input
                        className="rounded-xl border border-slate-200 px-3 py-2"
                        placeholder="BHK"
                        value={unitBhk}
                        onChange={(e) => setUnitBhk(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        className="rounded-xl border border-slate-200 px-3 py-2"
                        placeholder="Sq.ft"
                        value={unitArea}
                        onChange={(e) => setUnitArea(e.target.value)}
                      />
                      <input
                        className="rounded-xl border border-slate-200 px-3 py-2"
                        placeholder="Price (L)"
                        value={unitPrice}
                        onChange={(e) => setUnitPrice(e.target.value)}
                      />
                    </div>
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                      placeholder="Facing (e.g. East Corner)"
                      value={unitFacing}
                      onChange={(e) => setUnitFacing(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      Add Unit
                    </button>
                  </div>
                </form>
              </div>

              <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:col-span-8">
                <h2 className="font-bold text-slate-900">
                  Projects ({inventory.projects.length}) &amp; Units ({inventory.units.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {inventory.units.map((u) => (
                    <div key={u.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="text-xs font-semibold text-indigo-600">
                        {u.property_type} • {u.bhk} BHK • {u.facing}
                      </div>
                      <div className="mt-0.5 font-bold text-slate-900">{u.title}</div>
                      <div className="mt-1 text-sm font-bold text-emerald-700">
                        ₹{u.price_lakhs} Lakhs • {u.carpet_area_sqft} sq.ft
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
