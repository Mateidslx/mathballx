import asyncio
import os
import time
from playwright.async_api import async_playwright

# Configuration
BASE_URL = os.getenv("DEV_SERVER_URL", "http://localhost:5173")  # Adjust to your dev server port
OUTPUT_DIR = os.getenv("OUTPUT_DIR", "./output")
SCENARIOS = ["math", "maze", "emoji", "color"]

async def record_video(mode, duration=65):
    """
    Launches a headless browser, navigates to a specific game mode,
    and records the 9:16 vertical video.
    """
    async with async_playwright() as p:
        # Launch browser with recording enabled
        browser = await p.chromium.launch(headless=True)
        
        # Setup recording folder
        if not os.path.exists(OUTPUT_DIR):
            os.makedirs(OUTPUT_DIR)
            
        context = await browser.new_context(
            viewport={'width': 1080, 'height': 1920},
            record_video_dir=OUTPUT_DIR,
            record_video_size={'width': 1080, 'height': 1920}
        )
        
        page = await context.new_page()
        
        # Build URL with automation parameters
        # autoStart=true: starts game immediately
        # production=true: hides UI, leaves only 9:16 canvas
        # bgm=true: plays background music
        # safeZones=false: keep recording clean
        url = f"{BASE_URL}?mode={mode}&autoStart=true&production=true&bgm=true"
        
        print(f"🎬 Starting Recording: {mode}")
        await page.goto(url)
        
        # Wait for the game duration + buffer for transition/outro
        await asyncio.sleep(duration)
        
        # Close and save
        video_path = await page.video.path()
        await browser.close()
        
        # Rename the file for easier management
        final_filename = f"viral_{mode}_{int(time.time())}.webm"
        os.rename(video_path, os.path.join(OUTPUT_DIR, final_filename))
        print(f"✅ Video Saved: {final_filename}")

async def run_batch():
    """ Runs a batch recording of all viral modes """
    for mode in SCENARIOS:
        await record_video(mode)

if __name__ == "__main__":
    import sys
    
    # Run a single mode if specified, else run batch
    if len(sys.argv) > 1:
        mode_to_run = sys.argv[1]
        asyncio.run(record_video(mode_to_run))
    else:
        asyncio.run(run_batch())
