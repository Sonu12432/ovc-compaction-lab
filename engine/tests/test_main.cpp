// Correctness tests (documentation section 12).
//  - recompute every OVC from scratch on the output and compare with the propagated code
//  - OVC merge output == heap merge output == std::sort reference
//  - compaction rules: newest version wins, tombstones suppress older versions, no key lost
//  - edge cases: empty runs, a single run, keys that are prefixes of others, all-equal keys
#include <cstdio>
#include <map>
#include <string>
#include <vector>
#include "lab.hpp"

using namespace ovc;

static int failures = 0, checks = 0;
#define CHECK(cond, msg)                                                       \
    do {                                                                       \
        ++checks;                                                              \
        if (!(cond)) { ++failures; std::printf("  FAIL: %s (%s:%d)\n", msg, __FILE__, __LINE__); } \
    } while (0)

struct Ref { std::string key; uint64_t seq; bool tomb; };

// Reference compaction using std::sort.
static std::vector<std::string> reference(const Input& in, bool bottommost) {
    std::vector<Ref> all;
    for (const auto& r : in.runs)
        for (size_t i = 0; i < r.size(); ++i) all.push_back({std::string(r.key(i)), r.seq[i], r.tomb[i] != 0});
    std::sort(all.begin(), all.end(), [](const Ref& a, const Ref& b) {
        return a.key != b.key ? a.key < b.key : a.seq > b.seq;
    });
    std::vector<std::string> out;
    for (size_t i = 0; i < all.size(); ++i) {
        if (i && all[i].key == all[i - 1].key) continue;          // older version
        if (all[i].tomb && bottommost) continue;                   // tombstone at bottom level
        out.push_back(all[i].key);
    }
    return out;
}

static std::vector<std::string> keys_of(const Input& in, const MergeResult& r) {
    std::vector<std::string> v;
    for (auto& o : r.emitted) v.emplace_back(in.runs[o.run].key(o.idx));
    return v;
}

static void check_input(const Input& in, const char* name) {
    for (bool bottom : {false, true}) {
        Stats hs, os;
        MergeResult h = HeapMerge<true>(in, bottom, &hs).run();
        MergeResult o = OvcMerge<true>(in, bottom, &os).run();
        MergeResult hf = HeapMerge<false>(in, bottom).run();
        MergeResult of = OvcMerge<false>(in, bottom).run();
        Verification v = verify(in, h, o);
        auto ref = reference(in, bottom);
        char msg[256];
        std::snprintf(msg, sizeof msg, "%s%s: outputs match", name, bottom ? " (bottom-most)" : "");
        CHECK(v.outputs_match, msg);
        std::snprintf(msg, sizeof msg, "%s%s: codes recomputed from scratch match", name, bottom ? " (bottom-most)" : "");
        CHECK(v.codes_match, msg);
        std::snprintf(msg, sizeof msg, "%s%s: output strictly sorted", name, bottom ? " (bottom-most)" : "");
        CHECK(v.sorted, msg);
        std::snprintf(msg, sizeof msg, "%s%s: equals std::sort reference", name, bottom ? " (bottom-most)" : "");
        CHECK(keys_of(in, o) == ref, msg);
        std::snprintf(msg, sizeof msg, "%s%s: uninstrumented runs agree", name, bottom ? " (bottom-most)" : "");
        CHECK(keys_of(in, hf) == ref && keys_of(in, of) == ref, msg);
        Stats ts;
        MergeResult tm = TreeMemcmpMerge<true>(in, bottom, &ts).run();
        MergeResult tf = TreeMemcmpMerge<false>(in, bottom).run();
        std::snprintf(msg, sizeof msg, "%s%s: tree+memcmp ablation agrees", name, bottom ? " (bottom-most)" : "");
        CHECK(keys_of(in, tm) == ref && keys_of(in, tf) == ref, msg);
        std::snprintf(msg, sizeof msg, "%s%s: no record lost", name, bottom ? " (bottom-most)" : "");
        CHECK(o.emitted.size() + o.dropped_versions + o.tombstones_dropped == in.total_records, msg);
    }
}

static Input from_runs(const std::vector<std::vector<std::string>>& runs) {
    std::vector<std::vector<RawRec>> raw(runs.size());
    uint64_t seq = 1;
    for (size_t r = 0; r < runs.size(); ++r)
        for (auto k : runs[r]) {
            uint8_t t = 0;
            if (!k.empty() && k[0] == '!') { t = 1; k.erase(0, 1); }
            raw[r].push_back({k, seq++, t});
        }
    Input in;
    finalize(in, raw);
    return in;
}

int main() {
    std::printf("OVC Compaction Lab - correctness tests\n");

    // --- formula from the documentation (domain 100, 4 columns): (4 - 0) * 100 + 5 = 405
    {
        auto code = [](uint64_t K, uint64_t D, uint64_t off, uint64_t val) { return (K - off) * D + val; };
        CHECK(code(4, 100, 0, 5) == 405, "paper Fig. 2 example gives 405");
        CHECK(code(4, 100, 1, 5) == 305, "filter theorem example (5,5,6,7) vs (5,4,7,3) gives 305");
        CHECK(std::max(code(4, 100, 3, 3), code(4, 100, 1, 5)) == 305, "filter theorem: max of codes");
    }

    // --- worked example of section 3.3: base 'apple', candidates applyfish / applyfast
    {
        Input in = from_runs({{"apple", "applyfish"}, {"applyfast"}});
        Stats st;
        Trace tr;
        MergeResult r = OvcMerge<true>(in, false, &st, &tr).run();
        auto ks = keys_of(in, r);
        CHECK((ks == std::vector<std::string>{"apple", "applyfast", "applyfish"}), "worked example order");
        bool found = false;
        for (auto& f : tr.frames)
            for (auto& c : f.cmps)
                if (c.decided_by == "bytes" && ((c.a.key == "applyfish" && c.b.key == "applyfast") ||
                                                (c.a.key == "applyfast" && c.b.key == "applyfish"))) {
                    found = true;
                    CHECK(c.bytes == 2, "worked example reads 2 bytes");
                    CHECK(c.memcmp_bytes == 7, "plain memcmp would read 7 bytes");
                    const uint64_t K = in.max_key_len + 1;
                    CHECK(code_offset(K, c.loser_code_after) == 6 && code_value(c.loser_code_after) == 'i',
                          "loser applyfish gets offset 6, value 'i'");
                }
        CHECK(found, "worked example comparison present in trace");
    }

    // --- edge cases
    check_input(from_runs({{}, {"b", "d"}, {}, {"a", "c"}}), "empty runs");
    check_input(from_runs({{}, {}}), "all runs empty");
    check_input(from_runs({{"a", "b", "c", "d"}}), "single run");
    check_input(from_runs({{"a", "abc", "abcde"}, {"ab", "abcd", "abcdef"}, {"", "abc"}}), "keys that are prefixes of other keys");
    check_input(from_runs({{"same"}, {"same"}, {"same"}, {"same"}, {"same"}}), "all-equal keys");
    check_input(from_runs({{"k1", "k2", "k3"}, {"!k2"}, {"k2", "k4"}, {"!k4", "!k9"}}), "tombstones");
    {
        Input in = from_runs({{"x", "y"}, {"y"}, {"!y"}});
        MergeResult r = OvcMerge<false>(in, false).run();
        auto ks = keys_of(in, r);
        CHECK(ks.size() == 2 && in.runs[r.emitted[1].run].tomb[r.emitted[1].idx] == 1,
              "newest version (a tombstone) wins over older values");
        MergeResult b = OvcMerge<false>(in, true).run();
        CHECK(keys_of(in, b) == std::vector<std::string>{"x"}, "tombstone dropped at bottom-most level");
    }
    {
        Input in = from_runs({{"a"}, {"a"}, {"a"}});
        MergeResult r = OvcMerge<false>(in, false).run();
        CHECK(r.emitted.size() == 1 && r.emitted[0].run == 2, "newest of three equal keys survives");
    }

    // --- demos
    for (const char* d : {"fruits", "urls", "logs", "integers"}) check_input(parse_custom(demo_text(d)), d);

    // --- random data, every key family, many settings
    const char* fams[] = {"url", "log", "composite", "int", "random"};
    int cases = 0;
    for (const char* f : fams)
        for (uint32_t runs : {1u, 2u, 3u, 7u, 16u, 33u})
            for (double dup : {0.0, 0.3, 0.8})
                for (uint32_t len : {8u, 40u, 120u}) {
                    GenSettings g;
                    g.key_type = f; g.runs = runs; g.keys = 3000; g.dup_rate = dup;
                    g.key_length = len; g.tombstone_rate = 0.1; g.seed = 1000 + cases;
                    Input in = generate(g);
                    char name[128];
                    std::snprintf(name, sizeof name, "%s k=%u dup=%.1f len=%u", f, runs, dup, len);
                    int before = failures;
                    check_input(in, name);
                    if (failures != before) std::printf("  ^ in case %s\n", name);
                    ++cases;
                }
    std::printf("  %d generated cases\n", cases);

    std::printf("%d checks, %d failures\n", checks, failures);
    std::printf(failures ? "TESTS FAILED\n" : "ALL TESTS PASSED\n");
    return failures ? 1 : 0;
}
