// Minimal JSON writer (no dependencies).
#pragma once
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

namespace ovc {

class Json {
public:
    std::string out;

    Json& begin_obj() { sep(); out += '{'; first_.push_back(true); return *this; }
    Json& end_obj() { out += '}'; first_.pop_back(); return *this; }
    Json& begin_arr() { sep(); out += '['; first_.push_back(true); return *this; }
    Json& end_arr() { out += ']'; first_.pop_back(); return *this; }

    Json& key(const char* k) { sep(); str_raw(k); out += ':'; pending_value_ = true; return *this; }

    Json& val(const std::string& s) { sep(); str_raw(s); return *this; }
    Json& val(const char* s) { sep(); str_raw(s); return *this; }
    Json& val(bool b) { sep(); out += b ? "true" : "false"; return *this; }
    Json& val(int v) { sep(); out += std::to_string(v); return *this; }
    Json& val(unsigned v) { sep(); out += std::to_string(v); return *this; }
    Json& val(long v) { sep(); out += std::to_string(v); return *this; }
    Json& val(unsigned long v) { sep(); out += std::to_string(v); return *this; }
    Json& val(long long v) { sep(); out += std::to_string(v); return *this; }
    Json& val(unsigned long long v) { sep(); out += std::to_string(v); return *this; }
    Json& val(double d) {
        sep();
        if (!std::isfinite(d)) { out += "null"; return *this; }
        char buf[64];
        std::snprintf(buf, sizeof buf, "%.6g", d);
        out += buf;
        return *this;
    }
    Json& null() { sep(); out += "null"; return *this; }

    template <class T>
    Json& kv(const char* k, const T& v) { key(k); return val(v); }

private:
    std::vector<bool> first_;
    bool pending_value_ = false;

    void sep() {
        if (pending_value_) { pending_value_ = false; return; }
        if (!first_.empty()) {
            if (!first_.back()) out += ',';
            first_.back() = false;
        }
    }
    void str_raw(const std::string& s) {
        out += '"';
        for (unsigned char c : s) {
            switch (c) {
                case '"': out += "\\\""; break;
                case '\\': out += "\\\\"; break;
                case '\n': out += "\\n"; break;
                case '\r': out += "\\r"; break;
                case '\t': out += "\\t"; break;
                default:
                    if (c < 0x20) {
                        char b[8];
                        std::snprintf(b, sizeof b, "\\u%04x", c);
                        out += b;
                    } else {
                        out += static_cast<char>(c);
                    }
            }
        }
        out += '"';
    }
};

}  // namespace ovc
