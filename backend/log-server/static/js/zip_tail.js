/* 归档尾部结构预检（浏览器端，非权威）——2026-12-01
 *
 * 背景：Q2026113000061 的坏包是"本地 zip 还在写就点上传"。客户端声明的
 * file_size 与分片数完全自洽，服务端"收齐分片"就落盘，大小校验天然通过；
 * 只能靠 zip 自身结构（尾部中央目录）判断完整性。服务端已有同类校验
 * （backend/log-server/process_upload.py 的 verify_zip_archive），但那时
 * 几小时的上行带宽已经花掉了。这里在上传前先看同一份判据，把废包挡在
 * 上行之前。
 *
 * 定位：**非权威**。判据只读文件头 4 字节 + 尾部约 64 KiB，成本与包体量
 * 无关；即使这里放行（或判据自身有 bug），服务端收尾仍会再校验一次。
 * 常量与分支必须与服务端逐条对齐，任何分歧以服务端为准。
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) { module.exports = api; }
    if (root) { root.ACLIZipTail = api; }
})(typeof self !== 'undefined' ? self : null, function () {
    'use strict';

    // 与 process_upload.py 的 ZIP_* 常量逐字对齐
    var SIG_LOCAL = [0x50, 0x4b, 0x03, 0x04];         // PK\x03\x04
    var SIG_EMPTY = [0x50, 0x4b, 0x05, 0x06];         // PK\x05\x06（空归档）
    var SIG_SPANNED = [0x50, 0x4b, 0x07, 0x08];       // PK\x07\x08（跨盘标记）
    var SIG_EOCD = [0x50, 0x4b, 0x05, 0x06];
    var SIG_ZIP64_EOCD = [0x50, 0x4b, 0x06, 0x06];
    var SIG_ZIP64_LOCATOR = [0x50, 0x4b, 0x06, 0x07];
    var EOCD_MIN = 22;
    var EOCD_FULL = 56;
    var MAX_COMMENT = 65535;
    var UINT32_MAX = 0xFFFFFFFF;
    var UINT16_MAX = 0xFFFF;
    // 尾部读取窗口：EOCD 最长 22 + 注释 65535；再多留 128 字节，
    // 让紧贴 EOCD 之前的 zip64 定位记录（20 字节）与其 EOCD 记录也落在窗口内。
    var TAIL_BYTES = EOCD_MIN + MAX_COMMENT + 128;

    function sigAt(buf, at, sig) {
        if (!buf || at < 0 || at + sig.length > buf.length) { return false; }
        for (var i = 0; i < sig.length; i++) {
            if (buf[at + i] !== sig[i]) { return false; }
        }
        return true;
    }

    // 在 buf[0, end) 内从后往前找签名，等价于 Python 的 rfind(sig, 0, end)
    function findLast(buf, sig, end) {
        var limit = Math.min(end === undefined ? buf.length : end, buf.length);
        for (var i = limit - sig.length; i >= 0; i--) {
            if (sigAt(buf, i, sig)) { return i; }
        }
        return -1;
    }

    function u16(buf, at) {
        return buf[at] | (buf[at + 1] << 8);
    }

    function u32(buf, at) {
        return (buf[at] | (buf[at + 1] << 8) | (buf[at + 2] << 16) | (buf[at + 3] << 24)) >>> 0;
    }

    function u64(buf, at) {
        return u32(buf, at) + u32(buf, at + 4) * 4294967296;
    }

    function fail(kind, detail) {
        return { ok: false, kind: kind, detail: detail || '' };
    }

    async function inspectZip64(size, tail, eocd, read) {
        var locator = findLast(tail, SIG_ZIP64_LOCATOR, eocd);
        if (locator < 0 || eocd - locator !== 20) {
            return fail('no_zip64_locator', 'zip64 归档缺少 EOCD 定位记录');
        }
        var offset = u64(tail, locator + 8);
        if (!(offset > 0 && offset <= size - EOCD_FULL)) {
            return fail('zip64_offset', 'zip64 EOCD 偏移越界: ' + offset + '，文件 ' + size + ' 字节');
        }
        var tailStart = size - tail.length;
        var header;
        if (offset >= tailStart && offset + EOCD_FULL <= size) {
            header = tail.subarray(offset - tailStart, offset - tailStart + EOCD_FULL);
        } else {
            header = await read(offset, offset + EOCD_FULL);
        }
        if (!header || header.length < EOCD_FULL || !sigAt(header, 0, SIG_ZIP64_EOCD)) {
            return fail('zip64_eocd', 'zip64 EOCD 魔数不符（包被截断或不是 zip64）');
        }
        var entries = u64(header, 32);
        var cdSize = u64(header, 40);
        var cdOffset = u64(header, 48);
        if (entries === 0) { return fail('empty_entry', '归档内没有任何条目'); }
        if (cdOffset + cdSize !== offset) {
            return fail('cd_mismatch',
                'zip64 中央目录位置不符: 声明 ' + cdOffset + '+' + cdSize + '，实际 EOCD 在 ' + offset);
        }
        return { ok: true, kind: 'zip64', entries: entries };
    }

    /**
     * 检查本地 .zip 是否结构闭合。
     *
     * options.size        文件字节数
     * options.read        async (start, end) => Uint8Array，end 开区间
     * 返回 {ok:true, kind:'zip'|'zip64'|'not_zip', entries?}
     *   | {ok:false, kind, detail}
     *
     * 只发三次读：头 4 字节、尾 ~64 KiB、zip64 时按偏移再读 56 字节。
     */
    async function inspectZipTail(options) {
        var size = Number(options && options.size);
        var read = options && options.read;
        if (typeof read !== 'function') {
            throw new TypeError('inspectZipTail 需要 read(start, end) 回调');
        }
        if (!isFinite(size) || size <= 0) { return fail('empty', '文件大小为 0 字节'); }

        var head = await read(0, Math.min(4, size));
        var looksZip = sigAt(head, 0, SIG_LOCAL) || sigAt(head, 0, SIG_EMPTY) || sigAt(head, 0, SIG_SPANNED);
        if (!looksZip) {
            // 与产线一致：历史上存在"扩展名 .zip、实际是 tar"的归档，
            // 没有等价且低成本的闭合判据，放行交给服务端告警。
            return { ok: true, kind: 'not_zip', entries: null };
        }
        if (size < EOCD_MIN) { return fail('too_small', '仅 ' + size + ' 字节，不可能是完整 zip'); }

        var tailStart = Math.max(0, size - TAIL_BYTES);
        var tail = await read(tailStart, size);
        if (!tail || tail.length !== size - tailStart) {
            return fail('short_read',
                '只读到 ' + (tail ? tail.length : 0) + '/' + (size - tailStart) + ' 字节');
        }

        var eocd = findLast(tail, SIG_EOCD);
        if (eocd < 0) {
            return fail('no_eocd', '尾部 ' + tail.length + ' 字节内没有中央目录结束记录');
        }
        if (tail.length - eocd < EOCD_MIN) {
            return fail('truncated_eocd', '尾部仅剩 ' + (tail.length - eocd) + ' 字节');
        }

        var diskNo = u16(tail, eocd + 4);
        var cdDisk = u16(tail, eocd + 6);
        var entries = u16(tail, eocd + 8);
        var cdSize = u32(tail, eocd + 12);
        var cdOffset = u32(tail, eocd + 16);
        if (diskNo !== 0 || cdDisk !== 0) {
            return fail('multi_disk', '分卷 zip: disk=' + diskNo + '/' + cdDisk);
        }
        if (cdOffset === UINT32_MAX || cdSize === UINT32_MAX || entries === UINT16_MAX) {
            return await inspectZip64(size, tail, eocd, read);
        }
        var endOfCd = tailStart + eocd;
        if (entries === 0) { return fail('empty_entry', '归档内没有任何条目'); }
        if (cdOffset + cdSize !== endOfCd) {
            return fail('cd_mismatch',
                '中央目录位置不符: 声明 ' + cdOffset + '+' + cdSize + '，实际 EOCD 在 ' + endOfCd);
        }
        return { ok: true, kind: 'zip', entries: entries };
    }

    var MESSAGES = {
        empty: '本地文件是空的（0 字节）',
        too_small: '本地文件太小，不可能是完整的 zip',
        no_eocd: '本地文件还不是一个完整的 zip：尾部找不到中央目录。'
            + '常见原因是采集/压缩还没写完，或文件正在拷贝、被截断',
        short_read: '读取本地文件时长度不足，文件可能仍在写入',
        truncated_eocd: '本地文件尾部不完整（中央目录结束记录被截断）',
        multi_disk: '这是分卷 zip，本服务只接受单文件归档',
        empty_entry: 'zip 内没有任何条目',
        cd_mismatch: 'zip 中央目录与文件尾部对不上（包没写完或被截断）',
        no_zip64_locator: 'zip64 归档缺少 EOCD 定位记录（包被截断）',
        zip64_offset: 'zip64 归档的 EOCD 偏移越界（包被截断）',
        zip64_eocd: 'zip64 归档的 EOCD 魔数不符（包被截断或不是 zip64）',
        read_error: '无法读取本地文件（可能仍在写入、已被移动，或权限变化）'
    };

    function describeFailure(verdict) {
        var kind = verdict && verdict.kind;
        var text = MESSAGES[kind] || ('本地文件结构校验未通过（' + kind + '）');
        if (verdict && verdict.detail) { text += '。详情：' + verdict.detail; }
        return text;
    }

    return {
        inspectZipTail: inspectZipTail,
        describeFailure: describeFailure,
        TAIL_BYTES: TAIL_BYTES
    };
});
