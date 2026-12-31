"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Building2,
  Calendar,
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
  Users,
  XCircle,
} from "lucide-react";
import VoiceAgentWidget from "@/components/VoiceAgentWidget";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

export default function BrokerDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [username, setUsername] = useState("broker");
  const [password, setPassword] = useState("converse2026");
  const [loginErr, setLoginErr] = useState("");

  const [showProperties, setShowProperties] = useState(false);
  const [overview, setOverview] = useState<any>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [leadSearch, setLeadSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [chatInput, setChatInput] = useState("");
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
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

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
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
      setLoginErr(d.detail || "Wrong username or password");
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
    const [ovRes, lsRes, invRes] = await Promise.all([
      fetch(`${API_URL}/api/dashboard/overview`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/leads`, { headers: authHeaders() }),
      fetch(`${API_URL}/api/dashboard/projects`, { headers: authHeaders() }),
    ]);
    if (ovRes.status === 401) {
      logout();
      return;
    }
    const [ov, ls, inv] = await Promise.all([ovRes.json(), lsRes.json(), invRes.json()]);
    setOverview(ov);
    setLeads(ls.leads || []);
    setInventory(inv);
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
          const title = evt.data?.title || "New Lead Update";
          const msg = evt.data?.message || `${evt.data?.phone || "Lead"} updated`;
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
    showToast(pause ? "You are now replying (AI paused)" : "AI is back on auto-reply");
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
      showToast(d.detail || "Add a Twilio Voice number to call phones");
      return;
    }
    showToast("AI Voice Call started!");
    refresh();
  }

  async function sendBrokerReply(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !selectedId) return;
    const text = chatInput;
    setChatInput("");
    setDetail((prev: any) =>
      prev
        ? {
            ...prev,
            messages: [
              ...(prev.messages || []),
              { id: `opt-${Date.now()}`, direction: "outbound", sender: "broker", body: text },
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

  async function markConversion(leadId: string, outcome: "CONVERTED" | "NOT_CONVERTED") {
    await fetch(`${API_URL}/api/dashboard/leads/${leadId}/conversion`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ outcome }),
    });
    showToast(outcome === "CONVERTED" ? "Marked as Converted!" : "Marked as Not Converted");
    refresh();
    if (selectedId === leadId) loadDetail(leadId);
  }

  async function updateVisitStatus(visitId: string, status: "completed" | "no_show") {
    await fetch(`${API_URL}/api/dashboard/visits/${visitId}/status`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    showToast(status === "completed" ? "Visit marked Completed" : "Visit marked Missed");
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
    showToast("Property added!");
    refresh();
  }

  function friendlyStage(stage: string) {
    const map: Record<string, string> = {
      NEW_LEAD: "New Lead",
      CALL_INITIATED: "Calling",
      PARTIAL_QUALIFIED: "Chatting",
      BUYER_PAGE_SENT: "Interested",
      VISIT_CONFIRMED: "Visit Booked",
      VISIT_COMPLETED: "Visit Done",
      HUMAN_HANDOFF: "Needs Broker",
      OUT_OF_BUDGET: "Low Budget",
      CONVERTED: "Converted",
      NOT_CONVERTED: "Not Converted",
      DND_OPT_OUT: "Opted Out",
    };
    return map[stage] || stage;
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-7 shadow-xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-36 items-center justify-center overflow-hidden">
              <img src="/converse-logo.png" alt="Converse AI" className="h-48 w-48 max-w-none object-contain" />
            </div>
            <p className="text-xs font-semibold text-slate-500">Broker Login</p>
          </div>
          <div className="mt-6 space-y-4">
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
            {loginErr && <p className="text-xs text-rose-600">{loginErr}</p>}
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-700"
            >
              <Lock className="h-4 w-4" /> Sign In
            </button>
          </div>
        </form>
      </main>
    );
  }

  const activeLead = detail?.lead;

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Simple Clean Header */}
      <header className="border-b border-slate-200 bg-white px-5 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="flex h-9 w-32 items-center justify-center overflow-hidden">
              <img src="/converse-logo.png" alt="Converse AI" className="h-44 w-44 max-w-none object-contain" />
            </div>
            <span className="hidden border-l border-slate-200 pl-4 text-sm font-bold text-slate-700 sm:inline">
              Broker Dashboard
            </span>
          </div>

          {/* Simple Summary Counts */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-slate-700">
              Total Leads: {leads.length}
            </span>
            <span className="rounded-xl bg-rose-50 px-3 py-1.5 text-rose-700">
              Hot: {overview?.scores?.Hot || 0}
            </span>
            <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-emerald-700">
              Visits: {overview?.upcoming_visits?.length || 0}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowProperties(!showProperties)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                showProperties
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" /> Properties
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotifs(!showNotifs)}
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
                title="Notifications"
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
                    <span>Notifications</span>
                    <button onClick={() => setNotifications([])} className="text-[10px] text-slate-400">
                      Clear
                    </button>
                  </div>
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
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

      <main className="mx-auto max-w-7xl p-5">
        {showProperties ? (
          <div className="grid gap-6 md:grid-cols-12">
            <form onSubmit={createProject} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-4">
              <h2 className="flex items-center gap-2 font-bold text-slate-900">
                <Plus className="h-4 w-4 text-indigo-600" /> Add New Property
              </h2>
              <div className="mt-3 space-y-3 text-sm">
                <input
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  placeholder="Project Name"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                />
                <input
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  placeholder="Location (e.g. Sector 150, Noida)"
                  value={newProjLoc}
                  onChange={(e) => setNewProjLoc(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="rounded-xl border border-slate-200 px-3 py-2"
                    placeholder="Min Price (Lakhs)"
                    value={newProjMin}
                    onChange={(e) => setNewProjMin(e.target.value)}
                  />
                  <input
                    className="rounded-xl border border-slate-200 px-3 py-2"
                    placeholder="Max Price (Lakhs)"
                    value={newProjMax}
                    onChange={(e) => setNewProjMax(e.target.value)}
                  />
                </div>
                <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white">
                  Save Property
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-8">
              <h2 className="font-bold text-slate-900">Your Properties ({inventory.projects.length})</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {inventory.projects.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="font-bold text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      {p.locality} • ₹{p.min_price_lakhs}L – ₹{p.max_price_lakhs}L
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* 1. LEFT: LEADS LIST */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Users className="h-4 w-4 text-indigo-600" /> Leads
                </h2>
                <span className="text-xs text-slate-400">{filteredLeads.length}</span>
              </div>

              <div className="relative mt-3">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                  placeholder="Search name or phone..."
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                />
              </div>

              <div className="mt-3 max-h-[540px] space-y-2 overflow-y-auto pr-1">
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
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          l.stage === "CONVERTED"
                            ? "bg-emerald-100 text-emerald-800"
                            : l.score_label === "Hot"
                            ? "bg-rose-100 text-rose-700"
                            : l.score_label === "Warm"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {l.stage === "CONVERTED" ? "Converted" : l.score_label}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{l.phone}</div>
                    <div className="mt-1 text-[11px] font-medium text-slate-700">
                      {l.preferred_bhk ? `${l.preferred_bhk} BHK` : "BHK?"} •{" "}
                      {l.budget_lakhs ? `₹${l.budget_lakhs}L` : "Budget?"} • {friendlyStage(l.stage)}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 2. CENTER: LEAD DETAILS + WHATSAPP CHAT */}
            <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              {activeLead ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900">
                          {activeLead.name || activeLead.phone}
                        </h2>
                        <a
                          href={`/p/${activeLead.buyer_token}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                        >
                          Buyer Page <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <p className="text-xs text-slate-500">
                        {activeLead.phone} • {activeLead.preferred_bhk ? `${activeLead.preferred_bhk} BHK` : "Any BHK"} •{" "}
                        {activeLead.budget_lakhs ? `₹${activeLead.budget_lakhs}L` : "Budget pending"} •{" "}
                        <span className="font-bold text-slate-800">{friendlyStage(activeLead.stage)}</span>
                      </p>
                    </div>

                    {activeLead.ai_paused ? (
                      <button
                        onClick={() => toggleAi(false)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <PlayCircle className="h-3.5 w-3.5" /> Turn AI Back On
                      </button>
                    ) : (
                      <button
                        onClick={() => toggleAi(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                      >
                        <PauseCircle className="h-3.5 w-3.5" /> Take Over Chat
                      </button>
                    )}
                  </div>

                  {/* Quick Conversion Buttons */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-600">After Site Visit:</span>
                    <div className="flex gap-2">
                      <button
                        onClick={() => markConversion(activeLead.id, "CONVERTED")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Converted
                      </button>
                      <button
                        onClick={() => markConversion(activeLead.id, "NOT_CONVERTED")}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-200 px-3 py-1 font-bold text-slate-700 hover:bg-slate-300"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Not Converted
                      </button>
                    </div>
                  </div>

                  {/* Chat Messages */}
                  <div className="my-4 h-[350px] space-y-2.5 overflow-y-auto rounded-2xl bg-[#EFEAE2] p-4">
                    {detail?.messages?.length === 0 && (
                      <div className="flex h-full items-center justify-center text-xs text-slate-500">
                        <MessageSquare className="mr-2 h-4 w-4" /> No messages yet.
                      </div>
                    )}
                    {detail?.messages?.map((m: any) => (
                      <div
                        key={m.id}
                        className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs shadow-sm ${
                            m.sender === "broker"
                              ? "bg-indigo-600 text-white"
                              : m.sender === "ai"
                              ? "bg-[#D9FDD3] text-slate-900"
                              : "bg-white text-slate-900"
                          }`}
                        >
                          <div className="mb-0.5 text-[9px] font-bold uppercase opacity-60">
                            {m.sender === "ai" ? "AI Agent" : m.sender === "broker" ? "You (Broker)" : "Buyer"}
                          </div>
                          <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                        </div>
                      </div>
                    ))}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Reply Input */}
                  <form onSubmit={sendBrokerReply} className="flex gap-2">
                    <input
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                      placeholder="Reply to buyer on WhatsApp..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
                    >
                      <Send className="h-4 w-4" /> Send
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Click any lead on the left to see their chat
                </div>
              )}
            </section>

            {/* 3. RIGHT: VOICE AGENT & UPCOMING VISITS */}
            <section className="space-y-5 lg:col-span-4">
              {/* Voice AI Agent Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <PhoneCall className="h-4 w-4 text-emerald-600" /> AI Voice Agent
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Calls leads at their chosen time, asks details, and updates this dashboard automatically.
                </p>

                {activeLead ? (
                  <div className="mt-4 space-y-2.5">
                    <VoiceAgentWidget
                      leadId={activeLead.id}
                      onQualified={() => {
                        showToast("Voice AI updated lead!");
                        loadDetail(activeLead.id);
                        refresh();
                      }}
                    />
                    <button
                      onClick={triggerVoiceCall}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <PhoneCall className="h-3.5 w-3.5" /> Call {activeLead.name || activeLead.phone} on Phone
                    </button>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-400">Select a lead first.</p>
                )}

                {overview?.pending_callbacks?.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="text-xs font-bold text-slate-700">Scheduled AI Calls</div>
                    <div className="mt-2 space-y-1.5">
                      {overview.pending_callbacks.slice(0, 3).map((c: any) => (
                        <div key={c.id} className="rounded-xl bg-amber-50 px-3 py-2 text-xs">
                          <div className="font-bold text-slate-900">{c.lead_name || c.lead_phone}</div>
                          <div className="text-[11px] text-amber-800">
                            {new Date(c.scheduled_for).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Upcoming Site Visits Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Calendar className="h-4 w-4 text-indigo-600" /> Upcoming Site Visits
                </h2>
                <div className="mt-3 max-h-[260px] space-y-2.5 overflow-y-auto">
                  {overview?.upcoming_visits?.length === 0 && (
                    <p className="text-xs text-slate-400">No upcoming visits yet.</p>
                  )}
                  {overview?.upcoming_visits?.map((v: any) => (
                    <div key={v.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{v.lead_name || v.lead_phone}</span>
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          {v.visit_type === "google_meet" ? "Google Meet" : "In-Person"}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {new Date(v.slot_start).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <button
                          onClick={() => updateVisitStatus(v.id, "completed")}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Done
                        </button>
                        <button
                          onClick={() => updateVisitStatus(v.id, "no_show")}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600"
                        >
                          Missed
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
