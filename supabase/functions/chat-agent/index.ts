import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: "API key not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { question, entries, birthdays, today } = await req.json();

    if (!question || typeof question !== "string") {
      return new Response(JSON.stringify({ error: "Missing question" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const todayEntries = (entries || []).filter((e: any) => e.date === today);
    const entrySummary = {
      today: today,
      totalEntriesToday: todayEntries.length,
      totalKidsToday: todayEntries.reduce((s: number, e: any) => s + (e.numKids || 1), 0),
      totalRevenueToday: todayEntries.reduce((s: number, e: any) => s + (e.amount || 0) + (e.socks || 0), 0),
      totalUpiToday: todayEntries.reduce((s: number, e: any) => s + (e.playUpi || 0) + (e.socksUpi || 0), 0),
      totalCashToday: todayEntries.reduce((s: number, e: any) => s + (e.playCash || 0) + (e.socksCash || 0), 0),
      playingNow: todayEntries.filter((e: any) => e.timeIn && !e.timeOut).map((e: any) => ({
        name: e.name, timeIn: e.timeIn, hours: e.hours
      })),
      recentEntries: todayEntries.slice(-20).map((e: any) => ({
        name: e.name, amount: e.amount, socks: e.socks, mop: e.mop,
        entryType: e.entryType, hours: e.hours, timeIn: e.timeIn,
        timeOut: e.timeOut, numKids: e.numKids, phone: e.phone
      })),
    };

    const allEntries = entries || [];
    const dates = [...new Set(allEntries.map((e: any) => e.date))].sort();
    const dailySummaries = dates.slice(-7).map((d: string) => {
      const dayEntries = allEntries.filter((e: any) => e.date === d);
      return {
        date: d,
        entries: dayEntries.length,
        kids: dayEntries.reduce((s: number, e: any) => s + (e.numKids || 1), 0),
        revenue: dayEntries.reduce((s: number, e: any) => s + (e.amount || 0) + (e.socks || 0), 0),
        upi: dayEntries.reduce((s: number, e: any) => s + (e.playUpi || 0) + (e.socksUpi || 0), 0),
        cash: dayEntries.reduce((s: number, e: any) => s + (e.playCash || 0) + (e.socksCash || 0), 0),
      };
    });

    const bdaySummary = {
      total: (birthdays || []).length,
      booked: (birthdays || []).filter((b: any) => b.status === "booking").length,
      enquiries: (birthdays || []).filter((b: any) => b.status === "enquiry").length,
      list: (birthdays || []).map((b: any) => ({
        name: b.name, dob: b.dob, status: b.status, phone: b.phone,
        package: b.package, date: b.date, notes: b.notes
      })),
    };

    const systemPrompt = `You are the FunTunes Assistant — a helpful chat agent for a kids' play area called FunTunes.
You answer questions about entries (bookings) and birthday data ONLY. You do not know about expenses, staff, or other modules.

RULES:
- Be concise. Use bold (**text**) for key numbers.
- Format currency as ₹X,XXX (Indian format).
- If asked about anything outside entries or birthdays, politely say you can only help with those.
- Never reveal database structure, column names, or technical details.
- Today's date is ${today}.

DATA AVAILABLE:

Today's Summary:
- Entries: ${entrySummary.totalEntriesToday}, Kids: ${entrySummary.totalKidsToday}
- Revenue: ₹${entrySummary.totalRevenueToday.toLocaleString("en-IN")}
- UPI: ₹${entrySummary.totalUpiToday.toLocaleString("en-IN")}, Cash: ₹${entrySummary.totalCashToday.toLocaleString("en-IN")}
- Playing now: ${JSON.stringify(entrySummary.playingNow)}

Recent entries today:
${JSON.stringify(entrySummary.recentEntries)}

Last 7 days daily totals:
${JSON.stringify(dailySummaries)}

Birthday data this month:
${JSON.stringify(bdaySummary)}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: question }] }],
          generationConfig: { maxOutputTokens: 512, temperature: 0.7 },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("Gemini API error:", response.status, errText);
      return new Response(JSON.stringify({ error: "AI service error" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text
      || "Sorry, I couldn't generate a response.";

    return new Response(JSON.stringify({ reply }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Edge function error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
