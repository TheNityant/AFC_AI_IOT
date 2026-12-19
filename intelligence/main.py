import os
import secrets
import math
from typing import Literal
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat
from oil_rf import MODEL_SHA256, predict_many, predict_one

app = FastAPI(title="AFC private inference contract")
class Observation(BaseModel):
    timestamp: str
    viscosity_mpa_s: float | None = None
    temperature_c: float | None = None
    source: Literal["measured", "simulated"]

class InferenceRequest(BaseModel):
    request_id: str
    observations: list[Observation] = Field(max_length=10000)

def readiness(request: InferenceRequest):
    valid = sum(x.source == "measured" and x.viscosity_mpa_s is not None and x.temperature_c is not None and math.isfinite(x.viscosity_mpa_s) and x.viscosity_mpa_s > 0 and math.isfinite(x.temperature_c) for x in request.observations)
    return {"request_id":request.request_id, "status":"MODEL_NOT_QUALIFIED", "valid_measurements":valid,
            "model_version":None, "prediction":None,
            "reason":"No trained and validated degradation model is registered."}

@app.post("/internal/v1/inference")
def inference(request: InferenceRequest, authorization: str | None = Header(default=None)):
    token = os.environ.get("AFC_INFERENCE_TOKEN")
    if not token or not authorization or not secrets.compare_digest(authorization, "Bearer " + token):
        raise HTTPException(401, "Unauthorized")
    return readiness(request)


class OilRfFeatures(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    fps_temp: FiniteFloat = Field(ge=0, le=200)
    fps_v: FiniteFloat = Field(gt=0)
    icm_rh: FiniteFloat = Field(ge=0, le=100)
    icm_pc14: FiniteFloat = Field(ge=0)


class OilRfObservation(OilRfFeatures):
    request_id: str = Field(min_length=1, max_length=64)


class OilRfBatch(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    request_id: str = Field(min_length=1, max_length=64)
    rows: list[OilRfFeatures] = Field(min_length=1, max_length=50)


def authorize_oil_rf(authorization):
    token = os.environ.get("AFC_INFERENCE_TOKEN")
    if not token or not authorization or not secrets.compare_digest(authorization, "Bearer " + token):
        raise HTTPException(401, "Unauthorized")
    if os.environ.get("AFC_OIL_RF_DEMO_ENABLED") != "true":
        raise HTTPException(503, "Oil RF demo disabled")


@app.post("/internal/v1/oil-rf/demo")
def oil_rf_demo(request: OilRfObservation, authorization: str | None = Header(default=None)):
    authorize_oil_rf(authorization)
    try:
        prediction = predict_one(request.model_dump(exclude={"request_id"}))
    except Exception as exc:
        raise HTTPException(503, "Oil RF model unavailable") from exc
    return {
        "request_id": request.request_id,
        "status": "EXPERIMENTAL",
        "model_version": MODEL_SHA256,
        **prediction,
    }


@app.post("/internal/v1/oil-rf/replay")
def oil_rf_replay(request: OilRfBatch, authorization: str | None = Header(default=None)):
    authorize_oil_rf(authorization)
    try:
        predictions = predict_many([row.model_dump() for row in request.rows])
    except Exception as exc:
        raise HTTPException(503, "Oil RF model unavailable") from exc
    return {"request_id": request.request_id, "status": "EXPERIMENTAL",
            "model_version": MODEL_SHA256, "predictions": predictions}
