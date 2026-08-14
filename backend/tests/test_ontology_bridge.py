"""The ontology→detector mapping, i.e. why a `face` ontology got zero suggestions."""

from collections import Counter

from app.ai import ontology_bridge as bridge
from app.ai.face_detect import IouTracker

COCO = ("person", "car", "bus", "truck", "tie", "motorcycle", "bicycle", "traffic light")


def cfg(*names, class_map=None):
    config = {"labels": [{"name": n} for n in names]}
    if class_map:
        config["class_map"] = class_map
    return config


def test_exact_and_case_insensitive_names_map():
    b = bridge.build(cfg("car", "Truck"), COCO)
    assert b.to_label == {"car": "car", "truck": "Truck"}
    assert b.unreachable == []


def test_synonyms_bridge_different_spellings():
    b = bridge.build(cfg("pedestrian", "motorbike", "vehicle"), COCO)
    assert b.to_label == {"person": "pedestrian", "motorcycle": "motorbike", "car": "vehicle"}


def test_face_label_needs_the_face_model():
    without = bridge.build(cfg("car", "face"), COCO, faces_available=False)
    assert without.face_label == ""
    assert without.unreachable == ["face"]  # honest: COCO has no face class

    with_model = bridge.build(cfg("car", "face"), COCO, faces_available=True)
    assert with_model.face_label == "face"
    assert with_model.unreachable == []


def test_only_one_face_alias_is_served():
    b = bridge.build(cfg("face", "head"), COCO, faces_available=True)
    assert b.face_label == "face"
    assert b.unreachable == ["head"]  # one face model fills one label


def test_class_map_overrides_and_rescues_unreachable_labels():
    b = bridge.build(cfg("wheels", class_map={"car": "wheels", "bus": "nope"}), COCO)
    assert b.to_label == {"car": "wheels"}  # 'nope' is not an ontology label → ignored
    assert b.unreachable == []


def test_unknown_labels_are_reported_not_silently_dropped():
    b = bridge.build(cfg("car", "unicorn"), COCO)
    assert b.unreachable == ["unicorn"]


def test_diagnose_explains_an_empty_result():
    b = bridge.build(cfg("car", "truck", "bus", "face"), COCO, faces_available=False)
    diag = bridge.diagnose(b, Counter({"person": 2293, "tie": 323}), emitted=0)
    note = " ".join(diag["notes"])
    assert "person ×2293" in note
    assert "face" in note  # the label nothing can produce is named
    assert diag["unmapped_classes"] == ["person", "tie"]


def test_diagnose_is_quiet_when_everything_mapped():
    b = bridge.build(cfg("person", "tie"), COCO)
    assert bridge.diagnose(b, Counter({"person": 2, "tie": 1}), emitted=3)["notes"] == []


def test_iou_tracker_keeps_one_id_per_stable_box():
    tracker = IouTracker()
    a, b = (0.0, 0.0, 10.0, 10.0), (50.0, 50.0, 60.0, 60.0)
    first = tracker.update(0, [a, b])
    # nudged a little each frame, and swapped in the input order
    second = tracker.update(1, [(51.0, 51.0, 61.0, 61.0), (1.0, 1.0, 11.0, 11.0)])
    assert first == [0, 1]
    assert second == [1, 0]


def test_iou_tracker_bridges_a_dropout_but_not_a_long_gap():
    tracker = IouTracker(max_gap=5)
    box = (0.0, 0.0, 10.0, 10.0)
    assert tracker.update(0, [box]) == [0]
    assert tracker.update(4, [box]) == [0]  # brief occlusion → same track
    assert tracker.update(40, [box]) != [0]  # long gap → a new object


def test_iou_tracker_splits_disjoint_boxes():
    tracker = IouTracker()
    assert tracker.update(0, [(0.0, 0.0, 10.0, 10.0)]) == [0]
    assert tracker.update(1, [(80.0, 80.0, 90.0, 90.0)]) == [1]
