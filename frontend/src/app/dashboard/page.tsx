"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Building2,
  CalendarCheck,
  Lock,
  LogOut,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  Plus,
  Send,
  UserCheck,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8110";

export default function BrokerDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [username, setUsername] = useState("broker");
  const [password, setPassword] = useState("converse2026");
  const [loginErr, setLoginErr] = useState("");

  const [tab, setTab] = useState<"inbox" | "inventory">("inbox");
  const [overview, setOverview] = useState<any>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [chatInput, setChatInput] = useState("");

  const [inventory, setInventory] = useState<{ projects: any[]; units: any[] }>({
    projects: [],
    units: [],
  });
  const [newProjName, setNewProjName] = useState("");
  const [newProjLoc, setNewProjLoc] = useState("");
  const [newProjMin, setNewProjMin] = useState("75");
  const [newProjMax, setNewProjMax] = useState("120");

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

  async function toggleAi(pause: boolean) {
    if (!selectedId) return;
    await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/${pause ? "takeover" : "resume"}`, {
      method: "POST",
      headers: authHeaders(),
    });
    loadDetail(selectedId);
    refresh();
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !selectedId) return;
    await fetch(`${API_URL}/api/dashboard/leads/${selectedId}/chat`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ body: chatInput }),
    });
    setChatInput("");
    loadDetail(selectedId);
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
    refresh();
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200"
        >
          <div className="flex items-center gap-2 text-indigo-600">
            <Lock className="h-5 w-5" />
            <h1 className="text-lg font-bold text-slate-900">Broker Dashboard Login</h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">Sign in to manage leads, visits &amp; live WhatsApp chats.</p>
          <div className="mt-4 space-y-3">
            <input
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              type="password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {loginErr && <p className="text-xs text-rose-600">{loginErr}</p>}
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Sign In
            </button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Converse AI — Broker Live Dashboard</h1>
          <p className="text-sm text-slate-500">Live Funnel, Drop-Off Tracking, Visits &amp; WhatsApp Takeover Inbox</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab("inbox")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "inbox" ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            Live Inbox &amp; Funnel
          </button>
          <button
            onClick={() => setTab("inventory")}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "inventory" ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" /> Inventory
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Activity className="h-3.5 w-3.5" /> Live SSE
          </span>
          <button
            onClick={logout}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </div>

      {tab === "inventory" ? (
        <div className="grid gap-6 md:grid-cols-12">
          <form
            onSubmit={createProject}
            className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 md:col-span-4"
          >
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Plus className="h-4 w-4 text-indigo-600" /> Add New Project
            </h2>
            <div className="mt-4 space-y-3 text-sm">
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                placeholder="Project Name"
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
              />
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                placeholder="Locality (e.g. Sector 150, Noida)"
                value={newProjLoc}
                onChange={(e) => setNewProjLoc(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  className="rounded-lg border border-slate-300 px-3 py-2"
                  placeholder="Min Price (L)"
                  value={newProjMin}
                  onChange={(e) => setNewProjMin(e.target.value)}
                />
                <input
                  className="rounded-lg border border-slate-300 px-3 py-2"
                  placeholder="Max Price (L)"
                  value={newProjMax}
                  onChange={(e) => setNewProjMax(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                Save Project
              </button>
            </div>
          </form>

          <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 md:col-span-8">
            <h2 className="font-bold text-slate-900">Active Projects ({inventory.projects.length})</h2>
            <div className="space-y-3">
              {inventory.projects.map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="font-bold text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.locality} • ₹{p.min_price_lakhs}L – ₹{p.max_price_lakhs}L • {p.possession_status}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-medium text-slate-500">Lead Scores</div>
              <div className="mt-2 flex gap-3 text-sm font-bold">
                <span className="text-rose-600">Hot: {overview?.scores?.Hot || 0}</span>
                <span className="text-amber-600">Warm: {overview?.scores?.Warm || 0}</span>
                <span className="text-slate-500">Cold: {overview?.scores?.Cold || 0}</span>
              </div>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-medium text-slate-500">Upcoming Visits</div>
              <div className="mt-1 flex items-center gap-2 text-2xl font-bold text-indigo-700">
                <CalendarCheck className="h-5 w-5" />
                {overview?.upcoming_visits?.length || 0}
              </div>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-medium text-slate-500">Pending Callbacks</div>
              <div className="mt-1 flex items-center gap-2 text-2xl font-bold text-amber-700">
                <UserCheck className="h-5 w-5" />
                {overview?.pending_callbacks?.length || 0}
              </div>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="text-xs font-medium text-slate-500">Drop-Off Stages</div>
              <div className="mt-1 text-xs text-slate-700">
                {overview?.drop_offs && Object.keys(overview.drop_offs).length > 0
                  ? Object.entries(overview.drop_offs).map(([k, v]) => `${k}: ${v}`).join(" • ")
                  : "No drop-offs yet"}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-4">
              <h2 className="font-bold text-slate-900">Leads ({leads.length})</h2>
              <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto">
                {leads.map((l) => (
                  <div
                    key={l.id}
                    onClick={() => setSelectedId(l.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      selectedId === l.id
                        ? "border-indigo-600 bg-indigo-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{l.name || l.phone}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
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
                      {l.phone} • Stage: <span className="font-medium text-slate-700">{l.stage}</span>
                    </div>
                    {l.ai_paused && (
                      <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Broker Takeover Active
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-8">
              {detail?.lead ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <div>
                      <div className="font-bold text-slate-900">
                        {detail.lead.name || detail.lead.phone} ({detail.lead.phone})
                      </div>
                      <div className="text-xs text-slate-500">
                        Stage: {detail.lead.stage} • Budget:{" "}
                        {detail.lead.budget_lakhs ? `₹${detail.lead.budget_lakhs}L` : "N/A"} • Clicks:{" "}
                        {detail.events?.length || 0}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {detail.lead.ai_paused ? (
                        <button
                          onClick={() => toggleAi(false)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <PlayCircle className="h-4 w-4" /> Resume AI
                        </button>
                      ) : (
                        <button
                          onClick={() => toggleAi(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                        >
                          <PauseCircle className="h-4 w-4" /> Take Over Chat
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="my-4 h-[380px] space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4">
                    {detail.messages?.length === 0 && (
                      <div className="flex h-full items-center justify-center text-sm text-slate-400">
                        <MessageSquare className="mr-2 h-4 w-4" /> No WhatsApp messages yet. Send one below!
                      </div>
                    )}
                    {detail.messages?.map((m: any) => (
                      <div
                        key={m.id}
                        className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[75%] rounded-xl px-3.5 py-2 text-sm ${
                            m.sender === "broker"
                              ? "bg-indigo-600 text-white"
                              : m.sender === "ai"
                              ? "bg-emerald-600 text-white"
                              : "bg-white text-slate-900 ring-1 ring-slate-200"
                          }`}
                        >
                          <div className="mb-0.5 flex items-center gap-1 text-[10px] opacity-80">
                            {m.sender === "ai" && <Bot className="h-3 w-3" />}
                            {m.sender.toUpperCase()}
                          </div>
                          {m.body}
                        </div>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={sendChat} className="flex gap-2">
                    <input
                      className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                      placeholder="Type a WhatsApp message as Broker (auto-pauses AI)..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                      <Send className="h-4 w-4" /> Send
                    </button>
                  </form>
                </>
              ) : (
                <div className="p-10 text-center text-slate-400">Select a lead to view timeline &amp; chat</div>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}
