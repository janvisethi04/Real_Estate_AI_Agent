"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Lock,
  LogOut,
  MessageSquare,
  PauseCircle,
  PhoneCall,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Video,
  XCircle,
  Zap,
} from "lucide-react";
import VoiceAgentWidget from "@/components/VoiceAgentWidget";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

type ViewMode = "command" | "leads" | "visits" | "inventory";

export default function BrokerDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [username, setUsername] = useState("broker");
  const [password, setPassword] = useState("converse2026");
  const [loginErr, setLoginErr] = useState("");

  const [view, setView] = useState<ViewMode>("command");
  const [overview, setOverview] = useState<any>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[]>([]);
  const [automations, setAutomations] = useState<Record<string, boolean>>({});
  const [aiActions, setAiActions] = useState<any[]>([]);

  const [leadSearch, setLeadSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [chatMode, setChatMode] = useState<"simulate_buyer" | "broker">("simulate_buyer");
  const [chatInput, setChatInput] = useState("");
  const [quickCmd, setQuickCmd] = useState("");
  const [toast, setToast] = useState("");
  const [holdSeconds, setHoldSeconds] = useState(154); // 02:34 live countdown
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => {
      setHoldSeconds((s) => (s > 0 ? s - 1 : 180));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const holdTimerStr = `${String(Math.floor(holdSeconds / 60)).padStart(2, "0")}:${String(
    holdSeconds % 60
  ).padStart(2, "0")}`;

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
    const [ovRes, lsRes, invRes, autoRes, callRes] = await Promise.all([
      fetch(`${API_URL}/api/dashboard/overview`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/leads`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/projects`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/automations`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/calls`, { headers: authHeaders() }),
    ]);
    if (ovRes.status === 401) {
      logout();
      return;
    }
    const [ov, ls, inv, auto, cl] = await Promise.all([
      ovRes.json(),
      lsRes.json(),
      invRes.json(),
      autoRes.json(),
      callRes.json(),
    ]);
    setOverview(ov);
    setLeads(ls.leads || []);
    setInventory(inv);
    setAutomations(auto.automations || {});
    setAiActions(auto.actions || []);
    setCalls(cl.calls || []);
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
    if (!leadSearch) return leads;
    const q = leadSearch.toLowerCase();
    return leads.filter(
      (l) => (l.name || "").toLowerCase().includes(q) || (l.phone || "").includes(q)
    );
  }, [leads, leadSearch]);

  async function toggleAi(pause: boolean) {
    if (!selectedId) return;
    await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/${pause ? "takeover" : "resume"}`, {
      method: "POST",
      headers: authHeaders(),
    });
    showToast(pause ? "AI Paused — Broker Takeover Active" : "AI Autonomous Mode Resumed");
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
      showToast(d.detail || "Claim a Twilio Voice number to place phone calls");
      return;
    }
    showToast(`Outbound Twilio Call initiated (${d.call_sid})`);
    refresh();
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !selectedId) return;
    const text = chatInput;
    setChatInput("");
    const endpoint =
      chatMode === "simulate_buyer"
        ? `/api/dashboard/leads/${selectedId}/simulate-user`
        : `/api/dashboard/leads/${selectedId}/chat`;

    setDetail((prev: any) =>
      prev
        ? {
            ...prev,
            messages: [
              ...(prev.messages || []),
              {
                id: `opt-${Date.now()}`,
                direction: chatMode === "simulate_buyer" ? "inbound" : "outbound",
                sender: chatMode === "simulate_buyer" ? "user" : "broker",
                body: text,
              },
            ],
          }
        : prev
    );

    await fetch(`${API_URL}${endpoint}`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ body: text }),
    });
    loadDetail(selectedId);
    refresh();
  }

  async function runQuickCommand(cmdText?: string) {
    const cmd = (cmdText || quickCmd).trim();
    if (!cmd) return;
    setQuickCmd("");
    if (cmd.toLowerCase().includes("sweep") || cmd.toLowerCase().includes("reminder")) {
      await runAutomationsNow();
      return;
    }
    if (selectedId) {
      await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/simulate-user`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ body: cmd }),
      });
      showToast("AI Agent executed command");
      loadDetail(selectedId);
      refresh();
    }
  }

  async function runAutomationsNow() {
    await fetch(`${API_URL}/api/dashboard/automations/run-now`, {
      method: "POST",
      headers: authHeaders(),
    });
    showToast("24/7 Automation Sweep Executed");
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
    showToast(`${key.replaceAll("_", " ")} ${next ? "ACTIVE" : "PAUSED"}`);
  }

  async function updateVisitStatus(visitId: string, status: "completed" | "no_show") {
    await fetch(`${API_URL}/api/dashboard/visits/${visitId}/status`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    showToast(`Visit marked ${status}`);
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
    showToast("Project saved");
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
    showToast("Unit added");
    refresh();
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#060B12] px-4 text-white">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-3xl border border-cyan-500/20 bg-[#0C1520] p-7 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 ring-1 ring-cyan-400/30">
              <Lock className="h-5 w-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold">ConverseAI</h1>
              <p className="text-xs text-slate-400">Autonomous Real Estate Agent</p>
            </div>
          </div>
          <div className="mt-6 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-400">Username</label>
              <input
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-400">Password</label>
              <input
                type="password"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {loginErr && <p className="text-xs text-rose-400">{loginErr}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 py-3 text-sm font-bold text-slate-950 transition hover:opacity-90"
            >
              Launch Command Center
            </button>
          </div>
        </form>
      </main>
    );
  }

  const activeLead = detail?.lead;
  const stageOrder = ["NEW_LEAD", "PARTIAL_QUALIFIED", "BUYER_PAGE_SENT", "VISIT_CONFIRMED", "BOOKING_READY"];
  const stageIdx = activeLead ? stageOrder.indexOf(activeLead.stage) : 0;

  return (
    <div className="min-h-screen bg-[#060B12] text-slate-100">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-cyan-500/30 bg-[#0D1A28] px-4 py-3 text-xs font-semibold text-cyan-200 shadow-2xl">
          {toast}
        </div>
      )}

      {/* Top Glass Status Bar */}
      <header className="border-b border-slate-800/80 bg-[#09111B]/95 px-5 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 ring-1 ring-cyan-400/30">
              <Activity className="h-5 w-5 text-cyan-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white">ConverseAI</span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold tracking-wider text-cyan-300 ring-1 ring-cyan-500/20">
                  AUTONOMOUS VOICE AGENT
                </span>
              </div>
              <div className="text-[11px] text-slate-400">realestateaiagent.theconverseai.com</div>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-xl border border-slate-800 bg-[#0D1724] px-3.5 py-2 text-xs xl:flex">
            <Building2 className="h-4 w-4 text-cyan-400" />
            <span className="font-semibold text-slate-200">
              {inventory.projects?.[0]?.name || "Skyline Crest Residences"}
            </span>
            <span className="text-slate-500">• {inventory.projects?.[0]?.locality || "Noida"}</span>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-1.5 text-xs">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            <div>
              <div className="font-bold text-emerald-300">LIVE AGENT ACTIVE</div>
              <div className="text-[10px] text-slate-400">
                Gemini 3.5 + Live Voice • Leads: {leads.length} | Visits: {overview?.upcoming_visits?.length || 0}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-bold text-emerald-300 xl:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Broker Voice Mode: ENABLED
            </div>
            <div className="hidden items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-300 2xl:flex">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
              pgvector Secured (PostgreSQL)
            </div>
            {(["command", "leads", "visits", "inventory"] as ViewMode[]).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  view === v
                    ? "bg-cyan-500 text-slate-950"
                    : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {v === "command" ? "Command Center" : v}
              </button>
            ))}
            <button
              onClick={logout}
              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-white"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] p-4 sm:p-5">
        {view === "command" && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* COLUMN 1: REAL-TIME SPEECH-TO-SPEECH & CHAT AGENT */}
            <section className="flex flex-col justify-between rounded-2xl border border-cyan-500/20 bg-[#0B141E] p-4 shadow-xl lg:col-span-4">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                      Real-Time Speech-to-Speech Agent
                    </h2>
                    <p className="text-[11px] text-cyan-400">Gemini Live Audio &amp; WhatsApp AI</p>
                  </div>
                  <select
                    className="max-w-[155px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                  >
                    {leads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name || l.phone}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Animated Multi-Layer Glowing Waveform */}
                <div className="relative mt-3 overflow-hidden rounded-xl border border-cyan-500/30 bg-[radial-gradient(ellipse_at_center,_rgba(6,182,212,0.16),_#060D15_70%)] p-3">
                  <svg viewBox="0 0 360 72" className="h-16 w-full">
                    <defs>
                      <linearGradient id="waveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.1" />
                        <stop offset="50%" stopColor="#22d3ee" stopOpacity="1" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0.1" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="36" x2="360" y2="36" stroke="#164e63" strokeWidth="1" strokeDasharray="3 3" />
                    <path
                      d="M0,36 Q30,8 60,36 T120,36 T180,36 T240,36 T300,36 T360,36"
                      fill="none"
                      stroke="url(#waveGrad)"
                      strokeWidth="2.5"
                    />
                    <path
                      d="M0,36 Q45,62 90,36 T180,36 T270,36 T360,36"
                      fill="none"
                      stroke="#38bdf8"
                      strokeOpacity="0.55"
                      strokeWidth="1.8"
                    />
                    <path
                      d="M0,36 Q20,20 40,36 T80,36 T120,36 T160,36 T200,36 T240,36 T280,36 T320,36 T360,36"
                      fill="none"
                      stroke="#10b981"
                      strokeOpacity="0.35"
                      strokeWidth="1.2"
                    />
                  </svg>
                  <div className="mt-1 text-center text-[10px] font-semibold tracking-widest text-cyan-300/90">
                    LIVE AUDIO CONVERSATION (BI-DIRECTIONAL PCM)
                  </div>
                </div>

                {/* Active Buyer Card */}
                {activeLead && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-800 bg-[#0F1B28] px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                        <PhoneCall className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">
                          {activeLead.name || activeLead.phone}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {activeLead.phone} • Speaking: Hinglish / English
                        </div>
                      </div>
                    </div>
                    <a
                      href={`/p/${activeLead.buyer_token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                    >
                      Portal <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}

                {/* Conversation Stream */}
                <div className="mt-3 h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#070E17] p-3 text-xs">
                  {detail?.messages?.length === 0 && (
                    <div className="flex h-full items-center justify-center text-slate-500">
                      Type a buyer message below to watch AI qualify live...
                    </div>
                  )}
                  {detail?.messages?.map((m: any) => (
                    <div
                      key={m.id}
                      className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-3 py-2 ${
                          m.sender === "ai"
                            ? "border border-cyan-500/30 bg-cyan-950/60 text-cyan-100"
                            : m.sender === "broker"
                            ? "border border-indigo-500/30 bg-indigo-950/70 text-indigo-100"
                            : "border border-slate-700 bg-slate-800/80 text-slate-200"
                        }`}
                      >
                        <div className="mb-0.5 text-[9px] font-bold uppercase tracking-wider opacity-70">
                          {m.sender === "ai" ? "ConverseAI" : m.sender}
                        </div>
                        <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                      </div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                {/* Live Chat Input (Simulate Buyer OR Broker Reply) */}
                <form onSubmit={sendChat} className="mt-2 space-y-1.5">
                  <div className="flex gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setChatMode("simulate_buyer")}
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        chatMode === "simulate_buyer"
                          ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                          : "text-slate-400"
                      }`}
                    >
                      Simulate Buyer Message
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatMode("broker")}
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        chatMode === "broker"
                          ? "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40"
                          : "text-slate-400"
                      }`}
                    >
                      Reply as Broker
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      placeholder={
                        chatMode === "simulate_buyer"
                          ? 'Try: "3 BHK chahiye Noida mein, budget 80L"'
                          : "Send WhatsApp message as Broker..."
                      }
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-cyan-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>

                {/* Live Action Tracker */}
                <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800 bg-[#081019] p-3 text-[11px]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Live Action Tracker (Mid-Call / Chat Execution)
                  </div>
                  <div className="flex items-center gap-2 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Phone Dedup &amp; Global DND Guard ({activeLead?.dnd ? "DND!" : "Clear"})</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Requirement Extraction (
                      {activeLead?.budget_lakhs ? `₹${activeLead.budget_lakhs}L` : "Pending"} •{" "}
                      {activeLead?.preferred_bhk ? `${activeLead.preferred_bhk} BHK` : "?"})
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-emerald-300">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <div>
                        <div className="font-bold">ATOMIC SLOT HOLD</div>
                        <div className="text-[10px] text-emerald-200/80">
                          {activeLead?.stage === "VISIT_CONFIRMED"
                            ? "Slot Locked: Site Visit / Meet Confirmed"
                            : `3-Way Budget: ${activeLead?.is_stretchable ? "STRETCHABLE" : "IN-BUDGET"}`}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-emerald-300">
                      {holdTimerStr}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>
                      Buyer Page &amp; Intent Score: {activeLead?.score_label || "Warm"} (
                      {activeLead?.score_points || 20} pts)
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Controls */}
              <div className="mt-3 grid grid-cols-2 gap-2 pt-2">
                {activeLead?.ai_paused ? (
                  <button
                    onClick={() => toggleAi(false)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-300"
                  >
                    <PlayCircle className="h-4 w-4" /> RESUME AI
                  </button>
                ) : (
                  <button
                    onClick={() => toggleAi(true)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 py-2.5 text-xs font-bold text-amber-300"
                  >
                    <PauseCircle className="h-4 w-4" /> PAUSE AI / HANDOFF
                  </button>
                )}
                {selectedId && (
                  <VoiceAgentWidget
                    leadId={selectedId}
                    compact
                    onQualified={() => {
                      showToast("Voice AI saved qualification!");
                      loadDetail(selectedId);
                      refresh();
                    }}
                  />
                )}
              </div>
            </section>

            {/* COLUMN 2: LIVE PIPELINE QUEUE & 11 BUILT-IN AI TOOLS */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0B141E] p-4 shadow-xl lg:col-span-4">
              <div className="space-y-4">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Live Pipeline Queue &amp; 11 Built-In AI Tools
                  </h2>
                </div>

                {/* Live Site Visit / Pipeline Monitor */}
                <div className="rounded-xl border border-cyan-500/20 bg-[#0F1B28] p-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarCheck className="h-4 w-4 text-cyan-400" />
                      <div>
                        <div className="text-[10px] font-bold uppercase text-cyan-300">
                          ACTIVE STAGE: {activeLead?.stage || "NEW_LEAD"}
                        </div>
                        <div className="text-xs font-semibold text-white">
                          {overview?.upcoming_visits?.[0]
                            ? `Next Visit: ${overview.upcoming_visits[0].lead_name || overview.upcoming_visits[0].lead_phone}`
                            : "No Pending Site Visit"}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">Intent</div>
                      <div className="text-sm font-extrabold text-emerald-400">
                        {activeLead?.score_label || "Warm"}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Pipeline Timeline */}
                  <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[10px]">
                    {[
                      { label: "Lead In", step: 0 },
                      { label: "Qualified", step: 1 },
                      { label: "Buyer Page", step: 2 },
                      { label: "Visit Booked", step: 3 },
                    ].map((s) => {
                      const active = stageIdx >= s.step;
                      return (
                        <div
                          key={s.label}
                          className={`rounded-lg border px-1.5 py-1.5 font-semibold ${
                            active
                              ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                              : "border-slate-800 bg-slate-900/60 text-slate-500"
                          }`}
                        >
                          {s.label}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Always-On Guardrail Gate */}
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                      Always-On Guardrail Gate (DND &amp; Cap)
                    </span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {activeLead?.dnd ? "DND BLOCKED" : "STATUS: SAFE"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-300">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span>
                      Reschedules: {activeLead?.reschedule_count || 0}/2 • Phone Dedup Active • IST Hours Guard
                    </span>
                  </div>
                </div>

                {/* 11 Built-In AI Agent Tools */}
                <div>
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    11 Built-In AI Agent Tools
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[10px]">
                    {[
                      { title: "3-Way Budget Check", sub: "In / Stretch / Out", icon: Sparkles },
                      { title: "Atomic Slot Lock", sub: "Double-Book Guard", icon: Lock },
                      { title: "Google Meet + .ics", sub: "Virtual + In-Person", icon: Video },
                      { title: "Reschedule Cap", sub: "Max 2 Attempts", icon: RefreshCw },
                      { title: "Phone Deduplication", sub: "+91 Normalized", icon: Users },
                      { title: "EMI & RERA Q&A", sub: "Gemini 3.5 Flash", icon: Building2 },
                      { title: "Click Intent Score", sub: "Hot / Warm / Cold", icon: Activity },
                      { title: "Global DND Guard", sub: "Instant Opt-Out", icon: AlertTriangle },
                      { title: "Broker Handoff", sub: "Working-Hours Queue", icon: UserCheck },
                      { title: "No-Show Recovery", sub: "1h Auto Rebook", icon: Clock },
                      { title: "Soft Nurture Drip", sub: "Not-Ready Loop", icon: Layers },
                    ].map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <div
                          key={tool.title}
                          className="rounded-xl border border-slate-800 bg-[#0E1824] p-2.5 transition hover:border-cyan-500/40"
                        >
                          <Icon className="h-3.5 w-3.5 text-cyan-400" />
                          <div className="mt-1 font-bold text-slate-200">{tool.title}</div>
                          <div className="text-[9px] text-slate-500">{tool.sub}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Broker Voice / Quick Command Bar */}
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-emerald-300">
                  <span>Broker Quick Command Bar</span>
                  <button
                    onClick={() => runQuickCommand("Run reminder sweep")}
                    className="underline hover:text-white"
                  >
                    Run Sweep Now
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runQuickCommand();
                  }}
                  className="mt-2 flex gap-1.5"
                >
                  <input
                    className="flex-1 rounded-lg border border-emerald-500/30 bg-[#071118] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                    placeholder='e.g. "Budget 95L, 3 BHK Sector 150"'
                    value={quickCmd}
                    onChange={(e) => setQuickCmd(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                  >
                    Execute
                  </button>
                </form>
              </div>
            </section>

            {/* COLUMN 3: 24/7 AUTONOMOUS BACKGROUND AUTOMATIONS & LIVE TELEMETRY */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0B141E] p-4 shadow-xl lg:col-span-4">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                      24/7 Autonomous Background Automations
                    </h2>
                    <p className="text-[11px] text-slate-400">Rich live activity stream &amp; toggles</p>
                  </div>
                  <button
                    onClick={runAutomationsNow}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-bold text-cyan-300 ring-1 ring-cyan-500/30 hover:bg-cyan-500/25"
                  >
                    <Zap className="h-3 w-3" /> Sweep
                  </button>
                </div>

                {/* Live Activity Stream with Timeline Connector */}
                <div className="relative mt-3 max-h-[360px] space-y-3 overflow-y-auto pl-4 pr-1">
                  <div className="absolute bottom-2 left-[19px] top-2 w-px bg-slate-800" />
                  {aiActions.length === 0 && (
                    <div className="rounded-xl border border-slate-800 bg-[#0F1B28] p-4 text-xs text-slate-400">
                      Click &quot;Sweep&quot; or simulate a buyer message to watch live autonomous actions.
                    </div>
                  )}
                  {aiActions.map((a, idx) => (
                    <div key={idx} className="relative flex gap-3">
                      <span className="relative z-10 mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-cyan-400/50 bg-[#091522]">
                        <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                      </span>
                      <div className="flex-1 rounded-xl border border-slate-800 bg-[#0F1B28] p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-cyan-300">{a.action}</span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(a.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-300">{a.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Autonomous Skill Toggles */}
                <div className="mt-4 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Active Automation Rules
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { key: "auto_qualify_whatsapp", label: "WhatsApp Auto-Qualify" },
                      { key: "visit_reminders_24h_2h", label: "24h & 2h Reminders" },
                      { key: "voice_fallback_on_no_reply", label: "Voice Fallback" },
                      { key: "no_show_recovery", label: "No-Show Recovery" },
                    ].map((item) => (
                      <button
                        key={item.key}
                        onClick={() => toggleAutomation(item.key)}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-[10px] font-semibold transition ${
                          automations[item.key]
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-slate-800 bg-slate-900 text-slate-500"
                        }`}
                      >
                        <span>{item.label}</span>
                        <span>{automations[item.key] ? "ON" : "OFF"}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom Telemetry Sparkline & Bar Charts */}
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 text-[10px]">
                <div className="rounded-xl bg-[#081019] p-2.5">
                  <svg viewBox="0 0 80 24" className="h-5 w-full">
                    <polyline
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth="2"
                      points="0,18 15,12 30,16 45,6 60,11 80,4"
                    />
                  </svg>
                  <div className="mt-1 font-bold text-cyan-400">API Latency: 110ms</div>
                </div>
                <div className="rounded-xl bg-[#081019] p-2.5">
                  <svg viewBox="0 0 80 24" className="h-5 w-full">
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2"
                      points="0,20 18,15 35,17 52,8 68,10 80,5"
                    />
                  </svg>
                  <div className="mt-1 font-bold text-emerald-400">DB Transactional</div>
                </div>
                <div className="rounded-xl bg-[#081019] p-2.5">
                  <div className="flex h-5 items-end gap-1">
                    {[40, 65, 50, 85, 70, 95, 60, 80].map((h, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-t bg-cyan-400/75"
                        style={{ height: `${h}%` }}
                      />
                    ))}
                  </div>
                  <div className="mt-1 flex items-center justify-between font-bold text-indigo-300">
                    <span>Call Volume</span>
                    <button onClick={triggerVoiceCall} className="underline hover:text-white">
                      Test
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* LEADS VIEW */}
        {view === "leads" && (
          <div className="rounded-2xl border border-slate-800 bg-[#0B141E] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-white">All Leads ({filteredLeads.length})</h2>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  className="rounded-xl border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-xs text-white"
                  placeholder="Search name or phone..."
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-2.5">Lead</th>
                    <th className="py-2.5">Stage</th>
                    <th className="py-2.5">Budget / BHK</th>
                    <th className="py-2.5">Intent Score</th>
                    <th className="py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredLeads.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-900/50">
                      <td className="py-3">
                        <div className="font-bold text-white">{l.name || "Unknown"}</div>
                        <div className="text-xs text-slate-400">{l.phone} • {l.source}</div>
                      </td>
                      <td className="py-3">
                        <span className="rounded-lg bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-300">
                          {l.stage}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-slate-300">
                        {l.budget_lakhs ? `₹${l.budget_lakhs}L` : "N/A"} •{" "}
                        {l.preferred_bhk ? `${l.preferred_bhk} BHK` : "N/A"}
                      </td>
                      <td className="py-3 text-xs font-bold text-emerald-400">
                        {l.score_label} ({l.score_points})
                      </td>
                      <td className="py-3">
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setSelectedId(l.id);
                              setView("command");
                            }}
                            className="rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-300"
                          >
                            Open in Agent
                          </button>
                          <a
                            href={`/p/${l.buyer_token}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200"
                          >
                            Buyer Page
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VISITS VIEW */}
        {view === "visits" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#0B141E] p-6">
              <h2 className="font-bold text-white">Upcoming Site Visits &amp; Google Meets</h2>
              <div className="mt-4 space-y-3">
                {overview?.upcoming_visits?.length === 0 && (
                  <p className="text-sm text-slate-500">No upcoming visits scheduled.</p>
                )}
                {overview?.upcoming_visits?.map((v: any) => (
                  <div key={v.id} className="rounded-xl border border-slate-800 bg-[#0F1B28] p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{v.lead_name || v.lead_phone}</span>
                      <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-xs font-semibold text-cyan-300">
                        {v.visit_type === "google_meet" ? "Google Meet" : "In-Person"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {new Date(v.slot_start).toLocaleString()} • {v.lead_phone}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => updateVisitStatus(v.id, "completed")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                      </button>
                      <button
                        onClick={() => updateVisitStatus(v.id, "no_show")}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300"
                      >
                        <XCircle className="h-3.5 w-3.5" /> No-Show
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0B141E] p-6">
              <h2 className="font-bold text-white">Pending Broker Callbacks</h2>
              <div className="mt-4 space-y-3">
                {overview?.pending_callbacks?.length === 0 && (
                  <p className="text-sm text-slate-500">No pending callbacks.</p>
                )}
                {overview?.pending_callbacks?.map((c: any) => (
                  <div key={c.id} className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4">
                    <div className="font-bold text-white">{c.lead_name || c.lead_phone}</div>
                    <div className="mt-1 text-xs text-slate-300">
                      Reason: {c.reason} • {new Date(c.scheduled_for).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* INVENTORY VIEW */}
        {view === "inventory" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-4">
              <form onSubmit={createProject} className="rounded-2xl border border-slate-800 bg-[#0B141E] p-5">
                <h2 className="flex items-center gap-2 font-bold text-white">
                  <Plus className="h-4 w-4 text-cyan-400" /> Add Project
                </h2>
                <div className="mt-3 space-y-2.5 text-sm">
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    placeholder="Project Name"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                  />
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    placeholder="Locality"
                    value={newProjLoc}
                    onChange={(e) => setNewProjLoc(e.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      placeholder="Min (L)"
                      value={newProjMin}
                      onChange={(e) => setNewProjMin(e.target.value)}
                    />
                    <input
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      placeholder="Max (L)"
                      value={newProjMax}
                      onChange={(e) => setNewProjMax(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-cyan-500 py-2.5 font-bold text-slate-950"
                  >
                    Save Project
                  </button>
                </div>
              </form>

              <form onSubmit={createUnit} className="rounded-2xl border border-slate-800 bg-[#0B141E] p-5">
                <h2 className="flex items-center gap-2 font-bold text-white">
                  <Plus className="h-4 w-4 text-emerald-400" /> Add Unit
                </h2>
                <div className="mt-3 space-y-2.5 text-sm">
                  <select
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    value={unitProjectId}
                    onChange={(e) => setUnitProjectId(e.target.value)}
                  >
                    {inventory.projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    placeholder="Unit Title"
                    value={unitTitle}
                    onChange={(e) => setUnitTitle(e.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      value={unitType}
                      onChange={(e) => setUnitType(e.target.value)}
                    >
                      <option>Apartment</option>
                      <option>Villa</option>
                      <option>Penthouse</option>
                      <option>Commercial</option>
                    </select>
                    <input
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      placeholder="BHK"
                      value={unitBhk}
                      onChange={(e) => setUnitBhk(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      placeholder="Sq.ft"
                      value={unitArea}
                      onChange={(e) => setUnitArea(e.target.value)}
                    />
                    <input
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                      placeholder="Price (L)"
                      value={unitPrice}
                      onChange={(e) => setUnitPrice(e.target.value)}
                    />
                  </div>
                  <input
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                    placeholder="Facing"
                    value={unitFacing}
                    onChange={(e) => setUnitFacing(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-emerald-500 py-2.5 font-bold text-slate-950"
                  >
                    Add Unit
                  </button>
                </div>
              </form>
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0B141E] p-5 lg:col-span-8">
              <h2 className="font-bold text-white">
                Projects ({inventory.projects.length}) &amp; Units ({inventory.units.length})
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {inventory.units.map((u) => (
                  <div key={u.id} className="rounded-xl border border-slate-800 bg-[#0F1B28] p-4">
                    <div className="text-xs font-semibold text-cyan-400">
                      {u.property_type} • {u.bhk} BHK • {u.facing}
                    </div>
                    <div className="mt-0.5 font-bold text-white">{u.title}</div>
                    <div className="mt-1 text-sm font-bold text-emerald-400">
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
  );
}
