#ifndef _OF_WASM_STDLIB_H
#define _OF_WASM_STDLIB_H
#include <stddef.h>
#include <stdint.h>

#define alloca(size) __builtin_alloca(size)

void *malloc(size_t size);
void *calloc(size_t nmemb, size_t size);
void *realloc(void *ptr, size_t size);
void free(void *ptr);
void abort(void) __attribute__((noreturn));
void exit(int status) __attribute__((noreturn));
long strtol(const char *nptr, char **endptr, int base);
unsigned long strtoul(const char *nptr, char **endptr, int base);
double strtod(const char *nptr, char **endptr);
int abs(int j);
void qsort(void *base, size_t nmemb, size_t size, int (*compar)(const void *, const void *));
#endif
