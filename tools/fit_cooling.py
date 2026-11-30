"""
몇 분 열까? — 교실이 식는 빠르기 k 맞추기 (내 컴퓨터에서 실행: 인터넷 필요)

1) DS 기록에서 '온도와 절대습도가 함께 떨어진' 구간 = 창문 환기로 본다
   (겨울 바깥 공기는 건조해서, 창문을 열면 절대습도도 같이 떨어진다. 히터만 꺼지면 습도는 거의 그대로)
2) 그 시각 학교의 실제 바깥 기온을 Open-Meteo 과거 기록(archive)에서 받는다
3) 1분에 떨어진 온도 = k × (교실 온도 − 바깥 온도)  →  최소제곱으로 k 하나를 맞춘다
4) api/_lib/cooling.json 에 k와 계산 근거(구간별 표)를 적는다

실행:  python tools/fit_cooling.py
시험:  python tools/fit_cooling.py --outdoor-csv 바깥기온.csv --dry-run   (time,temp 열, 인터넷 없이)
"""
import argparse, json, os, datetime, urllib.request
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV = os.path.join(ROOT, 'data', 'ds_squad08_sungheun_dataset.csv')
OUT = os.path.join(ROOT, 'api', '_lib', 'cooling.json')
START = '2026-11-18 16:00:00'
LAT, LON = float(os.environ.get('SCHOOL_LAT', 36.5765)), float(os.environ.get('SCHOOL_LON', 128.2440))
DROP = -0.15   # 5분에 온도와 절대습도가 모두 이만큼 넘게 떨어지면 환기로 본다


def indoor():
    df = pd.read_csv(CSV, encoding='utf-8-sig')
    df['t'] = pd.to_datetime(START) + pd.to_timedelta(df['Time (seconds)'].round(), unit='s')
    T, RH = df['temp_C'], df['humid_pct']
    df['ah'] = 6.112 * np.exp(17.67 * T / (T + 243.5)) * RH * 2.1674 / (273.15 + T)
    df['dT'], df['dAH'] = df['temp_C'].diff(), df['ah'].diff()
    return df


def vent_events(df):
    v = df[(df.dT < DROP) & (df.dAH < DROP)]
    grp = (v.index.to_series().diff() != 1).cumsum()
    events = []
    for _, s in v.groupby(grp):
        a, b = df.loc[s.index[0] - 1], df.loc[s.index[-1]]
        events.append({'start': a.t, 'end': b.t, 'minutes': (b.t - a.t).total_seconds() / 60,
                       'tin_start': a.temp_C, 'tin_end': b.temp_C, 'tin_mean': (a.temp_C + b.temp_C) / 2,
                       'ah_drop': b.ah - a.ah})
    return events


def outdoor_hourly(path=None):
    if path:
        o = pd.read_csv(path, parse_dates=['time'])
        return o.set_index('time')['temp']
    url = ('https://archive-api.open-meteo.com/v1/archive?'
           f'latitude={LAT}&longitude={LON}&start_date=2026-11-18&end_date=2026-11-20'
           '&hourly=temperature_2m&timezone=Asia%2FSeoul')
    with urllib.request.urlopen(url, timeout=30) as r:
        j = json.load(r)
    return pd.Series(j['hourly']['temperature_2m'], index=pd.to_datetime(j['hourly']['time']))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--outdoor-csv')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()

    df = indoor()
    events = vent_events(df)
    out = outdoor_hourly(a.outdoor_csv)
    minute = out.resample('1min').interpolate()     # 1시간 값 → 1분 값으로 이어 붙이기
    rows = []
    for e in events:
        mid = e['start'] + (e['end'] - e['start']) / 2
        tout = float(minute.asof(mid))
        x = (e['tin_mean'] - tout) * e['minutes']   # (교실−바깥) × 분
        rows.append({**e, 'tout': tout, 'x': x, 'drop': e['tin_end'] - e['tin_start']})
    X = np.array([r['x'] for r in rows]); Y = -np.array([r['drop'] for r in rows])
    k = float((X * Y).sum() / (X * X).sum())         # 원점을 지나는 직선의 최소제곱
    pred = k * X
    print(f'환기 구간 {len(rows)}개, 바깥 기온 출처: {"CSV" if a.outdoor_csv else "Open-Meteo archive"}')
    print(f"{'시각':16s} {'분':>3s} {'교실':>11s} {'바깥':>5s} {'실제 하강':>7s} {'식으로 계산':>8s}")
    for r, p in zip(rows, pred):
        print(f"{r['start']:%m-%d %H:%M}~{r['end']:%H:%M} {r['minutes']:3.0f} {r['tin_start']:5.2f}→{r['tin_end']:5.2f} {r['tout']:5.1f} {r['drop']:+7.2f} {-p:+8.2f}")
    print(f'k = {k:.5f} (1분에 (교실−바깥)의 {k * 100:.2f}%만큼 식는다)')
    print(f'예: 교실 20℃, 바깥 2℃면 1분에 {k * 18:.2f}℃ → 10분이면 {k * 180:.1f}℃')

    if a.dry_run:
        print('--dry-run: cooling.json은 바꾸지 않음')
        return
    json.dump({
        'k_vent': round(k, 6),
        'note': '1분에 떨어지는 온도 = k × (교실 온도 − 바깥 온도). DS 3일 기록의 환기 구간으로 맞춘 어림값',
        'fitted_at': datetime.date.today().isoformat(),
        'outdoor_source': 'Open-Meteo Historical Weather API (CC BY 4.0)' if not a.outdoor_csv else a.outdoor_csv,
        'events': [{'start': f"{r['start']:%Y-%m-%d %H:%M}", 'end': f"{r['end']:%H:%M}", 'minutes': r['minutes'],
                    'tin_start': round(r['tin_start'], 2), 'tin_end': round(r['tin_end'], 2), 'tout': round(r['tout'], 1),
                    'drop': round(r['drop'], 2), 'model_drop': round(-p, 2)} for r, p in zip(rows, pred)],
    }, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('저장:', OUT)


if __name__ == '__main__':
    main()
