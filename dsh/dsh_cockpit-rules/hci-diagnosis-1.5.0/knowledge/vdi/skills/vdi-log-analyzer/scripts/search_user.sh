#!/bin/bash
# 按用户名搜索日志
# 用法: ./search_user.sh "用户名" [日志目录]
# 示例: ./search_user.sh "zhenyu.liao"

USER="${1:-zhenyu.liao}"
LOG_DIR="${2:-/root/linuxs/.vscode/pkg/Q2026042701695}"

echo "=========================================="
echo "搜索用户: $USER"
echo "日志目录: $LOG_DIR"
echo "=========================================="

# 搜索所有.log文件
find "$LOG_DIR" -name "*.log" -type f 2>/dev/null | while read logfile; do
    result=$(grep -n "$USER" "$logfile" 2>/dev/null | head -50)
    if [ -n "$result" ]; then
        echo ""
        echo "=== $logfile ==="
        echo "$result"
    fi
done

# 搜索文本格式的日志
find "$LOG_DIR" -name "*.txt" -type f 2>/dev/null | while read txtfile; do
    result=$(grep -n "$USER" "$txtfile" 2>/dev/null | head -50)
    if [ -n "$result" ]; then
        echo ""
        echo "=== $txtfile ==="
        echo "$result"
    fi
done

# 搜索问题描述文件
if [ -f "$LOG_DIR/log/Q2026042701695" ]; then
    echo ""
    echo "=== 问题描述文件 ==="
    grep -n "$USER" "$LOG_DIR/log/Q2026042701695" 2>/dev/null | head -50
fi
