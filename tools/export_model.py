"""
HAIP(8분대) 교실 상태 분류 모델 → model.json 변환기

왜 필요한가:
  HAIP가 넘긴 state_classifier.joblib 은 Python 전용 형식이라
  Vercel 서버 함수(JavaScript)에서 바로 읽을 수 없다.
  랜덤포레스트는 '나무 200그루의 질문 규칙'이므로, 그 규칙(어떤 특징을, 어떤 기준값과
  비교해, 왼쪽/오른쪽 어디로 가는지, 끝에서 상태별 비율이 얼마인지)만 JSON으로 꺼내면
  JavaScript에서도 똑같이 판정할 수 있다.

쓰는 법:
  python tools/export_model.py                          # HAIP 노트북과 같은 방법으로 모델을 다시 만들어 변환
  python tools/export_model.py --joblib state_classifier.joblib   # HAIP가 넘긴 원본 파일을 변환 (권장)

만드는 파일:
  api/_lib/model.json          서버 함수가 읽는 모델
  tests/reference.csv          Python이 낸 정답(특징·상태·확률) — JS 판정과 비교용
  tests/model_daysplit.json    11/18~19로만 학습한 모델 — '새로운 날(11/20)' 시험용
"""
import argparse, json, datetime, os
import numpy as np, pandas as pd
import sklearn
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import balanced_accuracy_score

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV = os.path.join(ROOT, 'data', 'ds_squad08_sungheun_dataset.csv')
START = '2026-11-18 16:00:00'          # DS 측정 시작 시각 (Time (seconds) = 0)
FEATURES = ['temp_chg20', 'ah_chg20', 'temp_std30']
SEED = 42


def load_with_features():
    """HAIP 노트북 Part 1과 똑같이 특징 3개를 만든다."""
    df = pd.read_csv(CSV, encoding='utf-8-sig')
    df['datetime'] = pd.to_datetime(START) + pd.to_timedelta(df['Time (seconds)'].round(), unit='s')
    T, RH = df['temp_C'], df['humid_pct']
    es = 6.112 * np.exp(17.67 * T / (T + 243.5))
    df['abs_humid'] = es * RH * 2.1674 / (273.15 + T)
    df['temp_chg20'] = df['temp_C'].diff(4)
    df['ah_chg20'] = df['abs_humid'].diff(4)
    df['temp_std30'] = df['temp_C'].rolling(6).std()
    return df.dropna(subset=FEATURES).copy()


def kmeans_labels(data):
    """HAIP 노트북 Part 2와 똑같이 K-means(k=4)로 정답 라벨을 만든다."""
    Z = StandardScaler().fit_transform(data[FEATURES])
    km = KMeans(n_clusters=4, n_init=20, random_state=SEED).fit(Z)
    prof = data.groupby(km.labels_)[FEATURES].mean()
    names = {prof['temp_std30'].idxmin(): 'stable',
             prof['temp_chg20'].idxmin(): 'falling',
             prof['temp_chg20'].idxmax(): 'sharp rise'}
    for c in prof.index:
        names.setdefault(c, 'gentle rise')
    return pd.Series(km.labels_, index=data.index).map(names)


def new_forest():
    """HAIP가 고른 M3: 랜덤포레스트 200그루, 깊이 4"""
    return RandomForestClassifier(n_estimators=200, max_depth=4, random_state=SEED)


def tree_to_nodes(est, n_classes):
    """나무 1그루 → 노드 목록. 가지: {f, t, l, r} / 잎: {p: [상태별 비율]}"""
    t = est.tree_
    nodes = []
    for i in range(t.node_count):
        if t.children_left[i] == -1:                       # 잎(끝)
            v = t.value[i][0].astype(float)
            nodes.append({'p': (v / v.sum()).tolist()})    # 개수든 비율이든 비율로 맞춘다
        else:                                              # 가지(질문)
            nodes.append({'f': int(t.feature[i]), 't': float(t.threshold[i]),
                          'l': int(t.children_left[i]), 'r': int(t.children_right[i])})
    return nodes


def forest_to_json(rf, source, trained_on):
    classes = [str(c) for c in rf.classes_]
    return {
        'name': 'state_classifier (8분대 HAIP · M3 랜덤포레스트)',
        'source': source,
        'trained_on': trained_on,
        'exported_at': datetime.date.today().isoformat(),
        'sklearn_version': sklearn.__version__,
        'features': FEATURES,
        'feature_rules': {
            'temp_chg20': '지금 온도 − 20분 전(4칸 전) 온도 (°C)',
            'ah_chg20': '지금 절대습도 − 20분 전 절대습도 (g/m³)',
            'temp_std30': '최근 30분(6칸) 온도의 표본표준편차',
            'abs_humid': '6.112·exp(17.67T/(T+243.5)) × RH × 2.1674 / (273.15+T)',
        },
        'how_to_predict': '나무마다 잎의 상태별 비율을 구해 평균 → 가장 큰 상태. 비교 전 특징 값은 float32로 바꾼다(scikit-learn과 같게).',
        'classes': classes,
        'trees': [tree_to_nodes(e, len(classes)) for e in rf.estimators_],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--joblib', help='HAIP가 넘긴 state_classifier.joblib 경로')
    args = ap.parse_args()

    data = load_with_features()
    data['label'] = kmeans_labels(data)
    print('정답 라벨 개수:', data['label'].value_counts().to_dict())

    if args.joblib:
        import joblib
        rf = joblib.load(args.joblib)
        source = f'HAIP 원본 파일 {os.path.basename(args.joblib)}'
    else:
        rf = new_forest().fit(data[FEATURES], data['label'])
        source = 'HAIP 노트북(03af72a2-11____.ipynb)과 같은 코드·같은 random_state로 다시 학습'
    trained_on = f'ds_squad08_sungheun_dataset.csv, {len(data)}행 (2026-11-18 16:30 ~ 11-20 17:20)'

    model = forest_to_json(rf, source, trained_on)
    out = os.path.join(ROOT, 'api', '_lib', 'model.json')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(model, f, ensure_ascii=False, separators=(',', ':'))
    print(f'저장: {out} ({os.path.getsize(out) / 1024:.0f} KB, 나무 {len(model["trees"])}그루)')

    # Python 정답(비교용)
    proba = rf.predict_proba(data[FEATURES])
    ref = pd.DataFrame({'datetime': data['datetime'].dt.strftime('%Y-%m-%d %H:%M:%S'),
                        **{f: data[f] for f in FEATURES},
                        'label_kmeans': data['label'], 'py_state': rf.predict(data[FEATURES])})
    for i, c in enumerate(rf.classes_):
        ref[f'py_p_{c}'] = proba[:, i]
    ref.to_csv(os.path.join(ROOT, 'tests', 'reference.csv'), index=False)

    # 새로운 날 시험용: 11/18~19로만 학습 (HAIP 노트북 3-3과 같음)
    train = data['datetime'] < '2026-11-20'
    rf_day = new_forest().fit(data.loc[train, FEATURES], data.loc[train, 'label'])
    p = rf_day.predict(data.loc[~train, FEATURES])
    bal = balanced_accuracy_score(data.loc[~train, 'label'], p)
    print(f'새로운 날(11/20) 균형 정확도 — Python: {bal:.3f} (HAIP 노트북 값 0.978)')
    day = forest_to_json(rf_day, '11/18~19로만 학습한 시험용 모델', '11/18~19, ' + str(int(train.sum())) + '행')
    day['python_newday_balanced_acc'] = bal
    with open(os.path.join(ROOT, 'tests', 'model_daysplit.json'), 'w', encoding='utf-8') as f:
        json.dump(day, f, ensure_ascii=False, separators=(',', ':'))
    ref['py_state_daysplit'] = rf_day.predict(data[FEATURES])
    ref.to_csv(os.path.join(ROOT, 'tests', 'reference.csv'), index=False)


if __name__ == '__main__':
    main()
