from io import BytesIO
import subprocess
import tempfile
import wave
import numpy as np
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import Response

app = FastAPI(title='Audio Processing Service')

def process_wav(raw: bytes) -> tuple[bytes, dict]:
    try:
        if not raw.startswith(b'RIFF'):
            with tempfile.NamedTemporaryFile(suffix='.input', delete=True) as source_file, tempfile.NamedTemporaryFile(suffix='.wav', delete=True) as target_file:
                source_file.write(raw); source_file.flush()
                subprocess.run(['ffmpeg', '-y', '-i', source_file.name, '-ac', '1', '-ar', '16000', target_file.name], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                raw = open(target_file.name, 'rb').read()
        with wave.open(BytesIO(raw), 'rb') as source:
            channels, width, rate, frames = source.getnchannels(), source.getsampwidth(), source.getframerate(), source.readframes(source.getnframes())
        if width != 2 or channels != 1:
            raise ValueError('Only mono 16-bit WAV is supported')
        samples = np.frombuffer(frames, dtype=np.int16).astype(np.float32)
        peak = max(float(np.max(np.abs(samples))), 1.0)
        normalized = np.clip(samples * (0.9 * 32767 / peak), -32768, 32767).astype(np.int16)
        output = BytesIO()
        with wave.open(output, 'wb') as target:
            target.setnchannels(1); target.setsampwidth(2); target.setframerate(rate); target.writeframes(normalized.tobytes())
        return output.getvalue(), {'sampleRate': rate, 'durationSeconds': round(len(samples) / rate, 2), 'processingApplied': ['normalization']}
    except (wave.Error, ValueError, ZeroDivisionError, OSError, subprocess.SubprocessError) as exc:
        raise HTTPException(400, str(exc)) from exc

@app.get('/health')
def health(): return {'status': 'healthy'}

@app.post('/internal/audio/process')
async def process(audio: UploadFile = File(...), x_memo_id: str | None = Header(default=None)):
    data, metadata = process_wav(await audio.read())
    return Response(data, media_type='audio/wav', headers={'X-Processing-Metadata': str(metadata), 'X-Memo-Id': x_memo_id or ''})
