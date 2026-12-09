import re
import xml.etree.ElementTree as ET
from typing import Any, Dict, List


def minify_svg(svg_text: str) -> str:
    """Strip editor metadata, comments, and excessive whitespace from SVG markup safely."""
    cleaned = re.sub(r"<!--[\s\S]*?-->", "", svg_text)
    cleaned = re.sub(
        r"<(metadata|sodipodi:namedview|inkscape:[^>\s]+|i:pgf)[\s\S]*?</\1\s*>",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\s+(inkscape|sodipodi|xmlns:inkscape|xmlns:sodipodi|xmlns:i)=[\"'][^\"']*[\"']", "", cleaned)
    cleaned = re.sub(r">\s+<", "><", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    try:
        ET.fromstring(cleaned)
        return cleaned
    except ET.ParseError:
        return svg_text.strip()


def digitize_raster_to_svg(
    image_bytes: bytes,
    prefix: str = "Plot",
    min_area_ratio: float = 0.0008,
    max_area_ratio: float = 0.25,
    epsilon_factor: float = 0.015,
) -> Dict[str, Any]:
    """Use OpenCV computer-vision contour detection to vectorize PNG/JPG layout parcels into an interactive SVG."""
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise RuntimeError(
            "OpenCV (opencv-python-headless) and numpy are required for PNG/JPG digitization."
        ) from exc

    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image. Upload a valid PNG, JPG, JPEG, or WebP layout.")

    height, width = img.shape[:2]
    total_area = float(width * height)
    if total_area <= 0:
        raise ValueError("Invalid image dimensions.")

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (3, 3), 0)

    # Detect dark layout parcel lines cleanly across varying scan contrast
    edges = cv2.adaptiveThreshold(
        blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 15, 4
    )
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel, iterations=1)

    # Invert so enclosed parcel interiors become white components separated by line boundaries
    interiors = cv2.bitwise_not(closed)
    contours, _ = cv2.findContours(interiors, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

    candidates: List[Dict[str, Any]] = []
    min_area = total_area * min_area_ratio
    max_area = total_area * max_area_ratio

    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < min_area or area > max_area:
            continue
        x, y, w, h = cv2.boundingRect(cnt)
        # Skip thin slivers or border frames touching nearly all edges
        if w < 12 or h < 12 or (w > width * 0.92 and h > height * 0.92):
            continue
        peri = cv2.arcLength(cnt, True)
        approx = cv2.approxPolyDP(cnt, epsilon_factor * peri, True)
        if len(approx) < 3:
            continue

        pts = [(int(p[0][0]), int(p[0][1])) for p in approx]
        candidates.append({"pts": pts, "cx": x + w / 2.0, "cy": y + h / 2.0, "y": y, "x": x, "area": area})

    # De-duplicate nearly identical concentric contours by centroid proximity
    filtered: List[Dict[str, Any]] = []
    for c in sorted(candidates, key=lambda item: item["area"], reverse=True):
        if any(abs(c["cx"] - f["cx"]) < 10 and abs(c["cy"] - f["cy"]) < 10 for f in filtered):
            continue
        filtered.append(c)

    # Sort row-by-row (band ~30px vertical tolerance) then left-to-right
    filtered.sort(key=lambda item: (round(item["cy"] / max(18.0, height * 0.03)), item["cx"]))

    clean_prefix = re.sub(r"[^A-Za-z0-9_-]", "-", prefix.strip() or "Plot")
    polygons_svg: List[str] = []
    detected_meta: List[Dict[str, Any]] = []

    for idx, poly in enumerate(filtered, start=1):
        plot_id = f"{clean_prefix}-{idx:03d}"
        pts_attr = " ".join(f"{px},{py}" for px, py in poly["pts"])
        polygons_svg.append(
            f'<polygon id="{plot_id}" data-plot="{plot_id}" data-street="Zone A" '
            f'points="{pts_attr}" fill="#dcfce7" fill-opacity="0.72" '
            f'stroke="#166534" stroke-width="1.5" />'
        )
        detected_meta.append({
            "svg_id": plot_id,
            "plot_number": plot_id,
            "street_name": "Zone A",
            "area_px": round(poly["area"], 1),
        })

    svg_doc = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="100%" height="100%">'
        f'<rect width="{width}" height="{height}" fill="#f8fafc" />'
        f'<g id="Zone_A">{"".join(polygons_svg)}</g>'
        f"</svg>"
    )

    return {
        "svg_text": minify_svg(svg_doc),
        "width": width,
        "height": height,
        "detected_count": len(detected_meta),
        "detected_plots": detected_meta,
    }
