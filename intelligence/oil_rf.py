"""Opt-in adapter for the supplied oil random forest."""
from functools import lru_cache
from hashlib import file_digest
from math import isfinite
from pathlib import Path
from threading import Lock

FEATURES = ("fps_temp", "fps_v", "icm_rh", "icm_pc14")
MODEL_SHA256 = "bcdd883170fbfa94488292aeb54c794f5a6ae0539689964e9af3d6f57f850f50"
MODEL_PATH = Path(__file__).resolve().parent / "model" / "oil_rf_model.pkl"
_model_lock = Lock()


@lru_cache(maxsize=1)
def _load_model():
    import joblib

    with MODEL_PATH.open("rb") as artifact:
        if file_digest(artifact, "sha256").hexdigest() != MODEL_SHA256:
            raise ValueError("Unexpected model artifact digest")
        artifact.seek(0)
        model_bundle = joblib.load(artifact)
    model = model_bundle["model"]
    if tuple(model_bundle["features"]) != FEATURES or tuple(model.feature_names_in_) != FEATURES:
        raise ValueError("Unexpected model feature contract")
    od_min = float(model_bundle["od_min"])
    od_max = float(model_bundle["od_max"])
    if not (isfinite(od_min) and isfinite(od_max) and od_max > od_min):
        raise ValueError("Invalid degradation scale")
    model.n_jobs = 1
    return model, od_min, od_max


def predict_many(values):
    import pandas

    rows = pandas.DataFrame([[row[name] for name in FEATURES] for row in values], columns=FEATURES)
    with _model_lock:
        model, od_min, od_max = _load_model()
        results = model.predict(rows)
    predictions = []
    for raw in results:
        result = float(raw)
        if not isfinite(result):
            raise ValueError("Nonfinite model output")
        relative = (result - od_min) / (od_max - od_min) * 100
        predictions.append({
            "raw_model_output": result,
            "predicted_oh_od": round(result, 3),
            "relative_degradation_percent": round(min(100.0, max(0.0, relative)), 2),
        })
    return predictions


def predict_one(values):
    return predict_many([values])[0]
