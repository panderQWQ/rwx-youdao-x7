/* launcher_supervise.h — 崩溃不退出：把 JVM 启动/游戏循环放进子进程。
 *
 * 父进程只负责画界面与看护：
 *   - 子进程正常退出（返回 0）→ 父进程也退出
 *   - 子进程崩溃（信号）或返回非 0 → 父进程显示失败页，等用户点按重试
 *   - 用户按返回键 → 退出
 *
 * 这样 JVM_CreateJavaVM 失败、JVM abort、游戏 init 异常都不会让整个应用直接消失。
 */
#ifndef LAUNCHER_SUPERVISE_H
#define LAUNCHER_SUPERVISE_H

#include <sys/wait.h>
#include <signal.h>
#include <unistd.h>
#include <errno.h>

/* 运行一次 job（在工作进程里）；成功返回真值表示正常结束。 */
static int lb_run_supervised(int (*job)(void), void (*on_retry)(void))
{
    /* 宿主的父进程可能把 SIGCHLD 设为 SIG_IGN（我们继承到 SigIgn=0x11005），
       那样 waitpid 会永远返回 ECHILD，子进程状态拿不到。先恢复默认。 */
    signal(SIGCHLD, SIG_DFL);

    int attempt = 1;
    for (;;) {
        pid_t pid = fork();
        if (pid < 0) {
            lb_log("supervise: fork failed");
            if (!lb_ui_wait_retry(6)) return 0;
            continue;
        }
        if (pid == 0) {
            /* 子进程：只跑 job，不要碰父进程的 UI 状态。job 返回 0 = 正常结束 */
            int rc = job();
            _exit(rc & 0xff);
        }

        /* 父进程：等子进程；期间保持界面（子进程在画），不主动 present */
        int status = 0;
        int reaped = 0;
        for (;;) {
            pid_t r = waitpid(pid, &status, WNOHANG);
            if (r == pid) { reaped = 1; break; }
            if (r < 0) {
                if (errno == EINTR) continue;   /* 被信号打断，继续等 */
                lb_log("supervise: waitpid error %d", errno);
                break;
            }
            usleep(30000);
        }

        /* 没拿到退出状态（waitpid 失败）不能当成正常退出，按失败处理 */
        int ok = reaped && WIFEXITED(status) && WEXITSTATUS(status) == 0;
        if (ok) {
            lb_log("supervise: job exited normally");
            return 1;
        }
        char reason[128];
        if (WIFSIGNALED(status)) {
            snprintf(reason, sizeof(reason), "signal_%d", WTERMSIG(status));
            lb_log("supervise: job crashed by signal %d (attempt %d)", WTERMSIG(status), attempt);
        } else {
            snprintf(reason, sizeof(reason), "exit_%d", WIFEXITED(status) ? WEXITSTATUS(status) : -1);
            lb_log("supervise: job failed rc=%d (attempt %d)",
                   WIFEXITED(status) ? WEXITSTATUS(status) : -1, attempt);
        }
        attempt++;

        /* 崩溃日志上传（用户要求）；失败不影响重试流程 */
        lb_upload_crash_log(reason);

        lb_log("supervise: showing retry page");
        if (!lb_ui_wait_retry(6)) {
            lb_log("supervise: user cancelled");
            return 0;
        }
        lb_log("supervise: retrying boot (attempt %d)", attempt);
        if (on_retry) on_retry();
    }
}

#endif /* LAUNCHER_SUPERVISE_H */
