import express from "express";
import { createClient } from "@supabase/supabase-js";

const app = express();
const port = process.env.PORT || 3000;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tableName = "ledger_entries";
const allowedOrigin = process.env.ALLOWED_ORIGIN || "*";

if (!supabaseUrl || !supabaseKey) {
  console.warn("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for database access.");
}

const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

app.use((request, response, next) => {
  response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (request.method === "OPTIONS") {
    response.status(204).end();
    return;
  }

  next();
});

app.use(express.json());
app.use(express.static("."));

app.get("/api/health", (_request, response) => {
  response.json({
    ok: Boolean(supabase),
    supabaseConfigured: Boolean(supabaseUrl && supabaseKey),
  });
});

function normalizeEntry(row) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    date: row.entry_date,
    amount: row.amount,
    memo: row.memo,
    createdAt: new Date(row.created_at).getTime(),
  };
}

function ensureSupabase(response) {
  if (supabase) return true;
  response.status(500).json({ error: "Supabase is not configured." });
  return false;
}

app.get("/api/entries", async (_request, response) => {
  if (!ensureSupabase(response)) return;

  const { data, error } = await supabase
    .from(tableName)
    .select("id,type,category,entry_date,amount,memo,created_at")
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    response.status(500).json({ error: error.message });
    return;
  }

  response.json(data.map(normalizeEntry));
});

app.post("/api/entries", async (request, response) => {
  if (!ensureSupabase(response)) return;

  const { type, category, date, amount, memo } = request.body;
  const safeAmount = Number(amount);

  if (
    !["income", "expense"].includes(type) ||
    !category ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isInteger(safeAmount) ||
    safeAmount <= 0 ||
    !memo
  ) {
    response.status(400).json({ error: "入力内容を確認してください。" });
    return;
  }

  const { data, error } = await supabase
    .from(tableName)
    .insert({
      type,
      category,
      entry_date: date,
      amount: safeAmount,
      memo,
    })
    .select("id,type,category,entry_date,amount,memo,created_at")
    .single();

  if (error) {
    response.status(500).json({ error: error.message });
    return;
  }

  response.status(201).json(normalizeEntry(data));
});

app.delete("/api/entries/:id", async (request, response) => {
  if (!ensureSupabase(response)) return;

  const { error } = await supabase.from(tableName).delete().eq("id", request.params.id);

  if (error) {
    response.status(500).json({ error: error.message });
    return;
  }

  response.status(204).end();
});

app.delete("/api/entries", async (request, response) => {
  if (!ensureSupabase(response)) return;

  let query = supabase.from(tableName).delete();
  const month = request.query.month;

  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const firstDay = `${month}-01`;
    const nextMonth = new Date(`${firstDay}T00:00:00.000Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    query = query.gte("entry_date", firstDay).lt("entry_date", nextMonth.toISOString().slice(0, 10));
  } else {
    query = query.neq("id", "00000000-0000-0000-0000-000000000000");
  }

  const { error } = await query;

  if (error) {
    response.status(500).json({ error: error.message });
    return;
  }

  response.status(204).end();
});

app.listen(port, () => {
  console.log(`Kakeibo app is running on port ${port}`);
});
