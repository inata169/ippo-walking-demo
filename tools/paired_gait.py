"""Offline, exploratory comparison of Figshare 24192507 v1 and IPPO v0.8.
Only participant-level aggregates leave this process. Never fetch a dataset.
"""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
from statistics import median, quantiles
import subprocess

MAT_SIZE = 2906058754  # MATLAB 7.3 superblock, Figshare file 42450087
EVENTS = ('ICstart', 'TO_cnt', 'IC_cnt', 'TO', 'ICstop')
CHANNELS = {
    'P': ('KneeAngles.x', 'KNE.y', 'TOE.z', 'HEE.x'),
    'N': ('KneeAngles.x', 'KNE.y', 'TOE.z', 'HEE.x'),
    'B': ('PELO.x', 'PELO.y', 'PELO.z'),
}


def read_subjects(path):
    """Dereference MATLAB structs one participant at a time (HDF5 reverses dimensions)."""
    if path.stat().st_size != MAT_SIZE:
        raise ValueError('MAT v1のファイルサイズが一致しません。未完のダウンロードは使用できません。')
    import h5py

    with h5py.File(path, 'r') as file:
        def deref(obj, i=0):
            if isinstance(obj, h5py.Dataset) and h5py.check_dtype(ref=obj.dtype):
                return file[obj[()].reshape(-1)[i]]
            return obj

        def field(group, name):
            if name not in group:
                raise ValueError(f'項目 {name} がありません。配布仕様と照合してください。')
            return deref(group[name])

        sub = field(file if 'Sub' in file else field(file, 'Data'), 'Sub')
        count = sub['events'].size
        if count != 50:
            raise ValueError('想定した50人の構造ではありません。')
        for i in range(count):
            events = deref(sub['events'], i)
            meas = deref(sub['meas_char'], i)
            rate = field(meas, 'VideoFrameRate')[()].item()
            vectors = {k: field(events, 'P_' + k)[()].ravel() for k in EVENTS}
            for key in ('Trials', 'TOnorm', 'TO_cntnorm', 'IC_cntnorm'):
                if 'P_' + key in events:
                    vectors[key] = field(events, 'P_' + key)[()].ravel()
            n = len(vectors['ICstart'])
            if not n or any(len(v) != n for v in vectors.values()):
                raise ValueError('イベントの列数が一致しません。')
            signals = {}
            for side, names in CHANNELS.items():
                group = deref(sub[f'Psegmented_{side}data'], i)
                for name in names:
                    marker, axis = name.split('.')
                    array = field(field(group, marker), axis)[()]
                    if array.shape != (n, 1001):
                        raise ValueError(f'{side}.{name} の周期数または標本数が一致しません。')
                    signals[side + '.' + name] = array
            yield rate, vectors, signals


def stride(rate, e, signals):
    """Return one paired stride or reject it with a non-identifying reason."""
    start, off_n, ic_n, off_p, stop = (float(e[k]) for k in EVENTS)
    if not all(math.isfinite(v) for v in [*e.values(), rate]) or rate <= 0:
        raise ValueError('missing_event')
    if not start < off_n < ic_n < off_p < stop:
        raise ValueError('event_order')
    span = stop - start
    for key in ('TO', 'TO_cnt', 'IC_cnt'):
        if key + 'norm' in e:
            # Allow rounding to one normalized sample (1..1001).
            if abs(e[key + 'norm'] - 1 - 1000 * (e[key] - start) / span) > 1.01:
                raise ValueError('event_mismatch')
    if any(not all(map(math.isfinite, v)) for v in signals.values()):
        raise ValueError('missing_signal')
    advance = signals['B.PELO.x'][-1] - signals['B.PELO.x'][0]
    if not advance:
        raise ValueError('no_progression')
    # Check that the leading heel swaps at the opposite initial contact.
    # No automatic relabelling and no inference of anatomical side from lesion.
    j = round(1000 * (ic_n - start) / span)
    lead = [(signals['P.HEE.x'][k] - signals['N.HEE.x'][k]) * advance for k in (0, j, 1000)]
    if not (lead[0] > 0 and lead[1] < 0 and lead[2] > 0):
        raise ValueError('heel_order_unconfirmed')
    result = {
        'speed_m_s': abs(advance) * rate / (1000 * span),
        'double_support_pct': 100 * ((off_n - start) + (off_p - ic_n)) / span,
        'opposite_ic_pct': 100 * (ic_n - start) / span,
        'pelvis_vertical_range_mm': amplitude(signals['B.PELO.z']),
        'pelvis_lateral_range_mm': amplitude(signals['B.PELO.y']),
    }
    for side in ('P', 'N'):
        result[side + '_peak_knee_deg'] = max(signals[side + '.KneeAngles.x'])
        result[side + '_knee_lateral_range_mm'] = amplitude(signals[side + '.KNE.y'])
        result[side + '_toe_vertical_range_mm'] = amplitude(signals[side + '.TOE.z'])
    return result


def amplitude(values):
    return float(max(values) - min(values))


def summarize(rows):
    if not rows:
        return {'n': 0}
    result = {'n': len(rows)}
    for k in rows[0]:
        values = [r[k] for r in rows]
        q = quantiles(values, n=4, method='inclusive') if len(values) > 1 else values * 3
        result[k] = [round(float(x), 3) for x in q]
    return result


def aggregate(subjects):
    excluded = Counter()
    groups = {'development': [], 'validation': []}
    counts = Counter()
    trial_fields = 0
    for i, (rate, vectors, arrays) in enumerate(subjects):
        group = 'validation' if i % 5 == 4 else 'development'
        trial_fields += int('Trials' in vectors)
        counts[group + '_participants'] += 1
        rows = []
        for j in range(len(vectors['ICstart'])):
            try:
                rows.append(stride(rate, {k: v[j] for k, v in vectors.items()},
                                   {k: v[j] for k, v in arrays.items()}))
            except ValueError as err:
                excluded[str(err)] += 1
        counts[group + '_strides'] += len(rows)
        if rows:
            groups[group].append({k: float(median(r[k] for r in rows)) for k in rows[0]})
    if not all(groups.values()):
        raise ValueError(f'両群で有効な周期が必要です。除外理由 {dict(excluded)}')
    result = {'counts': counts, 'excluded': excluded, 'participants_with_trial_field': trial_fields}
    for name, people in groups.items():
        result[name] = summarize(people)
        speeds = [p['speed_m_s'] for p in people]
        proc = subprocess.run(['node', str(Path(__file__).with_name('paired_model.mjs'))],
                              input=json.dumps(speeds), text=True, capture_output=True, check=True)
        models = json.loads(proc.stdout)
        differences = [{k: v - p[k] for k, v in model.items()} for p, model in zip(people, models, strict=True)
                       if model is not None]
        result[name + '_model_minus_measured'] = summarize(differences)
        result[name + '_outside_speed_range'] = len(people) - len(differences)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mat', required=True, type=Path)
    args = parser.parse_args()
    try:
        report = aggregate(read_subjects(args.mat))
        with args.mat.open('rb') as f:
            report['sha256'] = hashlib.file_digest(f, 'sha256').hexdigest()
        print(json.dumps(report, indent=2, allow_nan=False))
    except (OSError, ValueError, KeyError, ImportError) as error:
        parser.error(str(error))
