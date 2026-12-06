import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Tool definitions for Gemini function calling
const tools = [{
  functionDeclarations: [
    {
      name: "query_entries",
      description: "Query play area entries/bookings. Returns customer name, amount, socks, payment splits (UPI/cash), kids count, time in/out, entry type, date.",
      parameters: {
        type: "OBJECT",
        properties: {
          start_date: { type: "STRING", description: "Start date YYYY-MM-DD" },
          end_date: { type: "STRING", description: "End date YYYY-MM-DD" },
          customer_name: { type: "STRING", description: "Filter by customer name (partial match)" },
          limit: { type: "INTEGER", description: "Max rows to return (default 100)" },
        },
        required: ["start_date", "end_date"],
      },
    },
    {
      name: "query_expenses",
      description: "Query daily cash expenses with amount, description, category, and payment mode.",
      parameters: {
        type: "OBJECT",
        properties: {
          start_date: { type: "STRING", description: "Start date YYYY-MM-DD" },
          end_date: { type: "STRING", description: "End date YYYY-MM-DD" },
        },
        required: ["start_date", "end_date"],
      },
    },
    {
      name: "query_monthly_expenses",
      description: "Query monthly recurring expenses (rent, electricity, etc) by month and year.",
      parameters: {
        type: "OBJECT",
        properties: {
          month: { type: "INTEGER", description: "Month number 1-12" },
          year: { type: "INTEGER", description: "Year e.g. 2026" },
        },
        required: ["month", "year"],
      },
    },
    {
      name: "query_staff",
      description: "Query staff list with name, phone, role, shift, pay details, join date, active status.",
      parameters: {
        type: "OBJECT",
        properties: {
          active_only: { type: "BOOLEAN", description: "If true, only active staff" },
        },
      },
    },
    {
      name: "query_attendance",
      description: "Query staff attendance records for a given month.",
      parameters: {
        type: "OBJECT",
        properties: {
          month: { type: "INTEGER", description: "Month 1-12" },
          year: { type: "INTEGER", description: "Year e.g. 2026" },
        },
        required: ["month", "year"],
      },
    },
    {
      name: "query_birthdays",
      description: "Query birthday CRM records with customer name, phone, status, package type, event date, notes.",
      parameters: {
        type: "OBJECT",
        properties: {
          status: { type: "STRING", description: "Filter by status: booking, enquiry, not_contacted" },
        },
      },
    },
    {
      name: "query_enquiries",
      description: "Query birthday/event enquiries with parent name, kid name, phone, preferred date, notes.",
      parameters: {
        type: "OBJECT",
        properties: {
          start_date: { type: "STRING", description: "Start date YYYY-MM-DD" },
          end_date: { type: "STRING", description: "End date YYYY-MM-DD" },
        },
        required: ["start_date", "end_date"],
      },
    },
    {
      name: "query_passes",
      description: "Query unlimited/hour passes with customer, phone, type, amount, start/expiry, hours remaining.",
      parameters: {
        type: "OBJECT",
        properties: {
          phone: { type: "STRING", description: "Filter by phone number" },
          active_only: { type: "BOOLEAN", description: "Only active non-expired passes" },
        },
      },
    },
    {
      name: "query_birthday_payments",
      description: "Query birthday party payment records.",
      parameters: {
        type: "OBJECT",
        properties: {
          customer_name: { type: "STRING", description: "Customer name to look up" },
        },
      },
    },
    {
      name: "add_entry",
      description: "Add a new play area entry/booking. Returns the created entry.",
      parameters: {
        type: "OBJECT",
        properties: {
          date: { type: "STRING", description: "Date YYYY-MM-DD (defaults to today)" },
          customer_name: { type: "STRING", description: "Customer/kid name" },
          amount: { type: "INTEGER", description: "Play amount in rupees" },
          socks: { type: "INTEGER", description: "Socks amount in rupees (default 0)" },
          play_upi: { type: "INTEGER", description: "Play amount paid via UPI" },
          play_cash: { type: "INTEGER", description: "Play amount paid via cash" },
          socks_upi: { type: "INTEGER", description: "Socks amount paid via UPI" },
          socks_cash: { type: "INTEGER", description: "Socks amount paid via cash" },
          num_kids: { type: "INTEGER", description: "Number of kids (default 1)" },
          hours: { type: "STRING", description: "Duration e.g. '1', '1.5', '2'" },
          phone: { type: "STRING", description: "Phone number" },
          entry_type: { type: "STRING", description: "Type: funzone, birthday, event (default funzone)" },
        },
        required: ["customer_name"],
      },
    },
    {
      name: "update_entry",
      description: "Update an existing entry by ID. Only pass fields that need changing.",
      parameters: {
        type: "OBJECT",
        properties: {
          id: { type: "INTEGER", description: "Entry ID to update" },
          customer_name: { type: "STRING", description: "New customer name" },
          amount: { type: "INTEGER", description: "New play amount" },
          socks: { type: "INTEGER", description: "New socks amount" },
          play_upi: { type: "INTEGER", description: "New UPI play amount" },
          play_cash: { type: "INTEGER", description: "New cash play amount" },
          socks_upi: { type: "INTEGER", description: "New UPI socks amount" },
          socks_cash: { type: "INTEGER", description: "New cash socks amount" },
          num_kids: { type: "INTEGER", description: "New kids count" },
          hours: { type: "STRING", description: "New duration" },
          time_in: { type: "STRING", description: "Check-in time HH:MM" },
          time_out: { type: "STRING", description: "Check-out time HH:MM" },
          phone: { type: "STRING", description: "New phone" },
        },
        required: ["id"],
      },
    },
    {
      name: "add_expense",
      description: "Add a daily cash expense.",
      parameters: {
        type: "OBJECT",
        properties: {
          date: { type: "STRING", description: "Date YYYY-MM-DD (defaults to today)" },
          amount: { type: "INTEGER", description: "Amount in rupees" },
          description: { type: "STRING", description: "What the expense was for" },
          category: { type: "STRING", description: "Category e.g. food, supplies, misc" },
          mop: { type: "STRING", description: "Payment mode: Cash or UPI (default Cash)" },
        },
        required: ["amount", "description"],
      },
    },
    {
      name: "add_enquiry",
      description: "Add a new birthday/event enquiry.",
      parameters: {
        type: "OBJECT",
        properties: {
          parent_name: { type: "STRING", description: "Parent's name" },
          kid_name: { type: "STRING", description: "Kid's name" },
          phone: { type: "STRING", description: "Phone number" },
          preferred_date: { type: "STRING", description: "Preferred event date YYYY-MM-DD" },
          num_kids: { type: "INTEGER", description: "Expected number of kids" },
          notes: { type: "STRING", description: "Additional notes" },
        },
        required: ["parent_name", "phone"],
      },
    },
  ],
}];

// Execute a tool call against Supabase
async function executeTool(sb: any, name: string, args: any): Promise<any> {
  const today = new Date().toISOString().slice(0, 10);

  switch (name) {
    case "query_entries": {
      let q = sb.from("entries").select("*")
        .gte("date", args.start_date).lte("date", args.end_date)
        .order("date", { ascending: false })
        .limit(args.limit || 100);
      if (args.customer_name) q = q.ilike("customer_name", `%${args.customer_name}%`);
      const { data, error } = await q;
      if (error) return { error: error.message };
      return { count: (data || []).length, entries: data || [] };
    }
    case "query_expenses": {
      const { data, error } = await sb.from("cash_expenses").select("*")
        .gte("date", args.start_date).lte("date", args.end_date)
        .order("date", { ascending: false });
      if (error) return { error: error.message };
      return { count: (data || []).length, expenses: data || [] };
    }
    case "query_monthly_expenses": {
      const { data, error } = await sb.from("monthly_expenses").select("*")
        .eq("month", args.month).eq("year", args.year);
      if (error) return { error: error.message };
      return { count: (data || []).length, expenses: data || [] };
    }
    case "query_staff": {
      let q = sb.from("staff").select("*").order("name");
      if (args.active_only) q = q.eq("active", true);
      const { data, error } = await q;
      if (error) return { error: error.message };
      return { count: (data || []).length, staff: data || [] };
    }
    case "query_attendance": {
      const mm = String(args.month).padStart(2, "0");
      const startDate = `${args.year}-${mm}-01`;
      const lastDay = new Date(args.year, args.month, 0).getDate();
      const endDate = `${args.year}-${mm}-${String(lastDay).padStart(2, "0")}`;
      const { data, error } = await sb.from("staff_attendance").select("*")
        .gte("date", startDate).lte("date", endDate).order("date");
      if (error) return { error: error.message };
      return { count: (data || []).length, attendance: data || [] };
    }
    case "query_birthdays": {
      let q = sb.from("birthday_crm").select("*");
      if (args.status) q = q.eq("status", args.status);
      const { data, error } = await q.limit(100);
      if (error) return { error: error.message };
      return { count: (data || []).length, birthdays: data || [] };
    }
    case "query_enquiries": {
      const { data, error } = await sb.from("enquiries").select("*")
        .order("created_at", { ascending: false }).limit(100);
      if (error) return { error: error.message };
      const filtered = (data || []).filter((r: any) => {
        const d = r.preferred_date || r.date;
        return d && d >= args.start_date && d <= args.end_date;
      });
      return { count: filtered.length, enquiries: filtered };
    }
    case "query_passes": {
      let q = sb.from("passes").select("*").order("created_at", { ascending: false }).limit(50);
      if (args.phone) q = q.eq("phone", args.phone);
      if (args.active_only) q = q.eq("active", true).gte("expiry_date", today);
      const { data, error } = await q;
      if (error) return { error: error.message };
      return { count: (data || []).length, passes: data || [] };
    }
    case "query_birthday_payments": {
      let q = sb.from("birthday_payments").select("*").order("payment_date");
      if (args.customer_name) q = q.ilike("customer_name", `%${args.customer_name}%`);
      const { data, error } = await q.limit(50);
      if (error) return { error: error.message };
      return { count: (data || []).length, payments: data || [] };
    }
    case "add_entry": {
      const timeIn = new Date().toTimeString().slice(0, 5);
      const row = {
        date: args.date || today,
        customer_name: args.customer_name || "",
        amount: args.amount || 0,
        socks: args.socks || 0,
        play_upi: args.play_upi || 0,
        play_cash: args.play_cash || 0,
        socks_upi: args.socks_upi || 0,
        socks_cash: args.socks_cash || 0,
        num_kids: args.num_kids || 1,
        hours: args.hours || "1",
        time_in: timeIn,
        time_out: "",
        phone: args.phone || "",
        entry_type: args.entry_type || "funzone",
        mop: (args.play_upi && args.play_cash) ? "UPI + Cash" : args.play_upi ? "UPI" : args.play_cash ? "Cash" : "UPI",
        socks_mop: (args.socks_upi && args.socks_cash) ? "UPI + Cash" : args.socks_upi ? "UPI" : args.socks_cash ? "Cash" : "",
      };
      const { data, error } = await sb.from("entries").insert(row).select();
      if (error) return { error: error.message };
      return { success: true, entry: data?.[0] };
    }
    case "update_entry": {
      const updates: any = {};
      if (args.customer_name !== undefined) updates.customer_name = args.customer_name;
      if (args.amount !== undefined) updates.amount = args.amount;
      if (args.socks !== undefined) updates.socks = args.socks;
      if (args.play_upi !== undefined) updates.play_upi = args.play_upi;
      if (args.play_cash !== undefined) updates.play_cash = args.play_cash;
      if (args.socks_upi !== undefined) updates.socks_upi = args.socks_upi;
      if (args.socks_cash !== undefined) updates.socks_cash = args.socks_cash;
      if (args.num_kids !== undefined) updates.num_kids = args.num_kids;
      if (args.hours !== undefined) updates.hours = args.hours;
      if (args.time_in !== undefined) updates.time_in = args.time_in;
      if (args.time_out !== undefined) updates.time_out = args.time_out;
      if (args.phone !== undefined) updates.phone = args.phone;
      if (Object.keys(updates).length === 0) return { error: "No fields to update" };
      const { data, error } = await sb.from("entries").update(updates).eq("id", args.id).select();
      if (error) return { error: error.message };
      return { success: true, entry: data?.[0] };
    }
    case "add_expense": {
      const row = {
        date: args.date || today,
        amount: args.amount || 0,
        description: args.description || "",
        category: args.category || "misc",
        mop: args.mop || "Cash",
      };
      const { data, error } = await sb.from("cash_expenses").insert(row).select();
      if (error) return { error: error.message };
      return { success: true, expense: data?.[0] };
    }
    case "add_enquiry": {
      const row = {
        parent_name: args.parent_name || "",
        kid_name: args.kid_name || "",
        phone: args.phone || "",
        preferred_date: args.preferred_date || null,
        num_kids: args.num_kids || 0,
        notes: args.notes || "",
        date: today,
      };
      const { data, error } = await sb.from("enquiries").insert(row).select();
      if (error) return { error: error.message };
      return { success: true, enquiry: data?.[0] };
    }
    default:
      return { error: "Unknown tool: " + name };
  }
}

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

    const systemPrompt = `You are the FunTunes Assistant — a smart agent for a kids' play area called FunTunes.
You have tools to query ALL business data and to add/update records. Use them to answer questions accurately.

RULES:
- Be concise and direct. Use bold (**text**) for key numbers.
- Format currency as ₹X,XXX (Indian number format).
- Always use tools to get real data before answering — never guess.
- Today's date is ${today}.
- For "today" questions, query with start_date and end_date both set to ${today}.
- For "yesterday", use the date before ${today}.
- For "this month", use the first and last day of the current month.
- When adding entries: ask for customer name and amount at minimum. Default to UPI payment, 1 kid, 1 hour, funzone type.
- When updating: first query to find the entry, confirm with the user, then update.
- You can add entries, expenses, and enquiries. You can update existing entries.
- You CANNOT delete anything.
- Never reveal database structure, column names, or technical details.
- If the user asks to delete something, politely say that's not supported through the agent.`;

    // Initial Gemini call
    let contents: any[] = [{ role: "user", parts: [{ text: question }] }];

    // Tool-use loop: up to 5 rounds
    for (let round = 0; round < 5; round++) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents,
            tools,
            generationConfig: { maxOutputTokens: 2048, temperature: 0.3 },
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
      const candidate = data.candidates?.[0];
      if (!candidate?.content?.parts) {
        const blocked = candidate?.finishReason;
        const promptFb = data.promptFeedback?.blockReason;
        return new Response(JSON.stringify({
          error: promptFb ? "Blocked: " + promptFb
            : blocked && blocked !== "STOP" ? "Blocked: " + blocked
            : "Empty response from AI"
        }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const parts = candidate.content.parts;

      // Check if Gemini wants to call tools
      const functionCalls = parts.filter((p: any) => p.functionCall);

      if (functionCalls.length === 0) {
        // Final text response
        const textPart = parts.find((p: any) => p.text);
        const reply = textPart?.text || "";
        if (!reply) {
          return new Response(JSON.stringify({ error: "Empty response from AI" }), {
            status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ reply }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Execute all tool calls and build response
      contents.push({ role: "model", parts });

      const toolResults: any[] = [];
      for (const fc of functionCalls) {
        const { name, args } = fc.functionCall;
        console.log("Tool call:", name, JSON.stringify(args));
        const result = await executeTool(sb, name, args || {});
        toolResults.push({
          functionResponse: { name, response: result },
        });
      }
      contents.push({ role: "user", parts: toolResults });
    }

    return new Response(JSON.stringify({ reply: "I ran out of steps trying to answer. Please simplify your question." }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Edge function error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
