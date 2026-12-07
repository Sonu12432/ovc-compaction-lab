// Offset-value coding for byte-string keys (ascending order).
//
//   OVC = (K - offset) * 256 + value
//
// offset = number of leading bytes the key shares with its base,
// value  = the first byte that differs, K = a constant larger than any key length.
// A duplicate of its base gets code 0. An exhausted run gets INF.
// Reference: Graefe, Sistla, Venkatachalapathi, ACM TODS 51(4), 2026.
#pragma once
#include <cstdint>
#include <limits>
#include "common.hpp"

namespace ovc {

constexpr uint64_t DOMAIN = 256;
constexpr uint64_t CODE_DUP = 0;
constexpr uint64_t CODE_INF = std::numeric_limits<uint64_t>::max();

inline uint64_t make_code(uint64_t K, uint64_t offset, unsigned char value) {
    return (K - offset) * DOMAIN + value;
}
inline uint64_t code_offset(uint64_t K, uint64_t code) { return K - code / DOMAIN; }
inline unsigned char code_value(uint64_t code) { return static_cast<unsigned char>(code % DOMAIN); }

// Length of the common prefix of a and b. 'examined' receives the number of
// byte positions that were looked at (the common prefix plus the differing byte).
inline size_t lcp(const unsigned char* a, size_t la, const unsigned char* b, size_t lb,
                  size_t start, uint64_t& examined) {
    size_t m = la < lb ? la : lb;
    size_t i = start;
    while (i < m && a[i] == b[i]) ++i;
    examined = (i - start) + (i < m ? 1 : 0);
    return i;
}

// OVC of 'key' relative to 'base', computed from scratch (requires base <= key).
inline uint64_t compute_code(uint64_t K, const unsigned char* base, size_t lbase,
                             const unsigned char* key, size_t lkey) {
    uint64_t ex = 0;
    size_t i = lcp(base, lbase, key, lkey, 0, ex);
    if (i == lkey && i == lbase) return CODE_DUP;
    // base <= key and they differ, so key is longer at position i
    return make_code(K, i, key[i]);
}

// Normalized-key OVC for a key relative to the empty key (used for the first key of each run).
inline uint64_t code_from_empty(uint64_t K, const unsigned char* key, size_t lkey) {
    if (lkey == 0) return CODE_DUP;
    return make_code(K, 0, key[0]);
}

}  // namespace ovc
