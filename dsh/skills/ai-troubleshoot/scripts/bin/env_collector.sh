#!/bin/bash
#
# env_collector.sh - 收集环境基础信息
# 自动收集版本信息、补丁历史、集群规模
#

set -eo pipefail

# 默认值
LOG_DIR=""
ICARE_ID=""

# 解析参数
while [[ $# -gt 0 ]]; do
    case $1 in
        -i|--icare-id)
            ICARE_ID="$2"
            shift 2
            ;;
        -l|--log-dir)
            LOG_DIR="$2"
            shift 2
            ;;
        -h|--help)
            echo "Usage: $0 -i <icare-id> [-l <log-dir>]"
            echo "  -i, --icare-id    icare-id (required)"
            echo "  -l, --log-dir     日志目录 (default: $AT_TICKET_ROOT/{icare-id}，即 /data/tickets/{icare-id})"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

# 验证参数
if [[ -z "$ICARE_ID" ]]; then
    echo "Error: icare-id is required" >&2
    exit 1
fi

# 设置日志目录
if [[ -z "$LOG_DIR" ]]; then
    LOG_DIR="${AT_TICKET_ROOT:-/data/tickets}/${ICARE_ID}"
fi

if [[ ! -d "$LOG_DIR" ]]; then
    echo "Error: Log directory not found: $LOG_DIR" >&2
    exit 1
fi

# 初始化输出
VERSION_INFO='{"current": "N/A", "build_time": "N/A"}'
PATCHES_INFO='[]'
CLUSTER_INFO='{"name": "N/A", "nodes": 0, "online": 0, "quorate": 0}'

# 1. 收集版本信息（先找 boot/firmware；新包回退到 config_info/upgrade_info/version_info.json）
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

# 2. 收集补丁历史 (最近5条)
HISTORY_FILE=$(find "$LOG_DIR" -path "*/boot/firmware/history" -type f 2>/dev/null | head -1)
PATCHES_JSON="["
if [[ -n "$HISTORY_FILE" && -f "$HISTORY_FILE" ]]; then
    # 读取最近5条补丁记录 (排除空行和 vs_commit_id 行)
    PATCH_LINES=$(grep -E "^[0-9]{4}-[0-9]{2}-[0-9]{2}.*patch" "$HISTORY_FILE" 2>/dev/null | tail -5)

    FIRST=true
    while IFS= read -r line; do
        if [[ -n "$line" ]]; then
            # 解析格式: "2026-03-02 20:31:11    patch   | sp-HCI-6.10.0_R2-x86-col-20260113 ..."
            DATE=$(echo "$line" | awk '{print $1}')
            TYPE=$(echo "$line" | awk '{print $3}')
            DESC=$(echo "$line" | awk -F'|' '{gsub(/^[[:space:]]+/, "", $2); print $2}')

            if [[ "$FIRST" == "true" ]]; then
                FIRST=false
            else
                PATCHES_JSON+=","
            fi

            # 安全转义 JSON 字符串：去除引号、换行、反斜杠等特殊字符
            DESC=$(echo "$DESC" | sed 's/\\/\\\\/g; s/"/\\"/g; s/\t/\\t/g; s/\r//g; s/\n//g')
            PATCHES_JSON+="{\"date\": \"${DATE}\", \"type\": \"${TYPE}\", \"desc\": \"${DESC}\"}"
        fi
    done <<< "$PATCH_LINES"
fi
PATCHES_JSON+="]"

# 3. 收集集群信息
MEMBERS_FILE=$(find "$LOG_DIR" -name "_members" -type f 2>/dev/null | head -1)
if [[ -n "$MEMBERS_FILE" && -f "$MEMBERS_FILE" ]]; then
    # 解析 JSON
    CLUSTER_NAME=$(grep -o '"name": *"[^"]*"' "$MEMBERS_FILE" | head -1 | cut -d'"' -f4)
    CLUSTER_NODES=$(grep -o '"nodes": *[0-9]*' "$MEMBERS_FILE" | head -1 | grep -o '[0-9]*')

    # 计算在线节点数 - 使用 head -1 而非 wc -l，因为是单个值
    ONLINE_COUNT=$(grep -o '"online": *[0-9]*' "$MEMBERS_FILE" | head -1 | grep -o '[0-9]*' || echo "0")
    QUORATE=$(grep -o '"quorate": *[0-9]*' "$MEMBERS_FILE" | head -1 | grep -o '[0-9]*')

    CLUSTER_INFO=$(cat <<EOF
{"name": "${CLUSTER_NAME:-N/A}", "nodes": ${CLUSTER_NODES:-0}, "online": ${ONLINE_COUNT:-0}, "quorate": ${QUORATE:-0}}
EOF
)
fi

# 输出 JSON
cat <<EOF
{
  "version": $VERSION_INFO,
  "patches": $PATCHES_JSON,
  "cluster": $CLUSTER_INFO
}
EOF