/* arm32/CVI 兼容 shim：skiko 按 ICU 重命名规则要 _skiko 后缀的 ICU 符号，
   设备自带的 ICU 是 _72（或 _66 等）。这里直接转发到系统 ICU 的短名。
   另外 glibc 2.23 没有 __libc_single_threaded（2.32 才有），补一个变量。*/
#include <stdint.h>
typedef int32_t UChar32;
typedef struct URegularExpression URegularExpression;
typedef struct UText UText;
struct UBreakIterator; typedef struct UBreakIterator UBreakIterator;

/* 版本后缀由链接时 -DU_SFX=72 指定 */
#ifndef U_SFX
#define U_SFX 72
#endif
#define CAT2(a,b) a##b
#define CAT(a,b) CAT2(a,b)
#define SFX(name) CAT(name, CAT(_, U_SFX))

extern void *UBreakIterator_open_skiko; /* 占位，避免空文件 */ 

/* skiko 用到的 15 个 ICU 符号 */
extern UBreakIterator *SFX(ubrk_open)(int, const char*, const uint16_t*, int32_t, int*);
UBreakIterator *ubrk_open_skiko(int t, const char *l, const uint16_t *x, int32_t n, int *s) { return SFX(ubrk_open)(t,l,x,n,s); }
extern const uint16_t *SFX(ubrk_setText)(UBreakIterator*, const uint16_t*, int32_t, int*);
const uint16_t *ubrk_setText_skiko(UBreakIterator *b, const uint16_t *x, int32_t n, int *s) { return SFX(ubrk_setText)(b,x,n,s); }
extern int32_t SFX(ubrk_first)(UBreakIterator*);
int32_t ubrk_first_skiko(UBreakIterator *b) { return SFX(ubrk_first)(b); }
extern int32_t SFX(ubrk_next)(UBreakIterator*);
int32_t ubrk_next_skiko(UBreakIterator *b) { return SFX(ubrk_next)(b); }
extern int32_t SFX(ubrk_previous)(UBreakIterator*);
int32_t ubrk_previous_skiko(UBreakIterator *b) { return SFX(ubrk_previous)(b); }
extern int32_t SFX(ubrk_last)(UBreakIterator*);
int32_t ubrk_last_skiko(UBreakIterator *b) { return SFX(ubrk_last)(b); }
extern int32_t SFX(ubrk_preceding)(UBreakIterator*, int32_t);
int32_t ubrk_preceding_skiko(UBreakIterator *b, int32_t o) { return SFX(ubrk_preceding)(b,o); }
extern int32_t SFX(ubrk_following)(UBreakIterator*, int32_t);
int32_t ubrk_following_skiko(UBreakIterator *b, int32_t o) { return SFX(ubrk_following)(b,o); }
extern int32_t SFX(ubrk_current)(UBreakIterator*);
int32_t ubrk_current_skiko(UBreakIterator *b) { return SFX(ubrk_current)(b); }
extern int32_t SFX(ubrk_getRuleStatus)(UBreakIterator*);
int32_t ubrk_getRuleStatus_skiko(UBreakIterator *b) { return SFX(ubrk_getRuleStatus)(b); }
extern int32_t SFX(ubrk_getRuleStatusVec)(UBreakIterator*, int32_t*, int32_t, int*);
int32_t ubrk_getRuleStatusVec_skiko(UBreakIterator *b, int32_t *f, int32_t c, int *s) { return SFX(ubrk_getRuleStatusVec)(b,f,c,s); }
extern int32_t SFX(ubrk_isBoundary)(UBreakIterator*, int32_t);
int32_t ubrk_isBoundary_skiko(UBreakIterator *b, int32_t o) { return SFX(ubrk_isBoundary)(b,o); }
extern void SFX(ubrk_close)(UBreakIterator*);
void ubrk_close_skiko(UBreakIterator *b) { SFX(ubrk_close)(b); }
extern const char *SFX(u_errorName)(int32_t);
const char *u_errorName_skiko(int32_t c) { return SFX(u_errorName)(c); }
extern const char *SFX(uloc_getDefault)(void);
const char *uloc_getDefault_skiko(void) { return SFX(uloc_getDefault)(); }

/* glibc 2.23 没有（2.32 引入） */
char __libc_single_threaded = 0;

/* 第二批：skiko 用 ICU 头（U_LIB_SUFFIX_C_NAME=_skiko）编出来的名字 */
extern UBreakIterator *SFX(ubrk_setUText)(UBreakIterator*, UText*, int*);
UBreakIterator *ubrk_setUText_skiko(UBreakIterator *b, void *t, int *s) { return SFX(ubrk_setUText)(b, (UText*)t, s); }
extern int SFX(u_charDirection)(int32_t);
int u_charDirection_skiko(int32_t c) { return SFX(u_charDirection)(c); }
extern int SFX(u_hasBinaryProperty)(int32_t, int);
int u_hasBinaryProperty_skiko(int32_t c, int p) { return SFX(u_hasBinaryProperty)(c, p); }
extern int SFX(u_iscntrl)(int32_t);
int u_iscntrl_skiko(int32_t c) { return SFX(u_iscntrl)(c); }
extern int SFX(u_ispunct)(int32_t);
int u_ispunct_skiko(int32_t c) { return SFX(u_ispunct)(c); }
extern int SFX(u_isWhitespace)(int32_t);
int u_isWhitespace_skiko(int32_t c) { return SFX(u_isWhitespace)(c); }
extern void SFX(utext_close)(UText*);
void utext_close_skiko(void *t) { SFX(utext_close)((UText*)t); }
extern UText *SFX(utext_openUTF8)(UText*, const char*, int64_t, int*);
UText *utext_openUTF8_skiko(UText *t, const char *s, long long n, int *st) { return SFX(utext_openUTF8)(t, s, (int64_t)n, st); }

/* ICU55 没有 ubrk_clone（ICU69 才有），只有 ubrk_safeClone */
#if U_SFX == 55
extern UBreakIterator *SFX(ubrk_safeClone)(const UBreakIterator*, void*, int32_t*, int*);
UBreakIterator *ubrk_clone_55(const UBreakIterator *bi, int *status) {
    return SFX(ubrk_safeClone)(bi, 0, 0, status);
}
#endif

/* glibc 2.23 没有 arc4random/getentropy（来自静态 libstdc++ 的 random.o） */
#include <unistd.h>
#include <fcntl.h>
#include <stdint.h>
unsigned int arc4random(void) {
    unsigned int v = 0;
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) { ssize_t r = read(fd, &v, sizeof v); (void)r; close(fd); }
    return v;
}
int getentropy(void *buf, size_t len) {
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd < 0) return -1;
    size_t off = 0;
    while (off < len) { ssize_t r = read(fd, (char*)buf + off, len - off); if (r <= 0) { close(fd); return -1; } off += (size_t)r; }
    close(fd);
    return 0;
}
