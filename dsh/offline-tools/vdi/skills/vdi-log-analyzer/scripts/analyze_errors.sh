#!/bin/bash
# 分析错误和警告日志
# 用法: ./analyze_errors.sh [日志目录] [时间范围]
# 示例: ./analyze_errors.sh /root/linuxs/.vscode/pkg/Q2026042701695 "Apr 25"

LOG_DIR="${1:-/root/linuxs/.vscode/pkg/Q2026042701695}"
TIME_FILTER="${2:-}"

echo "=========================================="
echo "错误分析工具"
echo "日志目录: $LOG_DIR"
if [ -n "$TIME_FILTER" ]; then
    echo "时间过滤: $TIME_FILTER"
fi
echo "=========================================="

# 定义错误关键字
KEYWORDS="error|warning|fail|异常|错误|ERROR|WARNING|FAIL|exception|Exception"

# 搜索所有.log文件
find "$LOG_DIR" -name "*.log" -type f 2>/dev/null | while read logfile; do
    if [ -n "$TIME_FILTER" ]; then
        result=$(grep -iE "$KEYWORDS" "$logfile" 2>/dev/null | grep "$TIME_FILTER" | head -50)
    else
        result=$(grep -iEn "$KEYWORDS" "$logfile" 2>/dev/null | head -50)
    fi

    if [ -n "$result" ]; then
        echo ""
        echo "=== $logfile ==="
        echo "$result"
    fi
done

# 搜索问题描述文件中的错误
if [ -f "$LOG_DIR/log/Q2026042701695" ]; then
    echo ""
    echo "=== 问题描述文件中的错误信息 ==="
    if [ -n "$TIME_FILTER" ]; then
        grep -iE "$KEYWORDS" "$LOG_DIR/log/Q2026042701695" 2>/dev/null | grep "$TIME_FILTER" | head -50
    else
        grep -iEn "$KEYWORDS" "$LOG_DIR/log/Q2026042701695" 2>/dev/null | head -50
    fi
fi

# 统计错误类型
echo ""
echo "=========================================="
echo "错误统计"
echo "=========================================="
find "$LOG_DIR" -name "*.log" -type f -exec grep -ihE "$KEYWORDS" {} \; 2>/dev/null | \
    sed 's/.*\[\(warning\|error\|info\)\].*/\1/' | sort | uniq -c | sort -rn | head -20
