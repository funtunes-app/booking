// =============================================================================
// FunTunes API Layer — Supabase backend
// =============================================================================

if (!window.supabase || !window.supabase.createClient) {
  console.error("Supabase JS library not loaded — check the CDN script in index.html");
}
var supabaseClient = window.supabase && window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);

function _fmtTime12(t24) {
  if (!t24 || t24.indexOf(":") === -1) return t24 || "";
  var parts = t24.split(":");
  var h = parseInt(parts[0]), m = parts[1];
  var ap = h >= 12 ? "PM" : "AM";
  h = h % 12; if (h === 0) h = 12;
  return String(h).padStart(2, "0") + ":" + m + " " + ap;
}

function _rowToEntry(row) {
  return {
    id: row.id,
    date: row.date,
    customerName: row.customer_name,
    amount: row.amount,
    mop: row.mop,
    socks: row.socks,
    socksMop: row.socks_mop,
    playUpi: row.play_upi,
    playCash: row.play_cash,
    playBank: row.play_bank,
    socksUpi: row.socks_upi,
    socksCash: row.socks_cash,
    socksBank: row.socks_bank,
    numKids: row.num_kids,
    hours: row.hours,
    timeIn: row.time_in,
    timeOut: row.time_out,
    timing: row.timing,
    phone: row.phone,
    dob: row.dob,
    entryType: row.entry_type,
    createdAt: row.created_at,
  };
}

function _entryToRow(entry) {
  var timeIn = entry.timeIn || "";
  var timeOut = entry.timeOut || "";
  var timing = "";
  if (timeIn) timing = _fmtTime12(timeIn) + " to " + _fmtTime12(timeOut);
  return {
    date: entry.date || new Date().toISOString().slice(0, 10),
    customer_name: entry.customerName || "",
    amount: parseInt(entry.amount) || 0,
    mop: entry.mop || "",
    socks: parseInt(entry.socks) || 0,
    socks_mop: entry.socksMop || "",
    play_upi: parseInt(entry.playUpi) || 0,
    play_cash: parseInt(entry.playCash) || 0,
    play_bank: parseInt(entry.playBank) || 0,
    socks_upi: parseInt(entry.socksUpi) || 0,
    socks_cash: parseInt(entry.socksCash) || 0,
    socks_bank: parseInt(entry.socksBank) || 0,
    num_kids: parseInt(entry.numKids) || 1,
    hours: String(entry.hours || "1"),
    time_in: timeIn,
    time_out: timeOut,
    timing: timing,
    phone: entry.phone || "",
    dob: entry.dob || "",
    entry_type: entry.entryType || "funzone",
  };
}

var api = {
  readEntries: async function (year, month, day) {
    var mm = String(month).padStart(2, "0");
    var query = supabaseClient.from("entries").select("*");
    if (day && day !== "all") {
      query = query.eq("date", year + "-" + mm + "-" + String(day).padStart(2, "0"));
    } else {
      var startDate = year + "-" + mm + "-01";
      var lastDay = new Date(year, month, 0).getDate();
      var endDate = year + "-" + mm + "-" + String(lastDay).padStart(2, "0");
      query = query.gte("date", startDate).lte("date", endDate);
    }
    var { data, error } = await query.order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };
    return { success: true, data: (data || []).map(_rowToEntry) };
  },

  addEntry: async function (entry) {
    var row = _entryToRow(entry);
    var { data, error } = await supabaseClient
      .from("entries")
      .insert(row)
      .select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? _rowToEntry(data[0]) : null };
  },

  updateEntry: async function (id, entry) {
    var row = _entryToRow(entry);
    var { data, error } = await supabaseClient
      .from("entries")
      .update(row)
      .eq("id", id)
      .select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? _rowToEntry(data[0]) : null };
  },

  deleteEntry: async function (id) {
    var { error } = await supabaseClient
      .from("entries")
      .delete()
      .eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },

  readDateRange: async function (startDate, endDate) {
    var { data, error } = await supabaseClient.from("entries").select("*")
      .gte("date", startDate).lte("date", endDate)
      .order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };
    return { success: true, data: (data || []).map(_rowToEntry) };
  },

  listTabs: async function () {
    return { success: true, data: [] };
  },

  lookupPhone: async function (phone) {
    var { data, error } = await supabaseClient
      .from("entries")
      .select("customer_name, dob")
      .eq("phone", phone)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return { success: false, error: error.message };
    if (data && data.length > 0) {
      return { success: true, found: true, customerName: data[0].customer_name, dob: data[0].dob };
    }
    return { success: true, found: false };
  },

  getBirthdays: async function (month) {
    var mm = String(month).padStart(2, "0");
    var { data, error } = await supabaseClient
      .from("entries")
      .select("customer_name, phone, dob")
      .neq("dob", "")
      .like("dob", "%-" + mm + "-%")
      .order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };

    var seen = {};
    var results = [];
    (data || []).forEach(function(row) {
      if (!row.dob || row.dob.length < 10) return;
      var key = (row.customer_name || "").trim().toLowerCase() + "|" + row.dob;
      if (seen[key]) return;
      seen[key] = true;
      var parts = row.dob.split("-");
      results.push({
        key: key,
        kidName: row.customer_name || "",
        phone: row.phone || "",
        dob: row.dob,
        day: parseInt(parts[2]) || 1,
        month: parseInt(parts[1]) || month,
        year: parseInt(parts[0]) || 2020,
      });
    });

    results.sort(function(a, b) { return a.day - b.day; });

    try {
      var keys = results.map(function(r) { return r.key; });
      if (keys.length > 0) {
        var crmRes = await supabaseClient.from("birthday_crm").select("*").in("crm_key", keys);
        var crmMap = {};
        (crmRes.data || []).forEach(function(row) { crmMap[row.crm_key] = row; });
        results.forEach(function(r) {
          var saved = crmMap[r.key];
          if (saved) {
            r.status = saved.status || "not_contacted";
            r.notes = saved.notes || "";
            if (saved.phone) r.phone = saved.phone;
            if (saved.package) r.package = saved.package;
            if (saved.num_kids) r.numKids = saved.num_kids;
            if (saved.num_adults) r.numAdults = saved.num_adults;
            if (saved.services) r.services = saved.services;
            if (saved.inclusions) r.inclusions = saved.inclusions;
          }
        });
      }
    } catch(e) {}

    return { success: true, data: results };
  },

  searchBirthdays: async function (query) {
    var q = (query || "").trim();
    if (!q) return { success: true, data: [] };
    var { data, error } = await supabaseClient
      .from("entries")
      .select("customer_name, phone, dob")
      .neq("dob", "")
      .or("customer_name.ilike.%" + q + "%,phone.ilike.%" + q + "%")
      .order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };

    var seen = {};
    var results = [];
    (data || []).forEach(function(row) {
      if (!row.dob || row.dob.length < 10) return;
      var key = (row.customer_name || "").trim().toLowerCase() + "|" + row.dob;
      if (seen[key]) return;
      seen[key] = true;
      var parts = row.dob.split("-");
      results.push({
        key: key,
        kidName: row.customer_name || "",
        phone: row.phone || "",
        dob: row.dob,
        day: parseInt(parts[2]) || 1,
        month: parseInt(parts[1]) || 1,
        year: parseInt(parts[0]) || 2020,
      });
    });

    results.sort(function(a, b) { return a.month === b.month ? a.day - b.day : a.month - b.month; });

    try {
      var keys = results.map(function(r) { return r.key; });
      if (keys.length > 0) {
        var crmRes = await supabaseClient.from("birthday_crm").select("*").in("crm_key", keys);
        var crmMap = {};
        (crmRes.data || []).forEach(function(row) { crmMap[row.crm_key] = row; });
        results.forEach(function(r) {
          var saved = crmMap[r.key];
          if (saved) {
            r.status = saved.status || "not_contacted";
            r.notes = saved.notes || "";
            if (saved.phone) r.phone = saved.phone;
            if (saved.package) r.package = saved.package;
            if (saved.num_kids) r.numKids = saved.num_kids;
            if (saved.num_adults) r.numAdults = saved.num_adults;
            if (saved.services) r.services = saved.services;
            if (saved.inclusions) r.inclusions = saved.inclusions;
          }
        });
      }
    } catch(e) {}

    return { success: true, data: results };
  },

  updateBirthdayCall: async function (record) {
    try {
      var existing = {};
      var { data: prev } = await supabaseClient.from("birthday_crm").select("*").eq("crm_key", record.key).limit(1);
      if (prev && prev.length > 0) existing = prev[0];

      var row = {
        crm_key: record.key,
        status: record.status || existing.status || "not_contacted",
        notes: record.notes != null ? record.notes : (existing.notes || ""),
        phone: record.phone || existing.phone || "",
        package: record.package != null ? record.package : (existing.package || ""),
        num_kids: record.numKids != null ? String(record.numKids) : (existing.num_kids || ""),
        num_adults: record.numAdults != null ? String(record.numAdults) : (existing.num_adults || ""),
        services: record.services != null ? record.services : (existing.services || ""),
        inclusions: record.inclusions != null ? record.inclusions : (existing.inclusions || ""),
      };
      var { error } = await supabaseClient
        .from("birthday_crm")
        .upsert(row, { onConflict: "crm_key" });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch(e) {
      return { success: false, error: e.message };
    }
  },

  readExpenses: async function (startDate, endDate) {
    var query = supabaseClient.from("cash_expenses").select("*");
    if (startDate === endDate) {
      query = query.eq("date", startDate);
    } else {
      query = query.gte("date", startDate).lte("date", endDate);
    }
    var { data, error } = await query.order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  },

  addExpense: async function (expense) {
    var row = {
      date: expense.date || new Date().toISOString().slice(0, 10),
      amount: parseInt(expense.amount) || 0,
      description: expense.description || "",
      category: expense.category || "misc",
      mop: expense.mop || "Cash",
    };
    var { data, error } = await supabaseClient
      .from("cash_expenses").insert(row).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  deleteExpense: async function (id) {
    var { error } = await supabaseClient
      .from("cash_expenses").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },

  readMonthlyExpenses: async function (month, year) {
    var { data, error } = await supabaseClient
      .from("monthly_expenses").select("*")
      .eq("month", month).eq("year", year)
      .order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  },

  addMonthlyExpense: async function (expense) {
    var row = {
      month: parseInt(expense.month),
      year: parseInt(expense.year),
      category: expense.category || "misc",
      amount: parseInt(expense.amount) || 0,
      description: expense.description || "",
    };
    var { data, error } = await supabaseClient
      .from("monthly_expenses").insert(row).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  updateMonthlyExpense: async function (id, expense) {
    var row = {
      category: expense.category || "misc",
      amount: parseInt(expense.amount) || 0,
      description: expense.description || "",
    };
    var { data, error } = await supabaseClient
      .from("monthly_expenses").update(row).eq("id", id).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  deleteMonthlyExpense: async function (id) {
    var { error } = await supabaseClient
      .from("monthly_expenses").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },

  // ── Staff ──

  readStaff: async function () {
    var { data, error } = await supabaseClient
      .from("staff").select("*").order("name");
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  },

  addStaff: async function (staff) {
    var row = {
      name: staff.name || "",
      phone: staff.phone || "",
      role: staff.role || "Staff",
      shift: staff.shift || "morning",
      fixed_pay: parseInt(staff.fixed_pay) || 0,
      pro_rata_base: parseInt(staff.pro_rata_base) || 0,
      hours_per_shift: parseInt(staff.hours_per_shift) || 4,
      paid_holidays: parseInt(staff.paid_holidays) || 4,
      join_date: staff.join_date || null,
      active: staff.active !== false,
    };
    var { data, error } = await supabaseClient
      .from("staff").insert(row).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  updateStaff: async function (id, staff) {
    var row = {
      name: staff.name || "",
      phone: staff.phone || "",
      role: staff.role || "Staff",
      shift: staff.shift || "morning",
      fixed_pay: parseInt(staff.fixed_pay) || 0,
      pro_rata_base: parseInt(staff.pro_rata_base) || 0,
      hours_per_shift: parseInt(staff.hours_per_shift) || 4,
      paid_holidays: parseInt(staff.paid_holidays) || 4,
      join_date: staff.join_date || null,
      active: staff.active !== false,
    };
    var { data, error } = await supabaseClient
      .from("staff").update(row).eq("id", id).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  deleteStaff: async function (id) {
    var { error } = await supabaseClient.from("staff").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },

  // ── Attendance ──

  readAttendance: async function (month, year) {
    var mm = String(month).padStart(2, "0");
    var startDate = year + "-" + mm + "-01";
    var lastDay = new Date(year, month, 0).getDate();
    var endDate = year + "-" + mm + "-" + String(lastDay).padStart(2, "0");
    var { data, error } = await supabaseClient
      .from("staff_attendance").select("*")
      .gte("date", startDate).lte("date", endDate)
      .order("date");
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  },

  upsertAttendance: async function (record) {
    var row = {
      staff_id: parseInt(record.staff_id),
      date: record.date,
      status: record.status || "present",
      check_in: record.check_in || "",
      check_out: record.check_out || "",
      notes: record.notes || "",
    };
    var { data, error } = await supabaseClient
      .from("staff_attendance").upsert(row, { onConflict: "staff_id,date" }).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  deleteAttendance: async function (id) {
    var { error } = await supabaseClient.from("staff_attendance").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },

  addEnquiry: async function (enq) {
    var row = {
      parent_name: enq.parentName || "",
      kid_name: enq.kidName || "",
      phone: enq.phone || "",
      dob: enq.dob || null,
      preferred_date: enq.preferredDate || null,
      num_kids: parseInt(enq.numKids) || 0,
      notes: enq.notes || "",
      date: enq.date || new Date().toISOString().slice(0, 10),
    };
    var { data, error } = await supabaseClient
      .from("enquiries")
      .insert(row)
      .select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  listEnquiries: async function (month, year) {
    var mm = String(month).padStart(2, "0");
    var startDate = year + "-" + mm + "-01";
    var lastDay = new Date(year, month, 0).getDate();
    var endDate = year + "-" + mm + "-" + String(lastDay).padStart(2, "0");
    var { data, error } = await supabaseClient
      .from("enquiries")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return { success: false, error: error.message };
    var filtered = (data || []).filter(function(row) {
      var d = row.preferred_date || row.date;
      return d && d >= startDate && d <= endDate;
    });
    return { success: true, data: filtered };
  },

  // ── Birthday Payments ──

  listBirthdayPayments: async function (customerName, dob) {
    var { data, error } = await supabaseClient
      .from("birthday_payments")
      .select("*")
      .eq("customer_name", customerName)
      .eq("dob", dob)
      .order("payment_date", { ascending: true });
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  },

  addBirthdayPayment: async function (payment) {
    var { data, error } = await supabaseClient
      .from("birthday_payments")
      .insert({
        customer_name: payment.customerName || "",
        dob: payment.dob || "",
        detail: payment.detail || "",
        payment_date: payment.paymentDate || new Date().toISOString().slice(0, 10),
        amount: parseInt(payment.amount) || 0,
        mop: payment.mop || "",
      })
      .select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] };
  },

  deleteBirthdayPayment: async function (id) {
    var { error } = await supabaseClient
      .from("birthday_payments")
      .delete()
      .eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },

  // ── Passes ──

  getActivePass: async function (phone) {
    var today = new Date().toISOString().slice(0, 10);
    var { data, error } = await supabaseClient
      .from("passes")
      .select("*")
      .eq("phone", phone)
      .eq("active", true)
      .gte("expiry_date", today)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return { success: false, error: error.message };
    if (data && data.length > 0) {
      return { success: true, found: true, pass: data[0] };
    }
    return { success: true, found: false };
  },

  createPass: async function (pass) {
    var row = {
      phone: pass.phone || "",
      customer_name: pass.customer_name || "",
      pass_type: pass.pass_type || "10_hours",
      amount: parseInt(pass.amount) || 0,
      mop: pass.mop || "UPI",
      start_date: pass.start_date || new Date().toISOString().slice(0, 10),
      expiry_date: pass.expiry_date || "",
      hours_remaining: pass.hours_remaining != null ? parseFloat(pass.hours_remaining) : null,
      active: true,
    };
    var { data, error } = await supabaseClient
      .from("passes").insert(row).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  updatePass: async function (id, updates) {
    var { data, error } = await supabaseClient
      .from("passes").update(updates).eq("id", id).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data: data && data[0] ? data[0] : null };
  },

  listPasses: async function (phone) {
    var query = supabaseClient.from("passes").select("*")
      .order("created_at", { ascending: false });
    if (phone) query = query.eq("phone", phone);
    var { data, error } = await query.limit(50);
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  },
};
