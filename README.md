# Deep Song Explorer 🎵🔍

A deep, tactically rich music exploration and analysis tool designed to satisfy the obsession of digging into the anatomy, creative process, and history of songs.

---

## 🧭 Project Roadmap

```mermaid
graph LR
    P1["Phase 1: Making-Of Dossier<br>(Articles, Interviews, Lore)<br>✅ LIVE"] --> P2["Phase 2: Lineage & Credits<br>(Discogs/WhoSampled/Personnel)"]
    P2 --> P3["Phase 3: Musical Anatomy<br>(Chords, Key, Arrangement)"]
    P3 --> P4["Phase 4: Stem Separation<br>(Demucs Audio Isolator)"]
```

### **Phase 1 & 1.2: Making-Of Dossier & Studio Sanctuary (Status: ✅ LIVE)**
- **Focus:** Curating deep-dive articles, studio session notes, oral histories, album timelines, and studio lineage.
- **Engine:** Dual-Tier Search (concurrent song deep dives + album retrospectives) via `ddgs` with zero API keys required.
- **Auto-Resolution:** MusicBrainz integration for canonical track correction (e.g. *"Paradise Circle"* → *"Paradise Circus"*) and studio album identification.
- **Album Context & Timeline:** Chronological discography timeline displaying 3 preceding and 3 successor studio albums with release dates and AllMusic ratings.
- **Studio Sanctuary & Heritage:** Recording facility and location, career narrative why chosen, prior landmark albums, contemporary era peers, and producer pedigree with milestone works.
- **Gen AI Chat Assistant:** Interactive terminal assistant grounded in the compiled dossier and scraped articles.

### **Phase 1.5: Web UI & Mobile PWA (Status: ✅ LIVE)**
- **Dashboard:** Dark-mode browser dashboard & standalone Mobile PWA powered by FastAPI and modern vanilla JavaScript.
- **Fast Disambiguation:** Mandatory album picker modal resolving multi-release tracks across studio albums, compilations, and EPs.
- **Caching Layer:** Sub-second instant cache hits for previously synthesized track dossiers.
- **1-Click Render Deploy:** Native `render.yaml` blueprint for automatic cloud hosting.

### **Phase 2: Lineage & Credits Engine (Inspired by Spotify SongDNA - Queued)**
- **Personnel & Credits:** Studio engineers, producers, session musicians, guest features via Discogs / MusicBrainz.
- **Sample Lineage:** WhoSampled integration tracing direct samples, covers, and who sampled the track.
- **Visual Lineage Graph:** Interactive tree showing musical family trees / influence chains.

### **Phase 3: Structural & Musical Anatomy (Queued)**
- Musical key, BPM, chord progressions, and arrangement visualizer (Intro / Verse / Chorus / Bridge / Outro).
- Audio feature extraction, time signatures, and lyrical motifs.

### **Phase 4: Interactive Stem Separation & Visualizer (Zenith Tier - Future)**
- AI stem separation (Vocals, Drums, Bass, Other) powered by local models (e.g., Demucs).
- Interactive multi-track player with individual stem solo/mute capabilities.

---

## 📂 Architecture

```text
Deep-Song-Explorer/
├── GEMINI.md               # Workspace rules & partner philosophy
├── README.md               # Project overview & roadmap
├── explore                 # Executable CLI launcher script
├── render.yaml             # Render cloud deployment blueprint
├── requirements.txt        # Minimal, zero-bloat dependencies
├── ideation/               # Feature briefs & inbox (interoperable with MMA)
│   └── done/               # Archived / completed feature briefs
├── data/
│   └── cache/              # Instant local cache for compiled dossiers (JSON)
├── song_explorer/          # Core Python package & web app
│   ├── web/                # Mobile PWA & Web dashboard (HTML, CSS, JS)
│   ├── server.py           # FastAPI backend & API endpoints
│   ├── cli.py              # Rich terminal interface & interactive prompt
│   ├── chat.py             # Interactive Gen AI Chat Assistant
│   ├── metadata/           # MusicBrainz resolver & AllMusic ratings
│   └── articles/           # Article finder, studio heritage & synthesizer
└── tests/                  # Automated unit and integration test suite
```

---

## 🚀 Quickstart & Usage

### Prerequisites
- Python 3.10+ (tested on Python 3.13)

### Installation
```bash
# 1. Create and activate virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install lightweight dependencies
pip install -r requirements.txt
```

### Running the Explorer

#### 1. Direct Command
Run `./explore` with the artist and song title:
```bash
./explore "Steely Dan" "Deacon Blues"
./explore "Fleetwood Mac" "Dreams"
./explore "Radiohead" "Paranoid Android"
```

#### 2. Interactive Mode
Run `./explore` with no arguments to get an interactive prompt:
```bash
./explore
# 👤 Enter Artist Name: 
# 🎵 Enter Song Title:  
```

#### 3. Bypass Local Cache
Forces a fresh web search and re-synthesis:
```bash
./explore "Steely Dan" "Deacon Blues" --no-cache
```

#### 4. Mobile PWA & Web Server
Launch the mobile web server locally:
```bash
./explore serve
```
Open `http://localhost:8000` in your browser. On mobile devices (iOS Safari or Android Chrome), tap **"Add to Home Screen"** to install as a standalone full-screen native-feeling app!

#### 5. Render 1-Click Cloud Deployment
The repository includes `render.yaml` for instant deployment on [Render](https://render.com):
- **Runtime:** Python 3
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn song_explorer.server:app --host 0.0.0.0 --port $PORT`
- **Env Vars (Optional):** `GEMINI_API_KEY` for Google Gemini AI (DuckDuckGo AI chat fallback is zero-config out-of-the-box).
