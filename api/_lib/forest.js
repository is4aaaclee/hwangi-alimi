// 랜덤포레스트 판정 — model.json(나무 200그루의 질문 규칙)으로 상태를 고른다
// 나무 하나: 가지 노드 {f: 특징 번호, t: 기준값, l: 왼쪽, r: 오른쪽}, 잎 노드 {p: 상태별 비율}

export function predict(model, features) {
  // scikit-learn은 비교하기 전에 값을 float32로 바꾼다 → 똑같이 해야 결과가 100% 같다
  const x = model.features.map((name) => Math.fround(features[name]));
  const sum = new Array(model.classes.length).fill(0);

  for (const tree of model.trees) {
    let node = tree[0];
    while (node.p === undefined) {
      node = x[node.f] <= node.t ? tree[node.l] : tree[node.r]; // 기준값 이하면 왼쪽
    }
    node.p.forEach((v, k) => (sum[k] += v)); // 잎에 도착: 상태별 비율을 더한다
  }

  const proba = sum.map((v) => v / model.trees.length); // 200그루 평균
  let best = 0;
  for (let k = 1; k < proba.length; k++) if (proba[k] > proba[best]) best = k;
  return { state: model.classes[best], confidence: proba[best], proba };
}
