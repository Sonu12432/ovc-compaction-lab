// OVC Compaction Lab - shared types
// Siddharth Kalra & Sonu Saini, Delhi Technological University
#pragma once
#include <cstdint>
#include <cstring>
#include <string>
#include <string_view>
#include <vector>

namespace ovc {

// One sorted run (think: one SSTable). Keys are normalized byte strings
// stored back to back in one arena so that the merge loops stay cache friendly.
struct Run {
    std::string arena;               // all key bytes, concatenated
    std::vector<uint32_t> off;       // start of key i in arena
    std::vector<uint32_t> len;       // length of key i
    std::vector<uint64_t> seq;       // sequence number (higher = newer)
    std::vector<uint8_t>  tomb;      // 1 = delete marker (tombstone)
    std::vector<uint64_t> code;      // OVC of key i relative to key i-1 in this run

    size_t size() const { return off.size(); }
    std::string_view key(size_t i) const { return {arena.data() + off[i], len[i]}; }
    const unsigned char* data(size_t i) const {
        return reinterpret_cast<const unsigned char*>(arena.data()) + off[i];
    }
};

struct Input {
    std::vector<Run> runs;
    uint32_t max_key_len = 0;
    uint64_t total_records = 0;
    uint64_t total_key_bytes = 0;
};

// One merged output record: which run and which position it came from.
struct OutRec {
    uint32_t run;
    uint32_t idx;
};

enum class Action : uint8_t { Emit = 0, DropOlderVersion = 1, DropTombstone = 2 };

struct MergeResult {
    std::vector<OutRec> emitted;          // records that survive compaction
    std::vector<uint64_t> emitted_code;   // OVC merge only: code relative to previous emitted key
    uint64_t dropped_versions = 0;        // superseded versions removed
    uint64_t tombstones_kept = 0;
    uint64_t tombstones_dropped = 0;      // only when bottom-most level
    uint64_t suppressed_by_tombstone = 0; // older versions hidden by a delete marker
};

// Counters. Every "byte compared" is one byte position examined in both keys.
struct Stats {
    uint64_t comparisons = 0;        // calls of the comparison function
    uint64_t code_decided = 0;       // OVC: decided by integer codes alone
    uint64_t byte_decided = 0;       // OVC: needed to look at bytes
    uint64_t bytes_compared = 0;
    uint64_t dup_checks = 0;         // baseline: extra comparisons to detect duplicates
    uint64_t dups_from_code = 0;     // OVC: duplicates recognised from code == 0
};

// Display helper: printable keys as text, everything else as hex.
inline bool printable(std::string_view s) {
    for (unsigned char c : s)
        if (c < 32 || c > 126) return false;
    return true;
}
inline std::string display_key(std::string_view s) {
    if (printable(s)) return std::string(s);
    static const char* hx = "0123456789abcdef";
    std::string out = "0x";
    for (unsigned char c : s) { out += hx[c >> 4]; out += hx[c & 15]; }
    return out;
}
inline std::string display_byte(unsigned char c) {
    if (c >= 32 && c <= 126) return std::string(1, static_cast<char>(c));
    static const char* hx = "0123456789abcdef";
    return std::string("0x") + hx[c >> 4] + hx[c & 15];
}

}  // namespace ovc
