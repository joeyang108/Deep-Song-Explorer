# Result Accuracy, Search S/N Ratio & Temporal Anchoring

- **Date:** 2026-11-28T12:15:00-05:00
- **Author:** Joe & Antigravity (Vibe Coding Partner)
- **Target Repo:** joeyang108/Deep-Song-Explorer
- **Status:** Queued for Next Sprint

---

## 1. Problem Statement
While the Web UI flow and album disambiguation are functional, the underlying dossier data suffers from accuracy issues:
- **Search Noise:** Generic queries pull unrelated commercial links (e.g., stock market APIs for "Massive").
- **Temporal Bleed:** Scrapers match artist names without temporal constraints, pulling anecdotes from decades later (e.g., U2 *Songs of Surrender* [2023] appearing under *Love Is Blindness* [*Achtung Baby*, 1991]).
- **Studio Hallucination:** Relying purely on regex guessing from article text rather than verified database relationships.

## 2. Proposed Architecture & Solution
1. **Strict Search S/N Filters:**
   - Quoted exact-phrase queries: `"Artist" "Song" "Album" ("making of" OR studio OR "recorded at")`
   - Negative filters: `-stock -market -lyrics -chords`
2. **Temporal Window Constraint:**
   - Reject article excerpts discussing events beyond `release_year + 2` unless explicitly classified as historical retrospectives.
3. **MusicBrainz Ground Truth First:**
   - Query MusicBrainz recording/work relationships for verified studio location and production credits before pulling narrative color from web articles.
