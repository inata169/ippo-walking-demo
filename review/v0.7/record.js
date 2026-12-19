import { SOURCES, VERDICTS, reviewFor } from './benchmarks.js';

export const DISCLAIMER =
  '本デモは研究・教育・技術検証用であり、医学的診断や治療方針の決定を目的とするものではありません。';
export const FORMAT = 'ippo-gait-analysis';
export const VERSION = 1;
export const MAX_BYTES = 512 * 1024;
// Only the versioned save format has extra room for indentation, metadata and review marks.
export const MAX_REPORT_BYTES = MAX_BYTES + 32 * 1024;
export const byteSize = (text) => new Blob([text]).size;

export function jsonReport(record) {
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      sample: record.sample,
      disclaimer: DISCLAIMER,
      analysis: record.data,
      review: record.review,
    },
    null,
    2,
  );
}

// The analysis stays unchanged after import. Allow any later choice of reference
// and the longest verdict on every check, using the actual export indentation.
const envelopeBytes = (review) => byteSize(jsonReport({ data: null, sample: false, review }));
function maxReviewGrowth() {
  const empty = envelopeBytes(null);
  let growth = 0;
  for (const { id, checks } of SOURCES) {
    for (const mark of VERDICTS) {
      const review = reviewFor(id, Array(checks.length).fill(mark));
      growth = Math.max(growth, envelopeBytes(review) - empty);
    }
  }
  return growth;
}
const reviewGrowth = maxReviewGrowth();

export function assertFitsReport(record) {
  const initial = jsonReport({ ...record, review: null });
  if (byteSize(initial) + (record.sample ? 0 : reviewGrowth) > MAX_REPORT_BYTES)
    throw new Error('照合結果を含めて再保存できるサイズを超えています。所見を短くして再度お試しください。');
}
