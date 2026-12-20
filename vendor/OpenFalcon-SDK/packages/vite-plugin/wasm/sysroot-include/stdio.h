#ifndef _OF_WASM_STDIO_H
#define _OF_WASM_STDIO_H
#include <stddef.h>
#include <stdarg.h>

typedef struct _OF_FILE { int _dummy; } FILE;
extern FILE *stderr;
extern FILE *stdout;

#define EOF (-1)

int snprintf(char *str, size_t size, const char *format, ...);
int vsnprintf(char *str, size_t size, const char *format, va_list ap);
int printf(const char *format, ...);
int fprintf(FILE *stream, const char *format, ...);
int vfprintf(FILE *stream, const char *format, va_list ap);
int fputc(int c, FILE *stream);
int putchar(int c);
size_t fwrite(const void *ptr, size_t size, size_t nmemb, FILE *stream);
int fflush(FILE *stream);
#endif
