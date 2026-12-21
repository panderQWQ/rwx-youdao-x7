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

/* 下载并解压共享 JVM。返回 1=可用, 0=失败 */
static int lb_ensure_jvm(void) {
    if (lb_exists(SHARED_JVM_SO)) {
        lb_log("shared JVM ready: %s", SHARED_JVM_SO);
        return 1;
    }
    lb_log("shared JVM missing, downloading from configured URL");
    if (strstr(g_jvmUrl, "PLACEHOLDER") != NULL) {
        lb_log("JVM download FAILED: server URL not configured (see %s)", SHARED_CONF);
        return 0;
    }
    lb_mkdir_p(SHARED_ROOT);

    char lock[256];
    snprintf(lock, sizeof(lock), "%s/.jre_download.lock", SHARED_ROOT);
    if (mkdir(lock, 0777) != 0) {
        for (int i = 0; i < 180; ++i) {
            sleep(1);
            if (lb_exists(SHARED_JVM_SO)) { lb_log("shared JVM ready (waited %ds)", i); return 1; }
        }
        lb_log("JVM download timeout waiting for other app");
        return 0;
    }

    char archive[256];
    snprintf(archive, sizeof(archive), "%s/jre-pen.tar.gz", SHARED_ROOT);
    char cmd[2300];
    snprintf(cmd, sizeof(cmd),
             "curl -fL --cacert " SHARED_ROOT "/server.crt "
             "--connect-timeout 10 --max-time 600 "
             "-H \"X-Launcher-Token: %s\" -o %s \"%s\"",
             g_token, archive, g_jvmUrl);
    int rc = system(cmd);
    if (rc != 0 || !lb_exists(archive)) {
        lb_log("JVM download FAILED curl rc=%d", rc);
        rmdir(lock); return 0;
    }
    /* 笔上是 busybox tar：不支持 -z，必须先 gzip -d 再 tar -xf */
    snprintf(cmd, sizeof(cmd), "gzip -dc %s | tar -xf - -C %s", archive, SHARED_ROOT);
    rc = system(cmd);
    unlink(archive);
    rmdir(lock);
    if (!lb_exists(SHARED_JVM_SO)) {
        lb_log("JVM extract FAILED tar rc=%d", rc); return 0;
    }
    lb_log("shared JVM installed OK: %s", SHARED_JVM_SO);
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
    lb_log("=== launcher boot: device=%s app=%s(%s) feedback=%d ===",
           g_deviceModel, g_appId, g_appName, g_feedback);
    lb_maybe_upload_log();
}

static const char *launcher_jvm_home(void) { return SHARED_JRE; }

#endif /* LAUNCHER_BOOT_H */
