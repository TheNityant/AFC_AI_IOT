import os
import secrets
import math
from typing import Literal
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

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
