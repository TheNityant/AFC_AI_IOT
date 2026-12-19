import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from main import OilRfBatch, oil_rf_replay


class OilReplayTest(unittest.TestCase):
    def test_private_batch_preserves_input_order_and_validates_size(self):
        features = {"fps_temp": 31.0, "fps_v": 85.0, "icm_rh": 7.0, "icm_pc14": 4.0}
        rows = [features, {**features, "fps_temp": 39.0}]
        batch = OilRfBatch(request_id="test-1", rows=rows)
        predictions = [{"predicted_oh_od": 21}, {"predicted_oh_od": 29}]
        with self.assertRaises(ValidationError):
            OilRfBatch(request_id="test-1", rows=[features] * 51)
        with patch.dict(os.environ, {"AFC_INFERENCE_TOKEN": "ci-test", "AFC_OIL_RF_DEMO_ENABLED": "true"}):
            with self.assertRaises(HTTPException) as error:
                oil_rf_replay(batch, None)
            self.assertEqual(error.exception.status_code, 401)
            with patch("main.predict_many", return_value=predictions) as model:
                self.assertEqual(oil_rf_replay(batch, "Bearer ci-test")["predictions"], predictions)
                model.assert_called_once_with(rows)
