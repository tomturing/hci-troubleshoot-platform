#!/bin/bash
# 按时间范围搜索日志
# 用法: ./search_by_time.sh "开始时间" "结束时间" [日志目录]
# 示例: ./search_by_time.sh "Apr 25 10:50:00" "Apr 25 11:30:00"

START_TIME="${1:-Apr 25 00:00:00}"
END_TIME="${2:-Apr 25 23:59:59}"
LOG_DIR="${3:-/root/linuxs/.vscode/pkg/Q2026042701695}"

echo "=========================================="
echo "搜索时间范围: $START_TIME - $END_TIME"
echo "日志目录: $LOG_DIR"
echo "=========================================="

# 搜索所有.log文件
find "$LOG_DIR" -name "*.log" -type f 2>/dev/null | while read logfile; do
    result=$(sed -n "/$START_TIME/,/$END_TIME/p" "$logfile" 2>/dev/null | head -100)
    if [ -n "$result" ]; then
        echo ""
        echo "=== $logfile ==="
        echo "$result"
    fi
done

# 搜索文本格式的日志（syslog.txt, shellcall.txt等）
find "$LOG_DIR" -name "*.txt" -type f 2>/dev/null | while read txtfile; do
    result=$(sed -n "/$START_TIME/,/$END_TIME/p" "$txtfile" 2>/dev/null | head -100)
    if [ -n "$result" ]; then
        echo ""
        echo "=== $txtfile ==="
        echo "$result"
    fi
done
