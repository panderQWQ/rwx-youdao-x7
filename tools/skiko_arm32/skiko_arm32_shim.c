/* arm32/CVI 兼容 shim：skiko 按 ICU 重命名规则要 _skiko 后缀的 ICU 符号，
   设备自带的 ICU 是 _72（或 _66 等）。这里直接转发到系统 ICU 的短名。
   另外 glibc 2.23 没有 __libc_single_threaded（2.32 才有），补一个变量。*/
#include <stdint.h>
typedef struct URegularExpression URegularExpression;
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
