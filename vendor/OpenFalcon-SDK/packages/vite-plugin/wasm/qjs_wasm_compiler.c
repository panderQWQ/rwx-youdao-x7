// SPDX-License-Identifier: MIT
// Freestanding QuickJS BC_VERSION=5 bytecode compiler for WebAssembly (wasm32).

#include <assert.h>
#include <ctype.h>
#include <errno.h>
#include <inttypes.h>
#include <math.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>

#include "quickjs.h"

extern unsigned char __heap_base;

int errno = 0;

static FILE g_dummy_stdout;
static FILE g_dummy_stderr;
FILE *stdout = &g_dummy_stdout;
FILE *stderr = &g_dummy_stderr;

/* -------------------------------------------------------------------------
 * 8-byte aligned arena allocator with realloc-in-place & reset
 * ------------------------------------------------------------------------- */
typedef struct {
    uint32_t cap;
    uint32_t magic;
} OfAllocHdr;

#define OF_ALLOC_MAGIC 0x4f46414cu

static uintptr_t g_heap_ptr = 0;
static uintptr_t g_heap_end = 0;
static void *g_last_ptr = NULL;

static void heap_ensure_init(void) {
    if (g_heap_ptr == 0) {
        uintptr_t base = ((uintptr_t)&__heap_base + 7u) & ~(uintptr_t)7u;
        g_heap_ptr = base;
        g_heap_end = (uintptr_t)__builtin_wasm_memory_size(0) * 65536u;
    }
}

static int heap_grow_to(uintptr_t target_end) {
    if (target_end <= g_heap_end) return 0;
    uintptr_t diff = target_end - g_heap_end;
    uintptr_t pages = (diff + 65535u) >> 16;
    if (pages == 0) pages = 1;
    long prev = __builtin_wasm_memory_grow(0, pages);
    if (prev < 0) return -1;
    g_heap_end = (uintptr_t)__builtin_wasm_memory_size(0) * 65536u;
    return 0;
}

void *malloc(size_t size) {
    heap_ensure_init();
    size_t aligned = (size + 7u) & ~(size_t)7u;
    if (aligned == 0) aligned = 8u;
    uintptr_t hdr_addr = (g_heap_ptr + 7u) & ~(uintptr_t)7u;
    uintptr_t payload_addr = hdr_addr + sizeof(OfAllocHdr);
    uintptr_t next_ptr = payload_addr + aligned;
    if (heap_grow_to(next_ptr) != 0) return NULL;

    OfAllocHdr *hdr = (OfAllocHdr *)hdr_addr;
    hdr->cap = (uint32_t)aligned;
    hdr->magic = OF_ALLOC_MAGIC;
    g_heap_ptr = next_ptr;
    g_last_ptr = (void *)payload_addr;
    return g_last_ptr;
}

void free(void *ptr) {
    (void)ptr;
}

size_t malloc_usable_size(void *ptr) {
    if (!ptr) return 0;
    OfAllocHdr *hdr = ((OfAllocHdr *)ptr) - 1;
    if (hdr->magic != OF_ALLOC_MAGIC) return 0;
    return hdr->cap;
}

void *calloc(size_t nmemb, size_t size) {
    if (nmemb == 0 || size == 0) return malloc(8);
    if (nmemb > ((size_t)-1) / size) return NULL;
    size_t total = nmemb * size;
    void *p = malloc(total);
    if (p) memset(p, 0, total);
    return p;
}

void *realloc(void *ptr, size_t size) {
    if (!ptr) return malloc(size);
    if (size == 0) return NULL;
    OfAllocHdr *hdr = ((OfAllocHdr *)ptr) - 1;
    if (hdr->magic != OF_ALLOC_MAGIC) return NULL;
    uint32_t old_cap = hdr->cap;
    if (size <= old_cap) {
        return ptr;
    }
    size_t aligned = (size + 7u) & ~(size_t)7u;
    if (ptr == g_last_ptr) {
        uintptr_t new_end = (uintptr_t)ptr + aligned;
        if (heap_grow_to(new_end) != 0) return NULL;
        hdr->cap = (uint32_t)aligned;
        g_heap_ptr = new_end;
        return ptr;
    }
    void *np = malloc(aligned);
    if (!np) return NULL;
    memcpy(np, ptr, old_cap);
    return np;
}

/* -------------------------------------------------------------------------
 * Standard string & memory primitives
 * ------------------------------------------------------------------------- */
void *memcpy(void *dest, const void *src, size_t n) {
    uint8_t *d = (uint8_t *)dest;
    const uint8_t *s = (const uint8_t *)src;
    for (size_t i = 0; i < n; i++) d[i] = s[i];
    return dest;
}

void *memmove(void *dest, const void *src, size_t n) {
    uint8_t *d = (uint8_t *)dest;
    const uint8_t *s = (const uint8_t *)src;
    if (d == s || n == 0) return dest;
    if (d < s) {
        for (size_t i = 0; i < n; i++) d[i] = s[i];
    } else {
        for (size_t i = n; i > 0; i--) d[i - 1] = s[i - 1];
    }
    return dest;
}

void *memset(void *s, int c, size_t n) {
    uint8_t *d = (uint8_t *)s;
    uint8_t v = (uint8_t)c;
    for (size_t i = 0; i < n; i++) d[i] = v;
    return s;
}

int memcmp(const void *s1, const void *s2, size_t n) {
    const uint8_t *a = (const uint8_t *)s1;
    const uint8_t *b = (const uint8_t *)s2;
    for (size_t i = 0; i < n; i++) {
        if (a[i] != b[i]) return (int)a[i] - (int)b[i];
    }
    return 0;
}

void *memchr(const void *s, int c, size_t n) {
    const uint8_t *p = (const uint8_t *)s;
    uint8_t v = (uint8_t)c;
    for (size_t i = 0; i < n; i++) {
        if (p[i] == v) return (void *)(p + i);
    }
    return NULL;
}

size_t strlen(const char *s) {
    size_t n = 0;
    while (s[n]) n++;
    return n;
}

int strcmp(const char *s1, const char *s2) {
    while (*s1 && (*s1 == *s2)) {
        s1++;
        s2++;
    }
    return (int)(uint8_t)*s1 - (int)(uint8_t)*s2;
}

int strncmp(const char *s1, const char *s2, size_t n) {
    for (size_t i = 0; i < n; i++) {
        if (s1[i] != s2[i]) return (int)(uint8_t)s1[i] - (int)(uint8_t)s2[i];
        if (s1[i] == '\0') return 0;
    }
    return 0;
}

char *strcpy(char *dest, const char *src) {
    char *d = dest;
    while ((*d++ = *src++) != '\0') {}
    return dest;
}

char *strncpy(char *dest, const char *src, size_t n) {
    size_t i = 0;
    for (; i < n && src[i]; i++) dest[i] = src[i];
    for (; i < n; i++) dest[i] = '\0';
    return dest;
}

char *strcat(char *dest, const char *src) {
    char *d = dest + strlen(dest);
    while ((*d++ = *src++) != '\0') {}
    return dest;
}

char *strchr(const char *s, int c) {
    char ch = (char)c;
    for (;;) {
        if (*s == ch) return (char *)s;
        if (*s == '\0') return NULL;
        s++;
    }
}

char *strrchr(const char *s, int c) {
    char ch = (char)c;
    const char *last = NULL;
    for (;;) {
        if (*s == ch) last = s;
        if (*s == '\0') break;
        s++;
    }
    return (char *)last;
}

char *strstr(const char *haystack, const char *needle) {
    if (!*needle) return (char *)haystack;
    size_t nlen = strlen(needle);
    for (; *haystack; haystack++) {
        if (*haystack == *needle && strncmp(haystack, needle, nlen) == 0) {
            return (char *)haystack;
        }
    }
    return NULL;
}

char *strdup(const char *s) {
    size_t n = strlen(s) + 1;
    char *p = (char *)malloc(n);
    if (p) memcpy(p, s, n);
    return p;
}

/* -------------------------------------------------------------------------
 * Misc C library stubs & number helpers
 * ------------------------------------------------------------------------- */
void abort(void) {
    __builtin_trap();
}

void exit(int status) {
    (void)status;
    __builtin_trap();
}

void __assert_fail(const char *assertion, const char *file, unsigned int line, const char *function) {
    (void)assertion;
    (void)file;
    (void)line;
    (void)function;
    __builtin_trap();
}

int abs(int j) {
    return j < 0 ? -j : j;
}

static int digit_val(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'z') return c - 'a' + 10;
    if (c >= 'A' && c <= 'Z') return c - 'A' + 10;
    return 999;
}

unsigned long strtoul(const char *nptr, char **endptr, int base) {
    const char *s = nptr;
    while (isspace((unsigned char)*s)) s++;
    bool neg = false;
    if (*s == '+') s++;
    else if (*s == '-') { neg = true; s++; }
    if (base == 0) {
        if (s[0] == '0' && (s[1] == 'x' || s[1] == 'X')) {
            base = 16;
            s += 2;
        } else if (s[0] == '0') {
            base = 8;
            s += 1;
        } else {
            base = 10;
        }
    } else if (base == 16 && s[0] == '0' && (s[1] == 'x' || s[1] == 'X')) {
        s += 2;
    }
    unsigned long val = 0;
    const char *start = s;
    for (; *s; s++) {
        int d = digit_val(*s);
        if (d >= base) break;
        val = val * (unsigned long)base + (unsigned long)d;
    }
    if (endptr) *endptr = (char *)(s == start ? nptr : s);
    return neg ? (unsigned long)(-(long)val) : val;
}

long strtol(const char *nptr, char **endptr, int base) {
    const char *s = nptr;
    while (isspace((unsigned char)*s)) s++;
    bool neg = false;
    if (*s == '+') s++;
    else if (*s == '-') { neg = true; s++; }
    unsigned long uv = strtoul(s, endptr, base);
    if (endptr && *endptr == s) *endptr = (char *)nptr;
    return neg ? -(long)uv : (long)uv;
}

double strtod(const char *nptr, char **endptr) {
    const char *s = nptr;
    while (isspace((unsigned char)*s)) s++;
    bool neg = false;
    if (*s == '+') s++;
    else if (*s == '-') { neg = true; s++; }
    double val = 0.0;
    const char *start = s;
    while (*s >= '0' && *s <= '9') {
        val = val * 10.0 + (*s - '0');
        s++;
    }
    if (*s == '.') {
        s++;
        double scale = 0.1;
        while (*s >= '0' && *s <= '9') {
            val += (*s - '0') * scale;
            scale *= 0.1;
            s++;
        }
    }
    if (s == start) {
        if (endptr) *endptr = (char *)nptr;
        return 0.0;
    }
    if (*s == 'e' || *s == 'E') {
        s++;
        bool eneg = false;
        if (*s == '+') s++;
        else if (*s == '-') { eneg = true; s++; }
        int exp = 0;
        while (*s >= '0' && *s <= '9') {
            exp = exp * 10 + (*s - '0');
            s++;
        }
        double p = pow(10.0, (double)(eneg ? -exp : exp));
        val *= p;
    }
    if (endptr) *endptr = (char *)s;
    return neg ? -val : val;
}

void qsort(void *base, size_t nmemb, size_t size, int (*compar)(const void *, const void *)) {
    uint8_t *arr = (uint8_t *)base;
    if (nmemb < 2 || size == 0) return;
    uint8_t tmp_stack[256];
    uint8_t *tmp = size <= sizeof(tmp_stack) ? tmp_stack : (uint8_t *)malloc(size);
    for (size_t i = 1; i < nmemb; i++) {
        memcpy(tmp, arr + i * size, size);
        size_t j = i;
        while (j > 0 && compar(arr + (j - 1) * size, tmp) > 0) {
            memcpy(arr + j * size, arr + (j - 1) * size, size);
            j--;
        }
        memcpy(arr + j * size, tmp, size);
    }
}

int clock_gettime(clockid_t clk_id, struct timespec *tp) {
    (void)clk_id;
    if (tp) { tp->tv_sec = 0; tp->tv_nsec = 0; }
    return 0;
}

int gettimeofday(struct timeval *tv, struct timezone *tz) {
    (void)tz;
    if (tv) { tv->tv_sec = 0; tv->tv_usec = 0; }
    return 0;
}

struct tm *localtime_r(const time_t *timep, struct tm *result) {
    (void)timep;
    if (result) memset(result, 0, sizeof(*result));
    return result;
}

time_t time(time_t *tloc) {
    if (tloc) *tloc = 0;
    return 0;
}

time_t mktime(struct tm *tm) {
    (void)tm;
    return 0;
}

/* -------------------------------------------------------------------------
 * Math builtins (wasm32 instructions) + JS env math imports
 * ------------------------------------------------------------------------- */
double fabs(double x) { return __builtin_fabs(x); }
double floor(double x) { return __builtin_floor(x); }
double ceil(double x) { return __builtin_ceil(x); }
double trunc(double x) { return __builtin_trunc(x); }
double sqrt(double x) { return __builtin_sqrt(x); }
double fmin(double x, double y) { return __builtin_fmin(x, y); }
double fmax(double x, double y) { return __builtin_fmax(x, y); }
double round(double x) { return __builtin_round(x); }
double rint(double x) { return __builtin_rint(x); }
long lrint(double x) { return (long)__builtin_rint(x); }
double nearbyint(double x) { return __builtin_rint(x); }
double copysign(double x, double y) { return __builtin_copysign(x, y); }

double ldexp(double x, int exp) {
    return x * pow(2.0, (double)exp);
}

double frexp(double x, int *exp) {
    if (x == 0.0 || isnan(x) || isinf(x)) {
        if (exp) *exp = 0;
        return x;
    }
    union { double d; uint64_t u; } v = { x };
    int e = (int)((v.u >> 52) & 0x7ff) - 1022;
    v.u = (v.u & 0x800fffffffffffffull) | (1022ull << 52);
    if (exp) *exp = e;
    return v.d;
}

double modf(double x, double *iptr) {
    double ip = trunc(x);
    if (iptr) *iptr = ip;
    return x - ip;
}

/* -------------------------------------------------------------------------
 * C99-compliant vsnprintf / snprintf
 * ------------------------------------------------------------------------- */
typedef struct {
    char *buf;
    size_t cap;
    size_t pos;
} FmtOut;

static void fmt_putc(FmtOut *o, char c) {
    if (o->buf && o->pos + 1 < o->cap) {
        o->buf[o->pos] = c;
    }
    o->pos++;
}

static void fmt_puts(FmtOut *o, const char *s, size_t len) {
    for (size_t i = 0; i < len; i++) fmt_putc(o, s[i]);
}

static void fmt_pad(FmtOut *o, char ch, int count) {
    for (int i = 0; i < count; i++) fmt_putc(o, ch);
}

static void fmt_uint(FmtOut *o, uint64_t val, int base, bool upper, int width, int prec, bool zero_pad, bool left_align, bool alt, bool is_neg, bool plus_sign, bool space_sign) {
    char digits[64];
    int dlen = 0;
    const char *hex = upper ? "0123456789ABCDEF" : "0123456789abcdef";
    if (val == 0) {
        if (prec != 0) digits[dlen++] = '0';
    } else {
        while (val > 0) {
            digits[dlen++] = hex[val % (uint64_t)base];
            val /= (uint64_t)base;
        }
    }

    char prefix[3];
    int plen = 0;
    if (is_neg) prefix[plen++] = '-';
    else if (plus_sign) prefix[plen++] = '+';
    else if (space_sign) prefix[plen++] = ' ';
    if (alt && base == 16 && dlen > 0) {
        prefix[plen++] = '0';
        prefix[plen++] = upper ? 'X' : 'x';
    }

    int prec_zeros = (prec > dlen) ? (prec - dlen) : 0;
    int total = plen + prec_zeros + dlen;
    int pad_cnt = (width > total) ? (width - total) : 0;

    if (!left_align && !(zero_pad && prec < 0)) {
        fmt_pad(o, ' ', pad_cnt);
    }
    for (int i = 0; i < plen; i++) fmt_putc(o, prefix[i]);
    if (!left_align && zero_pad && prec < 0) {
        fmt_pad(o, '0', pad_cnt);
    }
    fmt_pad(o, '0', prec_zeros);
    for (int i = dlen - 1; i >= 0; i--) fmt_putc(o, digits[i]);
    if (left_align) {
        fmt_pad(o, ' ', pad_cnt);
    }
}

int vsnprintf(char *str, size_t size, const char *format, va_list ap) {
    FmtOut o;
    o.buf = str;
    o.cap = size;
    o.pos = 0;

    const char *p = format ? format : "";
    while (*p) {
        if (*p != '%') {
            fmt_putc(&o, *p++);
            continue;
        }
        p++;
        if (*p == '%') {
            fmt_putc(&o, '%');
            p++;
            continue;
        }

        bool left_align = false, plus_sign = false, space_sign = false, zero_pad = false, alt = false;
        for (;;) {
            if (*p == '-') left_align = true;
            else if (*p == '+') plus_sign = true;
            else if (*p == ' ') space_sign = true;
            else if (*p == '0') zero_pad = true;
            else if (*p == '#') alt = true;
            else break;
            p++;
        }

        int width = 0;
        if (*p == '*') {
            width = va_arg(ap, int);
            if (width < 0) { left_align = true; width = -width; }
            p++;
        } else {
            while (*p >= '0' && *p <= '9') {
                width = width * 10 + (*p - '0');
                p++;
            }
        }

        int prec = -1;
        if (*p == '.') {
            p++;
            if (*p == '*') {
                prec = va_arg(ap, int);
                if (prec < 0) prec = -1;
                p++;
            } else {
                prec = 0;
                while (*p >= '0' && *p <= '9') {
                    prec = prec * 10 + (*p - '0');
                    p++;
                }
            }
        }

        int len_mod = 0; /* 0: default, 1: l, 2: ll */
        if (*p == 'l') {
            p++;
            len_mod = 1;
            if (*p == 'l') { p++; len_mod = 2; }
        } else if (*p == 'z' || *p == 'j' || *p == 't') {
            p++;
            len_mod = 1;
        } else if (*p == 'h') {
            p++;
            if (*p == 'h') p++;
        }

        char spec = *p ? *p++ : '\0';
        switch (spec) {
            case 's': {
                const char *s = va_arg(ap, const char *);
                if (!s) s = "(null)";
                size_t slen = 0;
                if (prec >= 0) {
                    while (slen < (size_t)prec && s[slen]) slen++;
                } else {
                    slen = strlen(s);
                }
                int pad = (width > (int)slen) ? (width - (int)slen) : 0;
                if (!left_align) fmt_pad(&o, ' ', pad);
                fmt_puts(&o, s, slen);
                if (left_align) fmt_pad(&o, ' ', pad);
                break;
            }
            case 'c': {
                char ch = (char)va_arg(ap, int);
                int pad = (width > 1) ? (width - 1) : 0;
                if (!left_align) fmt_pad(&o, ' ', pad);
                fmt_putc(&o, ch);
                if (left_align) fmt_pad(&o, ' ', pad);
                break;
            }
            case 'd':
            case 'i': {
                int64_t v = (len_mod == 2) ? va_arg(ap, long long)
                          : (len_mod == 1) ? (int64_t)va_arg(ap, long)
                                           : (int64_t)va_arg(ap, int);
                bool neg = v < 0;
                uint64_t uv = neg ? (uint64_t)(-(v + 1)) + 1ull : (uint64_t)v;
                fmt_uint(&o, uv, 10, false, width, prec, zero_pad, left_align, false, neg, plus_sign, space_sign);
                break;
            }
            case 'u':
            case 'x':
            case 'X':
            case 'o': {
                uint64_t uv = (len_mod == 2) ? va_arg(ap, unsigned long long)
                            : (len_mod == 1) ? (uint64_t)va_arg(ap, unsigned long)
                                             : (uint64_t)va_arg(ap, unsigned int);
                int base = (spec == 'u') ? 10 : (spec == 'o') ? 8 : 16;
                fmt_uint(&o, uv, base, spec == 'X', width, prec, zero_pad, left_align, alt, false, false, false);
                break;
            }
            case 'p': {
                uintptr_t pv = (uintptr_t)va_arg(ap, void *);
                fmt_uint(&o, (uint64_t)pv, 16, false, width, prec, zero_pad, left_align, true, false, false, false);
                break;
            }
            case 'f':
            case 'F':
            case 'g':
            case 'G':
            case 'e':
            case 'E': {
                double dv = va_arg(ap, double);
                bool neg = signbit(dv);
                if (neg) dv = -dv;
                if (isnan(dv)) {
                    fmt_puts(&o, "nan", 3);
                } else if (isinf(dv)) {
                    if (neg) fmt_putc(&o, '-');
                    fmt_puts(&o, "inf", 3);
                } else {
                    int p_digits = (prec >= 0) ? prec : 6;
                    if (p_digits > 9) p_digits = 9;
                    uint64_t ipart = (uint64_t)dv;
                    double frac = dv - (double)ipart;
                    uint64_t scale = 1;
                    for (int k = 0; k < p_digits; k++) scale *= 10;
                    uint64_t fpart = (uint64_t)(frac * (double)scale + 0.5);
                    if (fpart >= scale) { ipart++; fpart -= scale; }
                    fmt_uint(&o, ipart, 10, false, 0, -1, false, false, false, neg, plus_sign, space_sign);
                    if (p_digits > 0) {
                        fmt_putc(&o, '.');
                        fmt_uint(&o, fpart, 10, false, p_digits, p_digits, true, false, false, false, false, false);
                    }
                }
                break;
            }
            default:
                fmt_putc(&o, '%');
                if (spec) fmt_putc(&o, spec);
                break;
        }
    }

    if (o.buf && o.cap > 0) {
        size_t nul_pos = (o.pos < o.cap) ? o.pos : (o.cap - 1);
        o.buf[nul_pos] = '\0';
    }
    return (int)o.pos;
}

int snprintf(char *str, size_t size, const char *format, ...) {
    va_list ap;
    va_start(ap, format);
    int r = vsnprintf(str, size, format, ap);
    va_end(ap);
    return r;
}

int printf(const char *format, ...) { (void)format; return 0; }
int fprintf(FILE *stream, const char *format, ...) { (void)stream; (void)format; return 0; }
int vfprintf(FILE *stream, const char *format, va_list ap) { (void)stream; (void)format; (void)ap; return 0; }
int fputc(int c, FILE *stream) { (void)stream; return c; }
int putchar(int c) { return c; }
size_t fwrite(const void *ptr, size_t size, size_t nmemb, FILE *stream) { (void)ptr; (void)stream; return size * nmemb; }
int fflush(FILE *stream) { (void)stream; return 0; }

/* -------------------------------------------------------------------------
 * QuickJS BC_VERSION=5 Bytecode Compiler Exports
 * ------------------------------------------------------------------------- */
static uint8_t *g_out_ptr = NULL;
static uint32_t g_out_len = 0;
static uint8_t *g_err_ptr = NULL;
static uint32_t g_err_len = 0;

static void clear_outputs(void) {
    g_out_ptr = NULL;
    g_out_len = 0;
    g_err_ptr = NULL;
    g_err_len = 0;
}

static void set_error_str(const char *msg) {
    if (!msg) msg = "Unknown QuickJS compilation error";
    uint32_t len = (uint32_t)strlen(msg);
    g_err_ptr = (uint8_t *)malloc(len + 1);
    if (g_err_ptr) {
        memcpy(g_err_ptr, msg, len + 1);
        g_err_len = len;
    }
}

static void capture_js_exception(JSContext *ctx) {
    JSValue exc = JS_GetException(ctx);
    const char *msg = JS_ToCString(ctx, exc);
    JSValue stack_val = JS_GetPropertyStr(ctx, exc, "stack");
    const char *stack_str = JS_IsUndefined(stack_val) ? NULL : JS_ToCString(ctx, stack_val);

    size_t mlen = msg ? strlen(msg) : 0;
    size_t slen = stack_str ? strlen(stack_str) : 0;
    size_t total = mlen + (slen ? (1 + slen) : 0) + 1;
    char *buf = (char *)malloc(total);
    if (buf) {
        size_t pos = 0;
        if (msg && mlen > 0) {
            memcpy(buf + pos, msg, mlen);
            pos += mlen;
        } else {
            const char *fb = "JS compilation exception";
            size_t fl = strlen(fb);
            memcpy(buf, fb, fl);
            pos = fl;
        }
        if (stack_str && slen > 0) {
            buf[pos++] = '\n';
            memcpy(buf + pos, stack_str, slen);
            pos += slen;
        }
        buf[pos] = '\0';
        g_err_ptr = (uint8_t *)buf;
        g_err_len = (uint32_t)pos;
    }

    if (msg) JS_FreeCString(ctx, msg);
    if (stack_str) JS_FreeCString(ctx, stack_str);
    JS_FreeValue(ctx, stack_val);
    JS_FreeValue(ctx, exc);
}

static int wasm_dummy_module_init(JSContext *ctx, JSModuleDef *m) {
    (void)ctx;
    (void)m;
    return 0;
}

static JSModuleDef *wasm_dummy_module_loader(JSContext *ctx, const char *module_name, void *opaque) {
    (void)opaque;
    return JS_NewCModule(ctx, module_name, wasm_dummy_module_init);
}

__attribute__((export_name("of_qjs_alloc")))
uint8_t *of_qjs_alloc(uint32_t size) {
    uint8_t *p = (uint8_t *)malloc((size_t)size + 1u);
    if (p) p[size] = 0;
    return p;
}

__attribute__((export_name("of_qjs_get_out_ptr")))
uint32_t of_qjs_get_out_ptr(void) {
    return (uint32_t)(uintptr_t)g_out_ptr;
}

__attribute__((export_name("of_qjs_get_out_len")))
uint32_t of_qjs_get_out_len(void) {
    return g_out_len;
}

__attribute__((export_name("of_qjs_get_err_ptr")))
uint32_t of_qjs_get_err_ptr(void) {
    return (uint32_t)(uintptr_t)g_err_ptr;
}

__attribute__((export_name("of_qjs_get_err_len")))
uint32_t of_qjs_get_err_len(void) {
    return g_err_len;
}

__attribute__((export_name("of_qjs_reset")))
void of_qjs_reset(void) {
    clear_outputs();
    g_heap_ptr = ((uintptr_t)&__heap_base + 7u) & ~(uintptr_t)7u;
    g_last_ptr = NULL;
}

__attribute__((export_name("of_qjs_compile_module")))
int of_qjs_compile_module(const char *module_name,
                          uint32_t module_name_len,
                          const char *src,
                          uint32_t src_len,
                          int strip_debug) {
    clear_outputs();

    char *mod_copy = (char *)malloc((size_t)module_name_len + 1u);
    char *src_copy = (char *)malloc((size_t)src_len + 1u);
    if (!mod_copy || !src_copy) {
        set_error_str("Out of WASM heap memory copying input");
        return -1;
    }
    if (module_name && module_name_len > 0) memcpy(mod_copy, module_name, module_name_len);
    mod_copy[module_name_len] = '\0';
    if (src && src_len > 0) memcpy(src_copy, src, src_len);
    src_copy[src_len] = '\0';

    JSRuntime *rt = JS_NewRuntime();
    if (!rt) {
        set_error_str("JS_NewRuntime failed");
        return -1;
    }
    JS_SetMaxStackSize(rt, 0);
    JS_SetStripInfo(rt, strip_debug ? JS_STRIP_DEBUG : 0);
    JS_SetModuleLoaderFunc(rt, NULL, wasm_dummy_module_loader, NULL);

    JSContext *ctx = JS_NewContext(rt);
    if (!ctx) {
        JS_FreeRuntime(rt);
        set_error_str("JS_NewContext failed");
        return -1;
    }

    JSValue obj = JS_Eval(ctx, src_copy, src_len, mod_copy,
                          JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    if (JS_IsException(obj)) {
        capture_js_exception(ctx);
        JS_FreeContext(ctx);
        JS_FreeRuntime(rt);
        return -1;
    }

    size_t bc_len = 0;
    uint8_t *bc = JS_WriteObject(ctx, &bc_len, obj, JS_WRITE_OBJ_BYTECODE);
    JS_FreeValue(ctx, obj);
    if (!bc || bc_len == 0) {
        capture_js_exception(ctx);
        JS_FreeContext(ctx);
        JS_FreeRuntime(rt);
        return -1;
    }

    g_out_ptr = (uint8_t *)malloc(bc_len);
    if (!g_out_ptr) {
        js_free(ctx, bc);
        JS_FreeContext(ctx);
        JS_FreeRuntime(rt);
        set_error_str("Out of WASM heap memory copying output bytecode");
        return -1;
    }
    memcpy(g_out_ptr, bc, bc_len);
    g_out_len = (uint32_t)bc_len;

    js_free(ctx, bc);
    JS_FreeContext(ctx);
    JS_FreeRuntime(rt);
    return 0;
}
