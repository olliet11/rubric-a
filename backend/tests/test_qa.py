from app import qa


def box(x, y, w, h, label="person", id_="a"):
    return {
        "id": id_,
        "type": "rectanglelabels",
        "value": {"x": x, "y": y, "width": w, "height": h, "rectanglelabels": [label]},
    }


def span(start, end, label="PERSON", id_="s"):
    return {"id": id_, "type": "labels", "value": {"start": start, "end": end, "labels": [label]}}


def test_identical_boxes_perfect_agreement():
    a = [box(10, 10, 20, 20, id_="a1")]
    b = [box(10, 10, 20, 20, id_="b1")]
    score, detail = qa.agreement(a, b)
    assert score == 1.0
    assert detail["matches"][0]["iou"] == 1.0


def test_disjoint_boxes_zero_agreement():
    score, _ = qa.agreement([box(0, 0, 10, 10)], [box(50, 50, 10, 10)])
    assert score == 0.0


def test_dropped_box_f1():
    # A has 2 boxes, B has 1 matching → F1 = 2*1/(2+1)
    a = [box(0, 0, 10, 10, id_="a1"), box(50, 50, 10, 10, id_="a2")]
    b = [box(0, 0, 10, 10, id_="b1")]
    score, detail = qa.agreement(a, b)
    assert abs(score - 2 / 3) < 1e-9
    assert detail["only_a"] == ["a2"]


def test_label_conflict_does_not_block_real_match():
    # cup sits on bowl: cross-label overlap must not consume the same-label pairs
    a = [box(10, 10, 20, 20, "cup", "a1"), box(12, 12, 20, 20, "bowl", "a2")]
    b = [box(10, 10, 20, 20, "cup", "b1"), box(12, 12, 20, 20, "bowl", "b2")]
    score, detail = qa.agreement(a, b)
    assert score == 1.0
    assert len(detail["matches"]) == 2
    assert detail["label_conflicts"] == []


def test_label_conflict_reported_for_leftovers():
    a = [box(10, 10, 20, 20, "cup", "a1")]
    b = [box(10, 10, 20, 20, "bowl", "b1")]
    score, detail = qa.agreement(a, b)
    assert score == 0.0
    assert len(detail["label_conflicts"]) == 1


def test_span_overlap_f1():
    # A: [0,10) PERSON; B: [5,10) PERSON → overlap 5, total 10+5 → F1 = 2*5/15
    score, _ = qa.agreement([span(0, 10)], [span(5, 10)])
    assert abs(score - 2 / 3) < 1e-9


def test_span_label_mismatch_no_overlap_credit():
    score, _ = qa.agreement([span(0, 10, "PERSON")], [span(0, 10, "ORG")])
    assert score == 0.0


def test_empty_results_agree():
    score, _ = qa.agreement([], [])
    assert score == 1.0
