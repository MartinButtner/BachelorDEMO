"""macOS: synthetic Danish audio through Whisper, then real Ollama structuring.

Use --expect-journal-error with a separately configured API to verify that
transcription survives an unavailable Ollama, without stopping the user's Ollama.
"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import api_smoke

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:8091/api/transcriptions")
parser.add_argument("--expect-journal-error", action="store_true")
args = parser.parse_args()
api_smoke.BASE_URL = args.url

with tempfile.TemporaryDirectory(prefix="memo-iteration2-test-") as directory:
    source = Path(directory) / "synthetic.aiff"
    audio = Path(directory) / "synthetic.wav"
    sentence = "Tand 26 har caries distalt. Der anlægges en kompositfyldning."
    subprocess.run(["say", "-v", "Sara", "-r", "145", "-o", str(source), sentence], check=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(source), str(audio)], check=True)
    status, _, body = api_smoke.upload(audio.read_bytes())
    assert status == 200, (status, body.decode())
    result = json.loads(body)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    assert result["transcription"] and result["text"] == result["transcription"]
    if args.expect_journal_error:
        assert result["journal"] is None and result["journalError"]
        assert "26" in result["transcription"]
        print("PASS: original Whisper transcription survives journal failure.")
    else:
        assert result["journalError"] is None
        assert result["journal"] == {
            "toothNumber": 26, "diagnosis": "caries", "surface": "distal", "treatment": "kompositfyldning"
        }, "Check the printed Whisper transcript and journal for recognition/extraction errors."
        print("PASS: synthetic audio → Whisper → Qwen3 → expected journal fields.")
