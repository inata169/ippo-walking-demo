"""Trial matching from synthetic trajectories only. Requires NumPy."""
import unittest

import numpy as np

from paired_trials import Trial, TrialAudit, event_errors, match


class TestTrial(unittest.TestCase):
    def setUp(self):
        self.events = dict(ICstart=1, TO_cnt=13, IC_cnt=54, TO=68, ICstop=101)
        t = np.linspace(0, 1, 101)
        points = np.zeros((101, 3, 3))
        points[:, :, 0] = np.stack([t, t**2, t + .3], axis=1) * 800
        points[:, :, 1] = [-160, 110, 5]
        points[:, :, 2] = [30, 40, 800]
        self.trial = Trial('a', 100, points, {('Left', 'Foot Strike'): [55, 180]})
        # Right is P. Both horizontal axes are reversed in this example.
        self.signals = {
            marker + '.' + axis: np.interp(np.linspace(0, 1, 1001), t, points[:, column, j]) * sign
            for marker, column in [('P.HEE', 1), ('N.HEE', 0), ('B.PELO', 2)]
            for j, (axis, sign) in enumerate(zip('xyz', [-1, -1, 1]))
        }

    def test_side_and_reflection(self):
        result = match([self.trial], 100, self.events, self.signals)
        self.assertEqual(result[:4], (0, 'Right', -1, -1))
        self.assertAlmostEqual(result[-1], 0)
        self.assertEqual(dict(event_errors(self.trial, 'Right', self.events)), {'IC_cnt': -1})

    def test_no_forced_match(self):
        with self.assertRaisesRegex(ValueError, 'ambiguous_trial'):
            match([self.trial, self.trial], 100, self.events, self.signals)
        with self.assertRaisesRegex(ValueError, 'unmatched_trial'):
            match([self.trial], 50, self.events, self.signals)
        self.signals['B.PELO.z'] += 100
        with self.assertRaisesRegex(ValueError, 'unmatched_trial'):
            match([self.trial], 100, self.events, self.signals)

    def test_lesion_does_not_decide_side_or_allow_repeated_strides(self):
        audit = TrialAudit([self.trial])
        self.assertIsNone(audit.verify(0, True, 100, self.events, self.signals))
        self.assertEqual(audit.p_side(0), 'Right')
        self.assertEqual(audit.summary()['P_same_side_as_lesion_label'], 0)
        with self.assertRaises(RuntimeError):
            audit.verify(0, True, 100, self.events, self.signals)

    def test_p_side_is_consistent_across_strides(self):
        swapped = self.signals.copy()
        for axis in 'xyz':
            p, n = 'P.HEE.' + axis, 'N.HEE.' + axis
            swapped[p], swapped[n] = self.signals[n], self.signals[p]
        audit = TrialAudit([self.trial])
        audit.verify(0, False, 100, self.events, swapped)
        self.assertEqual(audit.p_side(0), 'Left')
        # A distinct stride key avoids triggering the duplicate check.
        with self.assertRaises(RuntimeError):
            audit.verify(0, False, 100, dict(self.events, ICstart=2), self.signals)

    def test_support_from_original_event_times(self):
        self.trial.events.update({('Right', 'Foot Strike'): [0, 100],
                                  ('Left', 'Foot Off'): [12], ('Right', 'Foot Off'): [66]})
        timing = TrialAudit([self.trial]).verify(0, False, 100, self.events, self.signals)
        self.assertEqual(timing, {'double_support_s': .23, 'double_support_pct': 23})
        self.assertEqual(self.events['TO'], 68)


if __name__ == '__main__':
    unittest.main()
