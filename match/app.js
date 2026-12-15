import { evaluate, fmt, addDays, daysBetween } from "./rules.js";

const CASE_IDS = ["case-01", "case-02", "case-03"];
const STATE_LABEL = { ok: "Clear", warn: "Review", wait: "Waiting", block: "Blocker", info: "Note" };
const STATUS_LABEL = { ready: "Ready to start", waiting: "Waiting on items", blocked: "Blocked" };
const OWNER_ORDER = ["Clinic", "Lab", "Agency", "Intended parents"];
const usd = (n) => "USD " + Math.round(n).toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const state = { cases: [], active: 0, retrieval: {} };

async function load() {
  state.cases = await Promise.all(CASE_IDS.map((id) => fetch(`data/${id}.json`).then((r) => r.json())));
  for (const c of state.cases) state.retrieval[c.id] = c.planned_retrieval;
  document.getElementById("modelName").textContent = state.cases[0].model;
  const want = location.hash.slice(1);
  const i = CASE_IDS.indexOf(want);
  if (i >= 0) state.active = i;
  render();
}

function results() {
  return state.cases.map((c) => evaluate(c, state.retrieval[c.id]));
}

function render() {
  const el = document.activeElement;
  const focused = el?.id === "ret" ? "#ret" : el?.dataset.shift ? `[data-shift="${el.dataset.shift}"]` : el?.dataset.i ? `[data-i="${el.dataset.i}"]` : null;
  const all = results();
  renderKpis(all);
  renderList(all);
  renderDetail(state.cases[state.active], all[state.active]);
  if (focused) document.querySelector(focused)?.focus({ preventScroll: true });
}

function renderKpis(all) {
  const count = (s) => all.reduce((n, r) => n + r.checks.filter((c) => c.state === s).length, 0);
  const unquoted = all.reduce((n, r) => n + (r.fees ? Math.max(0, r.fees.total - r.fees.quoted) : 0), 0);
  const docs = state.cases.reduce((n, c) => n + c.docs.length, 0);
  document.getElementById("kpis").innerHTML = [
    [docs, "documents read"],
    [all.reduce((n, r) => n + r.total, 0), "checks run"],
    [count("block"), "blockers found"],
    [count("warn") + count("wait"), "items to review or chase"],
    [usd(unquoted), "charged but never quoted"],
  ].map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("");
}

function renderList(all) {
  const el = document.getElementById("caseList");
  el.innerHTML = state.cases.map((c, i) => {
    const r = all[i];
    const blocks = r.checks.filter((x) => x.state === "block").length;
    return `<button role="tab" class="case ${i === state.active ? "on" : ""}" aria-selected="${i === state.active}" data-i="${i}">
      <span class="st ${r.status}">${STATUS_LABEL[r.status]}</span>
      <strong>${esc(c.title)}</strong>
      <span class="meta">Retrieval ${fmt(state.retrieval[c.id])} · ${blocks} blocker${blocks === 1 ? "" : "s"}</span>
      <span class="bar"><i style="width:${(100 * r.done) / r.total}%"></i></span>
    </button>`;
  }).join("");
  el.querySelectorAll(".case").forEach((b) => b.addEventListener("click", () => {
    state.active = +b.dataset.i;
    history.replaceState(null, "", "#" + CASE_IDS[state.active]);
    render();
    if (matchMedia("(max-width: 900px)").matches) document.getElementById("detail").scrollIntoView({ behavior: "smooth" });
  }));
}

function evidenceHtml(ev) {
  if (!ev.length) return `<p class="none">No document supports this item.</p>`;
  return ev.map((e) => `<div class="ev"><q>${esc(e.quote)}</q><a href="${esc(e.doc.file)}" target="_blank" rel="noopener">${esc(e.doc.title)}&nbsp;↗</a></div>`).join("");
}

function renderDetail(c, r) {
  const retrieval = state.retrieval[c.id];
  const profile = c.docs.find((d) => d.doc_type === "donor_profile");
  const groups = [...new Set(r.checks.map((x) => x.group))];
  const groupHtml = groups.map((g) => {
    const rows = r.checks.filter((x) => x.group === g);
    const worst = ["block", "warn", "wait", "info", "ok"].find((s) => rows.some((x) => x.state === s));
    const open = worst !== "ok";
    return `<details class="grp" ${open ? "open" : ""}>
      <summary><span class="dot ${worst}"></span>${esc(g)}<span class="cnt">${rows.filter((x) => x.state === "ok").length}/${rows.length} clear</span></summary>
      ${rows.map((x) => `<details class="chk ${x.state}">
        <summary><span class="tag ${x.state}">${STATE_LABEL[x.state]}</span><span class="lbl">${esc(x.label)}</span><span class="det">${esc(x.detail)}</span></summary>
        <div class="src">
          <p class="rule">Rule: ${x.rule.url ? `<a href="${x.rule.url}" target="_blank" rel="noopener">${esc(x.rule.label)}&nbsp;↗</a>` : esc(x.rule.label)}</p>
          ${evidenceHtml(x.evidence)}
        </div>
      </details>`).join("")}
    </details>`;
  }).join("");

  const byOwner = OWNER_ORDER.map((o) => [o, r.actions.filter((a) => a.owner === o)]).filter(([, a]) => a.length);
  const actionsHtml = byOwner.length ? byOwner.map(([o, list]) => `<div class="own"><h4>${esc(o)}</h4><ul>${list.map((a) => `<li>${esc(a.text)}</li>`).join("")}</ul></div>`).join("")
    : `<p class="none">Nothing to chase. The physician can review the file for clearance.</p>`;

  let feesHtml = "";
  if (r.fees) {
    const max = Math.max(r.fees.total, r.fees.quoted);
    const over = r.fees.total > r.fees.quoted;
    feesHtml = `<section class="fees">
      <h3>What the family will pay</h3>
      <div class="fbar"><span>Signed quote</span><div><i class="q" style="width:${(100 * r.fees.quoted) / max}%"></i></div><b>${usd(r.fees.quoted)}</b></div>
      <div class="fbar"><span>Invoiced</span><div><i class="${over ? "over" : "q"}" style="width:${(100 * r.fees.total) / max}%"></i></div><b>${usd(r.fees.total)}</b></div>
      <table><tbody>${r.fees.lines.map((f) => `<tr><td>${esc(f.label)}</td><td>${usd(f.amount_usd)}</td></tr>`).join("")}</tbody></table>
      ${over ? `<p class="alert">${usd(r.fees.total - r.fees.quoted)} on this invoice was not in the quote the family signed.</p>` : ""}
    </section>`;
  }

  const age = Math.floor(daysBetween(profile.subject_dob, retrieval) / 365.25);
  document.getElementById("detail").innerHTML = `
    <header class="dh">
      <div>
        <span class="st ${r.status}">${STATUS_LABEL[r.status]}</span>
        <h2>${esc(c.title)}</h2>
        <p class="sub">${esc(c.story)}</p>
        <p class="facts">Matched ${fmt(c.matched_on)} · donor age ${age} at retrieval · ${c.docs.length} documents · ${r.done}/${r.total} checks clear</p>
      </div>
      <div class="date">
        <label for="ret">Planned retrieval</label>
        <div class="dctl">
          <button type="button" data-shift="-7" aria-label="−7d, one week earlier">−7d</button>
          <input type="date" id="ret" value="${retrieval}">
          <button type="button" data-shift="7" aria-label="+7d, one week later">+7d</button>
        </div>
        <span class="win">Infectious-disease draws must fall on or after ${fmt(r.windowStart)}</span>
      </div>
    </header>
    <div class="cols">
      <div class="checks">${groupHtml}</div>
      <div class="side">
        <section class="acts">
          <div class="ah"><h3>Next actions</h3><button type="button" id="copy" class="mini">Copy as message</button></div>
          ${actionsHtml}
        </section>
        ${feesHtml}
        <section class="docs">
          <h3>Documents in this file</h3>
          <ul>${c.docs.map((d) => `<li><a href="${esc(d.file)}" target="_blank" rel="noopener">${esc(d.title)}&nbsp;↗</a><span>${esc(d.issuer)}</span></li>`).join("")}</ul>
        </section>
      </div>
    </div>`;

  const input = document.getElementById("ret");
  input.addEventListener("change", () => { if (input.value) { state.retrieval[c.id] = input.value; render(); } });
  document.querySelectorAll("[data-shift]").forEach((b) => b.addEventListener("click", () => {
    state.retrieval[c.id] = addDays(state.retrieval[c.id], +b.dataset.shift);
    render();
  }));
  document.getElementById("copy").addEventListener("click", async (e) => {
    const text = [`${c.title} — retrieval planned ${fmt(retrieval)}`, `Status: ${STATUS_LABEL[r.status]}`, "",
      ...byOwner.flatMap(([o, list]) => [`${o}:`, ...list.map((a) => `- ${a.text}`), ""])].join("\n");
    try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; }
    catch { e.target.textContent = "Copy failed"; }
    setTimeout(() => (e.target.textContent = "Copy as message"), 1600);
  });
}

load();
