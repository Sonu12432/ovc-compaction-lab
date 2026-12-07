// ovc_engine - command-line entry point of the OVC Compaction Lab.
// Generates (or reads) sorted runs, merges them with a heap + memcmp baseline and
// with an OVC tournament tree, and prints one JSON result to stdout.
#include <cstdlib>
#include <iostream>
#include <iterator>
#include <string>
#include "lab.hpp"

using namespace ovc;

static void usage() {
    std::cout <<
R"(ovc_engine - OVC Compaction Lab merge engine

Usage:
  ovc_engine [options]

Data (choose one):
  --key-type T        url | log | composite | int | random      (default url)
  --demo NAME         fruits | urls | logs | integers           (small step-through demos)
  --stdin             read custom runs from stdin: one key per line,
                      a blank line or '---' starts the next (newer) run,
                      a line starting with '!' is a tombstone

Generated data settings:
  --runs K            number of sorted runs to merge, 1..1024   (default 8)
  --keys N            total input records                       (default 100000)
  --key-length L      target key length in bytes, 4..200        (default 60)
  --dup-rate D        share of records that update an existing key, 0..0.95 (default 0.2)
  --tombstone-rate T  share of records that are delete markers, 0..0.5   (default 0)
  --seed S            random seed                               (default 42)

Merge settings:
  --bottommost        drop tombstones (bottom-most level of the store)
  --value-size B      bytes of value payload per record, for output size (default 32)
  --repeat R          timed repetitions, median is reported (default: automatic)
  --trace MODE        auto | on | off  (auto = only for inputs of at most 64 keys)

  --help              show this help
)";
}

static double to_d(const std::string& s, const char* name) {
    char* end = nullptr;
    double v = std::strtod(s.c_str(), &end);
    if (end == s.c_str() || *end) throw std::runtime_error(std::string("invalid number for ") + name);
    return v;
}

int main(int argc, char** argv) {
    std::ios::sync_with_stdio(false);
    LabOptions opt;
    try {
        for (int i = 1; i < argc; ++i) {
            std::string a = argv[i];
            auto next = [&](const char* name) -> std::string {
                if (i + 1 >= argc) throw std::runtime_error(std::string("missing value for ") + name);
                return argv[++i];
            };
            if (a == "--help" || a == "-h") { usage(); return 0; }
            else if (a == "--key-type") opt.gen.key_type = next("--key-type");
            else if (a == "--runs") opt.gen.runs = static_cast<uint32_t>(to_d(next("--runs"), "--runs"));
            else if (a == "--keys") opt.gen.keys = static_cast<uint64_t>(to_d(next("--keys"), "--keys"));
            else if (a == "--key-length") opt.gen.key_length = static_cast<uint32_t>(to_d(next("--key-length"), "--key-length"));
            else if (a == "--dup-rate") opt.gen.dup_rate = to_d(next("--dup-rate"), "--dup-rate");
            else if (a == "--tombstone-rate") opt.gen.tombstone_rate = to_d(next("--tombstone-rate"), "--tombstone-rate");
            else if (a == "--seed") opt.gen.seed = static_cast<uint64_t>(to_d(next("--seed"), "--seed"));
            else if (a == "--bottommost") opt.bottommost = true;
            else if (a == "--value-size") opt.value_size = static_cast<uint32_t>(to_d(next("--value-size"), "--value-size"));
            else if (a == "--repeat") opt.repeat = static_cast<int>(to_d(next("--repeat"), "--repeat"));
            else if (a == "--trace") opt.trace = next("--trace");
            else if (a == "--demo") { opt.source = "demo"; opt.demo_name = next("--demo"); }
            else if (a == "--stdin") {
                opt.source = "custom";
                opt.demo_name.assign(std::istreambuf_iterator<char>(std::cin), std::istreambuf_iterator<char>());
                if (opt.demo_name.size() > 200000) throw std::runtime_error("custom input too large");
            }
            else throw std::runtime_error("unknown option: " + a);
        }
        const auto& g = opt.gen;
        if (g.runs < 1 || g.runs > 1024) throw std::runtime_error("--runs must be between 1 and 1024");
        if (g.keys < 1 || g.keys > 20000000ULL) throw std::runtime_error("--keys must be between 1 and 20,000,000");
        if (g.key_length < 4 || g.key_length > 200) throw std::runtime_error("--key-length must be between 4 and 200");
        if (g.dup_rate < 0 || g.dup_rate > 0.95) throw std::runtime_error("--dup-rate must be between 0 and 0.95");
        if (g.tombstone_rate < 0 || g.tombstone_rate > 0.5) throw std::runtime_error("--tombstone-rate must be between 0 and 0.5");
        if (opt.trace != "auto" && opt.trace != "on" && opt.trace != "off") throw std::runtime_error("--trace must be auto, on or off");
        if (opt.value_size > 4096) throw std::runtime_error("--value-size must be at most 4096");

        std::cout << run_lab(opt) << "\n";
        return 0;
    } catch (const std::exception& e) {
        Json j;
        j.begin_obj().kv("error", std::string(e.what())).end_obj();
        std::cout << j.out << "\n";
        return 2;
    }
}
