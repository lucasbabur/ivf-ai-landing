# T1 report: Zygos landing page

- **Live URL:** https://lucasbabur.github.io/ivf-ai-landing/
- **Repo:** https://github.com/lucasbabur/ivf-ai-landing (public, Pages from `main` /)
- **Page commit:** `212b98d` (this report and the evidence are committed after it)
- **Project name:** Zygos (from the Greek for "yoke" or "pair", the root of *zygote*)

## Checks

| # | Check | Result |
|---|-------|--------|
| 1 | Live URL serves HTTP 200 | PASS. `HTTP/2 200`, and the title, "Millena Xavier" and "+25%" were found in the live HTML (`curl.txt`) |
| 2 | Live screenshots at 1440 and 375, full page, taken with agent-browser | PASS. `live-1440-full.png`, `live-1440-hero.png`, `live-375-full.png`, `live-375-hero.png`. I read all of them. |
| 3 | No horizontal overflow at 375; no console errors | PASS. `scrollWidth` is 375 at 375 wide and 1440 at 1440 wide. Console and page errors were empty at both widths (`browser-checks.txt`). |
| 4 | Copy has the 25% result and Millena's name; no placeholder text | PASS. grep found no lorem, TODO, example.com or mailto. "Millena Xavier" appears 3 times. |
| 5 | Independent Opus reviewer (fresh context, given only the screenshots and the brief) | **PASS in round 1** |

## Reviewer verdict summary
The reviewer passed the page on all three counts: beautiful, biotech and red-dominant. It also found every required section present and the copy honest. It raised five minor, non-blocking points:
1. The contact section is a message plus a button, with no real channel. The brief specifies this, and it is left as is.
2. The hero stat strip is weak next to +25%. Not changed.
3. There is too much vertical gap at 1440. Not changed.
4. "$$$ per cycle" looked cheap. **Fixed** by changing it to "Costly".
5. The small grey captions were low contrast. **Fixed** by lightening the `--dim` colour.

## Fixes I made during my own screenshot review
- The fixed nav showed up in the middle of full-page captures. It is now `position: sticky`.
- At 375 the hero text covered the cells animation and the scroll cue sat on top of the stats. The layout is now cells above and text below, and the scroll cue is hidden on mobile.
- The two cells merged into one blob. They now keep a minimum separation.

## Honesty notes
- The only result claimed is the 25% compatibility increase. The IVF context is phrased in general terms ("Fewer than half of IVF cycles…").
- The bar chart is labelled as illustrative of the relative +25%.
- The "pair score" readouts in the microscope graphic and the hero animation are UI decoration, not claimed results.
- There are no fake clinics, partners, citations or testimonials. The founder bio says only "founder".

# T4 report: Zygos 2.0 (Match + Lab platform), 2026-12-10

- **Why:** Millena's Dec 9 WhatsApp thesis (egg-donation coordination: fragmented market, hidden fees, gap between "family picks donor" and "clinic starts cycle"). Lucas chose both tracks at equal weight, published live.
- **Match demo** (`match/`, commit ae46c98): 18 synthetic donor PDFs → Claude Opus 5.5 extraction with verbatim evidence (`match/pipeline/extract.py`) → browser rules (`match/rules.js`: FDA 1271.80/.85 panel + 30-day window, ASRM age, carrier match, signatures, quote vs invoice). Retrieval date is adjustable and every window is recomputed.
- **Landing** (commit 0663c66): removed the unsupported "+25% compatibility" claim. The prototype's report shows the pair score has no interaction term. Lab now shows measured held-out metrics (sperm macro-F1 0.885, n=44; embryo AUC 0.854, n=279). Market numbers were checked against primary pages (SART 2023 sum 20,024; 21 CFR 1271.80(b)(1); Manchester/Cryos 2.5%).
- **Lab** (zygos-prototype 49e727f): `docs/COMPATIBILITY_STUDY.md`, an ICSI-pair study design with a joint-vs-additive kill criterion.
- **Checks:** live URLs 200 (index, match/, data JSON, rules.js, PDFs); no console errors; scrollWidth 1440/375 at both widths; screenshots read at 1440 and 375; live interaction verified (+7d on case 02 flips the panel to expired; items to chase go from 15 to 21). `evidence/t4-live-match-1440.png`.
