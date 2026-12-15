import unittest
from main import InferenceRequest, readiness

class ReadinessTests(unittest.TestCase):
    def test_no_unqualified_prediction(self):
        result = readiness(InferenceRequest(request_id="test", observations=[]))
        self.assertEqual(result["status"], "MODEL_NOT_QUALIFIED")
        self.assertIsNone(result["prediction"])

    def test_measured_only_positive_finite_viscosity(self):
        items=[{"timestamp":"2026-12-01T00:00:00Z","source":source,"viscosity_mpa_s":v,"temperature_c":t}
               for source,v,t in [("measured",40,50),("simulated",40,50),("measured",0,50),("measured",None,50),("measured",40,None)]]
        result=readiness(InferenceRequest(request_id="test",observations=items))
        self.assertEqual(result["valid_measurements"],1)
        self.assertIsNone(result["prediction"])
