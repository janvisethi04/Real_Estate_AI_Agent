"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  IndianRupee,
  Layers,
  MapPin,
  Maximize2,
  PhoneCall,
  Scale,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import VoiceAgentWidget from "@/components/VoiceAgentWidget";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

interface Unit {
  id: string;
  title: string;
  bhk: number;
  carpet_area_sqft: number;
  price_lakhs: number;
  property_type: string;
  facing: string;
  furnishing: string;
  floor_plan_url: string;
  brochure_url?: string;
  project_name?: string;
  project_locality?: string;
  possession_status?: string;
  rera_id?: string;
  map_pin_url?: string;
}

interface Slot {
  slot_start: string;
  slot_end: string;
  label: string;
  available: boolean;
}

export default function BuyerPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;

  const [data, setData] = useState<any>(null);
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Filters
  const [typeFilter, setTypeFilter] = useState<string>("All");
  const [bhkFilter, setBhkFilter] = useState<string>("All");
  const [maxBudget, setMaxBudget] = useState<number>(200);

  // EMI Calculator
  const [priceLakhs, setPriceLakhs] = useState(78);
  const [downPct, setDownPct] = useState(20);
  const [rate, setRate] = useState(8.5);
  const [years, setYears] = useState(20);

  // Visit Booking
  const nextDays = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      return {
        iso: d.toISOString().slice(0, 10),
        day: d.toLocaleDateString("en-IN", { weekday: "short" }),
        dateNum: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      };
    });
  }, []);

  const [visitDate, setVisitDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [visitType, setVisitType] = useState<"in_person" | "google_meet">("in_person");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookedVisit, setBookedVisit] = useState<any>(null);
  const [handoffMsg, setHandoffMsg] = useState<string>("");
  const [toast, setToast] = useState<string>("");

  const emiTimerRef = useRef<any>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  }

  async function track(event_type: string, unit_id?: string, payload: Record<string, any> = {}) {
    if (!token) return;
    await fetch(`${API_URL}/api/buyer/${token}/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type, unit_id, payload }),
    }).catch(() => {});
  }

  useEffect(() => {
    if (!token) return;
    fetch(`${API_URL}/api/buyer/${token}`)
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        if (d.units?.length) {
          setSelectedUnit(d.units[0]);
          setPriceLakhs(Number(d.units[0].price_lakhs));
        }
        if (d.visits?.length) {
          setBookedVisit(d.visits[0]);
        }
        track("page_open");
      });
  }, [token]);

  useEffect(() => {
    setSelectedSlot("");
    fetch(`${API_URL}/api/visits/slots?target_date=${visitDate}`)
      .then((r) => r.json())
      .then((d) => setSlots(d.slots || []));
  }, [visitDate]);

  const filteredUnits: Unit[] = useMemo(() => {
    if (!data?.units) return [];
    return data.units.filter((u: Unit) => {
      if (typeFilter !== "All" && u.property_type !== typeFilter) return false;
      if (bhkFilter !== "All" && String(u.bhk) !== bhkFilter) return false;
      if (Number(u.price_lakhs) > maxBudget) return false;
      return true;
    });
  }, [data, typeFilter, bhkFilter, maxBudget]);

  const compareUnits: Unit[] = useMemo(() => {
    if (!data?.units) return [];
    return data.units.filter((u: Unit) => compareIds.includes(u.id));
  }, [data, compareIds]);

  const { monthlyEmi, totalInterestLakhs, principalLakhs } = useMemo(() => {
    const principal = priceLakhs * 100000 * (1 - downPct / 100);
    const r = rate / 12 / 100;
    const n = years * 12;
    const emi = r === 0 ? principal / n : (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    const totalPay = emi * n;
    return {
      monthlyEmi: Math.round(emi),
      principalLakhs: Math.round(principal / 10000) / 10,
      totalInterestLakhs: Math.round((totalPay - principal) / 10000) / 10,
    };
  }, [priceLakhs, downPct, rate, years]);

  function toggleCompare(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        showToast("You can compare up to 3 units at once");
        return prev;
      }
      return [...prev, id];
    });
  }

  async function handleBookVisit() {
    if (!selectedSlot) return;
    setBookingLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/visits/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyer_token: token,
          visit_type: visitType,
          slot_start: selectedSlot,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.detail || "Could not book slot");
        return;
      }
      setBookedVisit(d.visit);
      showToast("Visit confirmed! Calendar invite ready.");
      track("visit_cta", undefined, { visit_type: visitType });
    } finally {
      setBookingLoading(false);
    }
  }

  async function handleHandoff() {
    if (!data?.lead?.id) return;
    track("talk_broker");
    const res = await fetch(`${API_URL}/api/leads/${data.lead.id}/handoff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "buyer_requested_discount_or_legal" }),
    });
    const d = await res.json();
    const msg = d.in_working_hours
      ? "Senior Advisor notified! Expect a call within 15 minutes."
      : `Outside working hours — callback scheduled for ${new Date(d.scheduled_for).toLocaleString()}.`;
    setHandoffMsg(msg);
    showToast("Advisor callback requested");
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
          <p className="text-sm font-medium">Loading your personalized property portal...</p>
        </div>
      </div>
    );
  }

  const project = data.project;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Floor Plan Modal */}
      {previewUrl && (
        <div
          onClick={() => setPreviewUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="relative max-w-3xl rounded-2xl bg-white p-2 shadow-2xl">
            <button
              onClick={() => setPreviewUrl(null)}
              className="absolute right-4 top-4 rounded-full bg-slate-900/80 p-1.5 text-white hover:bg-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
            <img src={previewUrl} alt="Floor Plan" className="max-h-[80vh] rounded-xl object-contain" />
          </div>
        </div>
      )}

      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">Converse AI Realty</div>
              <div className="text-[11px] text-slate-500">Curated for {data.lead?.name || "Valued Buyer"}</div>
            </div>
          </div>
          <a
            href="#book-visit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            Book Visit / Meet
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 pt-6">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-7 text-white shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-200 ring-1 ring-white/15">
                <Sparkles className="h-3.5 w-3.5" />
                {data.projects?.length || 1} Curated Projects • RERA Verified
              </span>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                {project?.name} &amp; Matched Inventory
              </h1>
              <p className="text-sm text-slate-300">
                Compare Apartments, Luxury Villas, Penthouses &amp; Commercial spaces — calculate EMI and book an instant visit.
              </p>
            </div>
            <div className="flex flex-col items-end gap-3">
              <div className="rounded-2xl bg-white/10 px-4 py-3 text-right ring-1 ring-white/15">
                <div className="text-[11px] uppercase tracking-wider text-indigo-200">Lead Intent</div>
                <div className="text-lg font-bold">{data.lead?.score_label} Buyer</div>
              </div>
              {data.lead?.id && (
                <VoiceAgentWidget
                  leadId={data.lead.id}
                  onQualified={() => showToast("AI saved your preferences!")}
                />
              )}
            </div>
          </div>
        </section>

        {/* Smart Filters */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Type:</span>
              {["All", "Apartment", "Villa", "Penthouse", "Commercial"].map((t) => (
                <button
                  key={t}
                  onClick={() => setTypeFilter(t)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    typeFilter === t
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">BHK:</span>
              {["All", "1", "2", "3", "4"].map((b) => (
                <button
                  key={b}
                  onClick={() => setBhkFilter(b)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    bhkFilter === b
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {b === "All" ? "All" : `${b} BHK`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-slate-600">Max Budget: ₹{maxBudget}L</span>
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={maxBudget}
                onChange={(e) => setMaxBudget(Number(e.target.value))}
                className="w-28 accent-indigo-600"
              />
            </div>
          </div>
        </section>

        {/* Units Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Available Units ({filteredUnits.length})
            </h2>
            {compareIds.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                <Scale className="h-3.5 w-3.5" /> {compareIds.length} Selected to Compare
              </span>
            )}
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredUnits.map((u) => {
              const isSelected = selectedUnit?.id === u.id;
              const isCompared = compareIds.includes(u.id);
              const pricePerSqft = Math.round((Number(u.price_lakhs) * 100000) / u.carpet_area_sqft);

              return (
                <div
                  key={u.id}
                  onClick={() => {
                    setSelectedUnit(u);
                    setPriceLakhs(Number(u.price_lakhs));
                    track("floorplan_click", u.id, { title: u.title });
                  }}
                  className={`group cursor-pointer overflow-hidden rounded-2xl bg-white transition-all duration-200 ${
                    isSelected
                      ? "ring-2 ring-indigo-600 shadow-md"
                      : "ring-1 ring-slate-200 hover:-translate-y-0.5 hover:shadow-md"
                  }`}
                >
                  <div className="relative h-44 overflow-hidden bg-slate-100">
                    <img
                      src={u.floor_plan_url}
                      alt={u.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <span className="absolute left-3 top-3 rounded-lg bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white">
                      {u.property_type} • {u.bhk} BHK
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewUrl(u.floor_plan_url);
                      }}
                      className="absolute right-3 top-3 rounded-lg bg-white/90 p-1.5 text-slate-800 shadow hover:bg-white"
                      title="Expand Floor Plan"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="p-4">
                    <div className="text-xs font-medium text-indigo-600">
                      {u.project_name} • {u.project_locality}
                    </div>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900">{u.title}</h3>

                    <div className="mt-3 flex items-baseline justify-between">
                      <span className="text-xl font-extrabold text-emerald-700">₹{u.price_lakhs} L</span>
                      <span className="text-xs text-slate-500">₹{pricePerSqft.toLocaleString("en-IN")}/sq.ft</span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-[11px] text-slate-600">
                      <div>
                        <div className="font-semibold text-slate-900">{u.carpet_area_sqft}</div>
                        <div>sq.ft</div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">{u.facing}</div>
                        <div>Facing</div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">{u.furnishing}</div>
                        <div>Status</div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCompare(u.id);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          isCompared
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {isCompared ? <Check className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
                        {isCompared ? "Comparing" : "Compare"}
                      </button>
                      {u.brochure_url && (
                        <a
                          href={u.brochure_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          Brochure PDF →
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Side-by-Side Comparison */}
        {compareUnits.length >= 2 && (
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-indigo-200">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Scale className="h-5 w-5 text-indigo-600" /> Side-by-Side Comparison
              </h2>
              <button
                onClick={() => setCompareIds([])}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Clear All
              </button>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2">Spec</th>
                    {compareUnits.map((u) => (
                      <th key={u.id} className="py-2 font-bold text-slate-900">{u.title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2.5 text-slate-500">Price</td>
                    {compareUnits.map((u) => (
                      <td key={u.id} className="py-2.5 font-bold text-emerald-700">₹{u.price_lakhs} Lakhs</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-500">Carpet Area</td>
                    {compareUnits.map((u) => (
                      <td key={u.id} className="py-2.5">{u.carpet_area_sqft} sq.ft</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-500">Facing / Type</td>
                    {compareUnits.map((u) => (
                      <td key={u.id} className="py-2.5">{u.facing} • {u.property_type}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-slate-500">Possession</td>
                    {compareUnits.map((u) => (
                      <td key={u.id} className="py-2.5">{u.possession_status}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* EMI Calculator + Advisor */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <IndianRupee className="h-5 w-5 text-indigo-600" />
                Smart Home Loan EMI Calculator
              </div>
              {selectedUnit && (
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                  {selectedUnit.title}
                </span>
              )}
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div className="space-y-4 text-sm">
                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Property Price</span>
                    <span className="font-bold">₹{priceLakhs} Lakhs</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={200}
                    value={priceLakhs}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPriceLakhs(val);
                      clearTimeout(emiTimerRef.current);
                      emiTimerRef.current = setTimeout(() => {
                        track("emi_change", selectedUnit?.id, { priceLakhs: val });
                      }, 500);
                    }}
                    className="mt-1.5 w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Down Payment ({downPct}%)</span>
                    <span className="font-bold">₹{Math.round((priceLakhs * downPct) / 100)} L</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    value={downPct}
                    onChange={(e) => setDownPct(Number(e.target.value))}
                    className="mt-1.5 w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Tenure &amp; Rate</span>
                    <span className="font-bold">{years} Yrs @ {rate}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={30}
                    value={years}
                    onChange={(e) => setYears(Number(e.target.value))}
                    className="mt-1.5 w-full accent-indigo-600"
                  />
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl bg-slate-900 p-5 text-white">
                <div>
                  <div className="text-xs text-slate-400">Estimated Monthly EMI</div>
                  <div className="mt-1 text-3xl font-extrabold text-emerald-400">
                    ₹{monthlyEmi.toLocaleString("en-IN")}
                    <span className="text-sm font-normal text-slate-400"> / mo</span>
                  </div>
                </div>
                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="bg-indigo-500"
                      style={{
                        width: `${Math.round((principalLakhs / (principalLakhs + totalInterestLakhs)) * 100)}%`,
                      }}
                    />
                    <div className="flex-1 bg-amber-400" />
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Principal: ₹{principalLakhs}L</span>
                    <span>Interest: ₹{totalInterestLakhs}L</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="flex flex-col justify-between rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-5">
            <div>
              <div className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <MapPin className="h-5 w-5 text-rose-500" />
                Location Highlights &amp; Advisor
              </div>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                {project?.highlights?.map((h: string) => (
                  <li key={h} className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    {h}
                  </li>
                ))}
              </ul>
              <a
                href={selectedUnit?.map_pin_url || project?.map_pin_url}
                target="_blank"
                rel="noreferrer"
                onClick={() => track("map_view")}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <MapPin className="h-4 w-4 text-rose-600" />
                Open Google Maps Location
              </a>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-4">
              <button
                onClick={handleHandoff}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                <PhoneCall className="h-4 w-4" />
                Talk to Senior Broker (Negotiation / Legal)
              </button>
              {handoffMsg && <p className="mt-2 text-xs font-medium text-emerald-700">{handoffMsg}</p>}
            </div>
          </section>
        </div>

        {/* Book Site Visit or Google Meet */}
        <section id="book-visit" className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Calendar className="h-5 w-5 text-indigo-600" />
              Schedule In-Person Visit or Online Google Meet
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setVisitType("in_person")}
                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  visitType === "in_person"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" /> In-Person Visit
              </button>
              <button
                onClick={() => setVisitType("google_meet")}
                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  visitType === "google_meet"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Video className="h-3.5 w-3.5" /> Online Google Meet
              </button>
            </div>
          </div>

          {/* Date Pills */}
          <div className="mt-5 flex flex-wrap gap-2">
            {nextDays.map((d) => (
              <button
                key={d.iso}
                onClick={() => setVisitDate(d.iso)}
                className={`rounded-xl border px-4 py-2 text-center transition ${
                  visitDate === d.iso
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="text-[11px] font-medium uppercase">{d.day}</div>
                <div className="text-sm font-bold">{d.dateNum}</div>
              </button>
            ))}
          </div>

          {/* Time Slots */}
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {slots.map((s) => (
              <button
                key={s.slot_start}
                disabled={!s.available}
                onClick={() => setSelectedSlot(s.slot_start)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  !s.available
                    ? "cursor-not-allowed bg-slate-100 text-slate-400"
                    : selectedSlot === s.slot_start
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-indigo-400"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <button
            onClick={handleBookVisit}
            disabled={!selectedSlot || bookingLoading}
            className="mt-5 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {bookingLoading
              ? "Confirming..."
              : `Confirm ${visitType === "google_meet" ? "Google Meet" : "Site Visit"}`}
          </button>

          {bookedVisit && (
            <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm">
              <div className="font-bold text-emerald-900">
                Confirmed: {bookedVisit.visit_type === "google_meet" ? "Online Google Meet" : "In-Person Site Visit"}
              </div>
              <div className="mt-1 text-emerald-800">
                Advisor: {bookedVisit.rep_name} ({bookedVisit.rep_phone})
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                {bookedVisit.meet_link && (
                  <a
                    href={bookedVisit.meet_link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Video className="h-3.5 w-3.5" /> Join Google Meet
                  </a>
                )}
                {bookedVisit.map_pin_url && (
                  <a
                    href={bookedVisit.map_pin_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <MapPin className="h-3.5 w-3.5" /> Site Map Pin
                  </a>
                )}
                <a
                  href={`${API_URL}/api/visits/${bookedVisit.id}/ics`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  <Download className="h-3.5 w-3.5" /> Download .ics Invite
                </a>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
