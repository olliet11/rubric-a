"""Label configs (ontologies) for the seeded projects."""

CCTV_AUDIT = {
    "control_type": "rectanglelabels",
    "labels": [
        {"name": "person", "color": "#7C5CFF", "hotkey": "1"},
        {"name": "car", "color": "#22C55E", "hotkey": "2"},
        {"name": "bus", "color": "#F59E0B", "hotkey": "3"},
        {"name": "truck", "color": "#EF4444", "hotkey": "4"},
        {"name": "tie", "color": "#06B6D4", "hotkey": "5"},
        {"name": "handbag", "color": "#EC4899", "hotkey": "6"},
    ],
}

OBJECTS_QA = {
    "control_type": "rectanglelabels",
    "labels": [
        {"name": "person", "color": "#7C5CFF", "hotkey": "1"},
        {"name": "cup", "color": "#22C55E", "hotkey": "2"},
        {"name": "bottle", "color": "#F59E0B", "hotkey": "3"},
        {"name": "chair", "color": "#EF4444", "hotkey": "4"},
        {"name": "tv", "color": "#06B6D4", "hotkey": "5"},
        {"name": "knife", "color": "#EC4899", "hotkey": "6"},
        {"name": "bowl", "color": "#84CC16", "hotkey": "7"},
    ],
}

TICKET_NER = {
    "control_type": "labels",
    "labels": [
        {"name": "PERSON", "color": "#7C5CFF", "hotkey": "1"},
        {"name": "ORG", "color": "#22C55E", "hotkey": "2"},
        {"name": "GPE", "color": "#F59E0B", "hotkey": "3"},
        {"name": "DATE", "color": "#06B6D4", "hotkey": "4"},
        {"name": "MONEY", "color": "#EC4899", "hotkey": "5"},
    ],
}

TRAFFIC_TRACKING = {
    "control_type": "videorectangle",
    "labels": [
        {"name": "car", "color": "#22C55E", "hotkey": "1"},
        {"name": "truck", "color": "#EF4444", "hotkey": "2"},
        {"name": "bus", "color": "#F59E0B", "hotkey": "3"},
    ],
}

CALL_TRANSCRIPTION = {
    "control_type": "audiolabels",
    "labels": [
        {"name": "speech", "color": "#7C5CFF", "hotkey": "1"},
        {"name": "noise", "color": "#F59E0B", "hotkey": "2"},
    ],
}
