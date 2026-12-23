"""Compare the Excel and MAT v1 knee labels, using each leg's own contact.

This checks column correspondence only. It cannot establish clinical laterality
or recover inter-leg timing. Print aggregate counts and errors only.
"""
import argparse
from contextlib import closing
import json
from pathlib import Path

import h5py
import numpy as np
from openpyxl import load_workbook

from paired_gait import MAT_SHA256, verify_source
from summarize_gait import SHA256 as XLSX_SHA256

TOLERANCE_DEG = 1e-6


def compare(mat, workbook):
    errors = {'same_labels': [], 'swapped_labels': []}
    excluded = {'P': 0, 'N': 0}
    for i in range(50):
        rows = workbook[f'Sub{i+1:02d}'].values
        header = next(rows)
        indices = [header.index(f'{side}side_KneeAngles') for side in 'PN']
        excel = np.array([[row[col] for col in indices] for row in rows], dtype=float).T
        if excel.shape != (2, 1001) or not np.isfinite(excel).all():
            raise ValueError('Expected two complete Excel knee curves')

        means = []
        for side in 'PN':
            refs = mat['Sub'][f'{side}sideSegm_{side}sideData']
            if refs.shape != (50, 1):
                raise ValueError('Expected 50 participants in MAT')
            angles = mat[refs[i, 0]]['KneeAngles']['x'][()]
            if angles.ndim != 2 or angles.shape[1] != 1001 or not len(angles):
                raise ValueError('Unexpected MAT knee matrix')
            complete = np.isfinite(angles).all(axis=1)
            excluded[side] += int((~complete).sum())
            if not complete.any():
                raise ValueError('No complete MAT knee curves')
            means.append(angles[complete].mean(axis=0))
        errors['same_labels'].append(np.abs(excel - means).max(axis=1))
        errors['swapped_labels'].append(np.abs(excel - means[::-1]).max(axis=1))

    result = {'participants': 50, 'excluded_incomplete_strides': excluded, 'tolerance_deg': TOLERANCE_DEG}
    for key, values in errors.items():
        matched = np.asarray(values) <= TOLERANCE_DEG
        result[key] = {
            'excel_P_matches': int(matched[:, 0].sum()),
            'excel_N_matches': int(matched[:, 1].sum()),
            'both_match': int(matched.all(axis=1).sum()),
            'max_abs_error_deg': float(np.max(values)),
        }
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mat', required=True, type=Path)
    parser.add_argument('--xlsx', required=True, type=Path)
    args = parser.parse_args()
    verify_source(args.xlsx, XLSX_SHA256)
    verify_source(args.mat, MAT_SHA256)
    with h5py.File(args.mat, 'r') as data, closing(load_workbook(args.xlsx, read_only=True, data_only=True)) as book:
        print(json.dumps(compare(data, book), indent=2, allow_nan=False))
