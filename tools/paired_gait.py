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

MAT_SIZE = 2906058754  # MATLAB 7.3, Figshare file 42450087
MAT_SHA256 = 'e6abaea7e2f28e885b4332031cb2018583dd60f89b89cb79f33dbbc5ca38700b'
C3D_SHA256 = '77310ffdb016d92d033a2667d732a350df7e8e58b6d5bd5a2ec83ad5ad3a2a72'
REPORT = Path(__file__).resolve().parents[1] / 'docs' / 'paired_gait_v08.json'
EVENTS = ('ICstart', 'TO_cnt', 'IC_cnt', 'TO', 'ICstop')
CHANNELS = {
    'P': ('KneeAngles.x', 'KNE.y', 'TOE.z', 'HEE.x', 'HEE.y', 'HEE.z'),
    'N': ('KneeAngles.x', 'KNE.y', 'TOE.z', 'HEE.x', 'HEE.y', 'HEE.z'),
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

        sub = file['Sub']
        count = sub['events'].size
        if count != 50:
            raise ValueError('想定した50人の構造ではありません。')
        for i in range(count):
            events = deref(sub['events'], i)
            meas = deref(sub['meas_char'], i)
            rate = field(meas, 'VideoFrameRate')[()].item()
            vectors = {k: field(events, 'P_' + k)[()].ravel() for k in (*EVENTS, 'TOnorm')}
            n = len(vectors['ICstart'])
            if not n or any(len(v) != n for v in vectors.values()):
                raise ValueError('イベントの列数が一致しません。')
            signals = {}
            for side, names in CHANNELS.items():
                group = deref(sub[f'PsideSegm_{side}sideData'], i)
                for name in names:
                    marker, axis = name.split('.')
                    array = field(field(group, marker), axis)[()]
                    if array.shape != (n, 1001):
                        raise ValueError(f'{side}.{name} の周期数または標本数が一致しません。')
                    signals[side + '.' + name] = array
            lesion_left = field(deref(sub['sub_char'], i), 'LesionLeft')[()].item()
            if lesion_left not in (0, 1):
                raise ValueError('病変側の表記が想定と違います。')
            yield rate, vectors, signals, bool(lesion_left)


def stride(rate, e, signals):
    """Return one paired stride or reject it with a non-identifying reason."""
    start, off_n, ic_n, off_p, stop = (float(e[k]) for k in EVENTS)
    if not all(math.isfinite(v) for v in [*e.values(), rate]) or rate <= 0:
        raise ValueError('missing_event')
    if not start < off_n < ic_n < off_p < stop:
        raise ValueError('event_order')
    span = stop - start
    # MAT v1 stores a continuous 0..1000 offset, not a 1-based array index.
    if abs(e['TOnorm'] - 1000 * (off_p - start) / span) > 1.01:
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
    support = (off_n - start) + (off_p - ic_n)
    result = {
        'speed_m_s': abs(advance) * rate / (1000 * span),
        'double_support_s': support / rate,
        'double_support_pct': 100 * support / span,
        'opposite_to_pct': 100 * (off_n - start) / span,
        'opposite_ic_pct': 100 * (ic_n - start) / span,
        'selected_to_pct': 100 * (off_p - start) / span,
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


def person_medians(rows):
    return {k: float(median(r[k] for r in rows)) for k in rows[0]}


def aggregate(subjects, audit=None):
    excluded = Counter()
    groups = {'development': [], 'validation': []}
    c3d_timing = {name: [] for name in groups}
    counts = Counter()
    for i, (rate, vectors, arrays, lesion_left) in enumerate(subjects):
        group = 'validation' if i % 5 == 4 else 'development'
        counts[group + '_participants'] += 1
        counts[group + '_input_strides'] += len(vectors['ICstart'])
        rows = []
        alternative = []
        for j in range(len(vectors['ICstart'])):
            events = {k: v[j] for k, v in vectors.items()}
            signals = {k: v[j] for k, v in arrays.items()}
            try:
                row = stride(rate, events, signals)
                if audit is not None:
                    timing = audit.verify(i, lesion_left, rate, events, signals)
                    if timing is not None:
                        alternative.append(timing)
                rows.append(row)
            except ValueError as err:
                if str(err) not in ('missing_event', 'event_order', 'event_mismatch', 'missing_signal',
                                     'no_progression', 'heel_order_unconfirmed', 'ambiguous_trial', 'unmatched_trial'):
                    raise
                excluded[str(err)] += 1
        counts[group + '_strides'] += len(rows)
        if rows:
            groups[group].append(person_medians(rows))
        if alternative:
            counts[group + '_c3d_timing_strides'] += len(alternative)
            c3d_timing[group].append(person_medians(alternative))
    if not all(groups.values()):
        raise ValueError(f'両群で有効な周期が必要です。除外理由 {dict(excluded)}')
    result = {'counts': counts, 'excluded': excluded}
    if audit is not None:
        result['c3d'] = audit.summary()
    for name, people in groups.items():
        result[name] = summarize(people)
        if audit is not None:
            result[name + '_c3d_timing'] = summarize(c3d_timing[name])
        speeds = [p['speed_m_s'] for p in people]
        proc = subprocess.run(['node', str(Path(__file__).with_name('paired_model.mjs'))],
                              input=json.dumps(speeds), text=True, capture_output=True, check=True)
        models = json.loads(proc.stdout)
        result[name + '_model'] = summarize([m for m in models if m is not None])
        differences = [{k: v - p[k] for k, v in model.items()} for p, model in zip(people, models, strict=True)
                       if model is not None]
        result[name + '_model_minus_measured'] = summarize(differences)
        result[name + '_outside_speed_range'] = len(people) - len(differences)
    return result


def verify_source(path, expected):
    with path.open('rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != expected:
            raise ValueError(f'{path.name} のSHA-256が配布版と一致しません。')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mat', required=True, type=Path)
    parser.add_argument('--c3d', required=True, type=Path, help='50_StrokePiG.zip (Figshare 42450069)')
    parser.add_argument('--check', action='store_true', help='Check the recorded aggregate report')
    args = parser.parse_args()
    try:
        from paired_trials import TrialAudit, read_trials
        verify_source(args.mat, MAT_SHA256)
        verify_source(args.c3d, C3D_SHA256)
        report = aggregate(read_subjects(args.mat), TrialAudit(read_trials(args.c3d)))
        report['sha256'] = {'mat': MAT_SHA256, 'c3d': C3D_SHA256}
        if args.check:
            if json.loads(REPORT.read_text(encoding='utf-8')) != report:
                raise ValueError('集計結果が記録と異なります。')
            print('Verified paired_gait_v08.json')
        else:
            print(json.dumps(report, indent=2, allow_nan=False))
    except (OSError, ValueError, KeyError, ImportError) as error:
        parser.error(str(error))
