"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Bot,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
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
  Volume2,
  XCircle,
  Zap,
} from "lucide-react";
import VoiceAgentWidget from "@/components/VoiceAgentWidget";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

type ViewMode = "spatial" | "leads" | "visits" | "inventory";

export default function BrokerDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [username, setUsername] = useState("broker");
  const [password, setPassword] = useState("converse2026");
  const [loginErr, setLoginErr] = useState("");

  const [view, setView] = useState<ViewMode>("spatial");
  const [overview, setOverview] = useState<any>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [automations, setAutomations] = useState<Record<string, boolean>>({});
  const [aiActions, setAiActions] = useState<any[]>([]);

  const [leadSearch, setLeadSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [chatMode, setChatMode] = useState<"simulate_buyer" | "broker">("simulate_buyer");
  const [chatInput, setChatInput] = useState("");
  const [quickCmd, setQuickCmd] = useState("");
  const [toast, setToast] = useState("");
  const [holdSeconds, setHoldSeconds] = useState(161); // 02:41
  const [monitorAudio, setMonitorAudio] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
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

  useEffect(() => {
    const t = setInterval(() => setHoldSeconds((s) => (s > 0 ? s - 1 : 180)), 1000);
    return () => clearInterval(t);
  }, []);

  const holdTimerStr = `${String(Math.floor(holdSeconds / 60)).padStart(2, "0")}:${String(
    holdSeconds % 60
  ).padStart(2, "0")}`;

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
    es.onmessage = (e) => {
      try {
        const evt = JSON.parse(e.data);
        if (evt.type === "broker_notification" || evt.type === "lead_created" || evt.type === "lead_qualified") {
          const title = evt.data?.title || evt.type.replaceAll("_", " ").toUpperCase();
          const msg = evt.data?.message || `Lead ${evt.data?.phone || evt.data?.stage || "updated"}`;
          setNotifications((prev) => [{ title, msg, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 10));
          showToast(`${title}: ${msg}`);
        }
      } catch {}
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
      showToast("Command executed by ConverseAI");
      loadDetail(selectedId);
      refresh();
    }
  }

  async function runAutomationsNow() {
    await fetch(`${API_URL}/api/dashboard/automations/run-now`, {
      method: "POST",
      headers: authHeaders(),
    });
    showToast("24/7 Background Sweep Executed");
    refresh();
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

  async function markConversion(leadId: string, outcome: "CONVERTED" | "NOT_CONVERTED") {
    await fetch(`${API_URL}/api/dashboard/leads/${leadId}/conversion`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ outcome }),
    });
    showToast(`Lead marked as ${outcome}`);
    refresh();
    if (selectedId === leadId) loadDetail(leadId);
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
      <main className="flex min-h-screen items-center justify-center bg-[#EEF2F6] px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-7 shadow-xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-36 items-center justify-center overflow-hidden">
              <img
                src="/converse-logo.png"
                alt="Converse AI"
                className="h-48 w-48 max-w-none object-contain"
              />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">Real Estate Live Spatial Hub</p>
            </div>
          </div>
          <div className="mt-6 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600">Username</label>
              <input
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Password</label>
              <input
                type="password"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {loginErr && <p className="text-xs text-rose-600">{loginErr}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
            >
              Open Live Spatial Hub
            </button>
          </div>
        </form>
      </main>
    );
  }

  const activeLead = detail?.lead;
  const activeVisit = detail?.visits?.[0] || overview?.upcoming_visits?.[0];

  return (
    <div className="min-h-screen bg-[#EEF2F6] text-slate-900">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Top Glass Header Bar */}
      <header className="border-b border-slate-200/80 bg-white/90 px-5 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="flex h-9 w-32 items-center justify-center overflow-hidden">
              <img
                src="/converse-logo.png"
                alt="Converse AI"
                className="h-44 w-44 max-w-none object-contain"
              />
            </div>

            <div className="hidden border-l border-slate-200 pl-4 sm:block">
              <div className="text-xs font-bold text-slate-800">
                {inventory.projects?.[0]?.name || "Skyline Crest Residences"} (Main Branch)
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                LIVE AGENT ACTIVE
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Switcher */}
            <div className="flex rounded-xl bg-slate-100 p-1 text-xs">
              {(["spatial", "leads", "visits", "inventory"] as ViewMode[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`rounded-lg px-3 py-1 font-semibold capitalize transition ${
                    view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {v === "spatial" ? "Spatial Hub" : v}
                </button>
              ))}
            </div>

            <div className="hidden items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 md:flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              DND Guard: {activeLead?.dnd ? "BLOCKED" : "ACTIVE"}
            </div>

            <button
              onClick={() => toggleAi(!activeLead?.ai_paused)}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 lg:flex"
            >
              <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
              {activeLead?.ai_paused ? "Resume AI" : "Broker Live Takeover / Resume AI"}
            </button>

            <div className="relative">
              <button
                onClick={() => setShowNotifs(!showNotifs)}
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
                title="Live Broker Notifications"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold text-white">
                    {notifications.length}
                  </span>
                )}
              </button>
              {showNotifs && (
                <div className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-800">
                    <span>Live Agent Notifications</span>
                    <button onClick={() => setNotifications([])} className="text-[10px] text-slate-400">
                      Clear
                    </button>
                  </div>
                  <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                    {notifications.length === 0 ? (
                      <div className="py-4 text-center text-slate-400">No new notifications</div>
                    ) : (
                      notifications.map((n, i) => (
                        <div key={i} className="rounded-xl bg-slate-50 p-2.5">
                          <div className="font-bold text-slate-900">{n.title}</div>
                          <div className="text-[11px] text-slate-600">{n.msg}</div>
                          <div className="mt-0.5 text-[9px] text-slate-400">{n.time}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={logout}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:text-rose-600"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] p-5">
        {view === "spatial" && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* LEFT WORKSPACE (60% -> 7 cols) */}
            <section className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-[#F8FAFC] p-6 shadow-sm lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      LEFT WORKSPACE (60% of screen) -
                    </div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      THE AI AGENT LIVE INTERACTION FLOW
                    </div>
                  </div>
                  <select
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm"
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                  >
                    {leads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name || l.phone} ({l.score_label})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Spatial Flow Area: Orb -> Curved Connectors -> 5 Milestones */}
                <div className="mt-6 grid items-start gap-4 md:grid-cols-12">
                  {/* Left: Glowing Orb + Chat */}
                  <div className="flex flex-col items-center md:col-span-5">
                    <div className="w-full text-left">
                      <div className="text-xs font-bold text-slate-800">
                        Live Speech-to-Speech Voice Agent
                      </div>
                      <div className="text-[11px] text-slate-400">(Gemini Live Audio &amp; Twilio)</div>
                    </div>

                    {/* Glowing Mint/Teal Waveform Orb */}
                    <div className="relative mt-5 flex h-44 w-44 items-center justify-center rounded-full bg-gradient-to-br from-emerald-100/80 via-teal-50 to-white shadow-[0_0_45px_rgba(16,185,129,0.28)] ring-4 ring-white">
                      <div className="flex flex-col items-center text-center">
                        <div className="flex h-12 items-center gap-1">
                          {[28, 48, 22, 58, 38, 64, 44, 52, 26, 46, 30].map((h, i) => (
                            <span
                              key={i}
                              className="w-1 rounded-full bg-slate-700/80"
                              style={{ height: `${h * 0.65}px` }}
                            />
                          ))}
                        </div>
                        <div className="mt-2 text-sm font-extrabold text-slate-900">
                          {activeLead?.name || "Rahul Verma"}
                        </div>
                        <div className="text-[10px] font-medium text-slate-500">
                          Speaking Hinglish/English
                        </div>
                      </div>
                      {/* Connector Anchor Dot */}
                      <span className="absolute -right-1.5 top-1/2 hidden h-3 w-3 -translate-y-1/2 rounded-full bg-emerald-500 ring-4 ring-emerald-100 md:block" />
                    </div>

                    {/* Live Chat Bubbles */}
                    <div className="mt-5 w-full space-y-2.5">
                      <div className="max-h-40 space-y-2 overflow-y-auto pr-1 text-[11px]">
                        {detail?.messages?.slice(-4).map((m: any) => (
                          <div
                            key={m.id}
                            className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                          >
                            <div
                              className={`max-w-[90%] rounded-2xl px-3 py-2 shadow-sm ${
                                m.direction === "outbound"
                                  ? "border border-slate-200 bg-white text-slate-700"
                                  : "bg-white text-slate-800 ring-1 ring-slate-200"
                              }`}
                            >
                              {m.body}
                            </div>
                          </div>
                        ))}
                        <div ref={chatEndRef} />
                      </div>

                      {/* Quick Live Input */}
                      <form onSubmit={sendChat} className="space-y-1.5">
                        <div className="flex gap-1.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setChatMode("simulate_buyer")}
                            className={`rounded-md px-2 py-0.5 font-semibold ${
                              chatMode === "simulate_buyer"
                                ? "bg-emerald-100 text-emerald-800"
                                : "text-slate-400"
                            }`}
                          >
                            Buyer Input
                          </button>
                          <button
                            type="button"
                            onClick={() => setChatMode("broker")}
                            className={`rounded-md px-2 py-0.5 font-semibold ${
                              chatMode === "broker"
                                ? "bg-indigo-100 text-indigo-800"
                                : "text-slate-400"
                            }`}
                          >
                            Broker Reply
                          </button>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                            placeholder='e.g. "3 BHK in Noida, 85L"'
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                          />
                          <button
                            type="submit"
                            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>

                  {/* Curved SVG Branch Lines */}
                  <div className="hidden h-full items-center pt-16 md:col-span-1 md:flex">
                    <svg viewBox="0 0 60 360" className="h-80 w-full overflow-visible">
                      <path d="M0,130 C25,130 25,25 60,25" fill="none" stroke="#10b981" strokeWidth="1.5" />
                      <path d="M0,130 C25,130 25,100 60,100" fill="none" stroke="#f59e0b" strokeWidth="1.5" />
                      <path d="M0,130 C25,130 25,175 60,175" fill="none" stroke="#eab308" strokeWidth="1.5" />
                      <path d="M0,130 C25,130 25,255 60,255" fill="none" stroke="#3b82f6" strokeWidth="1.5" />
                      <path d="M0,130 C25,130 25,330 60,330" fill="none" stroke="#a855f7" strokeWidth="1.5" />
                    </svg>
                  </div>

                  {/* Right: 5 Autonomous Live Milestones */}
                  <div className="space-y-3 md:col-span-6">
                    <div className="text-xs font-bold text-slate-800">Autonomous Live Milestones</div>

                    {/* Milestone 1: 3-Way Match */}
                    <div className="relative rounded-2xl border border-emerald-200 bg-white p-3 shadow-sm">
                      <span className="-mt-5 mb-1 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        3-Way Match
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">
                            {activeLead?.stage === "OUT_OF_BUDGET"
                              ? "OUT-OF-BUDGET"
                              : activeLead?.is_stretchable
                              ? "STRETCHABLE MATCH"
                              : `IN-BUDGET: ₹${activeLead?.budget_lakhs || 85}L`}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {activeLead?.preferred_bhk || 3} BHK • {activeLead?.preferred_locality || "Sector 150 Noida"}
                          </div>
                        </div>
                        <img
                          src="https://placehold.co/64x48/e2e8f0/334155?text=Plan"
                          alt="Unit"
                          className="h-11 w-14 rounded-lg border border-slate-200 object-cover"
                        />
                      </div>
                    </div>

                    {/* Milestone 2: Intent Score */}
                    <div className="rounded-2xl border border-amber-200 bg-white p-3 shadow-sm">
                      <span className="mb-1 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                        Intent Score
                      </span>
                      <div className="text-xs font-extrabold text-slate-900">
                        {activeLead?.score_label?.toUpperCase() || "HOT"} ({activeLead?.score_points || 85}/100)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {detail?.events?.length || 0} portal clicks • Live engagement tracked
                      </div>
                    </div>

                    {/* Milestone 3: Atomic Slot Hold */}
                    <div className="rounded-2xl border border-yellow-200 bg-white p-3 shadow-sm">
                      <span className="mb-1 inline-block rounded-full bg-yellow-100 px-2.5 py-0.5 text-[10px] font-bold text-yellow-800">
                        Atomic Slot Hold
                      </span>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                          <Lock className="h-3.5 w-3.5 text-slate-600" />
                          <span>
                            {activeVisit ? "Slot Locked (DB)" : "Ready to Lock Slot"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-slate-700">
                          <span>{holdTimerStr}</span>
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        </div>
                      </div>
                    </div>

                    {/* Milestone 4: Buyer Portal */}
                    <div className="rounded-2xl border border-blue-200 bg-white p-3 shadow-sm">
                      <span className="mb-1 inline-block rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold text-blue-800">
                        Buyer Portal
                      </span>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-700">
                        <span className="truncate font-medium">
                          Link /p/{activeLead?.buyer_token || "demo"} generated &amp; sent
                        </span>
                        {activeLead?.buyer_token && (
                          <a
                            href={`/p/${activeLead.buyer_token}`}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 font-bold text-blue-600 hover:underline"
                          >
                            Open →
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Milestone 5: Slot Booking */}
                    <div className="rounded-2xl border border-purple-200 bg-white p-3 shadow-sm">
                      <span className="mb-1 inline-block rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
                        Slot Booking
                      </span>
                      <div className="text-xs font-extrabold text-slate-900">
                        {activeVisit
                          ? `Site Visit: ${new Date(activeVisit.slot_start).toLocaleDateString()} ${new Date(activeVisit.slot_start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                          : "No Visit Booked Yet"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {activeVisit?.visit_type === "google_meet"
                          ? "Online Google Meet & .ics invite ready"
                          : "In-Person Map Pin & .ics invite ready"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Left Workspace Controls */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                <div className="flex-1">
                  <div className="mb-1.5 text-xs font-bold text-slate-700">Broker Voice Mode Controller</div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runQuickCommand();
                    }}
                    className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm"
                  >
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
                    <input
                      className="flex-1 text-xs text-slate-700 placeholder-slate-400 focus:outline-none"
                      placeholder='Broker Command: "Budget 95L, 3 BHK Noida" or "Run sweep"...'
                      value={quickCmd}
                      onChange={(e) => setQuickCmd(e.target.value)}
                    />
                  </form>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => toggleAi(!activeLead?.ai_paused)}
                    className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] font-bold text-slate-700 shadow-sm"
                  >
                    <span className="flex items-center gap-1.5">
                      <PauseCircle className="h-3.5 w-3.5" /> PAUSE AI / BROKER TAKEOVER
                    </span>
                    <span
                      className={`h-4 w-7 rounded-full p-0.5 transition ${
                        activeLead?.ai_paused ? "bg-amber-500" : "bg-slate-200"
                      }`}
                    >
                      <span
                        className={`block h-3 w-3 rounded-full bg-white transition ${
                          activeLead?.ai_paused ? "translate-x-3" : ""
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setMonitorAudio(!monitorAudio);
                      triggerVoiceCall();
                    }}
                    className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] font-bold text-slate-700 shadow-sm"
                  >
                    <span className="flex items-center gap-1.5">
                      <Volume2 className="h-3.5 w-3.5" /> MONITOR LIVE AUDIO (CALL)
                    </span>
                    <span
                      className={`h-4 w-7 rounded-full p-0.5 transition ${
                        monitorAudio ? "bg-emerald-500" : "bg-slate-200"
                      }`}
                    >
                      <span
                        className={`block h-3 w-3 rounded-full bg-white transition ${
                          monitorAudio ? "translate-x-3" : ""
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </section>

            {/* RIGHT WORKSPACE (40% -> 5 cols) */}
            <section className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-[#F8FAFC] p-6 shadow-sm lg:col-span-5">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  RIGHT WORKSPACE (40% of screen) -
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  AUTONOMOUS SYSTEM OPERATIONS &amp; 11 BUILT-IN TOOLS
                </div>

                {/* 11 Built-In AI Real Estate Capabilities */}
                <div className="mt-5">
                  <div className="mb-2.5 text-xs font-bold text-slate-800">
                    11 Built-In AI Real Estate Capabilities
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Voice AI (Live)", icon: Mic },
                      { label: "WhatsApp AI (24/7)", icon: MessageSquare },
                      { label: "3-Way Budget Check", icon: Sparkles },
                      { label: "Buyer Portal (/p/)", icon: ExternalLink },
                      { label: "Intent Scoring", icon: Activity },
                      { label: "Atomic Slot Booking", icon: CalendarCheck },
                      { label: "worker.py Automations", icon: Zap },
                      { label: "Reschedule Cap (Max 2)", icon: RefreshCw },
                      { label: "DND & Dedup Guard", icon: ShieldCheck },
                      { label: "Callback Queue", icon: PhoneCall },
                      { label: "1-Click Takeover", icon: UserCheck },
                    ].map((cap) => {
                      const Icon = cap.icon;
                      return (
                        <div
                          key={cap.label}
                          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[10px] font-semibold text-slate-700 shadow-sm"
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span className="truncate">{cap.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 24/7 Autonomous Background Feed */}
                <div className="mt-6">
                  <div className="mb-2.5 flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-800">
                      24/7 Autonomous Background Feed (worker.py)
                    </div>
                    <button
                      onClick={runAutomationsNow}
                      className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                      Run Sweep
                    </button>
                  </div>

                  <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                    {aiActions.slice(0, 6).map((a, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
                      >
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                          <Bot className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-bold text-slate-900">
                              {a.action}
                            </span>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {new Date(a.timestamp).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{a.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* LEADS VIEW */}
        {view === "leads" && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">All Leads ({filteredLeads.length})</h2>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs"
                  placeholder="Search name or phone..."
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5">Lead</th>
                    <th className="py-2.5">Stage</th>
                    <th className="py-2.5">Budget / BHK</th>
                    <th className="py-2.5">Intent Score</th>
                    <th className="py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLeads.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="py-3">
                        <div className="font-bold text-slate-900">{l.name || "Unknown"}</div>
                        <div className="text-xs text-slate-500">{l.phone} • {l.source}</div>
                      </td>
                      <td className="py-3">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          {l.stage}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-slate-700">
                        {l.budget_lakhs ? `₹${l.budget_lakhs}L` : "N/A"} •{" "}
                        {l.preferred_bhk ? `${l.preferred_bhk} BHK` : "N/A"}
                      </td>
                      <td className="py-3 text-xs font-bold text-emerald-700">
                        {l.score_label} ({l.score_points})
                      </td>
                      <td className="py-3">
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setSelectedId(l.id);
                              setView("spatial");
                            }}
                            className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"
                          >
                            Open in Spatial Hub
                          </button>
                          <a
                            href={`/p/${l.buyer_token}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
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
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-bold text-slate-900">Upcoming Site Visits &amp; Google Meets</h2>
              <div className="mt-4 space-y-3">
                {overview?.upcoming_visits?.map((v: any) => (
                  <div key={v.id} className="rounded-2xl border border-slate-200 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{v.lead_name || v.lead_phone}</span>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {v.visit_type === "google_meet" ? "Google Meet" : "In-Person"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {new Date(v.slot_start).toLocaleString()} • {v.lead_phone}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        onClick={() => updateVisitStatus(v.id, "completed")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                      </button>
                      <button
                        onClick={() => updateVisitStatus(v.id, "no_show")}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        <XCircle className="h-3.5 w-3.5" /> No-Show
                      </button>
                      <button
                        onClick={() => markConversion(v.lead_id, "CONVERTED")}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Mark Converted
                      </button>
                      <button
                        onClick={() => markConversion(v.lead_id, "NOT_CONVERTED")}
                        className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Not Converted
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-bold text-slate-900">Pending Broker Callbacks</h2>
              <div className="mt-4 space-y-3">
                {overview?.pending_callbacks?.map((c: any) => (
                  <div key={c.id} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
                    <div className="font-bold text-slate-900">{c.lead_name || c.lead_phone}</div>
                    <div className="mt-1 text-xs text-slate-600">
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
              <form onSubmit={createProject} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 font-bold text-slate-900">
                  <Plus className="h-4 w-4 text-emerald-600" /> Add Project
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
                    className="w-full rounded-xl bg-emerald-600 py-2.5 font-semibold text-white"
                  >
                    Save Project
                  </button>
                </div>
              </form>

              <form onSubmit={createUnit} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 font-bold text-slate-900">
                  <Plus className="h-4 w-4 text-indigo-600" /> Add Unit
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
                    placeholder="Unit Title"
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
                    placeholder="Facing"
                    value={unitFacing}
                    onChange={(e) => setUnitFacing(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-slate-900 py-2.5 font-semibold text-white"
                  >
                    Add Unit
                  </button>
                </div>
              </form>
            </div>

            <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
              <h2 className="font-bold text-slate-900">
                Projects ({inventory.projects.length}) &amp; Units ({inventory.units.length})
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {inventory.units.map((u) => (
                  <div key={u.id} className="rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs font-semibold text-emerald-600">
                      {u.property_type} • {u.bhk} BHK • {u.facing}
                    </div>
                    <div className="mt-0.5 font-bold text-slate-900">{u.title}</div>
                    <div className="mt-1 text-sm font-bold text-slate-800">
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
