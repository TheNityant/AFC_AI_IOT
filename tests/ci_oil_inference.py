"""CI-only substitute for the private pickle. The real ASGI routes stay in use."""
from main import app
import main


def deterministic_scores(rows):
    return [{"predicted_oh_od": row["fps_temp"],
             "relative_degradation_percent": row["icm_rh"]} for row in rows]


main.predict_many = deterministic_scores
