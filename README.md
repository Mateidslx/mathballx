# 🚀 Mathball v6.0-PRO (Automation Engine)

Professional grade engine for generating hyper-satisfying social media footage. Precision-timed (60s) and optimized for headless browser recording.

## 🛠️ Automation Suite (v6.0)

This version is designed for fully autonomous video production.

### 1. Headless Setup
Install the automation dependencies:
```bash
pip install -r automation/requirements.txt
playwright install
```

### 2. Automatic Recording
Ensure your local dev server is running (`npm run dev`), then run the recorder:
```bash
# Record all modes in batch
python automation/recorder.py

# Record a specific mode (math, maze, emoji, color)
python automation/recorder.py math
```

### 🎮 Features
- **URL Parameters**: Control the engine via URL (e.g., `?mode=math&autoStart=true&production=true&bgm=true`).
- **Social Media Safe Zones**: Visual overlays to ensure your game content isn't blocked by TikTok/IG UI.
- **Scenario Engine**: Randomized viral math challenges for unique content every time.
- **BGM Support**: Auto-playing background music tracks.

## 📦 Traditional Mode
1. `npm install`
2. `npm run dev`
3. Use the **VIDEO STUDIO** button for manual recording.
