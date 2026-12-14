#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
auditlog -> CSV 转换工具

将 VDI/VDC 的二进制管理日志(auditlog)文件解析并输出为 CSV。

文件格式定义(与源码 audit_log.h 一致):
    stAuditLogHeader (8 字节):
        unsigned int   dwFlag      魔数 0x26581944
        unsigned short dwCount     记录数
        unsigned short wDcSendIndex
    stAuditLog (每条记录 240 字节):
        int          nType     类型: 0系统配置 1:dlan 2:防火墙 3:登录 4:加速
        char[64]     cUsrName  用户名 (UTF-8)
        unsigned int dwIP      用户登录 IP
        unsigned short wPopdem 权限: 0只读 1编辑 0xff管理员
        char[10]     cTime     操作时间 "HH:MM:SS" (日期来自文件名)
        char[152]    cOper     操作内容
        short        nResult   结果: 0拒绝 1成功
        unsigned char index    长日志中的第几条 (从0开始)
        unsigned char count    长日志总系数 (0或1=单条)

长日志: 一条操作可能被拆成多条 240 字节的记录(index/count 标记),
        需按顺序把 cOper 拼接起来, 且内容中会夹杂二进制垃圾字节,
        拼接时应从 ASCII 可打印部分开始, 到第一个 \\x00 截止。
"""

import argparse
import csv
import ipaddress
import os
import struct
import sys

AUDIT_LOG_HEAD_FLAG = 0x26581944
UTF8_NAME_LEN = 64
OPER_TIME_LEN = 10
OPER_PROCESS = 152

HEADER_STRUCT = struct.Struct("<IHH")  # flag(u32) count(u16) dcIndex(u16)
HEADER_SIZE = HEADER_STRUCT.size          # 8
RECORD_STRUCT = struct.Struct("<i64sIH10s152shBB")  # 240 字节
RECORD_SIZE = RECORD_STRUCT.size          # 240

TYPE_NAMES = {
    0: "系统配置",
    1: "dlan",
    2: "防火墙",
    3: "登录",
    4: "编辑",
}

POPDEM_NAMES = {
    0: "只读",
    1: "编辑",
    0xFF: "管理员",
}

RESULT_NAMES = {
    0: "拒绝",
    1: "成功",
}


def decode_bytes(raw: bytes) -> str:
    """把固定长度字节字段解成干净的字符串: 中文优先, 截断到数据末尾/首个\\x00。"""
    raw = raw.split(b"\x00", 1)[0]
    if not raw:
        return ""
    # 内容中可能混有被截断的 UTF-8 或嵌入式空字节空隙, 尝试解码
    try:
        return raw.decode("utf-8", errors="replace").strip()
    except Exception:
        return raw.decode("latin-1", errors="replace").strip()


def parse_ip(dwip: int) -> str:
    """uint32 -> 点分十进制 IP (与 inet_ntoa 一致)。"""
    try:
        return str(ipaddress.IPv4Address(dwip))
    except Exception:
        return ""


def parse_file(path: str):
    """解析单个 auditlog 文件, 返回记录列表(list[dict])。"""
    with open(path, "rb") as f:
        data = f.read()

    if len(data) < HEADER_SIZE:
        raise ValueError("文件过小, 无法读取头部: %s" % path)

    flag, count, dc_index = HEADER_STRUCT.unpack_from(data, 0)
    if flag != AUDIT_LOG_HEAD_FLAG:
        raise ValueError("非法的 auditlog 魔数 0x%08X (期望 0x%08X): %s"
                         % (flag, AUDIT_LOG_HEAD_FLAG, path))

    base = HEADER_SIZE
    records = []
    while base + RECORD_SIZE <= len(data):
        raw = data[base:base + RECORD_SIZE]
        (n_type, usr, dwip, popdem,
         ctime, coper, nresult, index, cnt) = RECORD_STRUCT.unpack(raw)
        records.append({
            "nType": n_type,
            "cUsrName": decode_bytes(usr),
            "dwIP": parse_ip(dwip),
            "wPopdem": popdem,
            "cTime": decode_bytes(ctime),
            "cOperRaw": coper,          # 原始字节, 长日志按字节拼接避免拆坏 UTF-8
            "cOper": decode_bytes(coper),
            "nResult": nresult,
            "index": index,
            "count": cnt,
        })
        base += RECORD_SIZE

    return records


def join_logs(records):
    """将长日志多条记录按 index 顺序拼接成完整日志。"""
    merged = []
    skip = 0
    for i, rec in enumerate(records):
        if skip > 0:
            skip -= 1
            continue
        # 单条日志直接输出
        if rec["count"] <= 1:
            merged.append(rec)
            continue
        # 长日志: 收集从这条到 count 条, 按原始字节拼接再整体解码,
        # 避免 UTF-8 多字节字符被 152 字节分块边界拆坏
        total = rec["count"]
        raw_parts = [rec["cOperRaw"]]
        j = i + 1
        collected = 1
        while j < len(records) and collected < total:
            if records[j]["index"] == 0:
                # 已回到 index==0, 说明进入新日志, 终止拼接
                break
            raw_parts.append(records[j]["cOperRaw"])
            collected += 1
            j += 1
        skip = collected - 1
        out = dict(rec)
        out["cOper"] = decode_bytes(b"".join(raw_parts))
        merged.append(out)
    return merged


def export_csv(records, out_path=None):
    fields = ["类型", "用户名", "登录IP", "权限", "时间", "结果", "操作内容"]
    if out_path is None:
        # 输出到 stdout, 写 UTF-8 BOM 便于 Excel 直接识别
        fh = sys.stdout.buffer
        fh.write(b"\xef\xbb\xbf")
        fileobj = open(fh.fileno(), "w", newline="", encoding="utf-8", closefd=False)
    else:
        fileobj = open(out_path, "w", newline="", encoding="utf-8-sig")
    with fileobj as f:
        writer = csv.writer(f)
        writer.writerow(fields)
        for rec in records:
            writer.writerow([
                TYPE_NAMES.get(rec["nType"], rec["nType"]),
                rec["cUsrName"],
                rec["dwIP"],
                POPDEM_NAMES.get(rec["wPopdem"], rec["wPopdem"]),
                rec["cTime"],
                RESULT_NAMES.get(rec["nResult"], rec["nResult"]),
                rec["cOper"],
            ])


def main():
    ap = argparse.ArgumentParser(
        description="将 VDI/VDC 二进制 auditlog 管理日志转换为 CSV")
    ap.add_argument("input", help="auditlog 文件路径, 例如 20260814.auditlog")
    ap.add_argument("-o", "--output", help="输出 CSV 文件路径 (默认输出到 stdout)")
    args = ap.parse_args()

    if not os.path.isfile(args.input):
        sys.exit("输入文件不存在: %s" % args.input)

    records = parse_file(args.input)
    merged = join_logs(records)

    if args.output:
        export_csv(merged, args.output)
        print("解析完成: 原始记录 %d 条, 合并后 %d 条 -> %s"
              % (len(records), len(merged), args.output))
    else:
        export_csv(merged)


if __name__ == "__main__":
    # 管道被提前关闭(如 | head)时静默退出, 避免 BrokenPipeError 刷屏
    try:
        main()
    except BrokenPipeError:
        try:
            sys.stdout.close()
        except Exception:
            pass
        sys.exit(0)
