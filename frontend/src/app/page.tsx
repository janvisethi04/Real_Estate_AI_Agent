"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, LayoutDashboard, PhoneCall, Sparkles } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8110";

export default function HomePage() {
  const router = useRouter();
  const [phone, setPhone] = useState("+919811223344");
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
    <main className="mx-auto max-w-4xl px-6 py-16">
      <div className="rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-3 text-indigo-600">
          <Building2 className="h-7 w-7" />
          <span className="text-sm font-semibold uppercase tracking-wider">Converse AI Real Estate v2</span>
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          AI Voice, WhatsApp &amp; Personalized Buyer Portal
        </h1>
        <p className="mt-2 text-slate-600">
          End-to-end automated qualification, dynamic buyer shortlist pages, custom slot booking (In-Person &amp; Google Meet), and live broker chat takeover.
        </p>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <form onSubmit={simulateLead} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Simulate Instagram Ad Lead
            </div>
            <div className="mt-4 space-y-3">
              <input
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                placeholder="Buyer Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <input
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                placeholder="Phone (+91...)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <PhoneCall className="h-4 w-4" />
                {loading ? "Creating Buyer Page..." : "Open Personalized Buyer Page"}
              </button>
            </div>
          </form>

          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div>
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <LayoutDashboard className="h-4 w-4 text-emerald-600" />
                Broker Live Dashboard
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Monitor live drop-off stages, buyer click intent, upcoming visits, and take over WhatsApp chats in real time.
              </p>
            </div>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Open Broker Dashboard →
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
