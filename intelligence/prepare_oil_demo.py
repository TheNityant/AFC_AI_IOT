"""Reproduce notebook cleaning and seed four historical-input replays."""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd

FEATURES = ["fps_temp", "fps_v", "icm_rh", "icm_pc14"]
SCENARIOS = {
    "good_stable": (20.7, 20.7),
    "good_degrading": (20.7, 29.0),
    "bad_stable": (29.0, 29.0),
    "bad_worsening": (29.0, 31.7),
}


def prepare(path):
    raw = pd.read_csv(path, encoding="cp1252", low_memory=False)
    cleaned = raw.iloc[1:].apply(pd.to_numeric, errors="coerce")
    cleaned["icm_temp"] = cleaned["icm_temp"].replace(-327.67, np.nan)
    cleaned = cleaned.drop_duplicates()
    useful = cleaned[FEATURES + ["oh_od"]].replace([np.inf, -np.inf], np.nan).dropna()
    useful = useful[
        useful.fps_temp.between(0, 200) & (useful.fps_v > 0)
        & useful.icm_rh.between(0, 100) & (useful.icm_pc14 >= 0)
    ]
    print(f"{len(raw)-1} input rows, {len(cleaned)} after deduplication, {len(useful)} usable")
    return useful


def seed(data):
    yield "-- Curated historical inputs. CSV row numbers are one-based, including headers."
    yield "-- Replay hours are assigned by the viewer. No model outputs are seeded."
    yield "begin;"
    used = set()
    candidates = data.drop_duplicates(FEATURES)
    rng = np.random.default_rng(20261219)
    for scenario, (start, end) in SCENARIOS.items():
        values = []
        for sequence, target in enumerate(np.linspace(start, end, 50), 1):
            available = candidates.loc[~candidates.index.isin(used)]
            distance = (available.oh_od - target).abs()
            pool = available.loc[distance[distance <= .35].nsmallest(12).index]
            if pool.empty:
                raise ValueError(f"No distinct candidate for {scenario}, target {target}")
            index = int(rng.choice(pool.index))
            used.add(index)
            row = candidates.loc[index]
            numbers = [format(float(row[column]), ".12g") for column in FEATURES]
            values.append(f"    ({sequence}, {index+2}, {', '.join(numbers)})")
        yield f"insert into public.oil_replay_{scenario} (sequence, csv_row, {', '.join(FEATURES)}) values"
        yield ",\n".join(values)
        yield "on conflict (sequence) do update set csv_row=excluded.csv_row, " + \
            ", ".join(f"{name}=excluded.{name}" for name in FEATURES) + ";"
    yield "commit;"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--cleaned", type=Path, help="Optional local CSV of usable features and measured target")
    args = parser.parse_args()
    data = prepare(args.input)
    args.output.write_text("\n".join(seed(data)) + "\n", encoding="utf-8")
    if args.cleaned:
        data.assign(csv_row=data.index + 2).to_csv(args.cleaned, index=False)
