// Data generators and key normalization.
// Every key family is converted into a byte string that sorts correctly with memcmp
// (a "normalized key"), so one OVC implementation serves all of them.
#pragma once
#include <algorithm>
#include <cmath>
#include <random>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>
#include "common.hpp"
#include "ovc_code.hpp"

namespace ovc {

struct GenSettings {
    std::string key_type = "url";   // url | log | composite | int | random
    uint32_t runs = 8;
    uint64_t keys = 100000;          // total input records (before per-run dedup)
    uint32_t key_length = 60;        // target length for url / log / random
    double dup_rate = 0.2;           // share of records that are another version of an existing key
    double tombstone_rate = 0.0;     // share of records that are delete markers
    uint64_t seed = 42;
};

// ---------- normalization ----------
inline void put_be64_signed(std::string& out, int64_t v) {
    uint64_t u = static_cast<uint64_t>(v) ^ (1ULL << 63);  // flip sign bit so negatives sort first
    for (int s = 56; s >= 0; s -= 8) out.push_back(static_cast<char>((u >> s) & 0xff));
}
inline void put_be32_signed(std::string& out, int32_t v) {
    uint32_t u = static_cast<uint32_t>(v) ^ (1U << 31);
    for (int s = 24; s >= 0; s -= 8) out.push_back(static_cast<char>((u >> s) & 0xff));
}

// ---------- key families ----------
class KeyFactory {
public:
    KeyFactory(const GenSettings& s, uint64_t unique_target) : s_(s), rng_(s.seed) {
        users_ = std::max<uint64_t>(50, unique_target / 40);
    }

    std::string make() {
        const std::string& t = s_.key_type;
        if (t == "url") return url();
        if (t == "log") return log();
        if (t == "composite") return composite();
        if (t == "int") return integer();
        if (t == "random") return random_str();
        throw std::runtime_error("unknown key type: " + t);
    }
    std::mt19937_64& rng() { return rng_; }

private:
    const GenSettings& s_;
    std::mt19937_64 rng_;
    uint64_t users_;

    uint64_t uni(uint64_t n) { return std::uniform_int_distribution<uint64_t>(0, n - 1)(rng_); }
    // skewed pick: low indexes are much more common (like real traffic)
    size_t skew(size_t n) {
        double r = std::uniform_real_distribution<double>(0.0, 1.0)(rng_);
        return std::min(n - 1, static_cast<size_t>(std::floor(n * r * r)));
    }
    std::string digits(uint64_t v, size_t width) {
        std::string d(width, '0');
        for (size_t i = width; i-- > 0 && v;) { d[i] = static_cast<char>('0' + v % 10); v /= 10; }
        return d;
    }
    std::string fill_digits(std::string prefix, size_t L) {
        size_t w = L > prefix.size() + 4 ? L - prefix.size() : 4;
        if (prefix.size() + w > L) prefix.resize(L > w ? L - w : 0);
        if (w > L) w = L;
        uint64_t cap = 1;
        for (size_t i = 0; i < std::min<size_t>(w, 18); ++i) cap *= 10;
        return prefix + digits(uni(cap), w);
    }

    std::string url() {
        static const char* dom[] = {"shop.example.com", "news.example.org", "api.example.net",
                                    "docs.example.io", "blog.example.com"};
        static const char* sec[] = {"products", "categories", "articles", "users",
                                    "orders", "search", "static", "media"};
        static const char* sub[] = {"electronics", "home-garden", "sports", "books",
                                    "fashion", "toys", "grocery", "beauty"};
        std::string p = "https://";
        p += dom[skew(5)]; p += '/'; p += sec[skew(8)]; p += '/'; p += sub[skew(8)]; p += "/item/";
        return fill_digits(p, s_.key_length);
    }

    std::string log() {
        static const char* ev[] = {"page_view", "click", "add_to_cart", "search",
                                   "purchase", "login", "logout"};
        std::string k = "user:" + digits(uni(users_), 7) + ":" +
                        digits(1767225600000ULL + uni(86400000ULL * 30), 13) + ":" + ev[skew(7)];
        if (k.size() < s_.key_length) {
            k += ":s";
            while (k.size() < s_.key_length) k += static_cast<char>('a' + uni(26));
        } else if (k.size() > s_.key_length) {
            k.resize(std::max<uint32_t>(s_.key_length, 8));
        }
        return k;
    }

    // (user_id INT32, timestamp INT64, event INT8): 13 bytes, binary normalized
    std::string composite() {
        std::string k;
        put_be32_signed(k, static_cast<int32_t>(uni(users_)));
        put_be64_signed(k, static_cast<int64_t>(1767225600000LL + static_cast<int64_t>(uni(86400000ULL * 30))));
        k.push_back(static_cast<char>(uni(7)));
        return k;
    }

    // short random 64-bit integers: the case where OVC should NOT help much
    std::string integer() {
        std::string k;
        put_be64_signed(k, static_cast<int64_t>(rng_()));
        return k;
    }

    std::string random_str() {
        std::string k(s_.key_length, 'a');
        for (auto& c : k) c = static_cast<char>('a' + uni(26));
        return k;
    }
};

// ---------- run assembly ----------
struct RawRec {
    std::string key;
    uint64_t seq;
    uint8_t tomb;
};

// Sorts one run, keeps only the newest version of a key inside the run,
// and pre-computes each key's OVC relative to its predecessor in the run.
// (In a real store this comes for free: prefix-compressed SSTables already
// record the shared-prefix length of every key.)
inline void finalize(Input& in, std::vector<std::vector<RawRec>>& raw) {
    in.runs.clear();
    in.runs.resize(raw.size());
    in.max_key_len = 0;
    in.total_records = 0;
    in.total_key_bytes = 0;
    for (size_t r = 0; r < raw.size(); ++r) {
        auto& v = raw[r];
        std::sort(v.begin(), v.end(), [](const RawRec& a, const RawRec& b) {
            int c = a.key.compare(b.key);
            return c != 0 ? c < 0 : a.seq > b.seq;
        });
        v.erase(std::unique(v.begin(), v.end(),
                            [](const RawRec& a, const RawRec& b) { return a.key == b.key; }),
                v.end());
        Run& run = in.runs[r];
        for (auto& rec : v) {
            run.off.push_back(static_cast<uint32_t>(run.arena.size()));
            run.len.push_back(static_cast<uint32_t>(rec.key.size()));
            run.arena += rec.key;
            run.seq.push_back(rec.seq);
            run.tomb.push_back(rec.tomb);
            in.max_key_len = std::max<uint32_t>(in.max_key_len, rec.key.size());
            in.total_key_bytes += rec.key.size();
        }
        in.total_records += v.size();
    }
    const uint64_t K = in.max_key_len + 1;
    for (auto& run : in.runs) {
        run.code.resize(run.size());
        for (size_t i = 0; i < run.size(); ++i) {
            run.code[i] = i == 0 ? code_from_empty(K, run.data(0), run.len[0])
                                 : compute_code(K, run.data(i - 1), run.len[i - 1], run.data(i), run.len[i]);
        }
    }
}

inline Input generate(const GenSettings& s) {
    if (s.runs < 1) throw std::runtime_error("runs must be >= 1");
    const uint64_t N = s.keys;
    const uint64_t unique_n = std::max<uint64_t>(1, static_cast<uint64_t>(std::llround(N * (1.0 - s.dup_rate))));
    KeyFactory f(s, unique_n);
    auto& rng = f.rng();

    std::vector<std::string> pool;
    pool.reserve(unique_n);
    std::unordered_set<std::string> seen;
    seen.reserve(unique_n * 2);
    uint64_t attempts = 0;
    while (pool.size() < unique_n && attempts < unique_n * 20 + 1000) {
        ++attempts;
        std::string k = f.make();
        if (seen.insert(k).second) pool.push_back(std::move(k));
    }

    std::vector<std::vector<RawRec>> raw(s.runs);
    std::uniform_int_distribution<uint32_t> pick_run(0, s.runs - 1);
    std::uniform_real_distribution<double> coin(0.0, 1.0);
    // Run r holds sequence numbers in [r * N, (r + 1) * N): a higher run index is newer.
    std::vector<uint64_t> next_seq(s.runs);
    for (uint32_t r = 0; r < s.runs; ++r) next_seq[r] = static_cast<uint64_t>(r) * (N + 1) + 1;
    for (uint64_t i = 0; i < N && !pool.empty(); ++i) {
        const std::string& k = i < pool.size() ? pool[i]
                                               : pool[std::uniform_int_distribution<size_t>(0, pool.size() - 1)(rng)];
        uint32_t r = pick_run(rng);
        uint8_t tomb = coin(rng) < s.tombstone_rate ? 1 : 0;
        raw[r].push_back({k, next_seq[r]++, tomb});
    }
    Input in;
    finalize(in, raw);
    return in;
}

// ---------- custom input (from the dashboard) ----------
// Format: one key per line, a blank line or a line "---" starts the next run.
// Runs are listed oldest first. A line starting with "!" is a tombstone for that key.
inline Input parse_custom(const std::string& text) {
    std::vector<std::vector<RawRec>> raw(1);
    uint64_t seq = 1;
    size_t pos = 0;
    while (pos <= text.size()) {
        size_t nl = text.find('\n', pos);
        if (nl == std::string::npos) nl = text.size();
        std::string line = text.substr(pos, nl - pos);
        if (!line.empty() && line.back() == '\r') line.pop_back();
        pos = nl + 1;
        if (line.empty() || line == "---") {
            if (!raw.back().empty()) raw.emplace_back();
            if (nl == text.size()) break;
            continue;
        }
        uint8_t tomb = 0;
        if (line[0] == '!') { tomb = 1; line.erase(0, 1); }
        if (line.size() > 200) line.resize(200);
        raw.back().push_back({line, seq++, tomb});
        if (nl == text.size()) break;
    }
    while (raw.size() > 1 && raw.back().empty()) raw.pop_back();
    // later runs must be newer: re-number sequence numbers run by run
    seq = 1;
    for (auto& r : raw)
        for (auto& rec : r) rec.seq = seq++;
    Input in;
    finalize(in, raw);
    return in;
}

// The step-through demo from the project documentation (section 3.3) plus compaction cases.
inline std::string demo_text(const std::string& name) {
    if (name == "fruits")
        return "apple\napplyfish\nbanana\ncherry\n---\n"
               "applyfast\napricot\n---\n"
               "apricot\nbandana\n---\n"
               "!banana\ncherry\n";
    if (name == "urls")
        return "https://shop.example.com/books/1042\nhttps://shop.example.com/toys/0007\n---\n"
               "https://shop.example.com/books/1001\nhttps://shop.example.com/books/1099\n---\n"
               "https://shop.example.com/books/1042\nhttps://shop.example.com/sports/0310\n---\n"
               "https://shop.example.com/books/1005\n!https://shop.example.com/toys/0007\n";
    if (name == "logs")
        return "user:0042:1767225600:click\nuser:0042:1767225660:view\nuser:0077:1767225600:login\n---\n"
               "user:0042:1767225630:search\nuser:0077:1767225600:login\n---\n"
               "user:0042:1767225600:click\nuser:0050:1767225601:view\n!user:0077:1767225600:login\n";
    if (name == "integers")
        return "017\n042\n093\n---\n005\n042\n061\n---\n029\n088\n---\n003\n070\n";
    throw std::runtime_error("unknown demo: " + name);
}

}  // namespace ovc
