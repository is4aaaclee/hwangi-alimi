// 시험 T-01: model.json으로 옮긴 모델이 Python(scikit-learn) 원본과 같은 상태를 내는가?
// 시험 T-02: 11/18~19로만 학습한 모델이 새로운 날(11/20)에서 HAIP가 잰 성능을 그대로 내는가?
// 실행: node tests/verify_port.mjs
import fs from 'node:fs';
import { computeFeatures } from '../api/_lib/features.js';
import { predict } from '../api/_lib/forest.js';

const root = new URL('..', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');

// 1) DS 원본 CSV에서 JS로 특징을 직접 계산한다 (Python이 계산한 특징을 빌리지 않는다)
const csv = read('data/ds_squad08_sungheun_dataset.csv').replace(/^﻿/, '').trim().split(/\r?\n/);
const head = csv[0].split(',');
const iT = head.indexOf('Time (seconds)'), iTemp = head.indexOf('temp_C'), iHum = head.indexOf('humid_pct');
const rows = csv.slice(1).map((line) => {
  const c = line.split(',');
  return { minutes: Math.round(+c[iT]) / 60, temp: +c[iTemp], humid: +c[iHum] };
});
const feats = computeFeatures(rows).filter((f) => f !== null);

// 2) Python 정답
const refLines = read('tests/reference.csv').trim().split(/\r?\n/);
const rh = refLines[0].split(',');
const ref = refLines.slice(1).map((l) => Object.fromEntries(l.split(',').map((v, i) => [rh[i], v])));
console.log(`행 수 — JS 특징: ${feats.length}, Python 정답: ${ref.length}`);

// 3) T-01 비교
const model = JSON.parse(read('api/_lib/model.json'));
let same = 0, maxFeatDiff = 0, maxProbDiff = 0;
feats.forEach((f, i) => {
  const out = predict(model, f);
  if (out.state === ref[i].py_state) same++;
  for (const k of model.features) maxFeatDiff = Math.max(maxFeatDiff, Math.abs(f[k] - +ref[i][k]));
  model.classes.forEach((c, k) => (maxProbDiff = Math.max(maxProbDiff, Math.abs(out.proba[k] - +ref[i][`py_p_${c}`]))));
});
console.log(`T-01 상태 일치: ${same} / ${feats.length}  (특징 최대 차이 ${maxFeatDiff.toExponential(1)}, 확률 최대 차이 ${maxProbDiff.toExponential(1)})`);

// 4) T-02 새로운 날(11/20) 균형 정확도 = 상태별 맞힌 비율의 평균
const day = JSON.parse(read('tests/model_daysplit.json'));
const perClass = {};
feats.forEach((f, i) => {
  if (!ref[i].datetime.startsWith('2026-11-20')) return;
  const truth = ref[i].label_kmeans;
  const p = predict(day, f).state;
  perClass[truth] ??= { n: 0, ok: 0 };
  perClass[truth].n++;
  if (p === truth) perClass[truth].ok++;
});
const recalls = Object.values(perClass).map((c) => c.ok / c.n);
const bal = recalls.reduce((a, b) => a + b, 0) / recalls.length;
console.log(`T-02 새로운 날(11/20) 균형 정확도 — JS: ${bal.toFixed(3)}, Python: ${day.python_newday_balanced_acc.toFixed(3)}  상태별:`, perClass);

const pass = same === feats.length && Math.abs(bal - day.python_newday_balanced_acc) < 1e-9;
console.log(pass ? '✅ 통과' : '❌ 실패');
process.exit(pass ? 0 : 1);
