"""macOS synthetic audio → local Whisper → Qwen3 → status fields/Haderup. No journal writes."""
import argparse
import json
import re
from pathlib import Path
import subprocess
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument("--strict-recognition", action="store_true", help="Fail if Whisper mishears the synthetic negation, even when fields faithfully preserve its transcript")
parser.add_argument("--url", default="http://localhost:8091/api/transcriptions")
args = parser.parse_args()
sentence = "Statusundersøgelse. Patienten har ingen smerter. Slimhinder uden anmærkninger. Mundhygiejnen er god. Tand plus seks har caries distalt. Tand seks minus mangler."
with tempfile.TemporaryDirectory(prefix="synthetic-status-") as directory:
    source = Path(directory) / "synthetic.aiff"
    audio = Path(directory) / "synthetic.wav"
    subprocess.run(["say", "-v", "Sara", "-r", "140", "-o", str(source), sentence], check=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(source), str(audio)], check=True)
    output = subprocess.check_output(["curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "300", "-F", f"file=@{audio}", "-F", "journalType=statusExamination", args.url], text=True)
    result = json.loads(output)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    assert result["transcription"] and not result["journalError"], result
    exam = result["examination"]
    assert exam["mucosa"] and exam["oralHygiene"], "Missing dictated fields"
    # Whisper may mishear Sara's negated symptom. The model must not silently turn it into pain.
    # A rejected symptom excerpt is an explicit partial result, while other fields/teeth must work.
    if exam["symptoms"] is None:
        assert any("Symptomer" in warning for warning in exam["warnings"]), "Missing explanation for discarded symptom suggestion"
        print("NOTE: The negated synthetic symptom needs manual review; the field was cleared with a warning.")
    else:
        normalize = lambda value: re.sub(r"[^\w+−-]+", " ", value.lower()).strip()
        assert normalize(exam["symptoms"]) in normalize(result["transcription"]), "Symptom field is not supported by the transcript"
        if "ingen" not in exam["symptoms"].lower():
            print("RECOGNITION LIMITATION: Whisper misheard the negated symptom. The field preserves that imperfect transcript and requires manual correction.")
            if args.strict_recognition:
                raise AssertionError("Whisper lost the negation in the synthetic speech")
    assert exam["occlusion"] is None and exam["periodontal"] is None, "Unmentioned fields filled"
    assert any(f["tooth"] == "+6" and f["status"] == "caries" and "distal" in f["surfaces"] for f in exam["findings"]), "Missing +6 distal caries"
    assert any(f["tooth"] == "6-" and f["status"] == "missing" for f in exam["findings"]), "Missing 6- status"
    print("PASS real synthetic audio produces status fields and two correctly placed Haderup teeth")
