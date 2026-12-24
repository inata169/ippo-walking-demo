"""Recover trial and anatomical side from the public C3D archive."""
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import numpy as np

MAX_RMS_MM = 5


@dataclass
class Trial:
    folder: str
    rate: float
    points: np.ndarray
    events: dict


def read_trials(path):
    import ezc3d

    trials = []
    with ZipFile(path) as archive, TemporaryDirectory() as temp:
        # ezc3d requires a filename. Never extract archive paths or keep raw files.
        local = Path(temp) / 'trial.c3d'
        for name in sorted(archive.namelist()):
            if not Path(name).name.lower().startswith('bwa') or not name.lower().endswith('.c3d'):
                continue
            local.write_bytes(archive.read(name))
            data = ezc3d.c3d(str(local))
            params = data['parameters']
            header = data['header']['points']
            rate = header['frame_rate']
            if params['POINT']['UNITS']['value'] != ['mm']:
                raise ValueError('Unexpected C3D units')
            labels = params['POINT']['LABELS']['value']
            indices = [labels.index(k) for k in ('LHEE', 'RHEE', 'PELO')]
            points = data['data']['points'][:3, indices, :].T.copy()
            events = {}
            event = params.get('EVENT', {})
            if 'TIMES' in event:
                times = np.array([60, 1]) @ event['TIMES']['value']
                for side, kind, t in zip(event['CONTEXTS']['value'], event['LABELS']['value'], times, strict=True):
                    # Compare both recordings in local, one-based frame coordinates.
                    events.setdefault((side, kind), []).append(t * rate - header['first_frame'] + 1)
            trials.append(Trial(Path(name).parent.name, rate, points, events))
    if len(trials) != 151 or len({t.folder for t in trials}) != 50:
        raise ValueError('Unexpected C3D trial count')
    return trials


def match(trials, rate, events, signals):
    """Require a unique trial, anatomical side and horizontal axis signs.

    Compare 21 instants including both contacts. Allow one frame at either
    endpoint for indexing/rounding. Never change the MAT event times.
    """
    measured = np.stack([np.stack([signals[k + '.' + axis][::50] for axis in 'xyz'], axis=1)
                         for k in ('P.HEE', 'N.HEE', 'B.PELO')], axis=1)
    start, stop = (round(events[k]) - 1 for k in ('ICstart', 'ICstop'))
    candidates = []
    for index, trial in enumerate(trials):
        if rate != trial.rate or stop - 1 >= len(trial.points):
            continue
        # An endpoint alone can exceed the entire error budget, even
        # before deciding how to reflect the horizontal axes.
        pelvis = trial.points[max(0, start - 1):start + 2, 2]
        delta = np.abs(pelvis) - np.abs(measured[0, 2])
        if np.all(np.sum(delta ** 2, axis=1) > measured.size * MAX_RMS_MM ** 2):
            continue
        bounds = [(a, b) for a in range(max(0, start - 1), start + 2)
                  for b in range(stop - 1, min(stop + 2, len(trial.points))) if a < b]
        if not bounds:
            continue
        t = np.linspace(*np.array(bounds).T, 21, axis=1)
        lo, hi = np.floor(t).astype(int), np.ceil(t).astype(int)
        raw = trial.points[lo] + (t - lo)[:, :, None, None] * (trial.points[hi] - trial.points[lo])
        for side, order in [('Left', [0, 1, 2]), ('Right', [1, 0, 2])]:
            for x in (-1, 1):
                for y in (-1, 1):
                    diff = raw[:, :, order] * [x, y, 1] - measured
                    rms = np.sqrt(np.mean(diff ** 2, axis=(1, 2, 3)))
                    if np.any(rms <= MAX_RMS_MM):
                        candidates.append((index, side, x, y, float(np.nanmin(rms))))
    if len(candidates) != 1:
        raise ValueError('ambiguous_trial' if candidates else 'unmatched_trial')
    return candidates[0]


def event_errors(trial, side, events):
    """Signed MAT minus nearest same-foot C3D event, in video frames."""
    other = 'Right' if side == 'Left' else 'Left'
    for key, foot, kind in [('ICstart', side, 'Foot Strike'), ('TO_cnt', other, 'Foot Off'),
                            ('IC_cnt', other, 'Foot Strike'), ('TO', side, 'Foot Off'),
                            ('ICstop', side, 'Foot Strike')]:
        times = trial.events.get((foot, kind), [])
        if times:
            yield key, float(min((events[key] - t for t in times), key=abs))


class TrialAudit:
    def __init__(self, trials):
        self.trials = trials
        self.people = {}
        self.used = set()
        self.signs = Counter()
        self.rmse = []
        self.errors = defaultdict(list)
        self.strides = set()

    def p_side(self, person):
        """Anatomical side of the MAT P heel matched to C3D, independent of LesionLeft."""
        _, side, _ = self.people[person]
        return side

    def verify(self, person, lesion_left, rate, events, signals):
        index, side, x, y, error = match(self.trials, rate, events, signals)
        trial = self.trials[index]
        identity = (trial.folder, side, lesion_left)
        if self.people.setdefault(person, identity) != identity:
            raise RuntimeError('同じ参加者の試行間で記録元または左右が一致しません。')
        key = (index, events['ICstart'], events['ICstop'])
        if key in self.strides:
            raise RuntimeError('同一試行の周期が重複しています。')
        self.strides.add(key)
        self.used.add(index)
        self.signs[f'{side}_x{x:+}_y{y:+}'] += 1
        self.rmse.append(error)
        errors = dict(event_errors(trial, side, events))
        for name, value in errors.items():
            self.errors[name].append(value)
        # Sensitivity check only. Preserve the MAT times for the primary analysis.
        if len(errors) == 5:
            start, off_n, ic_n, off_p, stop = (
                events[k] - errors[k] for k in ('ICstart', 'TO_cnt', 'IC_cnt', 'TO', 'ICstop'))
            if start < off_n < ic_n < off_p < stop:
                support = (off_n - start) + (off_p - ic_n)
                return {'double_support_s': support / rate,
                        'double_support_pct': 100 * support / (stop - start)}
        return None

    def summary(self):
        people = list(self.people.values())
        if len({folder for folder, _, _ in people}) != len(people):
            raise RuntimeError('同じC3D参加者が複数のMAT参加者に対応しています。')
        return {
            'available_trials': len(self.trials),
            'matched_trials': len(self.used),
            'matched_strides': len(self.rmse),
            'P_side_participants': Counter(side for _, side, _ in people),
            'P_same_side_as_lesion_label': sum((side == 'Left') == left for _, side, left in people),
            'axis_signs_by_stride': self.signs,
            'rms_mm_median_max': [round(float(v), 3) for v in (np.median(self.rmse), max(self.rmse))],
            'mat_minus_c3d_frames': {
                name: {'n': len(values), 'min_median_max': [
                    round(float(v), 3) for v in (min(values), np.median(values), max(values))],
                    'within_one_frame': int(np.count_nonzero(np.abs(values) <= 1.001))}
                for name, values in self.errors.items()
            },
        }
