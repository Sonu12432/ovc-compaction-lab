#!/usr/bin/env python3
"""
OVC Compaction Lab - benchmark sweep (documentation section 11).

Runs the C++ engine over parameter sweeps, writes the results the dashboard's
Experiments page reads (web/public/data/benchmarks.json) and, if matplotlib is
installed, report-ready PNG graphs (bench/results/*.png).

Usage:
    make -C engine
    python3 bench/run_benchmarks.py                 # default: 200,000 keys per point
    python3 bench/run_benchmarks.py --keys 1000000 --machine "Siddharth's laptop (Ryzen 7, 16 GB)"
"""
import argparse
import datetime as dt
import json
import os
import platform
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE = os.path.join(ROOT, "engine", "build", "ovc_engine")
OUT_JSON = os.path.join(ROOT, "web", "public", "data", "benchmarks.json")
OUT_PNG = os.path.join(ROOT, "bench", "results")


def run(**kw):
    args = [ENGINE, "--trace", "off"]
    for k, v in kw.items():
        if v is True:
            args.append("--" + k.replace("_", "-"))
        else:
            args += ["--" + k.replace("_", "-"), str(v)]
    out = subprocess.run(args, capture_output=True, text=True, check=False)
    d = json.loads(out.stdout)
    if "error" in d:
        raise SystemExit(f"engine error for {kw}: {d['error']}")
    if not d["verification"]["passed"]:
        raise SystemExit(f"verification FAILED for {kw}")
    b, o, x, c = d["baseline"], d["ovc"], d["derived"], d["compaction"]
    return {
        "key_type": d["settings"]["key_type"],
        "runs": d["settings"]["runs"],
        "key_length": d["settings"]["key_length"],
        "avg_key_length": round(d["settings"]["avg_key_length"], 2),
        "dup_rate": d["settings"]["dup_rate"],
        "total_keys": d["settings"]["total_keys"],
        "baseline_ms": round(b["time_ms"], 3),
        "ovc_ms": round(o["time_ms"], 3),
        "speedup": round(x["speedup"], 3),
        "tree_ms": round(d["tree_memcmp"]["time_ms"], 3),
        "tree_bytes": d["tree_memcmp"]["bytes_compared"],
        "tree_comparisons": d["tree_memcmp"]["comparisons"],
        "baseline_bytes": b["bytes_compared"],
        "ovc_bytes": o["bytes_compared"],
        "bytes_ratio": round(x["bytes_ratio"], 3),
        "bytes_reduction_pct": round(x["bytes_reduction_pct"], 2),
        "baseline_comparisons": b["comparisons"],
        "ovc_comparisons": o["comparisons"],
        "pct_decided_by_code": round(x["pct_decided_by_code"], 2),
        "output_records": c["output_records"],
        "dropped_versions": c["dropped_versions"],
        "output_size": o["output_size"],
        "prefix_compressed_size": o["prefix_compressed_size"],
        "key_compression_pct": round(x["key_compression_pct"], 2),
        "compression_pct": round(x["compression_pct"], 2),
        "avg_shared_prefix": round(x["avg_shared_prefix"], 2),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--keys", type=int, default=200000)
    ap.add_argument("--repeat", type=int, default=5)
    ap.add_argument("--machine", default=f"{platform.system()} {platform.machine()}, {os.cpu_count()} CPU threads")
    ap.add_argument("--label", default="Measured locally")
    a = ap.parse_args()
    if not os.path.exists(ENGINE):
        sys.exit("Engine not built. Run: make -C engine")

    N, R = a.keys, a.repeat
    base = dict(keys=N, runs=16, key_length=60, dup_rate=0.2, repeat=R, seed=7)
    data = {"meta": {
        "generated_at": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "machine": a.machine,
        "label": a.label,
        "keys_per_point": N,
        "repeat": R,
        "defaults": {k: v for k, v in base.items() if k != "repeat"},
    }}

    print("1/5 key families")
    data["families"] = [run(**{**base, "key_type": t}) for t in ["url", "log", "composite", "int", "random"]]

    print("2/5 number of runs")
    data["runs"] = []
    for t in ["url", "log", "int"]:
        for k in [2, 4, 8, 16, 32, 64]:
            data["runs"].append(run(**{**base, "key_type": t, "runs": k}))

    print("3/5 key length")
    data["key_length"] = []
    for t in ["url", "log", "random"]:
        for L in [8, 16, 32, 64, 100, 150, 200]:
            data["key_length"].append(run(**{**base, "key_type": t, "key_length": L}))

    print("4/5 duplicate / update rate")
    data["dup_rate"] = []
    for t in ["url", "int"]:
        for d in [0.0, 0.2, 0.4, 0.6, 0.8]:
            data["dup_rate"].append(run(**{**base, "key_type": t, "dup_rate": d}))

    print("5/5 input size")
    data["size"] = []
    for t in ["url", "int"]:
        for n in [1000, 10000, 100000, N]:
            data["size"].append(run(**{**base, "key_type": t, "keys": n}))

    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w") as f:
        json.dump(data, f, indent=1)
    print("wrote", OUT_JSON)

    try:
        plot(data)
    except ImportError:
        print("matplotlib not installed: skipping PNG graphs (pip install matplotlib)")


def plot(data):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    os.makedirs(OUT_PNG, exist_ok=True)
    NORMAL, OVC = "#e8590c", "#1c7ed6"

    fam = data["families"]
    names = [r["key_type"] for r in fam]
    fig, ax = plt.subplots(1, 2, figsize=(11, 4))
    x = range(len(names))
    ax[0].bar([i - 0.2 for i in x], [r["baseline_bytes"] / r["total_keys"] for r in fam], 0.4, label="Normal (heap + memcmp)", color=NORMAL)
    ax[0].bar([i + 0.2 for i in x], [r["ovc_bytes"] / r["total_keys"] for r in fam], 0.4, label="OVC tournament tree", color=OVC)
    ax[0].set_xticks(list(x), names); ax[0].set_ylabel("bytes compared per key"); ax[0].legend()
    ax[1].bar(names, [r["speedup"] for r in fam], color=OVC); ax[1].axhline(1, color="#888", lw=1)
    ax[1].set_ylabel("speedup (Normal time / OVC time)")
    fig.tight_layout(); fig.savefig(os.path.join(OUT_PNG, "families.png"), dpi=150)

    for key, xlabel, fname in [("runs", "number of runs merged (k)", "runs.png"),
                               ("key_length", "key length (bytes)", "key_length.png")]:
        fig, ax = plt.subplots(1, 2, figsize=(11, 4))
        for t in sorted({r["key_type"] for r in data[key]}):
            pts = [r for r in data[key] if r["key_type"] == t]
            xs = [r["runs"] if key == "runs" else r["key_length"] for r in pts]
            ax[0].plot(xs, [r["bytes_ratio"] for r in pts], marker="o", label=t)
            ax[1].plot(xs, [r["speedup"] for r in pts], marker="o", label=t)
        ax[0].set_ylabel("bytes compared: Normal / OVC"); ax[1].set_ylabel("speedup")
        for a_ in ax: a_.set_xlabel(xlabel); a_.legend()
        if key == "runs":
            for a_ in ax: a_.set_xscale("log", base=2)
        fig.tight_layout(); fig.savefig(os.path.join(OUT_PNG, fname), dpi=150)
    print("wrote PNG graphs to", OUT_PNG)


if __name__ == "__main__":
    main()
