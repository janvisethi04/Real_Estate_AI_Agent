"use client";

import { useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Building2,
  CheckCheck,
  ChevronRight,
  ExternalLink,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import VoiceAgentWidget from "@/components/VoiceAgentWidget";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

interface ChatMsg {
  id: string;
  sender: "ai" | "user";
  text: string;
  time: string;
  buyerUrl?: string;
}

export default function UserExperiencePage() {
  const [step, setStep] = useState<"instagram" | "form" | "whatsapp">("instagram");
  const [name, setName] = useState("Rohan Sharma");
  const [phone, setPhone] = useState("+919876543210");
  const [submitting, setSubmitting] = useState(false);

  const [leadId, setLeadId] = useState("");
  const [buyerToken, setBuyerToken] = useState("");
  const [buyerUrl, setBuyerUrl] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  async function submitIgForm(e: React.FormEvent) {
    e.preventDefault();
    if (!phone.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/api/leads/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, name, source: "instagram_ad", trigger_call: false }),
      });
      const data = await res.json();
      const lead = data.lead;
      if (lead) {
        setLeadId(lead.id);
        setBuyerToken(lead.buyer_token);
        const url = `/p/${lead.buyer_token}`;
        setBuyerUrl(url);
        setMessages([
          {
            id: "welcome-1",
            sender: "ai",
            text: `Namaste ${name}! Skyline Crest Residences (Sector 150, Noida) mein interest dikhane ke liye shukriya.\n\nBas 2 quick cheezein bata dein:\n1️⃣ Aapka approx budget & BHK (e.g. 3 BHK, ₹85L)?\n2️⃣ Hamare Voice AI Advisor aapko kab call karein — Abhi (Call Now), Shaam 5–7 PM, ya Kal 11 AM?`,
            time: nowTime(),
          },
        ]);
        setStep("whatsapp");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function sendWhatsapp(textToSend?: string) {
    const text = (textToSend || input).trim();
    if (!text || !buyerToken || sending) return;
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: "user", text, time: nowTime() },
    ]);
    setSending(true);
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);

    try {
      const res = await fetch(`${API_URL}/api/public/whatsapp-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buyer_token: buyerToken, message: text }),
      });
      const data = await res.json();
      if (data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            sender: "ai",
            text: data.reply,
            time: nowTime(),
            buyerUrl: `/p/${buyerToken}`,
          },
        ]);
      }
    } finally {
      setSending(false);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-100 px-4 py-6">
      {/* Step Indicator */}
      <div className="mb-4 flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200">
        <span className={step === "instagram" ? "text-pink-600 font-bold" : ""}>1. Instagram Ad</span>
        <span>→</span>
        <span className={step === "form" ? "text-indigo-600 font-bold" : ""}>2. IG Lead Form</span>
        <span>→</span>
        <span className={step === "whatsapp" ? "text-emerald-600 font-bold" : ""}>3. WhatsApp AI &amp; Voice</span>
      </div>

      {/* Mobile Device Frame */}
      <div className="relative h-[680px] w-full max-w-[390px] overflow-hidden rounded-[36px] border-[6px] border-slate-900 bg-white shadow-2xl">
        {/* STAGE 1 & 2: INSTAGRAM MOCKUP AD + LEAD FORM MODAL */}
        {(step === "instagram" || step === "form") && (
          <div className="flex h-full flex-col bg-white">
            {/* IG Top Bar */}
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="font-serif text-lg font-bold tracking-tight text-slate-900">Instagram</span>
              <div className="flex items-center gap-3 text-slate-700">
                <Heart className="h-5 w-5" />
                <MessageCircle className="h-5 w-5" />
              </div>
            </div>

            {/* IG Post Header */}
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 p-0.5">
                  <div className="flex h-full w-full items-center justify-center rounded-full bg-white">
                    <Building2 className="h-4 w-4 text-slate-800" />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">skylinecrest_realty</div>
                  <div className="text-[10px] text-slate-500">Sponsored • Sector 150, Noida</div>
                </div>
              </div>
              <MoreHorizontal className="h-4 w-4 text-slate-500" />
            </div>

            {/* IG Ad Creative */}
            <div className="relative flex-1 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-5 text-white">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                <Sparkles className="h-3 w-3" /> READY TO MOVE • RERA APPROVED
              </span>
              <h2 className="mt-4 text-2xl font-extrabold leading-tight">
                3 BHK Luxury Park-Facing Homes
              </h2>
              <p className="mt-2 text-xs text-slate-300">
                Starting ₹75 Lakhs* • 5 mins from Metro • 80% Home Loan Approved (SBI / HDFC)
              </p>
              <div className="mt-5 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl bg-white/10 p-2.5">
                  <div className="text-slate-300">Carpet Area</div>
                  <div className="font-bold">1,350 – 2,250 sq.ft</div>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <div className="text-slate-300">Possession</div>
                  <div className="font-bold text-emerald-300">Immediate (OC)</div>
                </div>
              </div>
            </div>

            {/* IG Sponsored CTA Bar */}
            <button
              onClick={() => setStep("form")}
              className="flex items-center justify-between bg-[#0095F6] px-4 py-3 text-xs font-bold text-white transition hover:bg-blue-600"
            >
              <span>Learn More — Get Floor Plans &amp; Price</span>
              <ChevronRight className="h-4 w-4" />
            </button>

            {/* IG Actions & Caption */}
            <div className="space-y-1.5 px-3.5 py-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex gap-3 text-slate-800">
                  <Heart className="h-5 w-5" />
                  <MessageCircle className="h-5 w-5" />
                  <Send className="h-5 w-5" />
                </div>
                <Bookmark className="h-5 w-5 text-slate-800" />
              </div>
              <div className="font-bold text-slate-900">1,482 likes</div>
              <div className="text-slate-700">
                <span className="font-bold">skylinecrest_realty</span> Book your private site visit or online Google Meet walkthrough today!
              </div>
            </div>

            {/* STAGE 2: IG INSTANT LEAD FORM BOTTOM SHEET */}
            {step === "form" && (
              <div className="absolute inset-0 z-20 flex items-end bg-black/50">
                <form
                  onSubmit={submitIgForm}
                  className="w-full rounded-t-3xl bg-white p-5 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-indigo-600" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">Skyline Crest Residences</div>
                        <div className="text-[10px] text-slate-500">Instant Lead Form</div>
                      </div>
                    </div>
                    <button type="button" onClick={() => setStep("instagram")}>
                      <X className="h-5 w-5 text-slate-400" />
                    </button>
                  </div>

                  <p className="mt-3 text-xs font-semibold text-slate-700">
                    Share your contact info to open WhatsApp AI &amp; receive floor plans:
                  </p>

                  <div className="mt-3 space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500">Full Name</label>
                      <input
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500">WhatsApp / Phone Number</label>
                      <input
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-xl bg-[#0095F6] py-3 text-sm font-bold text-white shadow hover:bg-blue-600 disabled:opacity-50"
                    >
                      {submitting ? "Opening WhatsApp..." : "Submit & Continue to WhatsApp"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* STAGE 3: WHATSAPP SCREEN */}
        {step === "whatsapp" && (
          <div className="flex h-full flex-col bg-[#EFEAE2]">
            {/* WhatsApp Header */}
            <div className="flex items-center justify-between bg-[#075E54] px-3 py-3 text-white">
              <div className="flex items-center gap-2.5">
                <button onClick={() => setStep("instagram")}>
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400/20 font-bold text-emerald-100">
                  AI
                </div>
                <div>
                  <div className="text-sm font-bold">ConverseAI Realty</div>
                  <div className="text-[10px] text-emerald-200">
                    {sending ? "typing..." : "online • Official AI Advisor"}
                  </div>
                </div>
              </div>
              {leadId && <VoiceAgentWidget leadId={leadId} compact />}
            </div>

            {/* Chat Messages */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3 py-2 shadow-sm ${
                      m.sender === "user"
                        ? "bg-[#D9FDD3] text-slate-900"
                        : "bg-white text-slate-900"
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>
                    {m.buyerUrl && (
                      <a
                        href={m.buyerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-2 font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                      >
                        <span>Open Personalized Buyer Page</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <div className="mt-1 flex items-center justify-end gap-1 text-[9px] text-slate-400">
                      <span>{m.time}</span>
                      {m.sender === "user" && <CheckCheck className="h-3 w-3 text-sky-500" />}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Reply Suggestion Chips */}
            <div className="flex gap-1.5 overflow-x-auto bg-[#F0F2F5] px-3 py-2">
              {[
                "3 BHK Noida, budget 85L, call Shaam 5-7 PM",
                "Call Now, 2 BHK chahiye 68L mein",
                "Kal 11 AM call karein, 4 BHK Penthouse",
              ].map((chip) => (
                <button
                  key={chip}
                  onClick={() => sendWhatsapp(chip)}
                  className="shrink-0 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* WhatsApp Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendWhatsapp();
              }}
              className="flex items-center gap-2 bg-[#F0F2F5] px-3 py-2.5"
            >
              <input
                className="flex-1 rounded-full bg-white px-4 py-2 text-xs text-slate-900 focus:outline-none"
                placeholder="Type your budget, BHK & call time..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button
                type="submit"
                disabled={sending}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#00A884] text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </div>

      {buyerUrl && (
        <div className="mt-3 text-xs text-slate-500">
          Live CRM synced! Open{" "}
          <a href="/" target="_blank" rel="noreferrer" className="font-bold text-indigo-600 underline">
            Broker URL
          </a>{" "}
          to watch updates in real time.
        </div>
      )}
    </main>
  );
}
