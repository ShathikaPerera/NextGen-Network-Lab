"""Build the laptop and Pi asset trees from the bundled field recordings."""
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from .common import file_hash, write_json
from .challenge_assets import generate

TITLES = ("Ocean swell", "City lights", "Caucasus peaks")
LAB = Path(__file__).resolve().parent
MEDIA = LAB.parent / "media" / "field-v1"


def prepare(root=MEDIA):
    from PIL import Image
    import io

    sources = [LAB / f"scene{i}.mp4" for i in range(1, 4)]
    hashes = [file_hash(path) for path in sources]
    if root.exists():
        manifest = json.loads((root / "video/manifest.json").read_text())
        if hashes != [s["mp4_sha256"] for s in manifest["streams"]] or not (root / "challenge/manifest.json").is_file():
            raise RuntimeError("Field clips changed or cache incomplete. Move media/field-v1 aside and retry.")
        return
    try:
        import imageio_ffmpeg
        decoder = imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        decoder = "ffmpeg"
    root.parent.mkdir(exist_ok=True, parents=True)
    print("Preparing 288 video frames and four quality levels for the first run...", flush=True)
    with tempfile.TemporaryDirectory(dir=root.parent) as tmp:
        stage = Path(tmp) / "field"
        video = stage / "video"
        manifest = dict(version=1, generated=False, fixture=False, width=960, height=540,
                        source_fps=12, frames_per_clip=96, jpeg_quality=80, jpeg_subsampling=2, streams=[])
        for i, source in enumerate(sources, 1):
            directory = video / str(i)
            directory.mkdir(parents=True)
            shutil.copyfile(source, directory / "reference.mp4")
            frames = []
            subprocess.run([decoder, "-v", "error", "-i", str(source), "-vf", "fps=12,scale=960:540",
                            "-frames:v", "96", "-start_number", "0", str(directory / "%d.png")], check=True)
            for index in range(96):
                png = directory / f"{index}.png"
                buf = io.BytesIO()
                with Image.open(png) as im:
                    im.convert("RGB").save(buf, "JPEG", quality=80, subsampling=2)
                png.unlink()
                data = buf.getvalue()
                if len(data) > 150000:
                    raise ValueError(f"Stream {i}, frame {index} exceeds UDP reassembly limit")
                path = directory / f"frame_{index:04d}.jpg"
                path.write_bytes(data)
                frames.append(dict(index=index, path=path.name, bytes=len(data),
                                   sha256=hashlib.sha256(data).hexdigest()))
            manifest["streams"].append(dict(stream_id=i, title=TITLES[i-1], frames=frames,
                                             mp4_sha256=hashes[i-1]))
        write_json(video / "manifest.json", manifest)
        generate(video, stage / "challenge")
        stage.rename(root)


if __name__ == "__main__":
    prepare()

