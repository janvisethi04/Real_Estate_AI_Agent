"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  LayoutDashboard,
  MessageSquare,
  PhoneCall,
  Sparkles,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

export default function HomePage() {
  const router = useRouter();
  const [phone, setPhone] = useState("+919057201392");
  const [name, setName] = useState("Rohan Verma");
  const [loading, setLoading] = useState(false);

  async function simulateLead(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/leads/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, name, source: "instagram_ad", trigger_call: false }),
      });
      const data = await res.json();
      if (data.lead?.buyer_token) {
        router.push(`/p/${data.lead.buyer_token}`);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 ring-1 ring-indigo-400/30">
            <Building2 className="h-5 w-5 text-indigo-300" />
          </div>
          <span className="text-lg font-bold tracking-tight">Converse AI Real Estate</span>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-medium text-white ring-1 ring-white/15 transition hover:bg-white/20"
        >
          <LayoutDashboard className="h-4 w-4" /> Broker Dashboard
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20 pt-10">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-3.5 py-1 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-400/30">
              <Sparkles className="h-3.5 w-3.5" /> Gemini Live Speech-to-Speech + WhatsApp AI
            </span>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Automate Every Real Estate Lead from{" "}
              <span className="bg-gradient-to-r from-indigo-300 to-emerald-300 bg-clip-text text-transparent">
                Ad Click to Site Visit
              </span>
            </h1>
            <p className="max-w-xl text-base text-slate-300">
              Instant Hinglish AI Voice qualification, dynamic Personalized Buyer Pages with EMI &amp; unit comparison, automated reminders, and a real-time Broker Inbox.
            </p>
            <div className="grid gap-3 pt-2 text-sm text-slate-200 sm:grid-cols-2">
              {[
                "Live Speech-to-Speech Hinglish Voice AI",
                "Apartments, Villas, Penthouses & Commercial",
                "In-Person Site Visit & Google Meet Booking",
                "1-Click Broker WhatsApp Takeover Inbox",
              ].map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-white p-7 text-slate-900 shadow-2xl">
              <div className="flex items-center gap-2 text-sm font-bold text-indigo-600">
                <PhoneCall className="h-4 w-4" />
                Live Interactive Demo
              </div>
              <h2 className="mt-1 text-xl font-bold">Launch a Personalized Buyer Page</h2>
              <p className="mt-1 text-xs text-slate-500">
                Simulates an Instagram Ad lead &amp; generates their live tracked portal.
              </p>

              <form onSubmit={simulateLead} className="mt-5 space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Buyer Name</label>
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm transition focus:border-indigo-500 focus:bg-white focus:outline-none"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">WhatsApp / Phone Number</label>
                  <input
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm transition focus:border-indigo-500 focus:bg-white focus:outline-none"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? "Generating Portal..." : "Open Buyer Portal"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-5 border-t border-slate-100 pt-4 text-center">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600"
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Or go straight to Broker Live Dashboard →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
