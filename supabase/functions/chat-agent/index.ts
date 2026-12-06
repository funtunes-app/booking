import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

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
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: "Gemini API key not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(JSON.stringify({ error: "Supabase credentials not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { question } = await req.json();
    if (!question || typeof question !== "string") {
      return new Response(JSON.stringify({ error: "Missing question" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const today = new Date().toISOString().slice(0, 10);

    // Fetch last 14 days of entries (keeps response fast)
    const daysBack = new Date();
    daysBack.setDate(daysBack.getDate() - 14);
    const fromDate = daysBack.toISOString().slice(0, 10);

    const [entriesRes, bdayRes] = await Promise.all([
      sb.from("entries")
        .select("date, customer_name, amount, socks, play_upi, play_cash, socks_upi, socks_cash, num_kids, time_in, time_out, entry_type")
        .gte("date", fromDate)
        .order("date", { ascending: false })
        .limit(300),
      sb.from("birthday_crm")
        .select("customer_name, phone, status, package_type, event_date, notes")
        .limit(50),
    ]);

    const entries = entriesRes.data;
    const birthdays = bdayRes.data;

    const allEntries = entries || [];

    // Build daily summaries for each date
    const dateMap: Record<string, any[]> = {};
    allEntries.forEach((e: any) => {
      const d = e.date;
      if (!dateMap[d]) dateMap[d] = [];
      dateMap[d].push(e);
    });

    const dailySummaries = Object.keys(dateMap).sort().reverse().map(d => {
      const dayEntries = dateMap[d];
      return {
        date: d,
        entries: dayEntries.length,
        kids: dayEntries.reduce((s: number, e: any) => s + (e.num_kids || 1), 0),
        revenue: dayEntries.reduce((s: number, e: any) => s + (e.amount || 0) + (e.socks || 0), 0),
        upi: dayEntries.reduce((s: number, e: any) => s + (e.play_upi || 0) + (e.socks_upi || 0), 0),
        cash: dayEntries.reduce((s: number, e: any) => s + (e.play_cash || 0) + (e.socks_cash || 0), 0),
      };
    });

    // Today's details
    const todayEntries = dateMap[today] || [];
    const playingNow = todayEntries.filter((e: any) => e.time_in && !e.time_out);
    const todayDetails = todayEntries.map((e: any) => ({
      name: e.customer_name, amount: e.amount, socks: e.socks, mop: e.mop,
      type: e.entry_type, hours: e.hours, timeIn: e.time_in, timeOut: e.time_out,
      kids: e.num_kids, phone: e.phone,
      upi: (e.play_upi || 0) + (e.socks_upi || 0),
      cash: (e.play_cash || 0) + (e.socks_cash || 0),
    }));

    // Birthday summary
    const bdayList = (birthdays || []).map((b: any) => ({
      name: b.customer_name, phone: b.phone, status: b.status,
      package: b.package_type, eventDate: b.event_date, notes: b.notes,
    }));

    const todaySummary = dailySummaries.find(d => d.date === today) || { entries:0, kids:0, revenue:0, upi:0, cash:0 };

    const systemPrompt = `You are the FunTunes Assistant — a helpful chat agent for a kids' play area called FunTunes.
You answer questions about entries (bookings) and birthday data ONLY. You do not know about expenses, staff, or other modules.

RULES:
- Be concise and direct. Use bold (**text**) for key numbers.
- Format currency as ₹X,XXX (Indian number format with commas).
- Answer the EXACT question asked. If they ask about a specific date, give that date's data.
- If asked about anything outside entries or birthdays, politely say you can only help with those.
- Never reveal database structure, column names, or technical details.
- Today's date is ${today}.
- You have access to the last 30 days of real data from the database.

TODAY (${today}):
- Entries: ${todaySummary.entries}, Kids: ${todaySummary.kids}
- Revenue: ₹${todaySummary.revenue}, UPI: ₹${todaySummary.upi}, Cash: ₹${todaySummary.cash}
- Currently playing: ${playingNow.length > 0 ? playingNow.map((e: any) => e.customer_name).join(", ") : "none"}

TODAY'S ENTRIES:
${JSON.stringify(todayDetails)}

DAILY SUMMARIES (last 30 days):
${JSON.stringify(dailySummaries)}

BIRTHDAY DATA:
Booked: ${bdayList.filter((b: any) => b.status === "booking").length}
Enquiries: ${bdayList.filter((b: any) => b.status === "enquiry").length}
${JSON.stringify(bdayList)}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: question }] }],
          generationConfig: { maxOutputTokens: 1024, temperature: 0.3 },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("Gemini API error:", response.status, errText);
      return new Response(JSON.stringify({ error: "Gemini error: " + response.status }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!reply) {
      const blocked = data.candidates?.[0]?.finishReason;
      const promptFb = data.promptFeedback?.blockReason;
      console.error("Gemini empty reply:", JSON.stringify({ blocked, promptFb, candidates: data.candidates?.length }));
      return new Response(JSON.stringify({
        error: promptFb ? "Blocked by safety filter: " + promptFb
          : blocked && blocked !== "STOP" ? "Gemini blocked: " + blocked
          : "Gemini returned empty response"
      }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ reply }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Edge function error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
