import io, sys, wave
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1] / 'src/services/audio-processing-service'))
from main import process_wav

def test_processes_valid_wav():
    output=io.BytesIO()
    with wave.open(output,'wb') as wav:
        wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(16000); wav.writeframes((np.ones(1600)*1000).astype(np.int16).tobytes())
    processed, metadata=process_wav(output.getvalue())
    assert processed[:4] == b'RIFF'; assert metadata['sampleRate'] == 16000; assert 'normalization' in metadata['processingApplied']
