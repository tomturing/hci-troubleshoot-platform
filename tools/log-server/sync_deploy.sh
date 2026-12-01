#!/usr/bin/env bash
# 将权威源码目录 backend/log-server/ 同步部署到 log-server 日志服务器（192.168.0.2:/acli）
#
# 安全门禁（缺一不可）：
#   1. 本地先跑 backend/log-server/tests/unit 单元测试；
#   2. 远端先执行 preflight_restart.py 硬门禁，有在途上传/合片直接中止；
#   3. 同步核心运行文件前自动在远端打时间戳备份，py_compile 失败自动回滚；
#   4. 支持 --dry-run 只做门禁检查与差异预览，不修改远端任何文件。
set -euo pipefail

REMOTE_HOST="${REMOTE_HOST:-192.168.0.2}"
REMOTE_DIR="${REMOTE_DIR:-/acli}"
DRY_RUN=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    *)
      echo "未知参数: $arg" >&2
      echo "用法: $0 [--dry-run]" >&2
      exit 2
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
SRC_DIR="${REPO_ROOT}/backend/log-server"

RUNTIME_FILES=(
  "app.py"
  "archive_index.py"
  "process_upload.py"
  "session_reaper.py"
  "lifecycle_clean.py"
  "gunicorn_config.py"
  "requirements.txt"
  "templates/upload.html"
  "static/js/zip_tail.js"
)

# 运行时文件分布在子目录（templates/、static/js/），暂存、备份、目标三处都要按
# 实际路径建目录；漏建时 scp 会失败，或在 mv 阶段才发现目标父目录不存在。
runtime_subdirs() {
  printf '%s\n' "${RUNTIME_FILES[@]}" \
    | xargs -n1 dirname \
    | sort -u \
    | { grep -v '^\.$' || true; } \
    | sed "s|^|$1|" \
    | tr '\n' ' '
}

echo "[1/5] 本地运行 log-server 单元测试..."
(cd "${REPO_ROOT}" && uv run pytest backend/log-server/tests/unit/ -n0 -q)

echo "[2/5] 计算待同步文件 SHA256 清单..."
(cd "${SRC_DIR}" && sha256sum "${RUNTIME_FILES[@]}")

echo "[3/5] 远端执行重启前硬门禁（preflight_restart.py）..."
# scp 失败同样会静默 exit（set -e），先把它变成一句能读的话。
if ! scp -q "${SCRIPT_DIR}/preflight_restart.py" "${REMOTE_HOST}:/tmp/preflight_restart.py"; then
  echo "ERROR: 无法把门禁脚本传到 ${REMOTE_HOST}（SSH/scp 不可用或路径不可写），未改动远端任何文件。" >&2
  exit 1
fi

# 门禁拒绝时远端以 exit 1 结束（0=放行，1=拒绝）。这里**不能**写成
# `PREFLIGHT_OUT="$(ssh ...)"`：在 set -e 下命令替换返回非 0 会立刻终止脚本，
# 现场只看到「exit 1 且没有任何输出」，分不清是「有在途上传」还是「连不上主机」。
# 2026-12-01 发布时就踩过：dry-run 无输出退出，要手动重跑门禁才知道是客户正在上传。
PREFLIGHT_OUT=""
PREFLIGHT_RC=0
PREFLIGHT_OUT="$(ssh "${REMOTE_HOST}" "${REMOTE_DIR}/.venv/bin/python /tmp/preflight_restart.py" 2>&1)" || PREFLIGHT_RC=$?
echo "${PREFLIGHT_OUT}"
if [[ "${PREFLIGHT_RC}" -ne 0 ]]; then
  if [[ -z "${PREFLIGHT_OUT}" ]]; then
    echo "ERROR: 门禁脚本没有任何输出（rc=${PREFLIGHT_RC}），优先查 SSH/远端解释器（连不上或 /acli/.venv 不可用）。" >&2
  elif [[ "${PREFLIGHT_OUT}" == *'"allowed": false'* ]]; then
    echo "ERROR: 远端拒绝发布（rc=${PREFLIGHT_RC}）：上面 checks 里 ok=false 的项就是在途上传/合片或连接繁忙，等它结束再重跑。" >&2
  else
    echo "ERROR: 门禁执行失败（rc=${PREFLIGHT_RC}），原因见上方输出。" >&2
  fi
  exit 1
fi
if ! echo "${PREFLIGHT_OUT}" | grep -q '"allowed": true'; then
  echo "ERROR: 门禁没有给出 allowed=true，拒绝部署（输出见上）。" >&2
  exit 1
fi

if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "[DRY-RUN] 门禁通过，未修改远端 ${REMOTE_HOST}:${REMOTE_DIR}。"
  exit 0
fi

BACKUP_TAG="$(date +%Y%m%d%H%M%S)"
STAGE_DIR="${REMOTE_DIR}/.stage-${BACKUP_TAG}"
echo "[4/5] 上传到远端临时目录并做语法/摘要校验（备份标签: ${BACKUP_TAG}）..."
ssh "${REMOTE_HOST}" "rm -rf ${STAGE_DIR} && mkdir -p ${STAGE_DIR} $(runtime_subdirs "${STAGE_DIR}/")"
for rel in "${RUNTIME_FILES[@]}"; do
  scp -q "${SRC_DIR}/${rel}" "${REMOTE_HOST}:${STAGE_DIR}/${rel}"
done

# 先在临时目录校验，失败时远端运行文件一个字节都没动过。
if ! ssh "${REMOTE_HOST}" "cd ${STAGE_DIR} && ${REMOTE_DIR}/.venv/bin/python -m py_compile app.py archive_index.py process_upload.py session_reaper.py lifecycle_clean.py"; then
  echo "ERROR: 待发布文件语法校验失败，已放弃，远端运行文件未修改。" >&2
  ssh "${REMOTE_HOST}" "rm -rf ${STAGE_DIR}" || true
  exit 1
fi

# 校验落盘摘要，避免 scp 中途截断后仍被当作成功。
for rel in "${RUNTIME_FILES[@]}"; do
  local_sum="$(sha256sum "${SRC_DIR}/${rel}" | awk '{print $1}')"
  remote_sum="$(ssh "${REMOTE_HOST}" "sha256sum ${STAGE_DIR}/${rel} | awk '{print \$1}'")"
  if [[ "${local_sum}" != "${remote_sum}" ]]; then
    echo "ERROR: ${rel} 上传后摘要不一致（local=${local_sum} remote=${remote_sum}），已放弃。" >&2
    ssh "${REMOTE_HOST}" "rm -rf ${STAGE_DIR}" || true
    exit 1
  fi
done

echo "[5/6] 备份并原子替换运行文件（失败自动回滚）..."
REQ_BEFORE="$(ssh "${REMOTE_HOST}" "if [ -f ${REMOTE_DIR}/requirements.txt ]; then sha256sum ${REMOTE_DIR}/requirements.txt | awk '{print \$1}'; fi")" \
  || { echo "ERROR: 读取远端 requirements.txt 摘要失败，已停止（远端运行文件尚未改动）。" >&2; exit 1; }
ssh "${REMOTE_HOST}" "mkdir -p ${REMOTE_DIR}/.backup/${BACKUP_TAG} $(runtime_subdirs "${REMOTE_DIR}/.backup/${BACKUP_TAG}/")"
# 目标侧同样按实际路径建目录（新增子目录首次发布时 mv 才有落点）
ssh "${REMOTE_HOST}" "mkdir -p $(runtime_subdirs "${REMOTE_DIR}/")"
for rel in "${RUNTIME_FILES[@]}"; do
  ssh "${REMOTE_HOST}" "if [ -f ${REMOTE_DIR}/${rel} ]; then cp -p ${REMOTE_DIR}/${rel} ${REMOTE_DIR}/.backup/${BACKUP_TAG}/${rel}; fi"
done

rollback() {
  echo "ERROR: 远端替换失败，自动回滚到备份 ${BACKUP_TAG}..." >&2
  for rel in "${RUNTIME_FILES[@]}"; do
    ssh "${REMOTE_HOST}" "if [ -f ${REMOTE_DIR}/.backup/${BACKUP_TAG}/${rel} ]; then cp -p ${REMOTE_DIR}/.backup/${BACKUP_TAG}/${rel} ${REMOTE_DIR}/${rel}; fi" || true
  done
  ssh "${REMOTE_HOST}" "rm -rf ${STAGE_DIR}" || true
  exit 1
}

for rel in "${RUNTIME_FILES[@]}"; do
  # 同目录 mv 是原子替换；跨目录（templates/、static/js/）已在远端用同一路径 mv。
  ssh "${REMOTE_HOST}" "mv -f ${STAGE_DIR}/${rel} ${REMOTE_DIR}/${rel}" || rollback
done
ssh "${REMOTE_HOST}" "rm -rf ${STAGE_DIR}" || true

REQ_AFTER="$(sha256sum "${SRC_DIR}/requirements.txt" | awk '{print $1}')"
if [[ "${REQ_BEFORE}" != "${REQ_AFTER}" ]]; then
  echo "[5.5/6] 检测到 requirements.txt 变更，同步远端 Python 依赖..."
  ssh "${REMOTE_HOST}" "${REMOTE_DIR}/.venv/bin/pip install -q -r ${REMOTE_DIR}/requirements.txt" || rollback
fi

echo "[6/6] 上传远端契约验真脚本（verify_endpoint.py）..."
if [[ -f "${SCRIPT_DIR}/verify_endpoint.py" ]]; then
  scp -q "${SCRIPT_DIR}/verify_endpoint.py" "${REMOTE_HOST}:/tmp/verify_endpoint.py"
fi

echo "同步完成（远端摘要已逐文件核对）。请按需执行自然轮换并验真："
echo "  scp ${SCRIPT_DIR}/roll_workers.py ${REMOTE_HOST}:/tmp/"
echo "  ssh ${REMOTE_HOST} '${REMOTE_DIR}/.venv/bin/python /tmp/roll_workers.py'"
if [[ -f "${SCRIPT_DIR}/verify_endpoint.py" ]]; then
  echo "  ssh ${REMOTE_HOST} '${REMOTE_DIR}/.venv/bin/python /tmp/verify_endpoint.py'"
fi
