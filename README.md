# OVC Compaction Lab

A C++ merge and compaction engine with a web dashboard. It shows, with measured numbers, how much comparison work
**offset-value coding (OVC)** removes when merging sorted data, and where it does not help.

B.Tech project, Mathematics and Computing, Delhi Technological University.
Made by **Siddharth Kalra** (23/MC/152) and **Sonu Saini** (2K23/MC/154). Supervised by **Prof. Brij Kishore Tyagi**.

Based on: Graefe, Sistla, Venkatachalapathi. *Offset-Value Coding in Database Query Execution*.
ACM TODS 51(4), Article 21, 2026. https://doi.org/10.1145/3778176

---

## What is inside

```
engine/          C++17 engine (standalone CLI, no dependencies)
  src/ovc_code.hpp    OVC = (K - offset) * 256 + value
  src/generator.hpp   key families (url, log, composite, int, random), normalized keys, demos
  src/merge.hpp       HeapMerge (baseline), OvcMerge (tournament tree), TreeMemcmpMerge (ablation)
  src/lab.hpp         runs both merges, verifies them, prints the JSON result (output contract)
  tests/              correctness tests (section 12 of the documentation)
  examples/           sample JSON outputs (useful as mock data)
server/          Express API: validates settings, launches the engine with child_process.spawn
web/             React + D3 dashboard (Vite)
bench/           Python benchmark sweep -> web/public/data/benchmarks.json (+ PNG graphs)
Dockerfile       one image: g++ build -> React build -> Node runtime
render.yaml      Render blueprint (one Docker web service)
```

### Dashboard pages
| Page | What it shows |
|---|---|
| Home | The problem, the idea, headline results, the system workflow |
| How OVC Works | OVC calculator (bytes and the paper's column example), animated worked example, try-your-own keys, operators, compaction rules, limits |
| Lab | Pick key type / runs / keys / length / duplicates / tombstones → Normal vs OVC side by side, charts, plain-language explanation, run history |
| Step-Through | Tournament tree of losers merging 8–10 keys step by step, bytes per match vs memcmp, prefix-compressed output, custom keys |
| Experiments | Sweeps over key family, number of runs, key length, update rate, input size, output compression |
| About Us | Team, supervisor, contact, reference, future work |

Light/dark theme toggle, responsive down to phone width. Names and contacts are in `web/src/config/team.js`
(phone numbers are hidden unless `SHOW_PHONE = true`).

---

## Run locally

Requirements: g++ (C++17), make, Node.js 18+, Python 3 (only for benchmarks).

```bash
# 1. build and test the engine
make -C engine
make -C engine test            # 3,900+ checks

# 2. install the API and the dashboard
npm --prefix server install
npm --prefix web install

# 3a. development (two terminals)
node server/index.js           # API on http://localhost:3000
npm --prefix web run dev       # dashboard on http://localhost:5173 (proxies /api)

# 3b. or production-style (one server)
npm --prefix web run build
node server/index.js           # open http://localhost:3000
```

On Windows, use WSL or MSYS2 for `make`/`g++`, or compile directly:
`g++ -O2 -std=c++17 -o engine/build/ovc_engine engine/src/main.cpp`

### Use the engine on its own
```bash
./engine/build/ovc_engine --help
./engine/build/ovc_engine --key-type url --runs 16 --keys 1000000 --key-length 80
./engine/build/ovc_engine --demo fruits              # includes the step-through trace
printf 'b\na\n---\nc\n!a\n' | ./engine/build/ovc_engine --stdin
```

---

## Benchmarks (official numbers for the report)

The Experiments page ships with numbers prefilled from the development workspace (a shared 2-vCPU cloud machine,
200,000 keys per point, clearly labelled on the page). Regenerate them on the laptop before the report:

```bash
make -C engine
pip install matplotlib        # optional, for PNG graphs in bench/results/
python3 bench/run_benchmarks.py --keys 1000000 --machine "Siddharth's laptop (CPU, RAM)" --label "Measured on our laptop."
```

This overwrites `web/public/data/benchmarks.json`; rebuild the dashboard (or redeploy) to show the new numbers.
Byte and comparison counts are exact and machine-independent; timings depend on the machine.

---

## Deploy on Render

1. Push this folder to a GitHub repository.
2. On Render: **New → Blueprint**, select the repository (it reads `render.yaml`).
   Or **New → Web Service → Docker**, health check path `/api/health`.
3. The Dockerfile builds the engine (and runs its tests), builds the React app, and starts Express.

Practical notes (from the documentation, section 10):
- The free tier sleeps when idle: open the site a few minutes before a demo or viva.
- Inputs are capped at 1,000,000 keys (`MAX_KEYS`); the API runs at most `MAX_CONCURRENT` merges at once and rate-limits per IP.
- Keep a local copy running and a short screen recording as a fallback.

Environment variables: `PORT`, `ENGINE_PATH`, `WEB_DIST`, `MAX_KEYS`, `MAX_CONCURRENT`, `MAX_QUEUE`, `ENGINE_TIMEOUT_MS`.

---

## API

`POST /api/run`

```jsonc
{ "mode": "generated", "keyType": "url", "runs": 16, "keys": 200000,
  "keyLength": 80, "dupRate": 0.2, "tombstoneRate": 0.02, "bottommost": false, "seed": 42 }
{ "mode": "demo", "demo": "fruits" }                 // fruits | urls | logs | integers
{ "mode": "custom", "text": "apple\napplyfish\n---\napplyfast\n!apple" }
```

Response (engine output contract): `settings`, `baseline` (time, bytes compared, comparisons, output size),
`ovc` (time, bytes compared, decided by code / bytes, duplicates from code, output size, prefix-compressed size),
`tree_memcmp` (ablation), `compaction`, `derived` (speedup, byte reduction, …), `verification`,
and `trace` for inputs of at most 64 keys. See `engine/examples/`.

`GET /api/health`, `GET /api/meta`

---

## How the measurement works

- **Bytes compared** = byte positions examined during key comparisons (common prefix + the differing byte).
  The baseline also counts the extra comparison it needs to detect duplicates.
- Input runs carry each key's code relative to its predecessor, as a prefix-compressed SSTable already stores
  the shared-prefix length; computing them is not counted.
- Timed runs are uninstrumented, interleaved between engines, and the median is reported.
- Every run is verified: OVC output = heap output, output strictly sorted, every propagated code equals a code
  recomputed from scratch.
- `TreeMemcmpMerge` (same tree, no codes) separates the benefit of the codes from the benefit of the tree.
