import json
import os
import sys

import av

_original_av_open = av.open


def compatible_av_open(*args, **kwargs):
    kwargs.pop("metadata_errors", None)
    return _original_av_open(*args, **kwargs)


av.open = compatible_av_open

from faster_whisper import WhisperModel


def main():
    if len(sys.argv) < 2:
        raise SystemExit("usage: transcribe.py <audio-file>")

    audio_path = sys.argv[1]
    model_size = os.environ.get("STT_MODEL_SIZE", "tiny")
    device = os.environ.get("STT_DEVICE", "cpu")
    compute_type = os.environ.get("STT_COMPUTE_TYPE", "int8")
    language = os.environ.get("STT_LANGUAGE") or None

    model = WhisperModel(model_size, device=device, compute_type=compute_type)
    segments, info = model.transcribe(
        audio_path,
        language=language,
        beam_size=1,
        vad_filter=True,
        condition_on_previous_text=False,
    )

    text = " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()
    print(json.dumps({
        "text": text,
        "language": info.language,
        "languageProbability": info.language_probability,
        "duration": info.duration,
    }))


if __name__ == "__main__":
    main()
