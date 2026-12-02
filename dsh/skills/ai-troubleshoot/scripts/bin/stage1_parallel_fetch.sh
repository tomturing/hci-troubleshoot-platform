#!/bin/bash
# 阶段 1：日志/环境并行获取
#
# 用法：
#   ./stage1_parallel_fetch.sh -i <icare_id> [-h <host>] [-u <user>] [-P <password>]
#
# 输出 JSON 到 stdout，包含日志路径和版本号：
# {
#   "icare_id": "Q2026031700155",
#   "log_dir": "/sf/log/Q2026031700155/",
#   "log_ready": true,
#   "version": "6.11.1_R1",
#   "env_ready": true
# }

set -uo pipefail

ICARE_ID=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"

usage() {
  cat <<EOF
用法: $0 -i <icare_id>
  -i  icare 工单号（必填）

日志来源：平台 ticket-sync 同步并解压到工单目录（默认 /data/tickets/<icare_id>，
可用环境变量 AT_TICKET_ROOT 覆盖）。本部署不执行远程抓取与解压。
EOF
  exit 1
}

while getopts "i:" opt; do
  case $opt in
    i) ICARE_ID="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$ICARE_ID" ] && usage

LOG_DIR="${AT_TICKET_ROOT:-/data/tickets}/${ICARE_ID}"
# 使用 mktemp 避免同 icare 并行运行时冲突
TMP_DIR=$(mktemp -d -t stage1_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT
LOG_TMP="${TMP_DIR}/log.log"
ENV_TMP="${TMP_DIR}/env.log"

echo "[阶段1] 启动并行获取：icare_id=${ICARE_ID}" >&2

# 子任务 A：校验工单日志目录
fetch_logs() {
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

# 子任务 B：环境信息收集
# 注意：env_collector.sh 从 /sf/log/{icare_id} 读取版本文件，依赖日志已落地。
# 若在日志下载完成前执行，会因目录不存在而拿到空结果（version=N/A）。
collect_env() {
  cd "${SKILL_PKG_ROOT}/scripts/bin" || { echo "ENV_READY=false" > "${ENV_TMP}"; return 1; }
  if ./env_collector.sh -i "${ICARE_ID}" >"${ENV_TMP}.raw" 2>&1; then
    echo "ENV_READY=true" >> "${ENV_TMP}"
  else
    echo "ENV_READY=false" >> "${ENV_TMP}"
  fi
  # 提取版本号
  VERSION=$(grep -oE '"current"[[:space:]]*:[[:space:]]*"[^"]+"' "${ENV_TMP}.raw" 2>/dev/null | head -1 | sed 's/.*: *"\([^"]*\)"/\1/')
  [ -z "$VERSION" ] && VERSION=$(grep -oE '"version"[[:space:]]*:[[:space:]]*"[^"]+"' "${ENV_TMP}.raw" 2>/dev/null | head -1 | sed 's/.*: *"\([^"]*\)"/\1/')
  echo "VERSION=${VERSION}" >> "${ENV_TMP}"
}

# 日志与环境存在依赖关系：环境收集必须等日志落地后才能拿到版本信息。
# 因此先并行日志下载（唯一生产者），日志就绪后再跑环境收集；
# 日志本就存在时，环境收集可立即启动。
if [ -d "${LOG_DIR}" ] && [ -n "$(ls -A "${LOG_DIR}" 2>/dev/null)" ]; then
  fetch_logs &
  PID_LOG=$!
  collect_env &
  PID_ENV=$!
  wait $PID_LOG 2>/dev/null
  wait $PID_ENV 2>/dev/null
else
  fetch_logs &
  PID_LOG=$!
  wait $PID_LOG 2>/dev/null
  collect_env &
  PID_ENV=$!
  wait $PID_ENV 2>/dev/null
fi

# 兜底：若环境收集拿到空版本（如日志下载与收集存在时序竞争），日志就绪后重试一次
ENV_VERSION_CHK=$(grep "^VERSION=" "${ENV_TMP}" 2>/dev/null | tail -1 | cut -d= -f2)
LOG_READY_CHK=$(grep "LOG_READY=" "${LOG_TMP}" 2>/dev/null | tail -1 | cut -d= -f2)
if [ -z "${ENV_VERSION_CHK}" ] && [ "${LOG_READY_CHK}" = "true" ]; then
  echo "[阶段1] 环境版本为空，日志已就绪，重试环境收集" >&2
  : > "${ENV_TMP}"
  collect_env
fi

# 解析结果
LOG_READY=$(grep "LOG_READY=" "${LOG_TMP}" 2>/dev/null | tail -1 | cut -d= -f2)
ENV_READY=$(grep "ENV_READY=" "${ENV_TMP}" 2>/dev/null | tail -1 | cut -d= -f2)
VERSION=$(grep "^VERSION=" "${ENV_TMP}" 2>/dev/null | tail -1 | cut -d= -f2)

LOG_READY=${LOG_READY:-false}
ENV_READY=${ENV_READY:-false}
VERSION=${VERSION:-unknown}

# 输出 JSON
cat <<EOF
{
  "icare_id": "${ICARE_ID}",
  "log_dir": "${LOG_DIR}/",
  "log_ready": ${LOG_READY},
  "version": "${VERSION}",
  "env_ready": ${ENV_READY}
}
EOF

# 清理临时文件
rm -f "${LOG_TMP}" "${LOG_TMP}.raw" "${ENV_TMP}" "${ENV_TMP}.raw"

echo "[阶段1] 完成：log_ready=${LOG_READY}, env_ready=${ENV_READY}, version=${VERSION}" >&2
