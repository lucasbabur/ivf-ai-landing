# /// script
# requires-python = ">=3.11"
# dependencies = ["anthropic>=0.80", "pydantic>=2.8"]
# ///
"""Read every donor-packet PDF with Claude and save structured, evidence-quoted extractions.

The model only extracts. It never decides readiness: match/rules.js applies the checklist to
these extractions in the browser, so a coordinator can see which rule produced each flag.

Run from match/pipeline:  uv run extract.py        (uses `ant auth login` or ANTHROPIC_API_KEY)
Writes match/data/<case>.json.
"""

import base64
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import anthropic
from pydantic import BaseModel, Field

from cases import CASES

ROOT = Path(__file__).resolve().parent.parent
MODEL = "claude-opus-5-5"

CheckId = Literal[
    "identity", "medical_history", "risk_screening", "amh", "afc",
    "idt_hiv", "idt_hbv", "idt_hcv", "idt_syphilis", "idt_chlamydia", "idt_gonorrhea",
    "carrier_screen", "karyotype", "partner_carrier_screen", "psych_eval",
    "agreement_donor_signed", "agreement_parents_signed", "legal_counsel", "insurance",
]


class Item(BaseModel):
    check_id: CheckId
    value: str = Field(description="Result or status as written, e.g. 'Non-reactive', 'Pending'")
    status: Literal["ok", "abnormal", "pending", "missing", "info"]
    date: str | None = Field(description="ISO date that applies to this item (collection, signature, evaluation), else null")
    evidence: str = Field(description="Verbatim text from the document supporting this item")


class Fee(BaseModel):
    label: str
    amount_usd: float
    evidence: str


class Extraction(BaseModel):
    doc_type: Literal[
        "donor_profile", "ovarian_reserve", "infectious_disease", "genetic",
        "psych_eval", "intended_parent_intake", "legal_fees", "other",
    ]
    subject_name: str | None = Field(description="Name of the donor the document is about, exactly as written")
    subject_dob: str | None = Field(description="Date of birth as ISO date, exactly as written in the document")
    issuer: str
    items: list[Item]
    fee_lines: list[Fee] = Field(description="Every charged fee line; empty if the document has none")
    quoted_total_usd: float | None = Field(description="Total of a quote the intended parents signed, if stated")
    notes: list[str] = Field(description="Anything a donor coordinator should notice that no item captures")


SYSTEM = """You extract facts from documents in an egg-donor case file for a fertility clinic's donor coordinator.
Extract only what the document states. Never infer a result that is not written. Quote evidence verbatim.
Map each fact to the closest check_id:
- identity: legal name / DOB of the donor (use status info)
- medical_history, risk_screening: donor questionnaire and risk-behavior screening
- amh, afc: ovarian reserve values
- idt_*: infectious disease tests; one item per test; date = specimen collection date; ok = non-reactive / not detected
- carrier_screen: donor expanded carrier screening (abnormal if the donor is a carrier); karyotype likewise
- partner_carrier_screen: carrier screening of the sperm source; status missing if the document says it is not on file
- psych_eval: donor psychological evaluation (pending if only scheduled; date = evaluation or scheduled date)
- agreement_donor_signed / agreement_parents_signed: signatures on the donor agreement (pending if not yet signed)
- legal_counsel, insurance: independent counsel and donor complication insurance
Fee lines: every charged amount, including stipends; skip lines of USD 0. quoted_total_usd only for a quote the parents signed."""


def extract(client: anthropic.Anthropic, pdf: Path) -> dict:
    data = base64.standard_b64encode(pdf.read_bytes()).decode()
    resp = client.messages.parse(
        model=MODEL,
        max_tokens=16000,
        system=SYSTEM,
        output_config={"effort": "medium"},
        messages=[{
            "role": "user",
            "content": [
                {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": data}},
                {"type": "text", "text": "Extract this document."},
            ],
        }],
        output_format=Extraction,
    )
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        raise RuntimeError(f"{pdf.name}: no extraction (stop_reason={resp.stop_reason})")
    return resp.parsed_output.model_dump()


def main() -> None:
    client = anthropic.Anthropic()
    (ROOT / "data").mkdir(exist_ok=True)
    for case in CASES:
        docs = []
        for doc in case["docs"]:
            pdf = ROOT / "docs" / case["id"] / doc["file"]
            print("extracting", pdf.relative_to(ROOT))
            docs.append({"file": f"docs/{case['id']}/{doc['file']}", "title": doc["title"], **extract(client, pdf)})
        out = {
            "id": case["id"], "title": case["title"], "story": case["story"],
            "matched_on": case["matched_on"], "planned_retrieval": case["planned_retrieval"],
            "model": MODEL, "extracted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "docs": docs,
        }
        (ROOT / "data" / f"{case['id']}.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("done")


if __name__ == "__main__":
    main()
