// Zygos Match readiness rules.
// The model extracts facts (match/data/*.json); these rules decide. Every flag names the rule that
// raised it, so a coordinator or physician can check the reasoning. Demo rules, not a medical device.

export const IDT_TESTS = [
  ["idt_hiv", "HIV-1/2"],
  ["idt_hbv", "Hepatitis B"],
  ["idt_hcv", "Hepatitis C"],
  ["idt_syphilis", "Syphilis"],
  ["idt_chlamydia", "Chlamydia trachomatis"],
  ["idt_gonorrhea", "Neisseria gonorrhoeae"],
];

export const SOURCES = {
  fda_tests: { label: "FDA 21 CFR 1271.85", url: "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-L/part-1271/subpart-C/section-1271.85" },
  fda_window: { label: "FDA 21 CFR 1271.80(b)", url: "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-L/part-1271/subpart-C/section-1271.80" },
  fda_screen: { label: "FDA 21 CFR 1271.75", url: "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-L/part-1271/subpart-C/section-1271.75" },
  asrm: { label: "ASRM donor guidance", url: "https://www.asrm.org/practice-guidance/practice-committee-documents/guidance-regarding-gamete-and-embryo-donation/" },
  clinic: { label: "Clinic policy (demo)", url: null },
};

const DAY = 86400000;
const d = (s) => new Date(s + "T12:00:00Z");
export const addDays = (s, n) => new Date(d(s).getTime() + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((d(b) - d(a)) / DAY);
export const fmt = (s) => d(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const usd = (n) => "USD " + n.toLocaleString("en-US");

function collect(caseData) {
  const items = {};
  for (const doc of caseData.docs) {
    for (const it of doc.items) {
      (items[it.check_id] ||= []).push({ ...it, doc });
    }
  }
  return items;
}

// Returns { status, checks:[{group,label,state,detail,rule,evidence:[{doc,quote}]}], actions:[], fees }
export function evaluate(caseData, retrieval) {
  const items = collect(caseData);
  const checks = [];
  const actions = [];
  const add = (group, label, state, detail, rule, ev = []) =>
    checks.push({ group, label, state, detail, rule, evidence: ev.map((e) => ({ doc: e.doc, quote: e.evidence })) });
  const first = (id) => (items[id] || [])[0];

  // Identity: every document that names the donor must agree with the profile.
  const profile = caseData.docs.find((x) => x.doc_type === "donor_profile");
  const mismatches = caseData.docs.filter((x) => x !== profile && x.subject_dob && x.subject_dob !== profile.subject_dob);
  if (mismatches.length) {
    for (const m of mismatches) {
      add("Identity", "Donor identity across documents", "block",
        `${m.title} lists ${m.subject_name}, DOB ${m.subject_dob}; the profile says ${profile.subject_name}, DOB ${profile.subject_dob}. Results on this report cannot be used until the lab confirms whose specimen it is.`,
        SOURCES.fda_tests, items.identity.filter((i) => i.doc === m || i.doc === profile));
      actions.push({ owner: "Lab", text: `Confirm specimen identity on "${m.title}" (DOB ${m.subject_dob} vs ${profile.subject_dob}); redraw if it cannot be confirmed.` });
    }
  } else {
    add("Identity", "Donor identity across documents", "ok", `${profile.subject_name}, DOB ${profile.subject_dob}, consistent on every document that names her.`, SOURCES.clinic, items.identity || []);
  }
  const age = Math.floor(daysBetween(profile.subject_dob, retrieval) / 365.25);
  add("Identity", "Donor age at retrieval", age >= 21 && age <= 34 ? "ok" : "warn",
    `${age} on ${fmt(retrieval)}. ASRM recommends donors aged 21 to 34.`, SOURCES.asrm, items.identity ? [items.identity[0]] : []);

  // Screening questionnaire.
  for (const [id, label] of [["medical_history", "Medical and family history"], ["risk_screening", "Risk-behavior screening"]]) {
    const it = first(id);
    add("Screening", label, it && it.status === "ok" ? "ok" : "block",
      it ? `${it.value}${it.date ? ", " + fmt(it.date) : ""}.` : "Not found in the packet.", SOURCES.fda_screen, it ? [it] : []);
  }

  // Infectious disease testing: required tests, non-reactive, specimen within 30 days of retrieval.
  const windowStart = addDays(retrieval, -30);
  let needsRedraw = false;
  for (const [id, label] of IDT_TESTS) {
    const it = first(id);
    if (!it) {
      add("Infectious disease", label, "block", "Not on the lab report. Required for oocyte donors.", SOURCES.fda_tests);
      needsRedraw = true;
      continue;
    }
    if (it.status !== "ok") {
      add("Infectious disease", label, "block", `${it.value}. Needs physician review before the donor can be used.`, SOURCES.fda_tests, [it]);
      continue;
    }
    if (it.date < windowStart) {
      add("Infectious disease", label, "warn",
        `${it.value}, but drawn ${fmt(it.date)}, ${daysBetween(it.date, retrieval)} days before retrieval (limit 30). Redraw on or after ${fmt(windowStart)}.`,
        SOURCES.fda_window, [it]);
      needsRedraw = true;
    } else {
      add("Infectious disease", label, "ok", `${it.value}, drawn ${fmt(it.date)} (${daysBetween(it.date, retrieval)} days before retrieval).`, SOURCES.fda_window, [it]);
    }
  }
  if (needsRedraw) actions.push({ owner: "Clinic", text: `Draw a full infectious-disease panel between ${fmt(windowStart)} and ${fmt(addDays(retrieval, -5))} so results are back before retrieval on ${fmt(retrieval)}.` });

  // Ovarian reserve.
  for (const [id, label] of [["amh", "AMH"], ["afc", "Antral follicle count"]]) {
    const it = first(id);
    if (!it) { add("Ovarian reserve", label, "block", "Not found in the packet.", SOURCES.clinic); continue; }
    const state = it.status === "ok" ? "ok" : it.status === "abnormal" ? "warn" : "info";
    add("Ovarian reserve", label, state, `${it.value}${state === "warn" ? ". Flag for the physician when planning stimulation." : "."}`, SOURCES.clinic, [it]);
  }

  // Genetics.
  const carrier = first("carrier_screen");
  if (!carrier) add("Genetics", "Expanded carrier screening", "block", "Not found in the packet.", SOURCES.asrm);
  else if (carrier.status === "abnormal") {
    const partner = first("partner_carrier_screen");
    add("Genetics", "Expanded carrier screening", "warn", `${carrier.value}.`, SOURCES.asrm, [carrier]);
    const ok = partner && partner.status === "ok";
    add("Genetics", "Sperm-source screen for the same gene", ok ? "ok" : "block",
      ok ? `${partner.value}.` : `The donor is a carrier, and the sperm source's result for the same gene is ${partner ? partner.value.toLowerCase() : "not in the packet"}. If both are carriers, each embryo has a 1 in 4 chance of the condition.`,
      SOURCES.asrm, partner ? [partner] : []);
    if (!ok) actions.push({ owner: "Clinic", text: "Order carrier screening of the sperm source for the donor's gene (CFTR) and book genetic counseling before stimulation starts." });
  } else add("Genetics", "Expanded carrier screening", carrier.status === "ok" ? "ok" : "wait", `${carrier.value}.`, SOURCES.asrm, [carrier]);
  const kar = first("karyotype");
  if (kar) {
    const state = kar.status === "ok" ? "ok" : kar.status === "pending" ? "wait" : "warn";
    add("Genetics", "Karyotype", state, `${kar.value}.`, SOURCES.asrm, [kar]);
    if (state === "wait") actions.push({ owner: "Lab", text: `Chase the karyotype result (${kar.value.toLowerCase()}).` });
  }

  // Psychological evaluation.
  const psy = first("psych_eval");
  if (!psy) { add("Psychological", "Donor psychological evaluation", "block", "Not found in the packet.", SOURCES.asrm); actions.push({ owner: "Agency", text: "Book the donor's psychological evaluation." }); }
  else if (psy.status === "pending") {
    add("Psychological", "Donor psychological evaluation", "wait", `${psy.value}.`, SOURCES.asrm, [psy]);
    actions.push({ owner: "Agency", text: `Send the psychological evaluation report after the ${fmt(psy.date)} appointment.` });
  } else add("Psychological", "Donor psychological evaluation", psy.status === "ok" ? "ok" : "warn", `${psy.value}, ${fmt(psy.date)}.`, SOURCES.asrm, [psy]);

  // Legal.
  for (const [id, label, owner] of [["agreement_donor_signed", "Donor agreement: donor signature", "Agency"], ["agreement_parents_signed", "Donor agreement: intended parents' signature", "Intended parents"]]) {
    const it = first(id);
    const ok = it && it.status === "ok";
    add("Legal and fees", label, ok ? "ok" : "block", it ? `${it.value}.` : "Not found in the packet.", SOURCES.clinic, it ? [it] : []);
    if (!ok) actions.push({ owner, text: `Collect the ${label.replace("Donor agreement: ", "")} on the donor agreement before stimulation medication is dispensed.` });
  }

  // Fees: invoiced lines vs the quote the parents signed.
  const feeDoc = caseData.docs.find((x) => x.quoted_total_usd != null);
  let fees = null;
  if (feeDoc) {
    const total = feeDoc.fee_lines.reduce((s, f) => s + f.amount_usd, 0);
    fees = { quoted: feeDoc.quoted_total_usd, total, lines: feeDoc.fee_lines, doc: feeDoc };
    const delta = total - feeDoc.quoted_total_usd;
    add("Legal and fees", "Charges match the signed quote", delta > 0 ? "warn" : "ok",
      delta > 0 ? `Invoice totals ${usd(total)}; the parents signed a quote for ${usd(feeDoc.quoted_total_usd)}. ${usd(delta)} was never quoted.` : `Charges total ${usd(total)}, the amount the parents signed for.`,
      SOURCES.clinic, feeDoc.fee_lines.map((f) => ({ ...f, doc: feeDoc })));
    if (delta > 0) actions.push({ owner: "Agency", text: `Explain or remove the ${usd(delta)} not in the signed quote before the parents are billed.` });
  }

  const has = (s) => checks.some((c) => c.state === s);
  const status = has("block") ? "blocked" : has("wait") || has("warn") ? "waiting" : "ready";
  const done = checks.filter((c) => c.state === "ok").length;
  return { status, checks, actions, fees, done, total: checks.length, windowStart };
}
