import json
from datetime import datetime, timedelta
import random

def generate_metadata(days=7):
    channels = {
        "Combat Chiffres": {
            "titles": [
                "Can THE BREAKER Destroy {boss} in 60s? ⚽️🔥",
                "ULTIMATE MATH BATTLE: {attacker} vs {boss} 📈",
                "SATISFYING NUMBERS: Breaking {boss}! ✨",
                "99% FAIL: Can we break {boss}? 🧠",
                "BEYOND INFINITY: {boss} is GOING DOWN! 🚀"
            ],
            "tags": ["math", "satisfying", "numbers", "gaming", "shorts"],
            "bosses": ["INFINITY", "SINGULARITY", "OMEGA", "PI", "CHAOS", "googol"]
        },
        "Viral Games": {
            "titles": [
                "ONLY 1% CAN FIND THE ODD ONE! 🕵️‍♂️",
                "COLOUR BLIND TEST: Level {level} 🌈",
                "IMPOSSIBLE MAZE: Can you find the exit? 🌀",
                "SPEED TEST: How fast are you? ⚡️",
                "SATISFYING GAMEPLAY: Relax your mind 🧘‍♂️"
            ],
            "tags": ["viral", "puzzle", "test", "satisfying", "gameplay"],
            "levels": ["Extreme", "Insane", "Impossible", "God Mode"]
        }
    }

    metadata = []
    start_date = datetime.now()

    for day in range(days):
        current_date = start_date + timedelta(days=day)
        
        # 10 videos per day per channel
        for i in range(10):
            # Channel 1: Math Combat
            boss = random.choice(channels["Combat Chiffres"]["bosses"])
            title1 = random.choice(channels["Combat Chiffres"]["titles"]).format(boss=boss, attacker="THE BREAKER")
            metadata.append({
                "channel": "Combat Chiffres",
                "date": current_date.strftime("%Y-%m-%d"),
                "time": f"{(10 + i):02d}:00", # Hourly from 10:00
                "title": title1,
                "tags": channels["Combat Chiffres"]["tags"],
                "mode": "math",
                "scenario": f"auto_{day}_{i}"
            })

            # Channel 2: Viral Games
            mode = random.choice(["maze", "emoji", "color"])
            level = random.choice(channels["Viral Games"]["levels"])
            title2 = random.choice(channels["Viral Games"]["titles"]).format(level=level)
            metadata.append({
                "channel": "Viral Games",
                "date": current_date.strftime("%Y-%m-%d"),
                "time": f"{(10 + i):02d}:30", # Hourly from 10:30
                "title": title2,
                "tags": channels["Viral Games"]["tags"],
                "mode": mode,
                "scenario": f"viral_{day}_{i}"
            })

    return metadata

if __name__ == "__main__":
    batch = generate_metadata(30) # Generate for 30 days
    with open("video_metadata.json", "w", encoding="utf-8") as f:
        json.dump(batch, f, indent=4, ensure_ascii=False)
    print(f"Successfully generated {len(batch)} metadata entries in video_metadata.json")
