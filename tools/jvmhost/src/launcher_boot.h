/* launcher_boot.h — 两个游戏启动器共用的引导模块
 *
 * 职责：
 *   1) 共享 JVM：检测 /userdisk/shared/jre-pen，缺失则从 JVM URL 下载 tar.gz 并解压；
 *      两个游戏共用同一份，绝不随游戏包分发（启动器包体积从 ~127MB 降到 ~1MB）。
 *   2) 日志：记录设备型号、appid、时间、事件；用户可选上传（默认不上传）。
 *   3) 音频：两个游戏均为静音（audio=disabled），不做任何声音测试。
 *
 * 服务器地址来源（优先级从高到低）：
 *   - 运行时配置 /userdisk/shared/launcher.conf：
 *       JVM_URL=https://...
 *       LOG_URL=https://...
 *       FEEDBACK=1        （用户同意上传日志；缺省/0 不上传）
 *   - 编译期宏 JVM_DOWNLOAD_URL / LOG_UPLOAD_URL（构建时 -D 注入）
 * 这样给了地址后只需更新配置文件，无需重新打包两个游戏。
 */
#ifndef LAUNCHER_BOOT_H
#define LAUNCHER_BOOT_H

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <sys/stat.h>
#include <unistd.h>
#include <time.h>
#include <sys/wait.h>
#include <sys/statvfs.h>
#include <sys/utsname.h>
#include <errno.h>
#include <signal.h>

#ifndef JVM_DOWNLOAD_URL
#define JVM_DOWNLOAD_URL "JVM_URL_PLACEHOLDER"
#endif
#ifndef LOG_UPLOAD_URL
#define LOG_UPLOAD_URL "LOG_URL_PLACEHOLDER"
#endif

#define SHARED_ROOT    "/userdisk/shared"
#define SHARED_JRE     SHARED_ROOT "/jre-pen"
#define SHARED_JVM_SO  SHARED_JRE "/lib/server/libjvm.so"
#define SHARED_LOGS    SHARED_ROOT "/logs"
#define SHARED_CONF    SHARED_ROOT "/launcher.conf"

static char g_deviceModel[160] = "unknown";
static char g_appId[64] = "unknown";
static char g_appName[64] = "game";
static char g_logPath[512] = "";
static char g_jvmUrl[2048] = JVM_DOWNLOAD_URL;
static char g_logUrl[2048] = LOG_UPLOAD_URL;
static char g_token[256] = "";
static int  g_feedback = 0;
static char g_jvmHome[800] = SHARED_JRE;   /* 实际使用的 JVM 根：包内 jre 或共享 jre-pen */
static int  g_jvmBundled = 0;
static char g_appVersion[64] = "?";
static int  g_screenW = 0, g_screenH = 0;   /* 由 launcher_ui 的 lb_ui_begin() 更新，用于日志 */

/* 从包内 manifest.json 里取 "version": "x.y.z" */
static void lb_read_app_version(const char *appdir)
{
    if (!appdir || !appdir[0]) return;
    char p[700];
    snprintf(p, sizeof(p), "%s/manifest.json", appdir);
    FILE *f = fopen(p, "r");
    if (!f) return;
    char line[1024];
    while (fgets(line, sizeof(line), f)) {
        char *v = strstr(line, "\"version\"");
        if (!v) continue;
        v = strchr(v, ':');
        if (!v) continue;
        v++;
        while (*v == ' ' || *v == '\t' || *v == '"') v++;
        char *e = v; while (*e && *e != '"' && *e != ',' && *e != '\n') e++;
        size_t len = (size_t)(e - v);
        if (len > 0 && len < sizeof(g_appVersion)) { memcpy(g_appVersion, v, len); g_appVersion[len] = 0; }
        break;
    }
    fclose(f);
}

/* 进度回调：stage 0=检查 1=下载 2=解压 3=启动 4=失败 */
static void (*g_lb_progress)(int stage, long long cur, long long total) = 0;
static volatile int g_lb_abort = 0;
static void lb_set_progress(void (*cb)(int, long long, long long)) { g_lb_progress = cb; }
static void lb_report(int stage, long long cur, long long total) {
    if (g_lb_progress) g_lb_progress(stage, cur, total);
}

static void lb_mkdir_p(const char *path) {
    char tmp[512]; size_t n = 0;
    for (const char *p = path; *p; ++p) {
        if (*p == '/' && n > 0) { tmp[n] = 0; mkdir(tmp, 0777); }
        if (n < sizeof(tmp) - 1) tmp[n++] = *p;
    }
    tmp[n] = 0; mkdir(tmp, 0777);
}
static int lb_exists(const char *p) { return access(p, F_OK) == 0; }

static void lb_trim(char *s) {
    while (*s == ' ' || *s == '\t' || *s == '\r' || *s == '\n') s++;
    char *e = s + strlen(s);
    while (e > s && (e[-1] == ' ' || e[-1] == '\t' || e[-1] == '\r' || e[-1] == '\n')) *--e = 0;
}

/* 读取共享配置（可选；不存在则用编译期默认） */
static void lb_read_conf(void) {
    FILE *f = fopen(SHARED_CONF, "r");
    if (!f) return;
    char line[2200];
    while (fgets(line, sizeof(line), f)) {
        char *eq = strchr(line, '=');
        if (!eq) continue;
        *eq = 0;
        char key[64]; snprintf(key, sizeof(key), "%s", line);
        lb_trim(key);
        char *val = eq + 1; lb_trim(val);
        if (strcmp(key, "JVM_URL") == 0 && val[0]) snprintf(g_jvmUrl, sizeof(g_jvmUrl), "%s", val);
        else if (strcmp(key, "LOG_URL") == 0 && val[0]) snprintf(g_logUrl, sizeof(g_logUrl), "%s", val);
        else if (strcmp(key, "TOKEN") == 0 && val[0]) snprintf(g_token, sizeof(g_token), "%s", val);
        else if (strcmp(key, "CERT") == 0 && val[0]) {
            /* 证书随配置提供：启动时写入共享目录供 curl --cacert 校验 */
            lb_mkdir_p(SHARED_ROOT);
            char cpath[512]; snprintf(cpath, sizeof(cpath), "%s/server.crt", SHARED_ROOT);
            FILE *cf = fopen(cpath, "w");
            if (cf) {
                /* 配置里 \n 是转义的两字符，写回真实换行 */
                for (char *p = val; *p; ++p) {
                    if (p[0] == '\\' && p[1] == 'n') { fputc('\n', cf); p++; }
                    else fputc(*p, cf);
                }
                fputc('\n', cf);
                fclose(cf);
            }
        }
        else if (strcmp(key, "FEEDBACK") == 0) g_feedback = (strcmp(val, "1") == 0);
    }
    fclose(f);
}

static void lb_device_model(void) {
    FILE *f = fopen("/userdisk/openfalcon/current/device_profile.json", "r");
    if (f) {
        char line[512];
        while (fgets(line, sizeof(line), f)) {
            char *p = strstr(line, "\"deviceModel\"");
            if (p && (p = strchr(p, ':'))) {
                p++;
                while (*p == ' ' || *p == '"') p++;
                char *e = p; while (*e && *e != '"') e++;
                size_t len = (size_t)(e - p);
                if (len > 0 && len < sizeof(g_deviceModel)) {
                    memcpy(g_deviceModel, p, len); g_deviceModel[len] = 0;
                }
                break;
            }
        }
        fclose(f);
    }
    if (strcmp(g_deviceModel, "unknown") == 0) {
        f = fopen("/proc/device-tree/model", "r");
        if (f) {
            ssize_t n = fread(g_deviceModel, 1, sizeof(g_deviceModel) - 1, f);
            if (n > 0) g_deviceModel[n] = 0;
            fclose(f);
        }
    }
    for (char *p = g_deviceModel; *p; ++p) if (*p == '\n' || *p == '\r') { *p = 0; break; }
}

static void lb_log(const char *fmt, ...) {
    char msg[1024];
    va_list ap; va_start(ap, fmt);
    vsnprintf(msg, sizeof(msg), fmt, ap);
    va_end(ap);

    time_t t = time(NULL);
    struct tm *tm = localtime(&t);
    fprintf(stderr, "[launcher][%02d:%02d:%02d] %s\n",
            tm ? tm->tm_hour : 0, tm ? tm->tm_min : 0, tm ? tm->tm_sec : 0, msg);

    lb_mkdir_p(SHARED_LOGS);
    if (g_logPath[0] == 0) {
        char date[32]; strftime(date, sizeof(date), "%Y%m%d", tm);
        snprintf(g_logPath, sizeof(g_logPath), "%s/%s_%s.log", SHARED_LOGS, g_appId, date);
    }
    FILE *f = fopen(g_logPath, "a");
    if (f) {
        fprintf(f, "[%04d-%02d-%02d %02d:%02d:%02d] dev=%s app=%s(%s) audio=disabled %s\n",
                tm ? tm->tm_year + 1900 : 0, tm ? tm->tm_mon + 1 : 0, tm ? tm->tm_mday : 0,
                tm ? tm->tm_hour : 0, tm ? tm->tm_min : 0, tm ? tm->tm_sec : 0,
                g_deviceModel, g_appId, g_appName, msg);
        fclose(f);
    }
}

/* 用户可选：仅当 FEEDBACK=1 时上传日志 */
static void lb_maybe_upload_log(void) {
    if (!g_feedback) { lb_log("log-upload skipped: feedback disabled"); return; }
    if (g_logPath[0] == 0 || !lb_exists(g_logPath)) return;
    if (strstr(g_logUrl, "PLACEHOLDER") != NULL) {
        lb_log("log-upload skipped: server URL not configured"); return;
    }
    char cmd[2048];
    snprintf(cmd, sizeof(cmd),
             "curl -sS -f --cacert " SHARED_ROOT "/server.crt "
             "--connect-timeout 8 --max-time 60 "
             "-H \"X-Launcher-Token: %s\" "
             "-F \"device=%s\" -F \"app=%s\" -F \"log=@%s\" \"%s\" >/dev/null 2>&1",
             g_token, g_deviceModel, g_appId, g_logPath, g_logUrl);
    int rc = system(cmd);
    lb_log("log-upload rc=%d", rc);
}

/* 自实现十进制解析：避免 atoll/strtoll 在 glibc 2.38 头文件下被重定向到
   __isoc23_strtoll（笔上 glibc 2.36 没有这个符号，会导致启动失败） */
static long long lb_parse_ll(const char *s) {
    long long v = 0;
    while (*s == ' ' || *s == '\t') ++s;
    while (*s >= '0' && *s <= '9') { v = v * 10 + (*s - '0'); ++s; }
    return v;
}

static long long lb_file_size(const char *p) {
    struct stat st;
    return (stat(p, &st) == 0) ? (long long)st.st_size : 0;
}

/* 用 HEAD 取 Content-Length，拿不到返回 0（界面退化为无百分比） */
static long long lb_url_size(const char *url) {
    char cmd[2400], buf[512];
    snprintf(cmd, sizeof(cmd),
             "curl -sSL --cacert " SHARED_ROOT "/server.crt --connect-timeout 8 --max-time 20 -I "
             "-H \"X-Launcher-Token: %s\" \"%s\" 2>/dev/null", g_token, url);
    FILE *p = popen(cmd, "r");
    if (!p) return 0;
    long long sz = 0;
    while (fgets(buf, sizeof(buf), p)) {
        const char *c = strstr(buf, "Content-Length:");
        if (!c) c = strstr(buf, "content-length:");
        if (c) { sz = lb_parse_ll(c + 15); break; }
    }
    pclose(p);
    return sz;
}

/* 异步跑一个命令，期间按 120ms 轮询回调进度。返回退出码（-1 失败） */
static int lb_run_poll(const char *cmd, const char *watch_file, long long total, int stage) {
    pid_t pid = fork();
    if (pid < 0) return -1;
    if (pid == 0) {
        execl("/bin/sh", "sh", "-c", cmd, (char *)0);
        _exit(127);
    }
    int status = 0;
    for (;;) {
        pid_t r = waitpid(pid, &status, WNOHANG);
        if (r == pid) break;
        if (r < 0) break;
        if (g_lb_abort) { kill(pid, SIGTERM); waitpid(pid, &status, 0); return -2; }
        if (watch_file) lb_report(stage, lb_file_size(watch_file), total);
        else lb_report(stage, 0, total);
        usleep(120000);
    }
    if (WIFEXITED(status)) return WEXITSTATUS(status);
    return -1;
}

/* 校验共享 JVM 的文件完整性（sha256sum -c 清单）。
   返回 1=完整 0=缺文件/被篡改 -1=拿不到清单（无法校验） */
static int lb_verify_jvm(void) {
    char cmd[2600];
    char manifest[512];
    snprintf(manifest, sizeof(manifest), "%s/jre.sha256", SHARED_ROOT);

    /* 清单地址 = JVM_URL 里的 jre-pen.tar.gz 换成 jre.sha256 */
    char murl[2048];
    snprintf(murl, sizeof(murl), "%s", g_jvmUrl);
    char *tail = strstr(murl, "jre-pen.tar.gz");
    if (tail) snprintf(tail, sizeof(murl) - (size_t)(tail - murl), "jre-pen.sha256");
    else snprintf(murl, sizeof(murl), "%s/jre-pen.sha256", SHARED_ROOT);

    if (strstr(murl, "PLACEHOLDER") == NULL) {
        snprintf(cmd, sizeof(cmd),
                 "curl -fsSL --cacert " SHARED_ROOT "/server.crt --connect-timeout 8 --max-time 30 "
                 "-H \"X-Launcher-Token: %s\" -o %s \"%s\" 2>/dev/null",
                 g_token, manifest, murl);
        if (lb_run_poll(cmd, 0, 0, 5) != 0) lb_log("verify: manifest download failed, trying local copy");
    }
    if (!lb_exists(manifest)) {
        lb_log("verify: no manifest, skip");
        return -1;
    }

    /* 清单里的路径是 jre-pen/xxx，需在 SHARED_ROOT 下校验。
       用状态文件取退出码（popen/pclose 在此环境下返回不可靠）。 */
    char out[600], rcf[600];
    snprintf(out, sizeof(out), "%s/.verify.out", SHARED_ROOT);
    snprintf(rcf, sizeof(rcf), "%s/.verify.rc", SHARED_ROOT);
    snprintf(cmd, sizeof(cmd),
             "cd %s && sha256sum -c %s --quiet > %s 2>&1; echo $? > %s",
             SHARED_ROOT, manifest, out, rcf);
    lb_run_poll(cmd, 0, 0, 5);

    int rc = -1;
    FILE *rf = fopen(rcf, "r");
    if (rf) { char b[32]; if (fgets(b, sizeof(b), rf)) rc = (int)lb_parse_ll(b); fclose(rf); }

    int bad = 0;
    FILE *p = fopen(out, "r");
    if (p) {
        char line[512];
        while (fgets(line, sizeof(line), p)) {
            lb_log("verify: %s", line);
            if (strstr(line, "FAILED") || strstr(line, "No such file")) bad++;
        }
        fclose(p);
    }
    if (rc != 0 || bad > 0) {
        lb_log("verify: FAILED (%d bad lines, rc=%d)", bad, rc);
        return 0;
    }
    lb_log("verify: sha256 OK");
    return 1;
}

/* ---------------- 上传日志用的「更多信息」 ---------------- */

static void lb_appendf(char *buf, size_t cap, size_t *n, const char *fmt, ...) {
    if (*n + 1 >= cap) return;
    va_list ap; va_start(ap, fmt);
    vsnprintf(buf + *n, cap - *n, fmt, ap);
    va_end(ap);
    *n += strlen(buf + *n);
}

static long long lb_fs_mb(const char *path, int want_free) {
    struct statvfs st;
    if (statvfs(path, &st) != 0) return -1;
    unsigned long long v = want_free ? (unsigned long long)st.f_bavail : (unsigned long long)st.f_blocks;
    return (long long)(v * (unsigned long long)st.f_frsize / 1048576ULL);
}

/* JRE 版本（读 <jre>/release 里的 JAVA_VERSION="17.0.x"） */
static void lb_jre_version(char *out, size_t cap) {
    out[0] = 0;
    char p[700];
    snprintf(p, sizeof(p), "%s/release", g_jvmHome);
    FILE *f = fopen(p, "r");
    if (!f) return;
    char line[512];
    while (fgets(line, sizeof(line), f)) {
        char *v = strstr(line, "JAVA_VERSION=");
        if (!v) continue;
        v += 13;
        while (*v == '"' || *v == ' ') v++;
        char *e = v; while (*e && *e != '"' && *e != '\n') e++;
        size_t len = (size_t)(e - v);
        if (len > 0 && len < cap) { memcpy(out, v, len); out[len] = 0; }
        break;
    }
    fclose(f);
}

/* 生成一份人类可读的环境信息块（自动附在上传日志的开头）。
   「更多信息」= 版本 / 设备 / 屏幕 / 系统 / 存储 / 运行环境 / 开机时长 / 日志路径 */
static void lb_env_info(char *buf, size_t cap) {
    size_t n = 0; buf[0] = 0;
    char jre[64] = "";
    lb_jre_version(jre, sizeof(jre));
    struct utsname u;
    int haveU = (uname(&u) == 0);
    double upMin = -1;
    FILE *f = fopen("/proc/uptime", "r");
    if (f) {
        /* 不能用 fscanf：glibc 2.38 头文件会把它重定向到 __isoc23_fscanf，
           笔上 glibc 2.36 没这个符号（0.0.10 首次上机就是这个错）。
           这里手工解析 "12345.67 8901.23" 的整数部分即可。 */
        char b[128];
        if (fgets(b, sizeof(b), f)) {
            long sec = 0;
            for (const char *q = b; *q >= '0' && *q <= '9'; ++q) sec = sec * 10 + (*q - '0');
            upMin = (double)sec / 60.0;
        }
        fclose(f);
    }
    long long freeMb = lb_fs_mb("/userdisk", 1), totalMb = lb_fs_mb("/userdisk", 0);

    lb_appendf(buf, cap, &n, "--- 环境信息（自动附带）---\n");
    lb_appendf(buf, cap, &n, "应用: %s %s v%s\n", g_appName, g_appId, g_appVersion);
    lb_appendf(buf, cap, &n, "设备: %s\n", g_deviceModel);
    lb_appendf(buf, cap, &n, "屏幕: %dx%d\n", g_screenW, g_screenH);
    if (haveU) lb_appendf(buf, cap, &n, "系统: Linux %s %s\n", u.release, u.machine);
    if (freeMb >= 0) lb_appendf(buf, cap, &n, "存储: /userdisk 剩余 %lld MB / 共 %lld MB\n", freeMb, totalMb);
    lb_appendf(buf, cap, &n, "运行环境: %s%s%s\n",
               g_jvmBundled ? "包内内嵌 JRE" : "共享 /userdisk/shared/jre-pen",
               jre[0] ? " " : "", jre);
    lb_appendf(buf, cap, &n, "开机: %.0f 分钟\n", upMin);
    lb_appendf(buf, cap, &n, "日志: %s\n", g_logPath);
    lb_appendf(buf, cap, &n, "--- 用户描述 ---\n");
}

/* 手动上传日志（主页「上传日志」按钮）。desc=用户填的问题描述（可空）。
   返回 0=成功, 非0=失败 */
#ifndef LB_TEST_SKIP_UPLOAD
static int lb_manual_upload_log(const char *desc)
{
    if (g_logPath[0] == 0 || !lb_exists(g_logPath)) { lb_log("manual-upload: no log file"); return -1; }
    if (strstr(g_logUrl, "PLACEHOLDER") != NULL) { lb_log("manual-upload: no server url"); return -2; }
    if (!desc) desc = "";

    /* 上传内容 = 环境信息 + 用户描述 + 原日志，写到临时文件；描述另放一份给服务端行头（多行只取首行） */
    char infob[1800]; lb_env_info(infob, sizeof(infob));
    char tmpf[600], desf[600];
    snprintf(tmpf, sizeof(tmpf), "%s/.upload_body.txt", SHARED_LOGS);
    snprintf(desf, sizeof(desf), "%s/.upload_desc.txt", SHARED_LOGS);
    FILE *o = fopen(tmpf, "w");
    if (o) {
        fputs(infob, o);
        fputs(desc, o); fputc('\n', o);
        fputs("--- 日志 ---\n", o);
        FILE *i = fopen(g_logPath, "r");
        if (i) { char b[4096]; size_t k; while ((k = fread(b, 1, sizeof(b), i)) > 0) fwrite(b, 1, k, o); fclose(i); }
        fclose(o);
    }
    o = fopen(desf, "w");
    if (o) {
        for (const char *p = desc; *p; ++p) { fputc(*p == '\n' || *p == '\r' ? ' ' : *p, o); }
        fclose(o);
    }

    char cmd[2600];
    snprintf(cmd, sizeof(cmd),
             "curl -sS -f --cacert " SHARED_ROOT "/server.crt --connect-timeout 8 --max-time 60 "
             "-H \"X-Launcher-Token: %s\" "
             "-F \"device=%s\" -F \"app=%s\" -F \"kind=manual\" -F \"reason=<%s\" "
             "-F \"log=@%s\" \"%s\" >/dev/null 2>&1",
             g_token, g_deviceModel, g_appId, desf, tmpf, g_logUrl);
    int rc = lb_run_poll(cmd, 0, 0, 5);
    lb_log("manual-log-upload rc=%d desc=%d chars", rc, (int)strlen(desc));
    remove(tmpf); remove(desf);
    return rc;
}
#endif

/* 有崩溃记录吗（crash.log 存在即视为有） */
static int lb_has_crash_log(void) {
    char p[512];
    snprintf(p, sizeof(p), "%s/crash.log", SHARED_LOGS);
    return lb_exists(p);
}

/* 崩溃时强制上传日志（不受 FEEDBACK 开关限制——崩溃诊断是用户明确要的） */
static void lb_upload_crash_log(const char *reason)
{
    if (g_logPath[0] == 0 || !lb_exists(g_logPath)) return;
    if (strstr(g_logUrl, "PLACEHOLDER") != NULL) return;
    char cmd[2400];
    snprintf(cmd, sizeof(cmd),
             "curl -sS -f --cacert " SHARED_ROOT "/server.crt --connect-timeout 8 --max-time 60 "
             "-H \"X-Launcher-Token: %s\" "
             "-F \"device=%s\" -F \"app=%s\" -F \"kind=crash\" -F \"reason=%s\" "
             "-F \"log=@%s\" \"%s\"",
             g_token, g_deviceModel, g_appId, reason, g_logPath, g_logUrl);
    int rc = lb_run_poll(cmd, 0, 0, 5);
    lb_log("crash-log-upload rc=%d (%s)", rc, reason);
}

/* 只检查共享 JVM 是否已装好（不下载）。游戏启动器用这个：缺了就提示去「Java 运行环境」应用安装。 */
static int lb_jvm_ready(void) {
    if (g_jvmBundled) return 1;
    /* 只看文件在不在：是否完整由「Java 运行环境」应用安装时校验并写标记。
       游戏启动不做网络校验，避免没网时卡在 sha256 清单下载。 */
    return lb_exists(SHARED_JVM_SO);
}

/* 下载并解压共享 JVM。返回 1=可用, 0=失败 */
static int lb_ensure_jvm(void) {
    lb_report(0, 0, 0);
    /* 包内自带 jre（of_game/share/jre）：直接用，不联网、不校验共享清单 */
    if (g_jvmBundled) {
        lb_log("using bundled JRE: %s", g_jvmHome);
        lb_report(3, 0, 0);
        return 1;
    }
    if (lb_exists(SHARED_JVM_SO)) {
        lb_report(5, 0, 0);   /* stage 5 = 校验 */
        lb_log("shared JVM present, verifying sha256 ...");
        int v = lb_verify_jvm();
        if (v != 0) {
            lb_log("shared JVM ready: %s (verify=%d)", SHARED_JVM_SO, v);
            lb_report(3, 0, 0);
            return 1;
        }
        lb_log("shared JVM CORRUPT, removing and re-downloading");
        lb_report(5, 0, 0);
        char rcmd[512];
        snprintf(rcmd, sizeof(rcmd), "rm -rf '%s'", SHARED_JRE);
        lb_run_poll(rcmd, 0, 0, 5);
    }
    lb_log("shared JVM missing, downloading from configured URL");
    if (strstr(g_jvmUrl, "PLACEHOLDER") != NULL) {
        lb_log("JVM download FAILED: server URL not configured (see %s)", SHARED_CONF);
        lb_report(4, 0, 0);
        return 0;
    }
    lb_mkdir_p(SHARED_ROOT);

    char lock[256];
    snprintf(lock, sizeof(lock), "%s/.jre_download.lock", SHARED_ROOT);
    /* 先清理陈旧锁：上次进程被杀时锁没删，会让人白等 3 分钟 */
    if (lb_exists(lock)) {
        char pidf[320], buf[64];
        snprintf(pidf, sizeof(pidf), "%s/pid", lock);
        FILE *pf = fopen(pidf, "r");
        long pid = 0;
        if (pf) { if (fgets(buf, sizeof(buf), pf)) pid = (long)lb_parse_ll(buf); fclose(pf); }
        int alive = (pid > 0) && (kill((pid_t)pid, 0) == 0);
        if (!alive) {
            lb_log("stale download lock (pid=%ld), removing", pid);
            char rcmd[512];
            snprintf(rcmd, sizeof(rcmd), "rm -rf '%s'", lock);
            system(rcmd);
        }
    }
    if (mkdir(lock, 0777) != 0) {
        /* 另一个游戏正在下载：等它下完（界面停在“检查/解压”） */
        for (int i = 0; i < 180; ++i) {
            lb_report(2, 0, 0);
            sleep(1);
            if (lb_exists(SHARED_JVM_SO)) { lb_log("shared JVM ready (waited %ds)", i); lb_report(3, 0, 0); return 1; }
        }
        lb_log("JVM download timeout waiting for other app");
        lb_report(4, 0, 0);
        return 0;
    }
    /* 记录锁的持有者 pid，供后来者判断是否陈旧 */
    {
        char pidf[320];
        snprintf(pidf, sizeof(pidf), "%s/pid", lock);
        FILE *pf = fopen(pidf, "w");
        if (pf) { fprintf(pf, "%d\n", (int)getpid()); fclose(pf); }
    }

    char archive[256];
    snprintf(archive, sizeof(archive), "%s/jre-pen.tar.gz", SHARED_ROOT);

    long long total = lb_url_size(g_jvmUrl);
    char cmd[2600], hdr[320];
    snprintf(hdr, sizeof(hdr), "X-Launcher-Token: %s", g_token);
    snprintf(cmd, sizeof(cmd),
             "curl -fL --cacert " SHARED_ROOT "/server.crt --connect-timeout 10 --max-time 600 "
             "-H '%s' -o '%s' '%s'", hdr, archive, g_jvmUrl);
    int rc = lb_run_poll(cmd, archive, total, 1);
    if (rc != 0 || !lb_exists(archive)) {
        lb_log("JVM download FAILED curl rc=%d", rc);
        rmdir(lock); lb_report(4, 0, 0); return 0;
    }
    lb_log("JVM download OK (%lld bytes)", lb_file_size(archive));

    /* 笔上是 busybox tar：不支持 -z，必须先 gzip -d 再 tar -xf */
    snprintf(cmd, sizeof(cmd), "gzip -dc '%s' | tar -xf - -C '%s'", archive, SHARED_ROOT);
    rc = lb_run_poll(cmd, 0, 0, 2);
    unlink(archive);
    rmdir(lock);
    if (!lb_exists(SHARED_JVM_SO)) {
        lb_log("JVM extract FAILED tar rc=%d", rc);
        lb_report(4, 0, 0);
        return 0;
    }
    lb_report(5, 0, 0);
    if (lb_verify_jvm() == 0) {
        lb_log("JVM verify FAILED after extract");
        char rcmd[512];
        snprintf(rcmd, sizeof(rcmd), "rm -rf '%s'", SHARED_JRE);
        lb_run_poll(rcmd, 0, 0, 5);
        lb_report(4, 0, 0);
        return 0;
    }
    lb_log("shared JVM installed OK: %s", SHARED_JVM_SO);
    lb_report(3, 0, 0);
    return 1;
}

static void launcher_boot(const char *appid, const char *appname, const char *appdir) {
    snprintf(g_appId, sizeof(g_appId), "%s", appid ? appid : "unknown");
    snprintf(g_appName, sizeof(g_appName), "%s", appname ? appname : "game");

    /* 首次运行：共享配置不存在则从包内 launcher.conf.default 自动部署（用户零配置） */
    if (!lb_exists(SHARED_CONF) && appdir && appdir[0]) {
        char src[700];
        snprintf(src, sizeof(src), "%s/of_game/share/launcher.conf.default", appdir);
        if (lb_exists(src)) {
            lb_mkdir_p(SHARED_ROOT);
            char cmd[1536];
            snprintf(cmd, sizeof(cmd), "cp \"%s\" \"%s\" 2>/dev/null", src, SHARED_CONF);
            system(cmd);
        }
    }
    lb_read_conf();
    lb_device_model();
    lb_read_app_version(appdir);
    /* 优先包内 JRE：<appdir>/of_game/share/jre */
    if (appdir && appdir[0]) {
        char bj[700];
        snprintf(bj, sizeof(bj), "%s/of_game/share/jre/lib/server/libjvm.so", appdir);
        if (lb_exists(bj)) {
            snprintf(g_jvmHome, sizeof(g_jvmHome), "%s/of_game/share/jre", appdir);
            g_jvmBundled = 1;
        }
    }
    lb_log("=== launcher boot: device=%s app=%s(%s) feedback=%d jre=%s ===",
           g_deviceModel, g_appId, g_appName, g_feedback, g_jvmBundled ? g_jvmHome : "shared");
    lb_maybe_upload_log();
}

static const char *launcher_jvm_home(void) { return g_jvmHome; }
static const char *launcher_device_name(void) { return g_deviceModel; }

#endif /* LAUNCHER_BOOT_H */
