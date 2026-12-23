"""Synthetic strides only. No network, NumPy, h5py or research files required."""
import unittest
from paired_gait import CHANNELS, aggregate, stride


def example():
    e = dict(ICstart=100, TO_cnt=112, IC_cnt=153, TO=167, ICstop=200, TOnorm=670)
    signals = {side + '.' + k: [0.] * 1001 for side, names in CHANNELS.items() for k in names}
    signals['B.PELO.x'] = list(range(1001))
    signals['P.HEE.x'] = [100] * 500 + [-100] * 350 + [100] * 151
    signals['P.KneeAngles.x'][725] = 57
    signals['N.KneeAngles.x'][231] = 45
    return e, signals


class TestPaired(unittest.TestCase):
    def test_asymmetric(self):
        e, a = example()
        result = stride(100, e, a)
        self.assertEqual(result['opposite_ic_pct'], 53)
        self.assertEqual(result['double_support_pct'], 26)
        self.assertEqual(result['double_support_s'], .26)
        self.assertEqual(result['opposite_to_pct'], 12)
        self.assertEqual(result['selected_to_pct'], 67)
        self.assertEqual(stride(50, e, a)['double_support_s'], .52)
        self.assertEqual(result['N_peak_knee_deg'], 45)
        self.assertEqual(result['speed_m_s'], 1)
        for key in ('P.HEE.x', 'B.PELO.x'):
            a[key] = [-v for v in a[key]]
        self.assertEqual(result, stride(100, e, a))

    def test_reject_ambiguous(self):
        e, a = example()
        for change in [dict(IC_cnt=180), dict(TO_cnt=float('nan')), dict(TOnorm=620)]:
            with self.assertRaises(ValueError):
                stride(100, e | change, a)
        with self.assertRaisesRegex(ValueError, 'heel_order'):
            stride(100, e, a | {'N.HEE.x': a['P.HEE.x']})
        with self.assertRaisesRegex(ValueError, 'missing_signal'):
            stride(100, e, a | {'P.KNE.y': [float('nan')] * 1001})

    def test_zero_based_normalized_offset(self):
        e, a = example()
        for value in (669, 670, 671):
            self.assertEqual(stride(100, e | {'TOnorm': value}, a)['selected_to_pct'], 67)
        for value in (668, 672):
            with self.assertRaisesRegex(ValueError, 'event_mismatch'):
                stride(100, e | {'TOnorm': value}, a)

    def test_subject_weight_and_split(self):
        def subject(n, speed):
            e, a = example()
            return speed * 100, {k: [v] * n for k, v in e.items()}, {k: [v] * n for k, v in a.items()}, False
        report = aggregate([subject(7, .2), subject(1, .4), subject(1, .6), subject(1, 1.3), subject(2, .5)])
        self.assertEqual(report['development']['speed_m_s'][1], .5)
        self.assertEqual(report['development_outside_speed_range'], 1)
        self.assertEqual(report['validation']['n'], 1)
        self.assertEqual(report['validation_model_minus_measured']['double_support_pct'][1], -2)
        self.assertEqual(report['validation_model']['double_support_s'][1], .307)
        self.assertEqual(report['validation_model_minus_measured']['double_support_s'][1], -.213)


if __name__ == '__main__':
    unittest.main()
