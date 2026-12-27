# 🎵 Azure Tamil Pro

**Azure Tamil Pro** is a zero-dependency Tamil web music studio built with the **Azure Music Pro v2.0** design system and features.

## ✨ Features

- **19 Curated Tamil Songs** with verified movie, composer, singer, and year metadata.
- **Private Local MP3 / Folder Import (IndexedDB)** — Drag and drop your own legally owned MP3/M4A/WAV files anywhere onto the page. Filenames auto-match to the 19 tracks and stay **100% private in your browser** (never uploaded).
- **Local `music/` Folder Auto-Detection** — When running locally, drop matching MP3 files into `music/` (automatically excluded via `.gitignore`). See [`music/README.md`](./music/README.md) for the exact filenames.
- **Official Streaming Links** — One-click links on every track to listen legally on **YouTube Music**, **Spotify**, **JioSaavn**, and **Apple Music**.
- **Tanglish Synced Karaoke Lyrics** — Fetches live time-synced `.lrc` lyrics via the **LRCLIB API** and includes a built-in **Tamil Unicode → Tanglish transliteration engine** (`js/tanglish.js`) with a live **Tanglish / Original** toggle, click-to-seek, font sizing, sync offset (`±1s`), copy, and custom `.lrc` editor / file import.
- **3-Mode Web Audio Visualizer** — Frequency Bars, Smooth Waveform, and Glowing Radial Orb rendered on HTML5 `<canvas>`.
- **5-Band Graphic Equalizer + Presets** — `60Hz`, `230Hz`, `910Hz`, `3.6kHz`, `14kHz` with `Flat`, `Bass`, `Vocal`, `Lo-Fi`, `Electronic`, and `Night` presets.
- **Procedural Ambient Sound Mixer** — Layer *Soft Rain*, *Warm Brown Noise*, *Ocean Breeze*, and *Vinyl Warmth* directly under your music.
- **Deep Work Focus Suite** — Integrated Pomodoro Timer (`25m / 5m`) and Sleep Timer (`5–60 min`).
- **Playlists, Queue, Favorites, Stats & JSON Backup** — Full `localStorage` persistence with Export/Import.
- **6 Accent Themes** — Azure, Aurora, Sunset, Amethyst, Rose, and Midnight.
- **Full Keyboard Shortcuts & Zen Focus Mode** — Press `?` for shortcuts or `F` for full-screen Zen Mode.

## 🎶 Tracklist

1. **Nenjukulla Nee** — Vijay Prakash, Diwakar & Ajesh Ashok (*Vadacurry*, 2014 — Vivek–Mervin)
2. **Pattampoochi** — Sublahshini (*Vishwanath & Sons*, 2026 — G. V. Prakash Kumar)
3. **Aadungada** — Velmurugan (*Naadodigal*, 2009 — Sundar C. Babu)
4. **Vaa Senthaazhini** — Sid Sriram (*Adiyae*, 2023 — Justin Prabhakaran)
5. **Sidu Sidu** — Kapil Kapilan (*Romeo*, 2024 — Barath Dhanasekar)
6. **Kadhal Aasai** — Yuvan Shankar Raja & Sooraj Santhosh (*Anjaan*, 2014 — Yuvan Shankar Raja)
7. **Venmathi Venmathiye** — Roop Kumar Rathod & Tippu (*Minnale*, 2001 — Harris Jayaraj)
8. **Kan Irandil** — Naresh Iyer (*Uthama Puthiran*, 2010 — Vijay Antony)
9. **Yaaro En Nenjai** — Sagar & Sumangali (*Kutty*, 2010 — Devi Sri Prasad)
10. **Kannu Rendum (Ranga Raattinam)** — Priya Ramesh (*Kutty*, 2010 — Devi Sri Prasad)
11. **Venmegam** — Hariharan (*Yaaradi Nee Mohini*, 2008 — Yuvan Shankar Raja)
12. **Aagayam Theepidicha** — Pradeep Kumar (*Madras*, 2014 — Santhosh Narayanan)
13. **Aanaalum Indha Mayakkam** — Sathya Prakash (*10 Endrathukulla*, 2015 — D. Imman)
14. **Kurumugil** — Sai Vignesh (*Sita Ramam (Tamil)*, 2022 — Vishal Chandrashekar)
15. **Enthaaraa Enthaaraa** — Shadab Faridi & Chinmayi Sripada (*Thirumanam Enum Nikkah*, 2013 — Ghibran)
16. **Aval** — Pradeep Kumar & Priya Hemesh (*Manithan*, 2016 — Santhosh Narayanan)
17. **Aathadi Aathadi** — Bhavatharini, Tippu, Dhanush & Abhay Jodhpurkar (*Anegan*, 2014 — Harris Jayaraj)
18. **Thiruvizhannu Vandha** — Tippu, Gowri & Raja (*Jayam*, 2003 — R. P. Patnaik)
19. **Vizhi Moodi Yosithal** — Karthik (*Ayan*, 2009 — Harris Jayaraj)

## 🚀 Run Locally

```bash
python -m http.server 8000
```
Then open `http://localhost:8000`.

## © Copyright Notice

This repository contains **no copyrighted MP3 audio files or copyrighted song lyrics**. Users are encouraged to play songs through official licensed streaming platforms or by importing their own legally owned audio files locally.

Theme & core studio architecture adapted from **Azure Music Pro v2.0**.
