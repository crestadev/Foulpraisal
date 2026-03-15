import numpy as np
from ._base_metric import _BaseMetric
from .. import _timing

class Count(_BaseMetric):
    """Dummy Count metric for TrackEval compatibility (returns zeros)."""
    def __init__(self, config=None):
        super().__init__()
        self.fields = ['Dets']
        self.summary_fields = self.fields

    @_timing.time
    def eval_sequence(self, data):
        # Return a dummy count of detections (could be improved if needed)
        return {'Dets': 0}

    def combine_sequences(self, all_res):
        return {'Dets': 0}

    def combine_classes_class_averaged(self, all_res, ignore_empty_classes=False):
        return {'Dets': 0}

    def combine_classes_det_averaged(self, all_res):
        return {'Dets': 0}
