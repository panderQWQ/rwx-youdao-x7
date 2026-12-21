#!/usr/bin/env python3
"""通过 GitHub API (Git Database) 逐文件上传，避免 git://443 连接问题。
分批处理，每批 <=180 个 blob，控制内存。"""
import os, sys, json, base64, urllib.request, urllib.error, time

TOKEN = sys.argv[1]
REPO = "panderQWQ/rwx-youdao-x7"
ROOT = os.path.dirname(os.path.abspath(__file__))
API = "https://api.github.com"

def api(path, method="GET", data=None, retries=4):
    url = API + path
    body = json.dumps(data).encode() if data is not None else None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, data=body, method=method, headers={
                "Authorization": "token " + TOKEN,
                "Accept": "application/vnd.github.v3+json",
                "Content-Type": "application/json",
                "User-Agent": "rwx-upload",
            })
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            err = e.read().decode()
            if e.code == 422 and "empty" in err.lower():
                return {"__empty__": True}
            print("HTTP %d %s: %s" % (e.code, method, path, err[:200]), file=sys.stderr)
            if e.code in (401, 403, 404): raise
            time.sleep(2 + i * 2)
        except Exception as e:
            print("ERR %s %s: %s" % (method, path, e), file=sys.stderr)
            time.sleep(2 + i * 2)
    raise RuntimeError("api failed: " + path)

# 收集文件（排除 .git 与本脚本）
files = []
for dp, dns, fns in os.walk(ROOT):
    dns[:] = [d for d in dns if d != ".git"]
    for fn in fns:
        fp = os.path.join(dp, fn)
        if fp == os.path.abspath(__file__): continue
        rel = os.path.relpath(fp, ROOT).replace(os.sep, "/")
        files.append((rel, fp))
print("files=%d" % len(files))

# 逐个创建 blob（分批控制内存）
tree = []
for idx, (rel, fp) in enumerate(files):
    if os.path.getsize(fp) == 0:
        content = ""
    else:
        with open(fp, "rb") as f:
            content = base64.b64encode(f.read()).decode()
    res = api("/repos/%s/git/blobs" % REPO, "POST", {"content": content, "encoding": "base64"})
    sha = res.get("sha")
    if not sha:
        print("NO SHA for %s: %s" % (rel, res), file=sys.stderr); sys.exit(1)
    tree.append({"path": rel, "mode": "100644", "type": "blob", "sha": sha})
    if (idx + 1) % 200 == 0:
        print("blobs %d/%d" % (idx + 1, len(files)))

# 创建 tree
tr = api("/repos/%s/git/trees" % REPO, "POST", {"tree": tree})
tree_sha = tr.get("sha")
if not tree_sha:
    print("tree failed: %s" % tr, file=sys.stderr); sys.exit(1)
print("tree=%s" % tree_sha)

# 找父 commit（空仓库则无 parent）
commits = api("/repos/%s/commits" % REPO)
parents = []
if isinstance(commits, list) and commits:
    parents = [{"sha": commits[0]["sha"]}]

commit = api("/repos/%s/git/commits" % REPO, "POST", {
    "message": "Initial import: RWX port to Youdao X7 with pure GLES backend",
    "tree": tree_sha,
    "parents": parents,
})
commit_sha = commit.get("sha")
if not commit_sha:
    print("commit failed: %s" % commit, file=sys.stderr); sys.exit(1)
print("commit=%s" % commit_sha)

# 更新 ref
ref = api("/repos/%s/git/refs/heads/main" % REPO, "PATCH", {"sha": commit_sha, "force": True})
if "sha" not in ref:
    # ref 不存在则创建
    ref = api("/repos/%s/git/refs" % REPO, "POST", {"ref": "refs/heads/main", "sha": commit_sha})
print("ref=%s" % ref.get("object", {}).get("sha", ref.get("sha", "?")))
print("DONE")
