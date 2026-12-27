import json
import os
import sys
import gc
import ctypes
from pathlib import Path

os.environ.setdefault("FLAGS_use_mkldnn", "0")
os.environ.setdefault("OMP_NUM_THREADS", "1" if "--prepare-models" in sys.argv else "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")

# Node reads this worker's line-delimited JSON as UTF-8.  Windows otherwise
# selects the active console code page, corrupting the Chinese OCR text.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="strict", line_buffering=True)
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8", errors="strict")

from PIL import Image
from PIL import ImageDraw, ImageFont
import numpy as np
from paddleocr import PaddleOCR


def private_bytes():
    if os.name != "nt":
        return 0
    from ctypes import wintypes
    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
            (name, ctypes.c_size_t) for name in ("PeakWorkingSetSize", "WorkingSetSize",
            "QuotaPeakPagedPoolUsage", "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage",
            "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage", "PrivateUsage")]
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    psapi = ctypes.WinDLL("psapi", use_last_error=True)
    psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
    info = Counters()
    info.cb = ctypes.sizeof(info)
    if psapi.GetProcessMemoryInfo(kernel.GetCurrentProcess(), ctypes.byref(info), info.cb):
        return info.PrivateUsage
    return 0


def make_box(points):
    xs = [float(point[0]) for point in points]
    ys = [float(point[1]) for point in points]
    return {
        "left": min(xs),
        "top": min(ys),
        "right": max(xs),
        "bottom": max(ys),
        "centerX": (min(xs) + max(xs)) / 2,
    }


def prepare_pixels(source, box, scale_limit, side_limit):
    width, height = box[2] - box[0], box[3] - box[1]
    if width <= 0 or height <= 0:
        raise ValueError("Empty OCR region.")
    scale = min(scale_limit, side_limit / max(width, height))
    target = (max(1, round(width * scale)), max(1, round(height * scale)))
    # Resize directly from the region instead of making a second full-size PIL image.
    with source.resize(target, Image.Resampling.LANCZOS, box=box) as resized:
        if resized.mode == "RGB":
            return np.array(resized)
        with resized.convert("RGB") as rgb:
            return np.array(rgb)


def recognize(ocr, pixels, box, image_size):
    left, top, right, bottom = box
    scale_x = pixels.shape[1] / (right - left)
    scale_y = pixels.shape[0] / (bottom - top)
    result = ocr.ocr(pixels, cls=True)
    lines = []
    for page in result or []:
        for points, (text, confidence) in page or []:
            bounds = make_box([((point[0] / scale_x) + left, (point[1] / scale_y) + top)
                               for point in points])
            bounds.update({"text": str(text), "confidence": float(confidence)})
            lines.append(bounds)
    return {"success": True, "imageWidth": image_size[0], "imageHeight": image_size[1], "lines": lines}


def run(ocr, image_path, crop=None):
    with Image.open(image_path) as source:
        w, h = source.size
        if w * h > 40_000_000:
            raise MemoryError("OCR image exceeds the decoded-image memory budget.")
        box = (0, 0, w, h)
        if crop:
            sx, sy = (w, h) if crop.get("relative") else (1, 1)
            box = (max(0, int(crop.get("left", 0) * sx)), max(0, int(crop.get("top", 0) * sy)),
                   min(w, int(crop.get("right", w / sx) * sx)), min(h, int(crop.get("bottom", h / sy) * sy)))
        pixels = prepare_pixels(source, box, 2 if crop else 1, 1920 if crop else 2560)
    return recognize(ocr, pixels, box, (w, h))


def run_probe(ocr, region, stream):
    # The service constructs these dimensions from the game resolution. Keep
    # original coordinates for two-card ordering, even after GPU downscaling.
    width, height = region["width"], region["height"]
    if not (0 < width <= 1920 and 0 < height <= 1440):
        raise ValueError("Invalid OCR probe dimensions.")
    raw = stream.read(width * height)
    if len(raw) != width * height:
        raise EOFError("Incomplete grayscale probe.")
    w, h = region["screenWidth"], region["screenHeight"]
    x, y = region["x"], region["y"]
    right, bottom = x + region["cropWidth"], y + region["cropHeight"]
    if not (0 <= x < right <= w and 0 <= y < bottom <= h and w * h <= 40_000_000):
        raise ValueError("Invalid OCR probe coordinates.")
    with Image.frombuffer("L", (width, height), raw, "raw", "L", 0, 1) as source:
        pixels = prepare_pixels(source, (0, 0, width, height), 2, 1920)
    del raw
    return recognize(ocr, pixels, (x, y, right, bottom), (w, h))


def make_refinement_landmark(image_path, output_path, size=None):
    # AlecaFrame's native recommendation window requires this English screen
    # landmark handshake before it resolves its Vue loading state.  Paddle has
    # already identified the Chinese page, so render only those two markers
    # without invoking the slower Windows OCR worker.
    if size:
        if not (0 < size[0] <= 2560 and 0 < size[1] <= 1440):
            raise ValueError("Invalid refinement canvas size.")
        image = Image.new("RGB", tuple(size), (15, 19, 33))
    else:
        with Image.open(image_path) as source:
            image = source.convert("RGB")
    try:
        width, height = image.size
        draw = ImageDraw.Draw(image)
        title_font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", max(18, min(30, int(height * 0.026))))
        button_font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", max(16, min(26, int(height * 0.022))))
        title_box = (max(0, int(width * 0.025)), max(0, int(height * 0.025)), int(width * 0.36), int(height * 0.12))
        button_box = (int(width * 0.74), int(height * 0.84), int(width * 0.98), int(height * 0.93))
        draw.rectangle(title_box, fill=(15, 19, 33))
        draw.rectangle(button_box, fill=(15, 19, 33))
        draw.text((title_box[0] + 10, title_box[1] + 8), "VOID RELICS / REFINEMENT", font=title_font, fill="white")
        draw.text((button_box[0] + 10, button_box[1] + 8), "EQUIP FOR MISSION", font=button_font, fill="white")
        image.save(output_path, "PNG")
    finally:
        image.close()
    return {"success": True, "outputPath": output_path}


def load_model(*, prepare=False):
    # Paddle 2.x opens model files through a narrow Windows path. Keep native
    # names ASCII even when the project or Windows profile contains Chinese.
    home = Path(os.environ.get("PADDLE_HOME") or Path(__file__).resolve().parent / ".tools" / "paddleocr-home")
    if prepare:
        home.mkdir(parents=True, exist_ok=True)
    previous = Path.cwd()
    try:
        os.chdir(home)
        root = Path(".paddleocr") / "whl"
        dirs = {
            "det_model_dir": root / "det" / "ch" / "ch_PP-OCRv4_det_infer",
            "rec_model_dir": root / "rec" / "ch" / "ch_PP-OCRv4_rec_infer",
            "cls_model_dir": root / "cls" / "ch_ppocr_mobile_v2.0_cls_infer",
        }
        if not prepare:
            for folder in dirs.values():
                for name in ("inference.pdmodel", "inference.pdiparams"):
                    if not (folder / name).is_file() or not (folder / name).stat().st_size:
                        raise FileNotFoundError("Missing OCR model. Run the OCR prerequisite installer.")
        return PaddleOCR(lang="ch", use_angle_cls=True, show_log=False, use_mkldnn=False,
                         enable_mkldnn=False, use_gpu=False, cpu_threads=2, rec_batch_num=2,
                         cls_batch_num=2, **{key: str(value) for key, value in dirs.items()})
    finally:
        os.chdir(previous)


def release_intermediates(ocr):
    # All boxes/text have been copied to Python scalars by this point. The
    # predictor weights stay resident between frames; the inference tensors
    # do not need to pin memory sized for the largest previous game screen.
    for stage in ("text_detector", "text_classifier", "text_recognizer"):
        predictor = getattr(getattr(ocr, stage, None), "predictor", None)
        if predictor is not None and hasattr(predictor, "clear_intermediate_tensor"):
            predictor.clear_intermediate_tensor()


def main():
    if sys.argv[1:] == ["--prepare-models"]:
        load_model(prepare=True)
        print("PaddleOCR ready")
        return
    # Retain one warm model; the parent restarts it only on faults or pressure.
    ocr = load_model()
    print(json.dumps({"ready": True, "privateBytes": private_bytes()}), flush=True)

    stream = sys.stdin.buffer
    for raw_request in iter(stream.readline, b""):
        request_id = None
        try:
            request = json.loads(raw_request)
            request_id = request.get("id")
            image_path = request.get("path")
            if "region" in request:
                response = run_probe(ocr, request["region"], stream)
            elif request.get("mode") == "refinement-landmark":
                output_path = request.get("outputPath")
                if not output_path:
                    raise ValueError("Refinement landmark output path is invalid.")
                response = make_refinement_landmark(image_path, output_path, request.get("canvasSize"))
            elif not image_path or not os.path.isfile(image_path):
                raise ValueError("Screenshot path is invalid.")
            else:
                response = run(ocr, image_path, request.get("crop"))
        except Exception as error:
            response = {"success": False, "reason": str(error)}
            if isinstance(error, MemoryError) or any(token in str(error).lower() for token in
                    ("out of memory", "bad_alloc", "resourceexhausted")):
                response["resourceLimited"] = True
        release_intermediates(ocr)
        gc.collect()
        response.update(id=request_id, privateBytes=private_bytes())
        print(json.dumps(response, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
