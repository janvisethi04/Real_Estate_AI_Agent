"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Download,
  IndianRupee,
  MapPin,
  PhoneCall,
  Video,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8110";

interface Unit {
  id: string;
  title: string;
  bhk: number;
  carpet_area_sqft: number;
  price_lakhs: number;
  floor_plan_url: string;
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
  const [priceLakhs, setPriceLakhs] = useState(78);
  const [downPct, setDownPct] = useState(20);
  const [rate, setRate] = useState(8.5);
  const [years, setYears] = useState(20);

  const [visitDate, setVisitDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [visitType, setVisitType] = useState<"in_person" | "google_meet">("in_person");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [bookingMsg, setBookingMsg] = useState<string>("");
  const [bookedVisit, setBookedVisit] = useState<any>(null);
  const [handoffMsg, setHandoffMsg] = useState<string>("");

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
    fetch(`${API_URL}/api/visits/slots?target_date=${visitDate}`)
      .then((r) => r.json())
      .then((d) => setSlots(d.slots || []));
  }, [visitDate]);

  const monthlyEmi = useMemo(() => {
    const principal = priceLakhs * 100000 * (1 - downPct / 100);
    const r = rate / 12 / 100;
    const n = years * 12;
    if (r === 0) return Math.round(principal / n);
    const emi = (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    return Math.round(emi);
  }, [priceLakhs, downPct, rate, years]);

  async function handleBookVisit() {
    if (!selectedSlot) return;
    setBookingMsg("");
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
      setBookingMsg(d.detail || "Could not book slot.");
      return;
    }
    setBookedVisit(d.visit);
    setBookingMsg("Visit confirmed! Calendar invite & details ready below.");
    track("visit_cta", undefined, { visit_type: visitType });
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
    setHandoffMsg(
      d.in_working_hours
        ? "Senior Advisor notified! Expect a call within 15 minutes."
        : `Outside working hours — callback scheduled for ${new Date(d.scheduled_for).toLocaleString()}.`
    );
  }

  if (!data) {
    return <div className="p-10 text-center text-slate-500">Loading your personalized buyer page...</div>;
  }

  const project = data.project;

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      {/* Header */}
      <section className="rounded-2xl bg-gradient-to-r from-indigo-600 to-slate-900 p-6 text-white shadow">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
              {project?.possession_status} • RERA: {project?.rera_id}
            </span>
            <h1 className="mt-2 text-2xl font-bold">{project?.name}</h1>
            <p className="text-sm text-slate-200">{project?.locality}, {project?.city}</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 text-right">
            <div className="text-xs text-slate-200">Prepared for</div>
            <div className="font-semibold">{data.lead?.name || "Valued Buyer"}</div>
          </div>
        </div>
      </section>

      {/* Matched Units */}
      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold text-slate-900">Shortlisted Floor Plans</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {data.units?.map((u: Unit) => (
            <div
              key={u.id}
              onClick={() => {
                setSelectedUnit(u);
                setPriceLakhs(Number(u.price_lakhs));
                track("floorplan_click", u.id, { title: u.title });
              }}
              className={`cursor-pointer rounded-xl border p-4 transition ${
                selectedUnit?.id === u.id
                  ? "border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="text-xs font-semibold text-indigo-600">{u.bhk} BHK • {u.carpet_area_sqft} sq.ft</div>
              <div className="mt-1 font-bold text-slate-900">{u.title}</div>
              <div className="mt-2 text-lg font-bold text-emerald-700">₹{u.price_lakhs} Lakhs</div>
              <img
                src={u.floor_plan_url}
                alt={u.title}
                className="mt-3 h-32 w-full rounded-lg object-cover"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Interactive EMI + Map */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <IndianRupee className="h-5 w-5 text-indigo-600" />
            Interactive EMI Calculator
          </div>
          <div className="mt-4 space-y-4 text-sm">
            <div>
              <div className="flex justify-between">
                <span>Property Price</span>
                <span className="font-semibold">₹{priceLakhs} Lakhs</span>
              </div>
              <input
                type="range"
                min={50}
                max={150}
                value={priceLakhs}
                onChange={(e) => {
                  setPriceLakhs(Number(e.target.value));
                  track("emi_change", selectedUnit?.id, { priceLakhs: Number(e.target.value) });
                }}
                className="mt-1 w-full accent-indigo-600"
              />
            </div>
            <div>
              <div className="flex justify-between">
                <span>Down Payment ({downPct}%)</span>
                <span className="font-semibold">₹{Math.round((priceLakhs * downPct) / 100)} Lakhs</span>
              </div>
              <input
                type="range"
                min={10}
                max={50}
                value={downPct}
                onChange={(e) => setDownPct(Number(e.target.value))}
                className="mt-1 w-full accent-indigo-600"
              />
            </div>
            <div>
              <div className="flex justify-between">
                <span>Tenure ({years} Years @ {rate}%)</span>
              </div>
              <input
                type="range"
                min={5}
                max={30}
                value={years}
                onChange={(e) => setYears(Number(e.target.value))}
                className="mt-1 w-full accent-indigo-600"
              />
            </div>
            <div className="rounded-xl bg-indigo-50 p-4 text-center">
              <div className="text-xs text-indigo-700">Estimated Monthly EMI</div>
              <div className="text-2xl font-bold text-indigo-900">
                ₹{monthlyEmi.toLocaleString("en-IN")} / mo
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <div>
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <MapPin className="h-5 w-5 text-emerald-600" />
              Location &amp; Senior Advisor
            </div>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              {project?.highlights?.map((h: string) => (
                <li key={h} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  {h}
                </li>
              ))}
            </ul>
            <a
              href={project?.map_pin_url}
              target="_blank"
              rel="noreferrer"
              onClick={() => track("map_view")}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <MapPin className="h-4 w-4 text-rose-600" />
              Open Google Maps Pin
            </a>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <button
              onClick={handleHandoff}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <PhoneCall className="h-4 w-4" />
              Talk to Senior Broker (Discount / Legal)
            </button>
            {handoffMsg && <p className="mt-2 text-xs font-medium text-emerald-700">{handoffMsg}</p>}
          </div>
        </section>
      </div>

      {/* Site Visit or Google Meet Booking */}
      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Calendar className="h-5 w-5 text-indigo-600" />
          Book Site Visit or Online Google Meet
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            onClick={() => setVisitType("in_person")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
              visitType === "in_person"
                ? "bg-indigo-600 text-white"
                : "border border-slate-300 text-slate-700"
            }`}
          >
            <MapPin className="h-4 w-4" /> In-Person Site Visit
          </button>
          <button
            onClick={() => setVisitType("google_meet")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
              visitType === "google_meet"
                ? "bg-indigo-600 text-white"
                : "border border-slate-300 text-slate-700"
            }`}
          >
            <Video className="h-4 w-4" /> Online Google Meet
          </button>
          <input
            type="date"
            value={visitDate}
            onChange={(e) => setVisitDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {slots.map((s) => (
            <button
              key={s.slot_start}
              disabled={!s.available}
              onClick={() => setSelectedSlot(s.slot_start)}
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                !s.available
                  ? "cursor-not-allowed bg-slate-100 text-slate-400"
                  : selectedSlot === s.slot_start
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-300 hover:border-indigo-400"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <button
          onClick={handleBookVisit}
          disabled={!selectedSlot}
          className="mt-4 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Confirm {visitType === "google_meet" ? "Google Meet" : "Site Visit"}
        </button>

        {bookingMsg && <p className="mt-2 text-sm font-medium text-emerald-700">{bookingMsg}</p>}

        {bookedVisit && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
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
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Video className="h-3.5 w-3.5" /> Join Google Meet
                </a>
              )}
              {bookedVisit.map_pin_url && (
                <a
                  href={bookedVisit.map_pin_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <MapPin className="h-3.5 w-3.5" /> Site Map Pin
                </a>
              )}
              <a
                href={`${API_URL}/api/visits/${bookedVisit.id}/ics`}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-900"
              >
                <Download className="h-3.5 w-3.5" /> Download .ics Invite
              </a>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
