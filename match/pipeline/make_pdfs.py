# /// script
# requires-python = ">=3.11"
# dependencies = ["reportlab==4.2.5"]
# ///
"""Render the synthetic donor packets in cases.py to PDFs under match/docs/<case>/."""

from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import LETTER
from reportlab.pdfgen import canvas

from cases import CASES

OUT = Path(__file__).resolve().parent.parent / "docs"


def render(doc: dict, path: Path) -> None:
    c = canvas.Canvas(str(path), pagesize=LETTER)
    w, h = LETTER
    c.setTitle(doc["title"])
    c.setFillColor(HexColor("#b00020"))
    c.setFont("Helvetica-Bold", 9)
    c.drawString(54, h - 40, "SYNTHETIC DEMO DOCUMENT - FICTIONAL PEOPLE AND ORGANIZATIONS - NOT MEDICAL ADVICE")
    c.setFillColor(HexColor("#222222"))
    c.setFont("Helvetica", 10)
    c.drawString(54, h - 70, doc["issuer"])
    c.setFont("Helvetica-Bold", 16)
    c.drawString(54, h - 96, doc["title"])
    c.setStrokeColor(HexColor("#999999"))
    c.line(54, h - 108, w - 54, h - 108)
    y = h - 136
    for label, value in doc["lines"]:
        c.setFont("Helvetica-Bold", 10)
        c.drawString(54, y, label)
        c.setFont("Helvetica", 10)
        c.drawString(250, y, value)
        y -= 22
    if doc["footer"]:
        c.setFont("Helvetica-Oblique", 9)
        c.drawString(54, y - 16, doc["footer"])
    c.showPage()
    c.save()


def main() -> None:
    for case in CASES:
        d = OUT / case["id"]
        d.mkdir(parents=True, exist_ok=True)
        for doc in case["docs"]:
            render(doc, d / doc["file"])
    print(f"wrote PDFs to {OUT}")


if __name__ == "__main__":
    main()
