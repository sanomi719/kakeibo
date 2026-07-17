const expenseCategories = [
  "日用品費",
  "食費",
  "交通費",
  "教育費",
  "交際費",
  "娯楽費（アマプラ、ネトフリ、ディズニー＋）",
  "医療費",
  "車関係",
  "家賃／住宅費",
  "光熱費（電気・ガス・水道）",
  "通信費（スマホ・インターネットなど）",
  "保険費（生命保険・医療保険・車両保険など）",
  "貯金費／投資費",
  "保育料",
];

const incomeCategories = ["南収入", "裕介収入", "副収入"];
const apiBaseUrl = (window.KAKEIBO_API_BASE_URL || "").replace(/\/$/, "");

const form = document.querySelector("#entryForm");
const monthFilter = document.querySelector("#monthFilter");
const categoryInput = document.querySelector("#categoryInput");
const dateInput = document.querySelector("#dateInput");
const amountInput = document.querySelector("#amountInput");
const memoInput = document.querySelector("#memoInput");
const submitButton = document.querySelector("#submitButton");
const formStatus = document.querySelector("#formStatus");
const incomeTotal = document.querySelector("#incomeTotal");
const expenseTotal = document.querySelector("#expenseTotal");
const balanceTotal = document.querySelector("#balanceTotal");
const categoryBreakdown = document.querySelector("#categoryBreakdown");
const entriesBody = document.querySelector("#entriesBody");
const emptyMessage = document.querySelector("#emptyMessage");
const clearMonthButton = document.querySelector("#clearMonthButton");
const clearAllButton = document.querySelector("#clearAllButton");
const exportButton = document.querySelector("#exportButton");
const syncStatus = document.querySelector("#syncStatus");
const views = document.querySelectorAll("[data-view]");
const viewButtons = document.querySelectorAll("[data-view-button]");

let entries = [];

function setSyncStatus(message, state = "muted") {
  syncStatus.textContent = message;
  syncStatus.dataset.state = state;
}

function setFormStatus(message, state = "muted") {
  formStatus.textContent = message;
  formStatus.dataset.state = state;
}

function setSaving(isSaving) {
  submitButton.disabled = isSaving;
  submitButton.textContent = isSaving ? "保存中..." : "反映する";
}

async function requestJson(url, options = {}) {
  let response;

  try {
    response = await fetch(`${apiBaseUrl}${url}`, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch {
    if (location.protocol === "file:") {
      throw new Error("HTMLファイルを直接開いています。Renderの公開URLから開いてください。");
    }

    throw new Error("APIに接続できません。RenderのURL、デプロイ状態、環境変数を確認してください。");
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `通信に失敗しました。(${response.status})`);
  }

  if (response.status === 204) return null;
  return response.json();
}

async function loadEntries() {
  setSyncStatus("読み込み中...");

  try {
    const data = await requestJson("/api/entries");
    entries = data.map((entry) => ({
      ...entry,
      category: normalizeCategory(entry.category),
    }));
    setSyncStatus("Supabaseに保存中", "ok");
    render();
  } catch (error) {
    entries = [];
    setSyncStatus(error.message, "error");
    render();
  }
}

function formatCurrency(value) {
  return new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY",
    maximumFractionDigits: 0,
  }).format(value);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[character];
  });
}

function normalizeCategory(category) {
  return category === "通信費（スマホ・インターネットなど）※NHK"
    ? "通信費（スマホ・インターネットなど）"
    : category;
}

function toMonth(dateString) {
  return dateString.slice(0, 7);
}

function todayString() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function updateCategoryOptions() {
  const type = new FormData(form).get("type");
  const categories = type === "income" ? incomeCategories : expenseCategories;
  categoryInput.innerHTML = categories
    .map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`)
    .join("");
}

function getVisibleEntries() {
  return entries
    .filter((entry) => toMonth(entry.date) === monthFilter.value)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

function renderTotals(visibleEntries) {
  const income = visibleEntries
    .filter((entry) => entry.type === "income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const expense = visibleEntries
    .filter((entry) => entry.type === "expense")
    .reduce((sum, entry) => sum + entry.amount, 0);

  incomeTotal.textContent = formatCurrency(income);
  expenseTotal.textContent = formatCurrency(expense);
  balanceTotal.textContent = formatCurrency(income - expense);
  balanceTotal.style.color = income - expense < 0 ? "var(--red)" : "var(--blue)";
}

function renderBreakdown(visibleEntries) {
  const expenses = visibleEntries.filter((entry) => entry.type === "expense");
  const totals = new Map(expenseCategories.map((category) => [category, 0]));

  for (const entry of expenses) {
    totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.amount);
  }

  const maxAmount = Math.max(...totals.values(), 1);
  categoryBreakdown.innerHTML = [...totals.entries()]
    .map(([category, amount]) => {
      const width = Math.round((amount / maxAmount) * 100);
      return `
        <div class="breakdown-row">
          <div class="breakdown-name">${escapeHtml(category)}</div>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill" style="width: ${width}%"></div>
          </div>
          <div class="breakdown-amount">${formatCurrency(amount)}</div>
        </div>
      `;
    })
    .join("");
}

function renderTable(visibleEntries) {
  entriesBody.innerHTML = visibleEntries
    .map(
      (entry) => `
        <tr>
          <td><span class="pill ${entry.type}">${entry.type === "income" ? "収入" : "支出"}</span></td>
          <td>${escapeHtml(entry.category)}</td>
          <td>${escapeHtml(entry.date)}</td>
          <td class="amount">${formatCurrency(entry.amount)}</td>
          <td>${escapeHtml(entry.memo)}</td>
          <td><button class="delete-button" type="button" data-id="${entry.id}" aria-label="削除">×</button></td>
        </tr>
      `,
    )
    .join("");

  emptyMessage.hidden = visibleEntries.length > 0;
}

function render() {
  const visibleEntries = getVisibleEntries();
  renderTotals(visibleEntries);
  renderBreakdown(visibleEntries);
  renderTable(visibleEntries);
}

function setView(viewName, shouldUpdateHash = true) {
  const safeViewName = viewName === "summary" ? "summary" : "input";

  views.forEach((view) => {
    view.classList.toggle("active", view.dataset.view === safeViewName);
  });

  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.viewButton === safeViewName);
  });

  if (shouldUpdateHash) {
    history.replaceState(null, "", `#${safeViewName}`);
  }

  if (safeViewName === "input") {
    amountInput.focus();
  }
}

async function addEntry(event) {
  event.preventDefault();

  if (!form.reportValidity()) return;

  const formData = new FormData(form);
  const entry = {
    id: crypto.randomUUID(),
    type: formData.get("type"),
    category: categoryInput.value,
    date: dateInput.value,
    amount: Number(amountInput.value),
    memo: memoInput.value.trim(),
    createdAt: Date.now(),
  };

  setSyncStatus("保存中...");
  setFormStatus("保存中...");
  setSaving(true);

  try {
    const savedEntry = await requestJson("/api/entries", {
      method: "POST",
      body: JSON.stringify(entry),
    });

    entries.push({
      ...savedEntry,
      category: normalizeCategory(savedEntry.category),
    });
    setSyncStatus("Supabaseに保存中", "ok");
    setFormStatus("保存しました", "ok");
  } catch (error) {
    setSyncStatus(error.message, "error");
    setFormStatus(error.message, "error");
    setSaving(false);
    return;
  }

  monthFilter.value = toMonth(dateInput.value);
  amountInput.value = "";
  memoInput.value = "";
  memoInput.focus();
  setSaving(false);
  render();
}

async function deleteEntry(id) {
  setSyncStatus("削除中...");

  try {
    await requestJson(`/api/entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    entries = entries.filter((entry) => entry.id !== id);
    setSyncStatus("Supabaseに保存中", "ok");
  } catch (error) {
    setSyncStatus(error.message, "error");
    return;
  }

  render();
}

async function clearMonth() {
  const visibleCount = getVisibleEntries().length;
  if (visibleCount === 0) return;
  if (!confirm(`${monthFilter.value} の明細 ${visibleCount}件を削除しますか？`)) return;

  setSyncStatus("削除中...");

  try {
    await requestJson(`/api/entries?month=${encodeURIComponent(monthFilter.value)}`, {
      method: "DELETE",
    });
    entries = entries.filter((entry) => toMonth(entry.date) !== monthFilter.value);
    setSyncStatus("Supabaseに保存中", "ok");
  } catch (error) {
    setSyncStatus(error.message, "error");
    return;
  }

  render();
}

async function clearAll() {
  if (entries.length === 0) return;
  if (!confirm("すべての明細を削除しますか？")) return;

  setSyncStatus("削除中...");

  try {
    await requestJson("/api/entries", {
      method: "DELETE",
    });
    entries = [];
    setSyncStatus("Supabaseに保存中", "ok");
  } catch (error) {
    setSyncStatus(error.message, "error");
    return;
  }

  render();
}

function exportCsv() {
  const visibleEntries = getVisibleEntries();
  if (visibleEntries.length === 0) return;

  const header = ["種別", "項目", "日付", "金額", "内容"];
  const rows = visibleEntries.map((entry) => [
    entry.type === "income" ? "収入" : "支出",
    entry.category,
    entry.date,
    entry.amount,
    entry.memo,
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\n");

  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `家計簿_${monthFilter.value}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

document.querySelectorAll("input[name='type']").forEach((input) => {
  input.addEventListener("change", updateCategoryOptions);
});

viewButtons.forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.viewButton));
});

window.addEventListener("hashchange", () => {
  setView(location.hash.replace("#", ""), false);
});

form.addEventListener("submit", addEntry);
monthFilter.addEventListener("change", render);
clearMonthButton.addEventListener("click", clearMonth);
clearAllButton.addEventListener("click", clearAll);
exportButton.addEventListener("click", exportCsv);

entriesBody.addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");
  if (!button) return;
  deleteEntry(button.dataset.id);
});

const today = todayString();
dateInput.value = today;
monthFilter.value = toMonth(today);
updateCategoryOptions();
setView(location.hash.replace("#", "") || "input", false);
loadEntries();
