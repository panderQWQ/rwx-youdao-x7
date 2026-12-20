#ifndef _OF_WASM_TIME_H
#define _OF_WASM_TIME_H
#include <stdint.h>

typedef int64_t time_t;
typedef int clockid_t;

#define CLOCK_REALTIME 0
#define CLOCK_MONOTONIC 1

struct timespec {
    time_t tv_sec;
    long tv_nsec;
};

struct tm {
    int tm_sec;
    int tm_min;
    int tm_hour;
    int tm_mday;
    int tm_mon;
    int tm_year;
    int tm_wday;
    int tm_yday;
    int tm_isdst;
    long tm_gmtoff;
    const char *tm_zone;
};

int clock_gettime(clockid_t clk_id, struct timespec *tp);
struct tm *localtime_r(const time_t *timep, struct tm *result);
time_t time(time_t *tloc);
time_t mktime(struct tm *tm);
#endif
