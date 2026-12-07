// Runs both merges on identical input, verifies them and builds the JSON result
// (the "engine output contract", documentation section 5.2).
#pragma once
#include <algorithm>
#include <chrono>
#include <string>
#include <vector>
#include "common.hpp"
#include "generator.hpp"
#include "json.hpp"
#include "merge.hpp"

namespace ovc {

struct LabOptions {
    std::string source = "generated";   // generated | demo | custom
    std::string demo_name;
    GenSettings gen;
    bool bottommost = false;
    uint32_t value_size = 32;
    int repeat = 0;                     // 0 = automatic
    std::string trace = "auto";         // auto | on | off
};

inline uint32_t varint_len(uint64_t v) { uint32_t n = 1; while (v >= 128) { v >>= 7; ++n; } return n; }

struct Sizes { uint64_t raw = 0, prefix = 0, key_raw = 0, key_prefix = 0, shared_total = 0; };

// Output format: [varint key length][key][8-byte seq][1-byte type][value]
// Prefix-compressed: [varint shared][varint suffix length][suffix][8-byte seq][1-byte type][value]
// The shared length comes straight from each emitted key's offset-value code.
inline Sizes output_sizes(const Input& in, const MergeResult& r, uint32_t value_size, bool with_codes) {
    Sizes s;
    const uint64_t K = in.max_key_len + 1;
    for (size_t j = 0; j < r.emitted.size(); ++j) {
        const auto& o = r.emitted[j];
        const uint64_t len = in.runs[o.run].len[o.idx];
        s.key_raw += varint_len(len) + len;
        s.raw += varint_len(len) + len + 9 + value_size;
        if (with_codes) {
            const uint64_t c = r.emitted_code[j];
            const uint64_t shared = c == CODE_DUP ? len : code_offset(K, c);
            s.shared_total += shared;
            const uint64_t kp = varint_len(shared) + varint_len(len - shared) + (len - shared);
            s.key_prefix += kp;
            s.prefix += kp + 9 + value_size;
        }
    }
    return s;
}

template <class F>
double time_ms(F&& f, int repeat) {
    std::vector<double> t;
    for (int i = 0; i < repeat; ++i) {
        auto a = std::chrono::steady_clock::now();
        f();
        auto b = std::chrono::steady_clock::now();
        t.push_back(std::chrono::duration<double, std::milli>(b - a).count());
    }
    std::sort(t.begin(), t.end());
    return t[t.size() / 2];
}

inline void write_entry(Json& j, const TEntry& e, uint64_t K) {
    j.begin_obj();
    j.kv("run", e.run);
    if (e.run < 0) { j.kv("sentinel", true); j.end_obj(); return; }
    j.kv("key", e.key);
    if (e.code == CODE_DUP) { j.kv("code", 0ULL); j.kv("duplicate", true); }
    else if (e.code != CODE_INF) {
        j.kv("code", static_cast<unsigned long long>(e.code));
        j.kv("offset", static_cast<unsigned long long>(code_offset(K, e.code)));
        j.kv("value", display_byte(code_value(e.code)));
    }
    j.end_obj();
}

inline void write_code(Json& j, const char* name, uint64_t code, uint64_t K) {
    j.key(name);
    if (code == CODE_INF) { j.null(); return; }
    j.begin_obj();
    j.kv("code", static_cast<unsigned long long>(code));
    if (code == CODE_DUP) j.kv("duplicate", true);
    else { j.kv("offset", static_cast<unsigned long long>(code_offset(K, code))); j.kv("value", display_byte(code_value(code))); }
    j.end_obj();
}

inline void write_frames(Json& j, const Trace& tr, uint64_t K) {
    j.begin_arr();
    for (const auto& f : tr.frames) {
        j.begin_obj();
        j.kv("kind", f.kind);
        if (f.kind == "pop") { j.key("out"); write_entry(j, f.out, K); j.kv("action", f.action); }
        j.key("comparisons").begin_arr();
        for (const auto& c : f.cmps) {
            j.begin_obj();
            j.kv("node", c.node);
            j.key("a"); write_entry(j, c.a, K);
            j.key("b"); write_entry(j, c.b, K);
            j.kv("decided_by", c.decided_by);
            j.kv("bytes", static_cast<unsigned long long>(c.bytes));
            j.kv("memcmp_bytes", static_cast<unsigned long long>(c.memcmp_bytes));
            j.kv("winner_run", c.winner_run);
            j.kv("loser_run", c.loser_run);
            if (c.decided_by != "memcmp" && c.decided_by != "duplicate-check") {
                write_code(j, "loser_before", c.loser_code_before, K);
                write_code(j, "loser_after", c.loser_code_after, K);
            }
            j.end_obj();
        }
        j.end_arr();
        if (!f.nodes.empty()) {
            j.key("nodes").begin_arr();
            for (size_t n = 1; n < f.nodes.size(); ++n) write_entry(j, f.nodes[n], K);
            j.end_arr();
            j.key("top"); write_entry(j, f.top, K);
        }
        j.kv("cum_bytes", static_cast<unsigned long long>(f.cum_bytes));
        j.kv("cum_comparisons", static_cast<unsigned long long>(f.cum_comparisons));
        j.end_obj();
    }
    j.end_arr();
}

struct Verification {
    bool outputs_match = true;
    bool sorted = true;
    bool codes_match = true;
    uint64_t codes_checked = 0;
};

inline Verification verify(const Input& in, const MergeResult& heap, const MergeResult& ovcr) {
    Verification v;
    const uint64_t K = in.max_key_len + 1;
    if (heap.emitted.size() != ovcr.emitted.size()) v.outputs_match = false;
    for (size_t i = 0; v.outputs_match && i < heap.emitted.size(); ++i)
        if (heap.emitted[i].run != ovcr.emitted[i].run || heap.emitted[i].idx != ovcr.emitted[i].idx)
            v.outputs_match = false;
    for (size_t i = 0; i < ovcr.emitted.size(); ++i) {
        const auto& o = ovcr.emitted[i];
        const Run& R = in.runs[o.run];
        uint64_t fresh;
        if (i == 0) fresh = code_from_empty(K, R.data(o.idx), R.len[o.idx]);
        else {
            const auto& p = ovcr.emitted[i - 1];
            const Run& Q = in.runs[p.run];
            if (Q.key(p.idx) >= R.key(o.idx)) v.sorted = false;
            fresh = compute_code(K, Q.data(p.idx), Q.len[p.idx], R.data(o.idx), R.len[o.idx]);
        }
        if (fresh != ovcr.emitted_code[i]) v.codes_match = false;
        v.codes_checked++;
    }
    return v;
}

inline std::string run_lab(const LabOptions& opt) {
    Input in;
    if (opt.source == "demo") in = parse_custom(demo_text(opt.demo_name));
    else if (opt.source == "custom") in = parse_custom(opt.demo_name);   // demo_name carries the text
    else in = generate(opt.gen);
    const uint64_t K = in.max_key_len + 1;

    const bool want_trace = opt.trace == "on" ||
                            (opt.trace == "auto" && in.total_records <= 64 && in.runs.size() <= 16);

    // 1) instrumented runs: counters, outputs, optional trace
    Stats hs, os;
    Trace ht, ot;
    MergeResult hr = HeapMerge<true>(in, opt.bottommost, &hs, want_trace ? &ht : nullptr).run();
    MergeResult orr = OvcMerge<true>(in, opt.bottommost, &os, want_trace ? &ot : nullptr).run();
    Verification ver = verify(in, hr, orr);

    // 2) timed runs without instrumentation
    int repeat = opt.repeat;
    if (repeat <= 0) repeat = in.total_records <= 20000 ? 9 : in.total_records <= 200000 ? 5 : in.total_records <= 2000000 ? 3 : 1;
    // Interleave the engines so that noise on a shared machine hits all of them alike.
    std::vector<double> th, to, tt;
    volatile size_t sink = 0;
    auto clock_ms = [](auto&& f) {
        auto a = std::chrono::steady_clock::now();
        f();
        return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - a).count();
    };
    for (int rep = 0; rep < repeat; ++rep) {
        th.push_back(clock_ms([&] { sink = sink + HeapMerge<false>(in, opt.bottommost).run().emitted.size(); }));
        to.push_back(clock_ms([&] { sink = sink + OvcMerge<false>(in, opt.bottommost).run().emitted.size(); }));
        tt.push_back(clock_ms([&] { sink = sink + TreeMemcmpMerge<false>(in, opt.bottommost).run().emitted.size(); }));
    }
    auto median = [](std::vector<double> v) { std::sort(v.begin(), v.end()); return v[v.size() / 2]; };
    const double h_ms = median(th), o_ms = median(to), t_ms = median(tt);
    Stats ts;
    TreeMemcmpMerge<true>(in, opt.bottommost, &ts).run();

    Sizes hsz = output_sizes(in, hr, opt.value_size, false);
    Sizes osz = output_sizes(in, orr, opt.value_size, true);

    Json j;
    j.begin_obj();
    j.kv("engine", "ovc-compaction-lab 1.0");
    // ---- settings echo
    j.key("settings").begin_obj();
    j.kv("source", opt.source);
    if (opt.source == "demo") j.kv("demo", opt.demo_name);
    j.kv("key_type", opt.source == "generated" ? opt.gen.key_type : std::string("text"));
    j.kv("runs", static_cast<unsigned long long>(in.runs.size()));
    if (opt.source == "generated") {
        j.kv("key_length", opt.gen.key_length);
        j.kv("dup_rate", opt.gen.dup_rate);
        j.kv("tombstone_rate", opt.gen.tombstone_rate);
        j.kv("requested_keys", static_cast<unsigned long long>(opt.gen.keys));
        j.kv("seed", static_cast<unsigned long long>(opt.gen.seed));
    }
    j.kv("total_keys", static_cast<unsigned long long>(in.total_records));
    j.kv("bottommost", opt.bottommost);
    j.kv("value_size", opt.value_size);
    j.kv("repeat", repeat);
    j.kv("max_key_length", in.max_key_len);
    j.kv("avg_key_length", in.total_records ? static_cast<double>(in.total_key_bytes) / in.total_records : 0.0);
    j.kv("K", static_cast<unsigned long long>(K));
    j.end_obj();
    // ---- baseline
    j.key("baseline").begin_obj();
    j.kv("name", "Binary heap + memcmp");
    j.kv("time_ms", h_ms);
    j.kv("bytes_compared", static_cast<unsigned long long>(hs.bytes_compared));
    j.kv("comparisons", static_cast<unsigned long long>(hs.comparisons));
    j.kv("duplicate_checks", static_cast<unsigned long long>(hs.dup_checks));
    j.kv("output_records", static_cast<unsigned long long>(hr.emitted.size()));
    j.kv("output_size", static_cast<unsigned long long>(hsz.raw));
    j.kv("output_key_bytes", static_cast<unsigned long long>(hsz.key_raw));
    j.end_obj();
    // ---- ovc
    j.key("ovc").begin_obj();
    j.kv("name", "Tournament tree + offset-value codes");
    j.kv("time_ms", o_ms);
    j.kv("bytes_compared", static_cast<unsigned long long>(os.bytes_compared));
    j.kv("comparisons", static_cast<unsigned long long>(os.comparisons));
    j.kv("decided_by_code", static_cast<unsigned long long>(os.code_decided));
    j.kv("decided_by_bytes", static_cast<unsigned long long>(os.byte_decided));
    j.kv("duplicates_from_code", static_cast<unsigned long long>(os.dups_from_code));
    j.kv("output_records", static_cast<unsigned long long>(orr.emitted.size()));
    j.kv("output_size", static_cast<unsigned long long>(osz.raw));
    j.kv("prefix_compressed_size", static_cast<unsigned long long>(osz.prefix));
    j.kv("output_key_bytes", static_cast<unsigned long long>(osz.key_raw));
    j.kv("prefix_compressed_key_bytes", static_cast<unsigned long long>(osz.key_prefix));
    j.end_obj();
    // ---- ablation: same tree, no codes
    j.key("tree_memcmp").begin_obj();
    j.kv("name", "Tournament tree + memcmp (no codes)");
    j.kv("time_ms", t_ms);
    j.kv("bytes_compared", static_cast<unsigned long long>(ts.bytes_compared));
    j.kv("comparisons", static_cast<unsigned long long>(ts.comparisons));
    j.kv("duplicate_checks", static_cast<unsigned long long>(ts.dup_checks));
    j.end_obj();
    // ---- compaction
    j.key("compaction").begin_obj();
    j.kv("input_records", static_cast<unsigned long long>(in.total_records));
    j.kv("output_records", static_cast<unsigned long long>(orr.emitted.size()));
    j.kv("dropped_versions", static_cast<unsigned long long>(orr.dropped_versions));
    j.kv("suppressed_by_tombstone", static_cast<unsigned long long>(orr.suppressed_by_tombstone));
    j.kv("tombstones_kept", static_cast<unsigned long long>(orr.tombstones_kept));
    j.kv("tombstones_dropped", static_cast<unsigned long long>(orr.tombstones_dropped));
    j.end_obj();
    // ---- derived
    auto ratio = [](double a, double b) { return b > 0 ? a / b : 0.0; };
    j.key("derived").begin_obj();
    j.kv("speedup", ratio(h_ms, o_ms));
    j.kv("bytes_reduction_pct", hs.bytes_compared ? 100.0 * (1.0 - ratio(os.bytes_compared, hs.bytes_compared)) : 0.0);
    j.kv("bytes_ratio", ratio(static_cast<double>(hs.bytes_compared), static_cast<double>(os.bytes_compared)));
    j.kv("comparisons_reduction_pct", hs.comparisons ? 100.0 * (1.0 - ratio(os.comparisons, hs.comparisons)) : 0.0);
    j.kv("pct_decided_by_code", os.comparisons ? 100.0 * os.code_decided / os.comparisons : 0.0);
    j.kv("baseline_bytes_per_record", ratio(hs.bytes_compared, in.total_records));
    j.kv("ovc_bytes_per_record", ratio(os.bytes_compared, in.total_records));
    j.kv("compression_pct", osz.raw ? 100.0 * (1.0 - ratio(osz.prefix, osz.raw)) : 0.0);
    j.kv("key_compression_pct", osz.key_raw ? 100.0 * (1.0 - ratio(osz.key_prefix, osz.key_raw)) : 0.0);
    j.kv("avg_shared_prefix", ratio(osz.shared_total, orr.emitted.size()));
    j.end_obj();
    // ---- verification
    j.key("verification").begin_obj();
    j.kv("outputs_match", ver.outputs_match);
    j.kv("sorted", ver.sorted);
    j.kv("codes_match", ver.codes_match);
    j.kv("codes_checked", static_cast<unsigned long long>(ver.codes_checked));
    j.kv("passed", ver.outputs_match && ver.sorted && ver.codes_match);
    j.end_obj();
    // ---- trace (small inputs only)
    j.key("trace");
    if (!want_trace) j.null();
    else {
        j.begin_obj();
        j.kv("tree_size", ot.tree_size);
        j.key("runs").begin_arr();
        for (const auto& R : in.runs) {
            j.begin_arr();
            for (size_t i = 0; i < R.size(); ++i) {
                j.begin_obj();
                j.kv("key", display_key(R.key(i)));
                j.kv("seq", static_cast<unsigned long long>(R.seq[i]));
                j.kv("tombstone", R.tomb[i] != 0);
                write_code(j, "code", R.code[i], K);
                j.end_obj();
            }
            j.end_arr();
        }
        j.end_arr();
        j.key("output").begin_arr();
        for (size_t i = 0; i < orr.emitted.size(); ++i) {
            const auto& o = orr.emitted[i];
            const Run& R = in.runs[o.run];
            const uint64_t c = orr.emitted_code[i];
            const uint64_t shared = c == CODE_DUP ? R.len[o.idx] : code_offset(K, c);
            const std::string full = display_key(R.key(o.idx));
            j.begin_obj();
            j.kv("key", full);
            j.kv("run", o.run);
            j.kv("tombstone", R.tomb[o.idx] != 0);
            j.kv("shared", static_cast<unsigned long long>(shared));
            j.kv("suffix", printable(R.key(o.idx)) ? full.substr(shared) : display_key(R.key(o.idx).substr(shared)));
            j.end_obj();
        }
        j.end_arr();
        j.key("ovc_frames"); write_frames(j, ot, K);
        j.key("heap_frames"); write_frames(j, ht, K);
        j.end_obj();
    }
    j.end_obj();
    return j.out;
}

}  // namespace ovc
