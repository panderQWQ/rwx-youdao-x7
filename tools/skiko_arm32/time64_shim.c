/* arm32 glibc 2.23 上补上 gcc-14 libstdc++ 需要的 time64 / isoc23 入口。
   用 2.23 的 struct stat（读 32 位时间）转换到 64 位。 */
#define _GNU_SOURCE
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/ioctl.h>
#include <time.h>

unsigned long __isoc23_strtoul(const char *n, char **e, int b) { return strtoul(n, e, b); }
unsigned long long __isoc23_strtoull(const char *n, char **e, int b) { return strtoull(n, e, b); }
long __isoc23_strtol(const char *n, char **e, int b) { return strtol(n, e, b); }
long long __isoc23_strtoll(const char *n, char **e, int b) { return strtoll(n, e, b); }
int __isoc23_sscanf(const char *s, const char *f, ...) { return 0; }

int __clock_gettime64(clockid_t c, void *ts) { return clock_gettime(c, (struct timespec *)ts); }

/* gcc-14 libstdc++ 的 basic_file.o 用这俩；2.23 只有 32 位版本 + fstat64/ioctl */
int __fstat64_time64(int fd, void *out) { return fstat64(fd, (struct stat64 *)out); }
int __ioctl_time64(int fd, unsigned long req, void *arg) { return ioctl(fd, req, arg); }

/* gcc-14 libstdc++ thread.o 用 __nanosleep64（glibc 2.34+），2.23 只有 nanosleep */
int __nanosleep64(const void *req, void *rem) { return nanosleep((const struct timespec *)req, (struct timespec *)rem); }
