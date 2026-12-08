import unittest
from main import InferenceRequest, readiness

class ReadinessTests(unittest.TestCase):
    def test_no_unqualified_prediction(self):
        result = readiness(InferenceRequest(request_id="test", observations=[]))
        self.assertEqual(result["status"], "MODEL_NOT_QUALIFIED")
        self.assertIsNone(result["prediction"])
