// The two merge engines compared by the lab:
//   1. HeapMerge - binary-heap k-way merge using memcmp (what most storage engines do today)
//   2. OvcMerge  - tournament tree of losers where every waiting key carries an
//                  offset-value code relative to the last output key
// Both apply the same compaction rules: newest version of a key wins, older
// versions are dropped, tombstones hide older versions and are kept unless
// this is the bottom-most level.
#pragma once
#include <algorithm>
#include <string>
#include <vector>
#include "common.hpp"
#include "ovc_code.hpp"

namespace ovc {

// ------------------------------------------------------------------ trace types
struct TEntry {
    int run = -1;            // -1 = sentinel (empty / exhausted run)
    std::string key;
    uint64_t code = CODE_INF;
};
struct TCmp {
    int node = 0;            // tree node (OVC) or heap slot (baseline)
    TEntry a, b;             // the two candidates before the comparison
    std::string decided_by;  // "code", "bytes", "duplicate", "sentinel", "memcmp"
    uint64_t bytes = 0;      // bytes examined by this engine
    uint64_t memcmp_bytes = 0;  // bytes a plain memcmp would have examined
    int winner_run = -1;
    int loser_run = -1;
    uint64_t loser_code_before = CODE_INF;
    uint64_t loser_code_after = CODE_INF;
};
struct TFrame {
    std::string kind;        // "build" or "pop"
    TEntry out;              // record leaving the tree / heap (pop only)
    std::string action;      // "emit", "drop-older-version", "drop-tombstone"
    std::vector<TCmp> cmps;
    std::vector<TEntry> nodes;  // OVC: losers in internal nodes 1..P-1 (index 0 unused)
    TEntry top;              // current overall winner after this step
    uint64_t cum_bytes = 0;
    uint64_t cum_comparisons = 0;
};
struct Trace {
    int tree_size = 0;       // P (number of leaves, power of two)
    std::vector<TFrame> frames;
};

inline uint64_t full_memcmp_bytes(const Run& ra, size_t ia, const Run& rb, size_t ib) {
    uint64_t ex = 0;
    lcp(ra.data(ia), ra.len[ia], rb.data(ib), rb.len[ib], 0, ex);
    return ex;
}

// Applies the compaction rule to one record leaving the merge in sorted order.
struct Compactor {
    bool bottommost = false;
    bool group_tomb = false;
    MergeResult* res = nullptr;

    // new_key = false when this record has the same key as the previous one (an older version)
    Action decide(bool new_key, bool tomb) {
        if (!new_key) {
            res->dropped_versions++;
            if (group_tomb) res->suppressed_by_tombstone++;
            return Action::DropOlderVersion;
        }
        group_tomb = tomb;
        if (tomb) {
            if (bottommost) { res->tombstones_dropped++; return Action::DropTombstone; }
            res->tombstones_kept++;
        }
        return Action::Emit;
    }
};

inline const char* action_name(Action a) {
    switch (a) {
        case Action::Emit: return "emit";
        case Action::DropOlderVersion: return "drop-older-version";
        default: return "drop-tombstone";
    }
}

// ================================================================== baseline
template <bool Count>
class HeapMerge {
public:
    HeapMerge(const Input& in, bool bottommost, Stats* st = nullptr, Trace* tr = nullptr)
        : in_(in), st_(st), tr_(tr) { comp_.bottommost = bottommost; }

    MergeResult run() {
        MergeResult res;
        res.emitted.reserve(in_.total_records);
        comp_.res = &res;
        const size_t k = in_.runs.size();
        cur_.assign(k, 0);
        heap_.clear();
        for (uint32_t r = 0; r < k; ++r)
            if (in_.runs[r].size()) heap_.push_back(r);
        TFrame* fr = nullptr;
        if constexpr (Count) if (tr_) { tr_->frames.push_back({}); fr = &tr_->frames.back(); fr->kind = "build"; }
        frame_ = fr;
        for (size_t i = heap_.size() / 2; i-- > 0;) sift_down(i);
        if (fr) finish_frame(*fr);

        bool have_last = false;
        uint32_t last_run = 0, last_idx = 0;
        while (!heap_.empty()) {
            const uint32_t r = heap_[0];
            const uint32_t i = cur_[r];
            if constexpr (Count) if (tr_) { tr_->frames.push_back({}); fr = &tr_->frames.back(); fr->kind = "pop"; frame_ = fr; }
            // Duplicate detection needs one more full key comparison with the last output key.
            bool new_key = true;
            if (have_last) new_key = !keys_equal(last_run, last_idx, r, i);
            Action a = comp_.decide(new_key, in_.runs[r].tomb[i]);
            if (a == Action::Emit) res.emitted.push_back({r, i});
            have_last = true; last_run = r; last_idx = i;
            if constexpr (Count) if (fr) {
                fr->out = entry(r, i);
                fr->action = action_name(a);
            }
            // advance the run that produced the record
            if (++cur_[r] >= in_.runs[r].size()) {
                heap_[0] = heap_.back();
                heap_.pop_back();
            }
            if (!heap_.empty()) sift_down(0);
            if constexpr (Count) if (fr) finish_frame(*fr);
        }
        return res;
    }

private:
    const Input& in_;
    Stats* st_;
    Trace* tr_;
    TFrame* frame_ = nullptr;
    Compactor comp_;
    std::vector<uint32_t> cur_;
    std::vector<uint32_t> heap_;

    TEntry entry(uint32_t r, uint32_t i) const {
        TEntry e; e.run = static_cast<int>(r); e.key = display_key(in_.runs[r].key(i)); e.code = 0; return e;
    }
    void finish_frame(TFrame& f) {
        f.cum_bytes = st_->bytes_compared;
        f.cum_comparisons = st_->comparisons;
    }

    bool keys_equal(uint32_t ra, uint32_t ia, uint32_t rb, uint32_t ib) {
        const Run& A = in_.runs[ra];
        const Run& B = in_.runs[rb];
        if constexpr (Count) {
            uint64_t ex = 0;
            size_t l = lcp(A.data(ia), A.len[ia], B.data(ib), B.len[ib], 0, ex);
            st_->comparisons++; st_->dup_checks++; st_->bytes_compared += ex;
            if (frame_) {
                TCmp c; c.node = -1; c.a = entry(ra, ia); c.b = entry(rb, ib); c.decided_by = "duplicate-check";
                c.bytes = c.memcmp_bytes = ex; frame_->cmps.push_back(c);
            }
            return l == A.len[ia] && l == B.len[ib];
        } else {
            return A.len[ia] == B.len[ib] && std::memcmp(A.data(ia), B.data(ib), A.len[ia]) == 0;
        }
    }

    // a < b ? (ties: newer sequence number first)
    bool less(uint32_t ra, uint32_t rb, size_t slot) {
        const Run& A = in_.runs[ra];
        const Run& B = in_.runs[rb];
        const uint32_t ia = cur_[ra], ib = cur_[rb];
        int c;
        if constexpr (Count) {
            uint64_t ex = 0;
            size_t l = lcp(A.data(ia), A.len[ia], B.data(ib), B.len[ib], 0, ex);
            st_->comparisons++; st_->bytes_compared += ex;
            if (l < A.len[ia] && l < B.len[ib]) c = A.data(ia)[l] < B.data(ib)[l] ? -1 : 1;
            else c = A.len[ia] == B.len[ib] ? 0 : (A.len[ia] < B.len[ib] ? -1 : 1);
            bool res = c != 0 ? c < 0 : A.seq[ia] > B.seq[ib];
            if (frame_) {
                TCmp t; t.node = static_cast<int>(slot); t.a = entry(ra, ia); t.b = entry(rb, ib);
                t.decided_by = "memcmp"; t.bytes = t.memcmp_bytes = ex;
                t.winner_run = res ? ra : rb; t.loser_run = res ? rb : ra;
                frame_->cmps.push_back(t);
            }
            return res;
        } else {
            const uint32_t la = A.len[ia], lb = B.len[ib];
            c = std::memcmp(A.data(ia), B.data(ib), la < lb ? la : lb);
            if (c == 0) c = la == lb ? 0 : (la < lb ? -1 : 1);
            return c != 0 ? c < 0 : A.seq[ia] > B.seq[ib];
        }
    }

    void sift_down(size_t i) {
        const size_t n = heap_.size();
        uint32_t item = heap_[i];
        while (true) {
            size_t c = 2 * i + 1;
            if (c >= n) break;
            if (c + 1 < n && less(heap_[c + 1], heap_[c], c + 1)) ++c;
            if (!less(heap_[c], item, c)) break;
            heap_[i] = heap_[c];
            i = c;
        }
        heap_[i] = item;
    }
};

// ================================================================== OVC tournament tree
template <bool Count>
class OvcMerge {
public:
    OvcMerge(const Input& in, bool bottommost, Stats* st = nullptr, Trace* tr = nullptr)
        : in_(in), K_(in.max_key_len + 1), st_(st), tr_(tr) { comp_.bottommost = bottommost; }

    MergeResult run() {
        MergeResult res;
        res.emitted.reserve(in_.total_records);
        res.emitted_code.reserve(in_.total_records);
        comp_.res = &res;
        const size_t k = in_.runs.size();
        P_ = 1;
        while (P_ < k) P_ <<= 1;
        cur_.assign(P_, 0);
        tree_.assign(P_, E{0, CODE_INF});

        TFrame* fr = nullptr;
        if constexpr (Count) if (tr_) {
            tr_->tree_size = static_cast<int>(P_);
            tr_->frames.push_back({}); fr = &tr_->frames.back(); fr->kind = "build";
        }
        frame_ = fr;
        E top = build(1);
        if constexpr (Count) if (fr) finish_frame(*fr, top);

        bool first = true;
        uint64_t pending = 0;   // filter theorem: max code over records skipped since last emit
        while (top.code != CODE_INF) {
            const uint32_t r = top.run;
            const uint32_t i = cur_[r];
            if constexpr (Count) if (tr_) { tr_->frames.push_back({}); fr = &tr_->frames.back(); fr->kind = "pop"; frame_ = fr; }
            // Duplicate detection from the code alone: code 0 means "equal to the previous key".
            const bool new_key = first || top.code != CODE_DUP;
            if constexpr (Count) if (!new_key) st_->dups_from_code++;
            Action a = comp_.decide(new_key, in_.runs[r].tomb[i]);
            pending = std::max(pending, top.code);
            if (a == Action::Emit) {
                res.emitted.push_back({r, i});
                res.emitted_code.push_back(pending);   // code relative to the previous EMITTED key
                pending = 0;
            }
            first = false;
            if constexpr (Count) if (fr) { fr->out = entry({r, top.code}); fr->action = action_name(a); }

            // next key of the same run: its stored code is relative to the key just output
            E cand{r, CODE_INF};
            if (++cur_[r] < in_.runs[r].size()) cand.code = in_.runs[r].code[cur_[r]];
            // leaf-to-root pass
            for (size_t node = (P_ + r) >> 1; node >= 1; node >>= 1) {
                if (!wins(cand, tree_[node], node)) std::swap(cand, tree_[node]);
            }
            top = cand;
            if constexpr (Count) if (fr) finish_frame(*fr, top);
        }
        return res;
    }

private:
    struct E { uint32_t run; uint64_t code; };
    const Input& in_;
    const uint64_t K_;
    Stats* st_;
    Trace* tr_;
    TFrame* frame_ = nullptr;
    Compactor comp_;
    size_t P_ = 1;
    std::vector<uint32_t> cur_;
    std::vector<E> tree_;   // tree_[n] = loser stored at internal node n

    bool live(uint32_t run) const { return run < in_.runs.size() && cur_[run] < in_.runs[run].size(); }

    TEntry entry(const E& e) const {
        TEntry t;
        if (e.code == CODE_INF || !live(e.run)) { t.run = -1; t.code = CODE_INF; return t; }
        t.run = static_cast<int>(e.run);
        t.key = display_key(in_.runs[e.run].key(cur_[e.run]));
        t.code = e.code;
        return t;
    }
    void finish_frame(TFrame& f, const E& top) {
        f.nodes.clear();
        f.nodes.push_back(TEntry{});
        for (size_t n = 1; n < P_; ++n) f.nodes.push_back(entry(tree_[n]));
        f.top = entry(top);
        f.cum_bytes = st_->bytes_compared;
        f.cum_comparisons = st_->comparisons;
    }

    E build(size_t node) {
        if (node >= P_) {
            const uint32_t r = static_cast<uint32_t>(node - P_);
            if (r < in_.runs.size() && in_.runs[r].size())
                return E{r, in_.runs[r].code[0]};  // relative to the empty key
            return E{r, CODE_INF};
        }
        E a = build(2 * node);
        E b = build(2 * node + 1);
        if (wins(a, b, node)) { tree_[node] = b; return a; }
        tree_[node] = a;
        return b;
    }

    // Both candidates carry codes relative to the same base. Returns true if a wins.
    // The loser's code is rewritten relative to the winner as a side effect.
    bool wins(E& a, E& b, size_t node) {
        if constexpr (Count) {
            if (frame_) return wins_traced(a, b, node);
        }
        int kind;
        uint64_t ex;
        return wins_core(a, b, kind, ex);
    }

    enum Kind { BY_CODE = 0, BY_SENTINEL = 1, BY_DUPLICATE = 2, BY_BYTES = 3 };

    bool wins_core(E& a, E& b, int& kind, uint64_t& ex) {
        bool a_wins;
        ex = 0;
        if (a.code != b.code) {
            // different codes decide the order with one integer comparison, no bytes read
            a_wins = a.code < b.code;
            kind = BY_CODE;
        } else if (a.code == CODE_INF) {
            a_wins = true;
            kind = BY_SENTINEL;
        } else if (a.code == CODE_DUP) {
            // both equal the base, therefore equal to each other: newest version first
            a_wins = in_.runs[a.run].seq[cur_[a.run]] > in_.runs[b.run].seq[cur_[b.run]];
            kind = BY_DUPLICATE;
        } else {
            // equal codes: both share 'offset' bytes with the base and have the same next byte,
            // so compare only from offset + 1 onwards
            const Run& A = in_.runs[a.run];
            const Run& B = in_.runs[b.run];
            const uint32_t ia = cur_[a.run], ib = cur_[b.run];
            const unsigned char* pa = A.data(ia);
            const unsigned char* pb = B.data(ib);
            const size_t la = A.len[ia], lb = B.len[ib];
            const size_t start = code_offset(K_, a.code) + 1;
            const size_t i = lcp(pa, la, pb, lb, start, ex);
            if (i < la && i < lb) {
                a_wins = pa[i] < pb[i];
                (a_wins ? b : a).code = make_code(K_, i, a_wins ? pb[i] : pa[i]);
            } else if (la == lb) {
                a_wins = A.seq[ia] > B.seq[ib];
                (a_wins ? b : a).code = CODE_DUP;
            } else {
                a_wins = la < lb;
                (a_wins ? b : a).code = make_code(K_, i, a_wins ? pb[i] : pa[i]);
            }
            kind = BY_BYTES;
        }
        if constexpr (Count) {
            st_->comparisons++;
            if (kind == BY_BYTES) { st_->byte_decided++; st_->bytes_compared += ex; }
            else st_->code_decided++;
        }
        return a_wins;
    }

    bool wins_traced(E& a, E& b, size_t node) {
        TCmp t;
        t.node = static_cast<int>(node);
        t.a = entry(a);
        t.b = entry(b);
        if (t.a.run >= 0 && t.b.run >= 0)
            t.memcmp_bytes = full_memcmp_bytes(in_.runs[a.run], cur_[a.run], in_.runs[b.run], cur_[b.run]);
        int kind;
        uint64_t ex;
        const bool a_wins = wins_core(a, b, kind, ex);
        static const char* names[] = {"code", "sentinel", "duplicate", "bytes"};
        t.decided_by = names[kind];
        if (kind == BY_CODE && (t.a.run < 0 || t.b.run < 0)) t.decided_by = "sentinel";
        t.bytes = ex;
        const E& w = a_wins ? a : b;
        const E& l = a_wins ? b : a;
        t.winner_run = w.code != CODE_INF && live(w.run) ? static_cast<int>(w.run) : -1;
        t.loser_run = l.code != CODE_INF && live(l.run) ? static_cast<int>(l.run) : -1;
        t.loser_code_before = a_wins ? t.b.code : t.a.code;
        t.loser_code_after = l.code;
        frame_->cmps.push_back(std::move(t));
        return a_wins;
    }
};

// ================================================================== ablation
// The same tournament tree of losers, but every comparison is a full memcmp
// (no offset-value codes). Separates the benefit of the tree from the benefit
// of the codes.
template <bool Count>
class TreeMemcmpMerge {
public:
    TreeMemcmpMerge(const Input& in, bool bottommost, Stats* st = nullptr) : in_(in), st_(st) {
        comp_.bottommost = bottommost;
    }
    MergeResult run() {
        MergeResult res;
        res.emitted.reserve(in_.total_records);
        comp_.res = &res;
        const size_t k = in_.runs.size();
        P_ = 1;
        while (P_ < k) P_ <<= 1;
        cur_.assign(P_, 0);
        tree_.assign(P_, 0);
        uint32_t top = build(1);
        bool have_last = false;
        uint32_t lr = 0, li = 0;
        while (live(top)) {
            const uint32_t i = cur_[top];
            bool new_key = !have_last || !equal(lr, li, top, i);
            Action a = comp_.decide(new_key, in_.runs[top].tomb[i]);
            if (a == Action::Emit) res.emitted.push_back({top, i});
            have_last = true; lr = top; li = i;
            const uint32_t r = top;
            ++cur_[r];
            uint32_t cand = r;
            for (size_t node = (P_ + r) >> 1; node >= 1; node >>= 1)
                if (!less(cand, tree_[node])) std::swap(cand, tree_[node]);
            top = cand;
        }
        return res;
    }

private:
    const Input& in_;
    Stats* st_;
    Compactor comp_;
    size_t P_ = 1;
    std::vector<uint32_t> cur_;
    std::vector<uint32_t> tree_;

    bool live(uint32_t r) const { return r < in_.runs.size() && cur_[r] < in_.runs[r].size(); }
    uint32_t build(size_t node) {
        if (node >= P_) return static_cast<uint32_t>(node - P_);
        uint32_t a = build(2 * node), b = build(2 * node + 1);
        if (less(a, b)) { tree_[node] = b; return a; }
        tree_[node] = a;
        return b;
    }
    int cmp(uint32_t ra, uint32_t ia, uint32_t rb, uint32_t ib) {
        const Run& A = in_.runs[ra];
        const Run& B = in_.runs[rb];
        const uint32_t la = A.len[ia], lb = B.len[ib];
        if constexpr (Count) {
            uint64_t ex = 0;
            size_t l = lcp(A.data(ia), la, B.data(ib), lb, 0, ex);
            st_->comparisons++; st_->bytes_compared += ex;
            if (l < la && l < lb) return A.data(ia)[l] < B.data(ib)[l] ? -1 : 1;
            return la == lb ? 0 : (la < lb ? -1 : 1);
        } else {
            int c = std::memcmp(A.data(ia), B.data(ib), la < lb ? la : lb);
            return c ? c : (la == lb ? 0 : (la < lb ? -1 : 1));
        }
    }
    bool equal(uint32_t ra, uint32_t ia, uint32_t rb, uint32_t ib) {
        if constexpr (Count) st_->dup_checks++;
        return cmp(ra, ia, rb, ib) == 0;
    }
    bool less(uint32_t a, uint32_t b) {
        const bool la = live(a), lb = live(b);
        if (!la || !lb) return la;   // exhausted runs lose, no key comparison
        const int c = cmp(a, cur_[a], b, cur_[b]);
        return c ? c < 0 : in_.runs[a].seq[cur_[a]] > in_.runs[b].seq[cur_[b]];
    }
};

}  // namespace ovc
