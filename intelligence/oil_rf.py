"""Opt-in adapter for the supplied oil random forest."""
from functools import lru_cache
from hashlib import file_digest
from math import isfinite
from pathlib import Path
from threading import Lock

FEATURES = ("fps_temp", "fps_v", "icm_rh", "icm_pc14")
MODEL_SHA256 = "bcdd883170fbfa94488292aeb54c794f5a6ae0539689964e9af3d6f57f850f50"
MODEL_PATH = Path(__file__).resolve().parent / "models" / "oil_rf_model.pkl"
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
    model.n_jobs = 1
    return model


def predict_one(values):
    import pandas

    row = pandas.DataFrame([[values[name] for name in FEATURES]], columns=FEATURES)
    with _model_lock:
        result = float(_load_model().predict(row)[0])
    if not isfinite(result):
        raise ValueError("Nonfinite model output")
    return result
