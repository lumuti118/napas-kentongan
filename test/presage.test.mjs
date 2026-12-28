import test from 'node:test'; import assert from 'node:assert';
import { extractBreathing, extractPulse, extractSamples, metricKeySummary, validationName }
  from '../src/presage.mjs';

const metrics = {
  breathing: { rate: [{ value: 14.2, timestamp: 30, confidence: 51, stable: true }, { value: 0, timestamp: 31 }],
               upperTrace: [{ value: 0.1 }] },
  cardio: { pulseRate: [{ value: 72.5, timestamp: 12, confidence: 97, stable: true }],
            hrv: [{ rmssd: 55 }] },
  face: { expression: [{}, {}], blinking: [] },
};

test('breathing samples are labelled breathing/breaths-per-min', () => {
  assert.deepEqual(extractBreathing(metrics),
    [{ kind: 'breathing', rate: 14.2, t: 30, unit: 'breaths/min', confidence: 51, stable: true }]);
  assert.deepEqual(extractBreathing({}), []);
  assert.deepEqual(extractBreathing(null), []);
});

test('pulse samples are labelled pulse/bpm, never breathing', () => {
  assert.deepEqual(extractPulse(metrics),
    [{ kind: 'pulse', rate: 72.5, t: 12, unit: 'bpm', confidence: 97, stable: true }]);
  assert.deepEqual(extractPulse({ breathing: { rate: [{ value: 12 }] } }), []);
});

test('extractSamples merges both signals sorted by timestamp', () => {
  assert.deepEqual(extractSamples(metrics).map(s => s.kind), ['pulse', 'breathing']);
  assert.deepEqual(extractSamples({}), []);
});

test('metricKeySummary reports array lengths per group.key', () => {
  assert.deepEqual(metricKeySummary(metrics), {
    'breathing.rate': 2, 'breathing.upperTrace': 1,
    'cardio.pulseRate': 1, 'cardio.hrv': 1,
    'face.expression': 2, 'face.blinking': 0,
  });
  assert.deepEqual(metricKeySummary(Buffer.from([1])), {});
  assert.deepEqual(metricKeySummary(null), {});
});

test('validationName maps SDK codes', () => {
  assert.equal(validationName(0), 'kOk');
  assert.equal(validationName(7), 'kChestNotVisible');
  assert.equal(validationName(5), 'kTooDark');
  assert.equal(validationName(99), 'unknown(99)');
});
