"""Inter-annotator agreement and quality metrics.

Agreement scores:
- boxes (image / video frame): label-gated greedy IoU matching at IoU >= 0.5,
  score = detection F1 = 2*|matches| / (|A| + |B|), mean matched IoU as detail
- text spans: micro char-overlap F1 over same-label characters
- temporal segments (audio): micro seconds-overlap F1, same formula as spans
"""

from __future__ import annotations

IOU_THRESHOLD = 0.5

BOX_TYPES = {"rectanglelabels"}
SPAN_TYPES = {"labels"}
SEGMENT_TYPES = {"audiolabels"}


def _labels_of(item: dict) -> tuple:
    value = item.get("value", {})
    for key in ("rectanglelabels", "labels", "audiolabels", "polygonlabels"):
        if key in value:
            return tuple(sorted(value[key]))
    return ()


def box_iou(a: dict, b: dict) -> float:
    ax1, ay1 = a["x"], a["y"]
    ax2, ay2 = a["x"] + a["width"], a["y"] + a["height"]
    bx1, by1 = b["x"], b["y"]
    bx2, by2 = b["x"] + b["width"], b["y"] + b["height"]
    ix = max(0.0, min(ax2, bx2) - max(ax1, bx1))
    iy = max(0.0, min(ay2, by2) - max(ay1, by1))
    inter = ix * iy
    union = a["width"] * a["height"] + b["width"] * b["height"] - inter
    return inter / union if union > 0 else 0.0


def _match_boxes(items_a: list[dict], items_b: list[dict]) -> dict:
    """Two-pass greedy IoU matching: same-label pairs match first; cross-label pairs
    among the leftovers are reported as label conflicts (they never block real matches)."""
    used_a: set[int] = set()
    used_b: set[int] = set()
    matches, conflicts = [], []

    def greedy(same_label: bool, sink: list) -> None:
        pairs = []
        for i, a in enumerate(items_a):
            if i in used_a:
                continue
            for j, b in enumerate(items_b):
                if j in used_b:
                    continue
                if (_labels_of(a) == _labels_of(b)) != same_label:
                    continue
                iou = box_iou(a["value"], b["value"])
                if iou >= IOU_THRESHOLD:
                    pairs.append((iou, i, j))
        pairs.sort(key=lambda p: -p[0])
        for iou, i, j in pairs:
            if i in used_a or j in used_b:
                continue
            used_a.add(i)
            used_b.add(j)
            entry = {"a_id": items_a[i].get("id"), "b_id": items_b[j].get("id"), "iou": round(iou, 3)}
            if not same_label:
                entry |= {"a_labels": list(_labels_of(items_a[i])), "b_labels": list(_labels_of(items_b[j]))}
            sink.append(entry)

    greedy(True, matches)
    greedy(False, conflicts)
    only_a = [it.get("id") for k, it in enumerate(items_a) if k not in used_a]
    only_b = [it.get("id") for k, it in enumerate(items_b) if k not in used_b]
    return {"matches": matches, "label_conflicts": conflicts, "only_a": only_a, "only_b": only_b}


def _box_agreement(items_a: list[dict], items_b: list[dict]) -> tuple[float, dict]:
    detail = _match_boxes(items_a, items_b)
    n_a, n_b = len(items_a), len(items_b)
    if n_a == 0 and n_b == 0:
        return 1.0, detail
    f1 = 2 * len(detail["matches"]) / (n_a + n_b) if (n_a + n_b) else 0.0
    ious = [m["iou"] for m in detail["matches"]]
    detail["mean_matched_iou"] = round(sum(ious) / len(ious), 3) if ious else None
    return f1, detail


def _interval_agreement(items_a: list[dict], items_b: list[dict]) -> tuple[float, dict]:
    """Micro overlap F1 over labeled extent (chars or seconds)."""

    def per_label_intervals(items: list[dict]) -> dict[tuple, list[tuple[float, float]]]:
        out: dict[tuple, list[tuple[float, float]]] = {}
        for it in items:
            v = it["value"]
            out.setdefault(_labels_of(it), []).append((float(v["start"]), float(v["end"])))
        return out

    ia, ib = per_label_intervals(items_a), per_label_intervals(items_b)

    def total(iv: dict) -> float:
        return sum(e - s for spans in iv.values() for s, e in spans)

    overlap = 0.0
    for label, spans_a in ia.items():
        for s1, e1 in spans_a:
            for s2, e2 in ib.get(label, []):
                overlap += max(0.0, min(e1, e2) - max(s1, s2))
    ta, tb = total(ia), total(ib)
    if ta == 0 and tb == 0:
        return 1.0, {"overlap": 0.0, "total_a": 0.0, "total_b": 0.0}
    f1 = 2 * overlap / (ta + tb) if (ta + tb) else 0.0
    detail = {
        "overlap": round(overlap, 3),
        "total_a": round(ta, 3),
        "total_b": round(tb, 3),
        "only_a": [it.get("id") for it in items_a if not any(_overlaps(it, jt) for jt in items_b)],
        "only_b": [it.get("id") for it in items_b if not any(_overlaps(it, jt) for jt in items_a)],
        "matches": [],
        "label_conflicts": [],
    }
    return f1, detail


def _overlaps(a: dict, b: dict) -> bool:
    if _labels_of(a) != _labels_of(b):
        return False
    va, vb = a["value"], b["value"]
    return min(float(va["end"]), float(vb["end"])) > max(float(va["start"]), float(vb["start"]))


def agreement(result_a: list[dict], result_b: list[dict]) -> tuple[float, dict]:
    """Agreement between two result arrays. Routes by item type."""
    boxes_a = [i for i in result_a if i.get("type") in BOX_TYPES]
    boxes_b = [i for i in result_b if i.get("type") in BOX_TYPES]
    spans_a = [i for i in result_a if i.get("type") in SPAN_TYPES | SEGMENT_TYPES]
    spans_b = [i for i in result_b if i.get("type") in SPAN_TYPES | SEGMENT_TYPES]

    scores: list[tuple[float, int]] = []  # (score, weight)
    detail: dict = {}
    if boxes_a or boxes_b:
        f1, d = _box_agreement(boxes_a, boxes_b)
        scores.append((f1, len(boxes_a) + len(boxes_b)))
        detail = d
    if spans_a or spans_b:
        f1, d = _interval_agreement(spans_a, spans_b)
        scores.append((f1, len(spans_a) + len(spans_b)))
        if not detail:
            detail = d
    if not scores:
        return 1.0, {"matches": [], "only_a": [], "only_b": [], "label_conflicts": []}
    total_w = sum(w for _, w in scores) or 1
    return sum(s * w for s, w in scores) / total_w, detail


def task_quality(annotations: list) -> float | None:
    """Per-task quality per plan:
    1.0 if a ground-truth/consensus annotation exists or a single annotation is approved;
    agreement score if >=2 submitted+ annotations unresolved; 0.0 if all rejected; None if drafts only.
    """
    active = [a for a in annotations if a.status in ("submitted", "approved", "rejected")]
    if not active:
        return None
    if any(a.is_ground_truth for a in annotations):
        return 1.0
    approved = [a for a in active if a.status == "approved"]
    if approved:
        return 1.0
    if all(a.status == "rejected" for a in active):
        return 0.0
    submitted = [a for a in active if a.status == "submitted"]
    if len(submitted) >= 2:
        score, _ = agreement(submitted[0].result, submitted[1].result)
        return score
    return None
