"""macOS integration test: synthesize two Danish sentences and transcribe real audio.

Requires the running API, downloaded model, FFmpeg, and macOS Sara voice.
All audio is generated in a temporary directory and deleted when the test ends.
"""
import json
import re
from pathlib import Path
import subprocess
import tempfile
import time
from api_smoke import upload


with tempfile.TemporaryDirectory(prefix="memo-synthetic-test-") as directory:
    root = Path(directory)
    examples = [
        ("Jeg børster mine tænder hver morgen.", "wav"),
        ("Jeg har bestilt en tid hos tandlægen på fredag.", "webm"),
        ("Jeg børster mine tænder hver morgen.", "m4a"),
        ("Jeg har bestilt en tid hos tandlægen på fredag.", "mp3"),
    ]
    transcripts = []
    for index, (sentence, extension) in enumerate(examples):
        original = root / f"speech-{index}.aiff"
        encoded = root / f"speech-{index}.{extension}"
        subprocess.run(["say", "-v", "Sara", "-o", str(original), sentence], check=True)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(original),
                        str(encoded)], check=True)
        start = time.monotonic()
        status, _, body = upload(encoded.read_bytes(), filename=encoded.name)
        assert status == 200, (status, body.decode())
        text = json.loads(body)["text"]
        print(f"{extension}: {text} ({time.monotonic() - start:.1f}s)", flush=True)
        # Speech recognition is approximate: verify relevant content, allowing a
        # small recognition error rather than requiring a verbatim fixed string.
        expected_words = set(re.findall(r"\w+", sentence.lower()))
        actual_words = set(re.findall(r"\w+", text.lower()))
        overlap = len(expected_words & actual_words) / len(expected_words)
        assert overlap >= 0.8, (sentence, text, overlap)
        transcripts.append(text)
    assert transcripts[0] != transcripts[1], "Different speech must produce different text."
print("Real Danish transcription passed for WAV, WebM, M4A, and MP3.")
