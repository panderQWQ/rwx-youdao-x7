#ifndef _OF_WASM_FENV_H
#define _OF_WASM_FENV_H
#define FE_TONEAREST 0
static inline int fesetround(int round) { (void)round; return 0; }
static inline int fegetround(void) { return FE_TONEAREST; }
#endif
