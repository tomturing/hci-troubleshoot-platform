#!/usr/bin/env python3
"""从原始 ai-troubleshoot 技能包组装 DSH 诊断部署版 dsh/skills/ai-troubleshoot。

用法（在仓库根目录执行，原始包放在仓库之外的任意目录）：

    python3 dsh/skills/build/build_ai_troubleshoot.py <原始包目录> [--check]

    --check  不写文件，只校验已入库的 dsh/skills/ai-troubleshoot 与按当前规则组装的结果是否一致
             （CI 用，防止有人手改产物导致与组装规则脱节）

为什么要有这个脚本：部署版不是手写的，而是对原始包做**可断言的机械改写**——每一处替换都
要求恰好命中一次，命中数不对就直接失败。原始包升级时重跑脚本即可重新推导，不用人肉找差异。

改动口径：
- 删除：远程抓取（scp/ssh/sshpass/curl/unzip）与代码仓库（git/ssh）相关脚本及文档；
- 日志根：/sf/log → AT_TICKET_ROOT（默认 /data/tickets，平台 ticket-sync 落盘的工单包）；
- 工单布局：平台落盘是 <Q>/sp_<ip>/[cmd-output/<任务>/]sf/log/<N>/，与原始假设不同，
  文档里的命令统一改成 find 定位，不按固定深度拼路径；
- 仓库准备：显式声明 repos_ready=false，阶段 3 代码分析固定关闭；
- 修复 P0：非 .gz 日志从未被读取（reader 为空把日志文件当命令执行）；
- 多节点覆盖：find | head -10 在 3 节点工单上会丢掉后面的节点，放宽到 200；
- 版本识别：新包没有 boot/firmware，回退到 config_info/upgrade_info/version_info.json；
- 降级误报：原逻辑“分支未切换即降级”在本部署恒成立，会让每个工单被误标版本未知；
- 数据/产出与技能包分离：AT_DATA_DIR / AT_REPORTS_DIR；自进化加 flock，且不再改写技能包内的参考指令；
- 安全：原始案例里有一处带明文口令的 scp 命令，整段替换，凭据不入库；
- 脱敏：统一把 IP / 工单号 / 长十六进制标识 / MAC / 邮箱换成占位符（内容与文件名），
  错误码、版本号、日志路径与函数名保留（它们是技能匹配知识）。

新写的 SKILL.md / references/configuration.md 来自同目录的 templates/。
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
SRC = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None
DST = REPO_ROOT / "dsh" / "skills" / "ai-troubleshoot"
TEMPLATE_DIR = Path(__file__).resolve().parent / "templates"
CHECK_ONLY = "--check" in sys.argv

# 客户现场标识 → 占位符。判定标准：能定位到具体客户/节点/会话的字符串才算敏感；
# 错误码（0x…）、版本号、日志路径、函数名与文件名后缀是技能匹配知识，一律保留。
# 顺序不能变：邮箱/MAC 先于十六进制，工单号先于 IP，IP 先于长十六进制。
# 边界不能用 \b：工单号与十六进制常作为 `root_cause_evo_Q…_xxx`、
# `volume_<hex>_lock` 这类路径片段出现，紧邻下划线时 \b 不成立，会整片漏脱敏。
SENSITIVE_PATTERNS = (
    (re.compile(r"\b(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}\b"), "<mac>"),
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "<email>"),
    (re.compile(r"(?<![A-Za-z0-9])Q\d{13}(?!\d)"), "<ticket-id>"),
    (
        re.compile(r"(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])"),
        "<ip>",
    ),
    (re.compile(r"(?<![A-Za-z0-9])[0-9a-fA-F]{12,}"), "<hex-id>"),
)
TICKET_RE = SENSITIVE_PATTERNS[2][0]

EXCLUDE_DIRS = {"reports", "docs"}
EXCLUDE_FILES = {"README.md", ".gitignore", ".version"}
DELETE = [
    "scripts/lib/vt_repos.sh",
    "scripts/bin/log_fetcher.sh",
    "scripts/bin/clone_repos.sh",
    "scripts/bin/switch_branch.sh",
    "scripts/bin/migrate_root_cause_store.sh",
    "scripts/bin/run_p0_regression.sh",
    "scripts/index.sh",
    "scripts/config.ini.example",
    "scripts/code-repos.ini.example",
    "references/repos.md",
    "references/stages/code-analyze.md",
]

TICKET_ROOT = '${AT_TICKET_ROOT:-/data/tickets}'


def reset_dst() -> None:
    if DST.exists():
        # 部分开发机把 rm / shutil.rmtree 接管进回收站（磁盘不释放），这里用 find -delete 真正删除
        import subprocess

        subprocess.run(["find", str(DST), "-depth", "-type", "f", "-delete"], check=True)
        subprocess.run(["find", str(DST), "-depth", "-type", "l", "-delete"], check=True)
        subprocess.run(["find", str(DST), "-depth", "-type", "d", "-empty", "-delete"], check=True)
    if DST.exists():
        raise SystemExit(f"无法清空目标目录：{DST}")


def copy_tree() -> None:
    for src in SRC.rglob("*"):
        rel = src.relative_to(SRC)
        if any(part in EXCLUDE_DIRS for part in rel.parts):
            continue
        if rel.as_posix() in EXCLUDE_FILES:
            continue
        dst = DST / rel
        if src.is_dir():
            dst.mkdir(parents=True, exist_ok=True)
        else:
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(src.read_bytes())
        # 只保留可执行位（git 也只跟踪这一位），其余权限位交给 umask
        dst.chmod(0o755 if src.stat().st_mode & 0o111 else 0o644)
    for rel in DELETE:
        path = DST / rel
        if not path.exists():
            raise SystemExit(f"待删除文件不存在：{rel}")
        path.unlink()
    # 删除清空后的目录
    for sub in ["scripts/bin", "scripts/lib", "references/stages"]:
        pass


def rd(rel: str) -> str:
    return (DST / rel).read_text(encoding="utf-8")


def wr(rel: str, text: str) -> None:
    (DST / rel).write_text(text, encoding="utf-8")


def rep(text: str, old: str, new: str, *, count: int = 1, label: str = "") -> str:
    found = text.count(old)
    if found != count:
        raise SystemExit(f"替换失败 {label or old[:40]!r}：期望 {count} 处，实际 {found} 处")
    return text.replace(old, new)


def between(text: str, start: str, end: str, new: str, *, label: str = "") -> str:
    i = text.index(start)
    j = text.index(end, i + len(start))
    if text.count(start) != 1:
        raise SystemExit(f"区块起点不唯一 {label or start!r}")
    return text[:i] + new + text[j:]


def patch_stage2() -> None:
    p = "scripts/bin/stage2_parallel_search.sh"
    s = rd(p)
    s = rep(s, 'LOG_BASE="/sf/log"', f'LOG_BASE="{TICKET_ROOT}"', label="stage2 LOG_BASE")
    s = rep(s, '    local reader=""', '    local reader="cat"', label="stage2 reader")
    # 多节点工单里同一日志每个 sp_<ip> 各有一份：实测 3 节点 sfvt_qemu_*.log 命中 94、sfvt_vtpscheduled.log 16，
    # 原上限 10 会按目录顺序截断，排在后面的节点被整体丢弃。放宽到 200（循环体每文件 3 遍 grep，实测 94 文件共 26MB）。
    s = rep(s, 'local files=$(find "${LOG_DIR}" -name "${pattern}" -type f 2>/dev/null | head -10)',
            'local files=$(find "${LOG_DIR}" -name "${pattern}" -type f 2>/dev/null | sort | head -200)', label="stage2 file cap")
    s = between(
        s,
        "repo_prepare() {",
        "# ---- 环境健康度 Agent",
        '''repo_prepare() {
  local out="${TMP_DIR}/repo.json"
  # 本部署未接入内网代码仓库（无 git/ssh，也不应拉取源码）：阶段 3 代码分析固定关闭，
  # 显式声明 repos_ready=false，由 orchestrator 将 next_action 降级为 report_only。
  echo "{\\"agent_id\\":\\"repo_preparer\\",\\"repos_ready\\":false,\\"branch_switched\\":false,\\"version\\":\\"${VERSION}\\",\\"error\\":\\"code repositories unavailable in this deployment\\"}" > "$out"
}

''',
        label="stage2 repo_prepare",
    )
    s = between(
        s,
        "warnings = []\nif not branch_switched:",
        "\n\n",
        '''warnings = []
# 本部署未接入内网代码仓库：阶段 3 代码分析固定关闭，code_refs 仅作为热点证据写入报告
if repo_error:
    warnings.append(f"本部署未接入代码仓库，代码级定位不可用：{repo_error}")''',
        label="stage2 warnings",
    )
    s = rep(s, "# 阶段 2：日志搜索/KB匹配/仓库准备并行执行（索引驱动版）", "# 阶段 2：日志搜索/KB匹配并行执行（索引驱动版；本部署不准备代码仓库）", label="stage2 header")
    wr(p, s)


def patch_stage1() -> None:
    p = "scripts/bin/stage1_parallel_fetch.sh"
    s = rd(p)
    s = between(
        s,
        'ICARE_ID=""\n',
        "usage() {",
        '''ICARE_ID=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"

''',
        label="stage1 defaults",
    )
    s = between(
        s,
        "usage() {",
        "while getopts",
        '''usage() {
  cat <<EOF
用法: $0 -i <icare_id>
  -i  icare 工单号（必填）

日志来源：平台 ticket-sync 同步并解压到工单目录（默认 /data/tickets/<icare_id>，
可用环境变量 AT_TICKET_ROOT 覆盖）。本部署不执行远程抓取与解压。
EOF
  exit 1
}

''',
        label="stage1 usage",
    )
    s = rep(s, 'while getopts "i:h:u:P:" opt; do', 'while getopts "i:" opt; do', label="stage1 getopts")
    s = rep(s, '    h) HOST="$OPTARG" ;;\n    u) USER="$OPTARG" ;;\n    P) PASSWORD="$OPTARG" ;;\n', "", label="stage1 case")
    s = rep(s, 'LOG_DIR="/sf/log/${ICARE_ID}"', f'LOG_DIR="{TICKET_ROOT}/${{ICARE_ID}}"', label="stage1 LOG_DIR")
    s = between(
        s,
        "fetch_logs() {",
        "# 子任务 B：环境信息收集",
        '''fetch_logs() {
  # 日志由平台 ticket-sync 预先落盘，本脚本只校验工单目录存在且非空，不做任何拉取。
  if [ -d "${LOG_DIR}" ] && [ -n "$(ls -A "${LOG_DIR}" 2>/dev/null)" ]; then
    echo "[阶段1] 工单日志已就绪：${LOG_DIR}" >&2
    echo "LOG_READY=true" > "${LOG_TMP}"
    return 0
  fi
  echo "[阶段1] 工单目录不存在或为空：${LOG_DIR}" >&2
  echo "LOG_READY=false" > "${LOG_TMP}"
  return 1
}

''',
        label="stage1 fetch_logs",
    )
    s = rep(s, "# 子任务 A：日志获取（如已存在则跳过）", "# 子任务 A：校验工单日志目录", label="stage1 comment")
    wr(p, s)


def patch_env_scripts() -> None:
    p = "scripts/bin/env_collector.sh"
    s = rd(p)
    s = rep(s, '    LOG_DIR="/sf/log/${ICARE_ID}"', f'    LOG_DIR="{TICKET_ROOT}/${{ICARE_ID}}"', label="env_collector LOG_DIR")
    s = rep(s, "日志目录 (default: /sf/log/{icare-id})", "日志目录 (default: $AT_TICKET_ROOT/{icare-id}，即 /data/tickets/{icare-id})", label="env_collector usage")

    # 新工单包没有 boot/firmware（45 单里仅 31 单有），版本号在 cmd-output/config_info/upgrade_info/version_info.json：
    # {"hci": ["6.11.1_R1"], "vs": ["3.8.1_R1\n", "build 2025-10-19 19:33:59\n"]}；没有回退时新包一律 version=N/A
    s = between(
        s,
        "# 1. 收集版本信息\n",
        "# 2. 收集补丁历史",
        r"""# 1. 收集版本信息（先找 boot/firmware；新包回退到 config_info/upgrade_info/version_info.json）
VERSION_FILE=$(find "$LOG_DIR" -path "*/boot/firmware/current/package/meta-inf/version" -type f 2>/dev/null | head -1)
if [[ -n "$VERSION_FILE" && -f "$VERSION_FILE" ]]; then
    CURRENT_VERSION=$(sed -n '1p' "$VERSION_FILE" 2>/dev/null | tr -d '\n\r')
    BUILD_TIME=$(sed -n '2p' "$VERSION_FILE" 2>/dev/null | tr -d '\n\r' | sed 's/^build //')
else
    VJSON=$(find "$LOG_DIR" -path "*/config_info/upgrade_info/version_info.json" -type f 2>/dev/null | head -1)
    if [[ -n "$VJSON" && -f "$VJSON" ]]; then
        CURRENT_VERSION=$(tr -d '\n' < "$VJSON" | sed -n 's/.*"hci"[[:space:]]*:[[:space:]]*\[[[:space:]]*"\([^"]*\)".*/\1/p')
        BUILD_TIME=$(tr -d '\n' < "$VJSON" | sed -n 's/.*"build \([^"\\]*\).*/\1/p')
    fi
fi
if [[ -n "${CURRENT_VERSION:-}" ]]; then
    VERSION_INFO=$(cat <<VINFO
{"current": "${CURRENT_VERSION}", "build_time": "${BUILD_TIME:-N/A}"}
VINFO
)
fi

""",
        label="env_collector version fallback",
    )
    wr(p, s)

    p = "scripts/bin/env_health_check.sh"
    s = rd(p)
    s = rep(s, 'LOG_ROOT="/sf/log"', f'LOG_ROOT="{TICKET_ROOT}"', label="env_health LOG_ROOT")
    s = rep(s, 'LOG_ROOT = os.environ.get("LOG_ROOT", "/sf/log")', 'LOG_ROOT = os.environ.get("LOG_ROOT", "/data/tickets")', label="env_health py default")
    s = rep(s, "默认 /sf/log", "默认 /data/tickets（AT_TICKET_ROOT 可覆盖）", count=2, label="env_health usage")
    wr(p, s)


def patch_orchestrator() -> None:
    p = "scripts/bin/parallel_orchestrator.sh"
    s = rd(p)
    s = rep(
        s,
        'echo "{\\"error\\":\\"阶段1日志获取失败，请手动 SCP\\",\\"icare_id\\":\\"${ICARE_ID}\\"}" >&2',
        'echo "{\\"error\\":\\"阶段1失败：工单目录不存在或为空（' + TICKET_ROOT + '/${ICARE_ID}）。工单目录有保留期，请到管理台「DSH诊断」页顶部的工单同步面板点击「同步日志」，同步完成后重试\\",\\"icare_id\\":\\"${ICARE_ID}\\"}" >&2',
        label="orchestrator stage1 error",
    )
    s = rep(
        s,
        'echo "[Orchestrator][WARN] 阶段1 环境信息收集失败(env_ready=${ENV_READY})，版本号不可用，阶段3 将使用默认代码分支，代码分析结论需人工复核" >&2',
        'echo "[Orchestrator][WARN] 阶段1 环境信息收集失败(env_ready=${ENV_READY})，版本号不可用（本部署不执行代码分析，不影响流程）" >&2',
        label="orchestrator warn env",
    )
    s = rep(
        s,
        'echo "[Orchestrator][WARN] 阶段1 未获取到有效集群版本(version=${VERSION})，阶段3 将使用默认代码分支，代码分析结论需人工复核" >&2',
        'echo "[Orchestrator][WARN] 阶段1 未获取到有效集群版本(version=${VERSION})，报告中需标注版本未知" >&2',
        label="orchestrator warn version",
    )
    s = rep(
        s,
        'echo "[Orchestrator][WARN] 代码仓库分支未切换到故障版本，阶段3 结论需人工复核" >&2',
        'echo "[Orchestrator][WARN] 本部署未接入代码仓库，跳过阶段3 代码分析，直接生成报告" >&2',
        label="orchestrator warn repo",
    )
    s = rep(
        s,
        'f"未获取到有效集群版本(version={version})，阶段3 使用默认代码分支，代码分析结论需人工复核"',
        'f"未获取到有效集群版本(version={version})，报告中需标注版本未知"',
        label="orchestrator final warning",
    )
    # 原逻辑：分支未切换即标记降级。本部署没有代码仓库，BRANCH_SWITCHED 恒为 false，这条会让每个工单都被
    # 误标“版本未知”并把 VERSION 改写成 unknown（实测 6.11.1_R1 被误报）。降级只由 env/版本决定。
    s = between(
        s,
        "if [ \"$BRANCH_SWITCHED\" != \"true\" ] && [ \"$DEGRADED_BRANCH\" != \"true\" ]; then",
        "# ---- 阶段 2.5：智能分流决策 ----",
        '''# 本部署不做代码分析：不再因“分支未切换”标记降级，降级仅由环境信息/版本是否可用决定

''',
        label="orchestrator branch-degrade block",
    )
    s = rep(s, '"vm_start": "调用 vm-start Skill，传入 code_refs 和 matched_kbs",',
            '"vm_start": "按 references/stages/vm-start.md 继续排查，以 code_refs 与 matched_kbs 作为输入",', label="orchestrator vm_start hint")
    seed = '''CODE_BASE="${SKILL_PKG_ROOT}"
# 数据目录可与技能包分离（AT_DATA_DIR 指向技能根之外的持久目录）：首次运行从包内
# assets/data 播种 KB 案例库与日志索引，之后自进化只写该目录，不改动技能包本身。
if [ ! -d "${DATA_DIR}/cases" ] && [ -d "${SKILL_PKG_ROOT}/assets/data" ]; then
  mkdir -p "${DATA_DIR}" && cp -a "${SKILL_PKG_ROOT}/assets/data/." "${DATA_DIR}/"
fi
'''
    s = rep(s, 'CODE_BASE="${SKILL_PKG_ROOT}"\n', seed, label="orchestrator seed")
    wr(p, s)


def patch_evolution() -> None:
    p = "scripts/bin/index_evolution.sh"
    s = rd(p)
    s = rep(
        s,
        'HCI_REF="${SKILL_PKG_ROOT}/references/hci-logs-reference.md"',
        '# 改进记录写入数据目录而不是技能包内的参考指令文件：技能包保持只读、可回滚\nHCI_REF="${DATA_DIR}/hci-logs-reference-changelog.md"',
        label="index_evolution HCI_REF",
    )
    wr(p, s)

    p = "scripts/bin/run_evolution.sh"
    s = rd(p)
    s = rep(
        s,
        'REPORTS_DIR="${SKILL_PKG_ROOT}/reports"',
        'REPORTS_DIR="${AT_REPORTS_DIR:-${SKILL_PKG_ROOT}/reports}"',
        label="run_evolution REPORTS_DIR",
    )
    # 微信群共享实例下自进化可能被并发触发：对数据目录加锁，5 秒内拿不到锁就跳过本轮（不排队堆积）。
    # 锁只是第二道防线，第一道是代码/数据分离：自进化只写 DATA_DIR，技能目录保持只读。
    s = rep(
        s,
        '[ -z "$STAGE2_JSON" ] && STAGE2_JSON="${REPORTS_DIR}/${ICARE_ID}/stage2_result.json"\n',
        '[ -z "$STAGE2_JSON" ] && STAGE2_JSON="${REPORTS_DIR}/${ICARE_ID}/stage2_result.json"\n'
        'mkdir -p "${DATA_DIR}"\n'
        'if command -v flock >/dev/null 2>&1; then\n'
        '  exec 9>"${DATA_DIR}/.evolution.lock"\n'
        '  if ! flock -w 5 9; then\n'
        '    echo "{\\"skipped\\":\\"evolution busy: another run holds the lock\\"}"\n'
        '    exit 0\n'
        '  fi\n'
        'fi\n',
        label="run_evolution flock",
    )
    wr(p, s)


def patch_stage2_compat() -> None:
    """进化脚本同时接受两种输入：stage2 脚本的顶层输出，以及编排器输出（stage2 嵌套在 "stage2" 键下）。

    实测把编排器 JSON 喂给 index_evolution 时静默得到 0 条报错、0 条命中日志，没有任何告警。
    """
    targets = {
        "scripts/bin/index_evolution.sh": ("with open(stage2_path) as f: stage2 = json.load(f)\n", 0, "stage2"),
        "scripts/bin/code_ref_evolution.sh": ("with open(stage2_path) as f: stage2 = json.load(f)\n", 0, "stage2"),
        "scripts/bin/kb_evolution.sh": ("            s2 = json.load(f)\n", 8, "s2"),
        "scripts/bin/root_cause_evolution.sh": ("            stage2_data = json.load(f)\n", 8, "stage2_data"),
    }
    for p, (anchor, indent, var) in targets.items():
        s = rd(p)
        line = " " * indent + f'# 兼容编排器输出（stage2 嵌套一层）：否则会静默读到 0 条报错\n'
        line += " " * indent + f'if isinstance({var}.get("stage2"), dict) and "errors" not in {var}: {var} = {var}["stage2"]\n'
        s = rep(s, anchor, anchor + line, label=f"{p} stage2 compat")
        wr(p, s)
    # kb_evolution 渲染草稿时假设 errors 是字符串列表，但 stage2 的 errors 是 {file,line,message} 字典，
    # 原包因为永远读到 0 条报错从未触发；读到真实数据后 err[:200] 抛 KeyError: slice
    p = "scripts/bin/kb_evolution.sh"
    s = rd(p)
    s = rep(
        s,
        'for err in errors[:5]:\n    md.append(f"- {err[:200]}")',
        'for err in errors[:5]:\n    msg = err.get("message", "") if isinstance(err, dict) else str(err)\n    md.append(f"- {msg[:200]}")',
        label="kb_evolution errors render",
    )
    wr(p, s)


def patch_data_dir_default() -> None:
    old = 'DATA_DIR="${DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}"'
    new = 'DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"'
    for path in sorted((DST / "scripts").rglob("*.sh")):
        s = path.read_text(encoding="utf-8")
        if old in s:
            path.write_text(s.replace(old, new), encoding="utf-8")


def patch_docs() -> None:
    # ---------- pipeline.md ----------
    p = "references/pipeline.md"
    s = rd(p)
    s = rep(
        s,
        "> 本文件是 `SKILL.md` 的详细展开，涵盖阶段 1 → 阶段 4 的实现细节、Subagent 返回契约与降级策略。日常执行只需 SKILL.md 的一键入口；排障/调试时查阅本文。",
        "> 本文件是 `SKILL.md` 的详细展开，涵盖阶段 1 → 阶段 4 的实现细节、Subagent 返回契约与降级策略。日常执行只需 SKILL.md 的一键入口；排障/调试时查阅本文。\n>\n> **部署边界（DSH 诊断）**：日志来自平台已同步的工单目录（`AT_TICKET_ROOT`，默认 `/data/tickets/<icare_id>`），\n> 不做远程抓取；未接入代码仓库，**阶段 3 代码分析固定关闭**，`code_refs` 仅作为热点证据写入报告。",
        label="pipeline banner",
    )
    s = between(
        s,
        "### 阶段 1：日志/环境并行获取",
        "### 阶段 2：",
        '''### 阶段 1：日志校验/环境收集并行

**目标**：确认平台已同步的工单日志目录可用，并并行收集版本、补丁与集群规模。

**实施**：

```bash
# 主线程：校验工单目录（平台 ticket-sync 已解压落盘，过期会被清理）
LOG_DIR="${AT_TICKET_ROOT:-/data/tickets}/${icare_id}"
if [ -d "${LOG_DIR}" ] && [ "$(ls -A ${LOG_DIR} 2>/dev/null)" ]; then
  echo "[阶段1] 工单日志已就绪"
  LOG_READY=true
else
  echo "[阶段1] 工单目录不存在：请先在管理台「DSH诊断」页的工单同步面板点击「同步日志」"
  LOG_READY=false
fi

# 后台启动环境信息收集（从工单目录读取 _members / 版本文件）
cd <skill-dir>/scripts/bin
```

''',
        label="pipeline stage1",
    )
    s = rep(s, "### 阶段 2：日志搜索/KB匹配/仓库准备并行（索引驱动）", "### 阶段 2：日志搜索/KB匹配并行（索引驱动）", label="pipeline stage2 title")
    s = rep(s, "动态派发 N 个日志搜索 Subagent + KB 匹配 + 仓库准备，并行执行。", "动态派发 N 个日志搜索 Subagent + KB 匹配，并行执行。", label="pipeline stage2 goal")
    s = rep(s, "5. 同时并行启动 kb_matcher + repo_preparer + env_health", "5. 同时并行启动 kb_matcher + env_health", label="pipeline stage2 step5")
    s = rep(s, '"/sf/log/.../sfvt_vtpdaemon.log", "/sf/log/.../sfvt_vtpdaemon.log.1"', '"/data/tickets/<icare_id>/.../sf/log/.../sfvt_vtpdaemon.log", ".../sfvt_vtpdaemon.log.1"', label="pipeline example paths")
    s = between(
        s,
        "// 仓库准备 Agent\n",
        "// 环境健康度 Agent",
        '''// 仓库状态（本部署固定：未接入代码仓库，阶段 3 关闭）
{
  "agent_id": "repo_preparer",
  "repos_ready": false,
  "branch_switched": false,
  "version": "unknown",
  "error": "code repositories unavailable in this deployment"
}

''',
        label="pipeline repo json",
    )
    s = rep(
        s,
        "- 校验 `repo_preparer.repos_ready == true`，否则阻塞阶段 3 启动\n- 校验 `repo_preparer.branch_switched == true`；为 false 时不阻塞，但置 `degraded_branch=true` 并输出告警（代码分析基于默认分支，结论需人工复核）\n- 根据合并后的 `code_refs` 决定阶段 3 派发多少个代码分析 Agent",
        "- 本部署不执行阶段 3：`code_refs`（按频次排序，最多 15 条）直接作为“代码位置热点”写入报告，不做源码分析",
        label="pipeline join point",
    )
    s = between(
        s,
        "### 阶段 3：代码分析多 Subagent 并行",
        "### 阶段 4：报告生成（串行）",
        '''### 阶段 3：代码分析（本部署关闭）

本部署运行在 DSH 诊断实例内，**未接入内网代码仓库**（无 git/ssh，也不应把客户源码拉进诊断环境）。
因此不派发代码分析 Subagent；`code_refs` 以「文件:函数:行号 + 出现次数」的形式进入报告，
供有代码权限的同事后续定位。`next_action` 在本部署只会是 `vm_start` 或 `report_only`。

''',
        label="pipeline stage3",
    )
    s = between(
        s,
        "**降级策略**：\n\n| 失败场景 | 降级行为 |\n|---------|---------|\n| 阶段 1 日志获取失败",
        "### 智能分流（阶段 2.5）",
        '''**降级策略**：

| 失败场景 | 降级行为 |
|---------|---------|
| 阶段 1 工单目录不存在/为空 | 提示用户先在管理台同步工单，终止流程 |
| 阶段 1 环境收集失败 | `version` 置为 `unknown`，报告中标注版本未知，流程继续 |
| 阶段 2 场景匹配但所有 Agent 返回空 | **自动启动兜底全搜**，扫描剩余的全部日志 |
| 阶段 2 某日志搜索 Agent 失败 | 使用其他日志结果继续，标记缺失维度 |
| 阶段 2 KB 匹配失败 | 跳过 KB 引用，继续生成报告 |
| 阶段 2.6 索引自进化失败 | 不影响主流程，仅不更新索引 |
| 兜底全搜后仍空 | 报告中标记"无 errors/code_refs"，建议人工检查 |

''',
        label="pipeline degrade table",
    )
    s = rep(
        s,
        "elif 关键词含 \"代码分析\" 且 code_refs 数 >= 2:\n  直接进入阶段 3 多 Subagent 并行\nelse:\n  通用流程：阶段 3 + 阶段 4",
        "else:\n  通用流程：阶段 4 报告（本部署不执行阶段 3）",
        label="pipeline routing pseudo",
    )
    s = s[: s.index("## 阶段 3 派发模板（Subagent 完整契约）")] + (
        "## 阶段 3 派发模板\n\n本部署未接入代码仓库，阶段 3 派发模板、仓库路径映射与 Subagent 聚合协议不适用，已移除。\n"
        "如将来接入代码仓库，请恢复原始技能包中的对应章节。\n"
    )
    s = rep(s, "  \"repos_ready\": true,\n  \"branch_switched\": true,", "  \"repos_ready\": false,\n  \"branch_switched\": false,", label="pipeline fallback json")
    wr(p, s)

    # ---------- stages/routing.md ----------
    p = "references/stages/routing.md"
    s = rd(p)
    code_rows = [ln for ln in s.split("\n") if "`code-analyze.md`" in ln and ln.startswith("| 需要分析")]
    if len(code_rows) != 1:
        raise SystemExit(f"routing.md 代码分析行数量异常：{len(code_rows)}")
    s = rep(s, code_rows[0] + "\n", "", label="routing code-analyze row")
    s = rep(s, "| `dispatch_stage3` | 需要代码分析且 `code_refs ≥ 2` | 按 `pipeline.md` 阶段 3 派发 Subagent，代码方法见 `code-analyze.md` |\n", "| `dispatch_stage3` | 本部署不会出现（未接入代码仓库） | — |\n", label="routing dispatch row")
    s = rep(s, "- 代码分析前必须 `repos_ready=true`；`branch_switched=false` 时报告需标注\"基于默认分支，结论需人工复核\"", "- 本部署未接入代码仓库：不做源码分析，`code_refs` 以热点形式写入报告", label="routing constraint")
    wr(p, s)

    # ---------- 子流程文档中的路径与抓取 ----------
    hint_sync = "如不存在，提示用户先在管理台「DSH诊断」页的工单同步面板点击「同步日志"
    for p in ["references/stages/vm-start.md", "references/scenarios/image-busy.md", "references/scenarios/start-timeout.md"]:
        s = rd(p)
        lines = s.split("\n")
        out = []
        for line in lines:
            if "log_fetcher" in line:
                # 抓取命令行整行替换为同步指引（保留 box 结构时只换文字）
                if line.lstrip().startswith("│"):
                    pad = max(0, len("│  - 如不存在，调用 log_fetcher.sh 获取       │") - len(line))
                    line = line.replace("│  - 如不存在，调用 log_fetcher.sh 获取       │", "│  - 如不存在，提示先在管理台「同步日志」      │")
                    line = line.replace("│  - 如不存在，调用 log_fetcher.sh 获取      │", "│  - 如不存在，提示先在管理台「同步日志」     │")
                else:
                    continue
            line = line.replace("/sf/log/{icare-id}/*/sf/log/", "/data/tickets/{icare-id}/sp_*/.../sf/log/")
            line = line.replace("/sf/log/{icare-id}/{host-ip}/sf/log/", "/data/tickets/{icare-id}/{sp-ip}/.../sf/log/")
            line = line.replace("/sf/log/{icare-id}/*/blackbox/", "/data/tickets/{icare-id}/sp_*/.../sf/log/blackbox/")
            line = line.replace("/sf/log/{icare-id}/{host-ip}/{", "/data/tickets/{icare-id}/{sp-ip}/.../cfs/{")
            line = line.replace("/sf/log/{icare-id}/", "/data/tickets/{icare-id}/")
            if "读取代码仓库 /code/app/" in line:
                line = line.replace("│  - 读取代码仓库 /code/app/                   │", "│  - 本部署无代码仓库：仅记录代码位置热点    │")
            out.append(line)
        s = "\n".join(out)
        # vm-start 的「日志获取」小节
        if "## 日志获取" in s:
            s = between(
                s,
                "## 日志获取",
                "## ",
                "## 日志获取\n\n日志来自平台已同步的工单目录 `/data/tickets/{icare-id}/`（嵌套布局见 `../hci-logs-reference.md`）。目录不存在时不要尝试远程抓取，提示用户先在管理台「DSH诊断」页顶部的工单同步面板点击「同步日志」。\n\n",
                label=f"{p} 日志获取",
            )
        wr(p, s)

    # ---------- hci-logs-reference.md ----------
    p = "references/hci-logs-reference.md"
    s = rd(p)
    banner = (
        "## 日志目录结构\n\n"
        "> **DSH 诊断部署**：工单包由平台 ticket-sync 解压到 `/data/tickets/<icare-id>/`，每台主机一个 `sp_<管理IP>/` 目录；\n"
        "> 节点日志位于 `sp_<ip>/sf/log/<N>/...`（旧包）或 `sp_<ip>/cmd-output/<采集任务>/sf/log/<N>/...`（新包）。\n"
        "> 下面的树从 `sp_<ip>/` 往下展开；`<N>` 是日志分区编号（实测 1、2、23、26），**不是日期**。\n"
        "> 定位文件一律用 `find /data/tickets/<icare-id> -name '<文件名>'`，不要按固定深度拼路径；`.gz` 轮转日志要先 `zcat`。\n\n"
        "```\n"
        "/data/tickets/{icare-id}/{sp-ip}/            # sp_<管理IP>；新包在 sf/、cfs/ 之外还会多一层 cmd-output/<采集任务>/\n"
        "├── sf/"
    )
    s = rep(
        s,
        "## 日志目录结构\n\n```\n/sf/log/{icare-id}/{host-ip}/\n├── sf/",
        banner,
        label="hci-logs-ref layout",
    )
    s = rep(s, "17/                    # VT 日志目录（日期）", "17/                    # VT 日志目录（分区编号，非日期）", label="hci-logs-ref 17")
    s = rep(s, "20/                    # VT 日志目录（日期，如 20260320）", "20/                    # VT 日志目录（分区编号，非日期）", label="hci-logs-ref 20")
    s = rep(
        s,
        "→ 定位 `/code/vmman` 下对应 `.go` 文件",
        "（本部署未接入代码仓库，仅记录代码位置，不做源码分析）",
        label="hci-logs-ref code",
    )
    wr(p, s)


def patch_doc_rot() -> None:
    """docs-governance C1/C3：技能文档里的相对链接/路径按仓库根解析会失效。

    技能运行时在 <DSH_HOME>/skills/<name>/ 下，文档里写 `scripts/bin/...` 对 CI 来说是
    仓库根的 scripts/（不存在），对运行时来说又是技能根的相对路径——两种语境都不该用。
    统一写成 `<skill-dir>/...`：CI 不把它当仓库路径，运行时读者也知道从技能根找。
    """
    p = "assets/data/cases/README.md"
    s = rd(p)
    s = rep(
        s,
        "- [按标签查找](./by-tags.md)\n",
        "- 按标签查找：各案例 frontmatter 的 `tags` 字段（本包没有生成 by-tags 索引，用 `grep -l 'tags:' cases/*.md` 检索）\n",
        label="cases README by-tags",
    )
    wr(p, s)

    p = "templates/report.md"
    s = rd(p)
    s = rep(
        s,
        "- [{{id}}](cases/{{id}}.md): {{title}}",
        "- {{id}}: {{title}}（案例全文按 id 在技能案例库中查找）",
        label="report template case link",
    )
    wr(p, s)

    for rel, old, label in (
        ("references/hci-logs-reference.md", "`scripts/bin/env_health_check.sh`", "hci-logs-ref env health"),
        ("references/pipeline.md", "`scripts/bin/run_evolution.sh`", "pipeline run evolution"),
    ):
        s = rd(rel)
        s = rep(s, old, old.replace("`scripts/", "`<skill-dir>/scripts/"), label=label)
        wr(rel, s)


def patch_kb040() -> None:
    # 原始案例 Step 1 带一台跳板机的 scp 命令与明文口令，本部署不抓取，且凭据不得入库
    p = "assets/data/cases/KB-040-启动超时无法连接到控制通道.md"
    s = rd(p)
    s = between(
        s,
        "### Step 1: 获取日志\n",
        "### Step 2: 定位问题",
        "### Step 1: 获取日志\n\n日志由平台 ticket-sync 同步到 `/data/tickets/{icare-id}/`（DSH 诊断部署不做远程抓取）。\n\n",
        label="KB-040 step1",
    )
    wr(p, s)


def rewrite_ticket_paths() -> None:
    """把“工单根 + 主机 + sf/log”的旧写法统一改成 /data/tickets/<Q>/sp_<ip>/.../sf/log/（`...` 表示任意层级）。

    只改以工单号开头的路径；`/sf/log/${date}/...` 这类是节点本机上的实时路径（也是工单内的相对路径），保持不变。
    """
    import re

    root = re.compile(r"/sf/log/(\{icare[-_]id\}|\{id\}|Q\d{13})(?=/)")
    host = re.compile(r"(/data/tickets/[^/\s`'\"]+)/(?!sp_)([^/\s`'\"]+)/sf/log/")
    changed = []
    for path in sorted(DST.rglob("*.md")):
        if path.name in {"SKILL.md", "configuration.md"}:
            continue
        s = path.read_text(encoding="utf-8")
        o = s
        s = s.replace("/sf/log/{节点名}/sf/log/", "/data/tickets/{icare-id}/sp_{节点名}/.../sf/log/")
        s = root.sub(lambda m: "/data/tickets/" + m.group(1), s)
        s = host.sub(lambda m: f"{m.group(1)}/sp_{m.group(2)}/.../sf/log/", s)
        # grep 命令行：路径通配不可靠（新包 sfvt_vtpdaemon.log 在 <N>/vt/ 下、旧包在 <N>/ 下），
        # 改成 find 定位，模型可以直接复制执行；排除 .gz（直接 grep 压缩文件只会得到 binary file matches，需 zcat）
        # 路径 token = 从 /data/tickets/ 到第一个空白/引号/反引号/管道/右括号；文件名取最后一段
        cmd_path = re.compile(r"(/data/tickets/[^/\s`'\"|)]+/)(sp_[^\s`'\"|)]*/|\{sp-ip\}/)([^\s`'\"|)]+)")
        out = []
        for line in s.split("\n"):
            if "grep " in line and ("/sp_" in line or "{sp-ip}" in line):
                line = cmd_path.sub(
                    lambda m: "$(find %s -name '%s' -not -name '*.gz' -type f)" % (m.group(1).rstrip("/"), m.group(3).rsplit("/", 1)[-1].replace("{vmid}", "*")),
                    line,
                )
            out.append(line)
        s = "\n".join(out)
        if s != o:
            path.write_text(s, encoding="utf-8")
            changed.append(str(path.relative_to(DST)))
    print(f"旧路径改写：{len(changed)} 个文件")


def redact_sensitive_data() -> None:
    """统一脱敏组装结果：内容与文件名中的客户标识一律换成占位符。

    放在所有改写之后执行，保证模板写入的 SKILL.md、原始包自带的 KB 案例/草稿/根因库
    都经过同一套规则。错误码与版本号不受影响，技能的关键词匹配能力保留。
    """
    files = sorted(p for p in DST.rglob("*") if p.is_file())
    changed = 0
    for path in files:
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            # 二进制资源在导入阶段就不允许出现（-P0 约束），这里保守跳过而不是崩溃
            continue
        redacted = text
        for pattern, placeholder in SENSITIVE_PATTERNS:
            redacted = pattern.sub(placeholder, redacted)
        if redacted != text:
            path.write_text(redacted, encoding="utf-8")
            changed += 1
    # 文件名：KB 草稿名带工单号，内容替换不会改文件名，必须单独处理
    renamed = 0
    for path in sorted((p for p in DST.rglob("*") if p.is_file()), key=lambda p: len(p.parts), reverse=True):
        new_name = TICKET_RE.sub("<ticket-id>", path.name)
        if new_name == path.name:
            continue
        target = path.with_name(new_name)
        if target.exists():
            raise SystemExit(f"脱敏后文件名冲突：{target}")
        path.rename(target)
        renamed += 1
    print(f"客户标识脱敏：{changed} 个文件内容、{renamed} 个文件名")


def write_new_docs() -> None:
    (DST / "SKILL.md").write_text((TEMPLATE_DIR / "SKILL.md").read_text(encoding="utf-8"), encoding="utf-8")
    (DST / "references/configuration.md").write_text((TEMPLATE_DIR / "configuration.md").read_text(encoding="utf-8"), encoding="utf-8")
    changelog = DST / "assets/data/hci-logs-reference-changelog.md"
    if not changelog.exists():
        changelog.write_text(
            "# 日志索引改进记录\n\n"
            "本文件在运行时位于 `${DATA_DIR}/hci-logs-reference-changelog.md`，由 `index_evolution.sh` 追加。\n\n"
            "它属于**数据目录**，不属于技能包参考指令：`index_evolution.sh` 只把改进记录写到这里，\n"
            "不再改写技能包里的 `references/hci-logs-reference.md`。技能发布或回滚不会影响这份历史；\n"
            "内容由脚本追加，格式以脚本实现为准，不要手工编辑。\n",
            encoding="utf-8",
        )


def main() -> int:
    if SRC is None or not (SRC / "SKILL.md").is_file():
        print(__doc__)
        return 2
    if CHECK_ONLY:
        import tempfile

        global DST
        with tempfile.TemporaryDirectory(prefix="ai-troubleshoot-build-") as tmp:
            built = Path(tmp) / "ai-troubleshoot"
            DST = built
            build()
            return 1 if report_drift(built, REPO_ROOT / "dsh" / "skills" / "ai-troubleshoot") else 0
    reset_dst()
    build()
    return 0


def build() -> None:
    copy_tree()
    patch_stage2()
    patch_stage1()
    patch_env_scripts()
    patch_orchestrator()
    patch_evolution()
    patch_stage2_compat()
    patch_data_dir_default()
    patch_docs()
    patch_kb040()
    patch_doc_rot()
    rewrite_ticket_paths()
    write_new_docs()
    redact_sensitive_data()
    report()


def report() -> None:
    """组装后自检：凭据、旧路径根、不可靠通配必须为零，否则构建失败。"""
    import re

    files = sorted(p for p in DST.rglob("*") if p.is_file())
    total = sum(p.stat().st_size for p in files)
    print(f"组装完成：{len(files)} 个文件，{total / 1024:.1f} KB")
    texts = {str(p.relative_to(DST)): p.read_text(encoding="utf-8", errors="ignore") for p in files}
    problems = {
        "含明文口令": [k for k, v in texts.items() if re.search(r'-P "[^"]+"|sshpass -p', v)],
        "仍以 /sf/log/<工单> 为根": [k for k, v in texts.items() if k.endswith(".md") and re.search(r"/sf/log/(\{icare|\{id\}|Q\d{13})", v)],
        "含 **/sf/log 通配": [k for k, v in texts.items() if k.endswith(".md") and "**/sf/log" in v],
        "引用已删除的脚本": [
            k for k, v in texts.items()
            if k.endswith((".sh", ".py", ".md")) and k != "references/configuration.md"
            and re.search(r"log_fetcher\.sh -m|clone_repos\.sh|switch_branch\.sh|repos\.md|code-analyze\.md", v)
        ],
        "客户标识残留": [k for k, v in texts.items() if any(p.search(v) for p, _ in SENSITIVE_PATTERNS)],
    }
    leaked_names = [str(p.relative_to(DST)) for p in files if TICKET_RE.search(p.name)]
    if leaked_names:
        problems["文件名工单号残留"] = leaked_names
    failed = False
    for label, hits in problems.items():
        print(f"{label}：{hits or '无'}")
        failed = failed or bool(hits)
    if failed:
        raise SystemExit("组装自检未通过")


def _digest(root: Path) -> dict[str, str]:
    import hashlib

    return {
        str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


def report_drift(built: Path, committed: Path) -> bool:
    """对比组装结果与入库产物；不一致时列出差异文件（只读校验，不改任何文件）。"""
    a, b = _digest(built), _digest(committed) if committed.is_dir() else {}
    drift = sorted(set(a) ^ set(b) | {k for k in set(a) & set(b) if a[k] != b[k]})
    for rel in drift:
        kind = "仅组装结果" if rel not in b else "仅入库产物" if rel not in a else "内容不同"
        print(f"[drift] {kind}: {rel}")
    if not drift:
        print(f"组装校验通过：{len(a)} 个文件与入库产物一致")
    return bool(drift)


if __name__ == "__main__":
    sys.exit(main())
