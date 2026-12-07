#include "tpms.h"
#include <cstdint>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <bcrypt.h>
#else
#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/rand.h>
#endif
namespace tpms {
static string hex(const string &in) {
    static const char *digits = "0123456789abcdef";
    string s;
    for (unsigned char c : in) {
        s += digits[c >> 4];
        s += digits[c & 15];
    }
    return s;
}
static bool equal_bytes(const string &a, const string &b) {
    if (a.size() != b.size())
        return false;
    unsigned diff = 0;
    for (size_t i = 0; i < a.size(); i++)
        diff |= (a[i] ^ b[i]);
    return diff == 0;
}
static string bytes(size_t n) {
    string out(n, '\0');
#ifdef _WIN32
    if (BCryptGenRandom(nullptr, (PUCHAR)out.data(), (ULONG)n, BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0)
        throw std::runtime_error("random generator");
#else
    if (RAND_bytes((unsigned char *)out.data(), int(n)) != 1)
        throw std::runtime_error("random generator");
#endif
    return out;
}
string random_hex(size_t n) { return hex(bytes(n)); }
#ifdef _WIN32
struct Algorithm {
    BCRYPT_ALG_HANDLE h = nullptr;
    explicit Algorithm(bool keyed) {
        if (BCryptOpenAlgorithmProvider(&h, BCRYPT_SHA256_ALGORITHM, nullptr,
                                        keyed ? BCRYPT_ALG_HANDLE_HMAC_FLAG : 0) != 0)
            throw std::runtime_error("SHA256 provider");
    }
    ~Algorithm() { BCryptCloseAlgorithmProvider(h, 0); }
};
#endif
static string hash256(const string &data, const string &key = "") {
    string out(32, '\0');
#ifdef _WIN32
    Algorithm a(!key.empty());
    BCRYPT_HASH_HANDLE h = nullptr;
    if (BCryptCreateHash(a.h, &h, nullptr, 0, key.empty() ? nullptr : (PUCHAR)key.data(), (ULONG)key.size(),
                         0) != 0)
        throw std::runtime_error("hash initialization");
    auto fail = BCryptHashData(h, (PUCHAR)data.data(), (ULONG)data.size(), 0) != 0 ||
                BCryptFinishHash(h, (PUCHAR)out.data(), 32, 0) != 0;
    BCryptDestroyHash(h);
    if (fail)
        throw std::runtime_error("hash");
#else
    unsigned len = 0;
    if (key.empty()) {
        if (EVP_Digest(data.data(), data.size(), (unsigned char *)out.data(), &len, EVP_sha256(),
                       nullptr) != 1)
            throw std::runtime_error("hash");
    } else if (!HMAC(EVP_sha256(), key.data(), (int)key.size(), (const unsigned char *)data.data(),
                     data.size(), (unsigned char *)out.data(), &len))
        throw std::runtime_error("HMAC");
#endif
    return out;
}
string digest(const string &text) { return hex(hash256(text)); }
static string derive(const string &password, const string &salt) {
    string out(32, '\0');
#ifdef _WIN32
    Algorithm a(true);
    if (BCryptDeriveKeyPBKDF2(a.h, (PUCHAR)password.data(), (ULONG)password.size(), (PUCHAR)salt.data(),
                              (ULONG)salt.size(), 12000, (PUCHAR)out.data(), 32, 0) != 0)
        throw std::runtime_error("PBKDF2");
#else
    if (PKCS5_PBKDF2_HMAC(password.data(), (int)password.size(), (const unsigned char *)salt.data(),
                          (int)salt.size(), 12000, EVP_sha256(), 32, (unsigned char *)out.data()) != 1)
        throw std::runtime_error("PBKDF2");
#endif
    return hex(out);
}
string password_hash(const string &p) {
    string salt = random_hex(16);
    return salt + "$" + derive(p, salt);
}
bool password_matches(const string &p, const string &stored) {
    auto sep = stored.find('$');
    if (sep == string::npos)
        return false;
    return equal_bytes(derive(p, stored.substr(0, sep)), stored.substr(sep + 1));
}
static const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
static string encode(const string &data) {
    string s;
    uint32_t acc = 0;
    int bits = 0;
    for (unsigned char c : data) {
        acc = (acc << 8) | c;
        bits += 8;
        while (bits >= 6) {
            bits -= 6;
            s += alphabet[(acc >> bits) & 63];
        }
    }
    if (bits)
        s += alphabet[(acc << (6 - bits)) & 63];
    return s;
}
string decode64(const string &in) {
    string out;
    uint32_t acc = 0;
    int bits = 0;
    bool pad = false;
    for (char c : in) {
        if (c == '=') {
            pad = true;
            continue;
        }
        if (pad)
            bad("无效的编码");
        size_t v = alphabet.find(c == '+' ? '-' : c == '/' ? '_' : c);
        if (v == string::npos)
            bad("无效的编码");
        acc = (acc << 6) | uint32_t(v);
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out += char((acc >> bits) & 255);
        }
    }
    if (bits >= 6 || (bits && (acc & ((1u << bits) - 1))))
        bad("无效的编码");
    return out;
}
static const string header = encode(R"({"alg":"HS256","typ":"JWT"})");
string sign_jwt(int uid, const string &secret, long long exp) {
    auto body = J{{"sub", std::to_string(uid)},
                  {"iat", exp - token_hours * 3600LL},
                  {"exp", exp},
                  {"jti", random_hex(24)}}
                    .dump();
    string input = header + "." + encode(body);
    return input + "." + encode(hash256(input, secret));
}
bool jwt_valid(const string &t, const string &secret, int uid) {
    auto split = t.rfind('.');
    if (split == string::npos || t.substr(0, header.size() + 1) != header + ".")
        return false;
    if (!equal_bytes(t.substr(split + 1), encode(hash256(t.substr(0, split), secret))))
        return false;
    try {
        auto body = J::parse(decode64(t.substr(header.size() + 1, split - header.size() - 1)));
        return body.at("exp").get<long long>() > epoch() && str(body, "sub") == std::to_string(uid);
    } catch (...) {
        return false;
    }
}
} // namespace tpms
