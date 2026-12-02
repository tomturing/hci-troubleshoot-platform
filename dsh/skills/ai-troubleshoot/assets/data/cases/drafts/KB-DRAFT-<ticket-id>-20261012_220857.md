---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-12 22:08:57
description: 6.12.0 精简分配63T改动态分配成功 16T上限热编辑跳过校验
keywords: 精简分配63T改动态分配成功, T上限热编辑跳过校验
scenarios: default
error_codes: 0x01000DCB, 0x0100384D, 0x0100384E, 0x0100384F, 0x010039D5, 0x010039DC
---

# KB-DRAFT-<ticket-id> - 6.12.0 精简分配63T改动态分配成功 16T上限热编辑跳过校验

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-精简分配63T改动态分配成功-T上限热编辑跳过校验.md`

## 问题描述

6.12.0 精简分配63T改动态分配成功 16T上限热编辑跳过校验

## 错误码

`0x01000DCB`, `0x0100384D`, `0x0100384E`, `0x0100384F`, `0x010039D5`, `0x010039DC`

## 关键日志

```
由于本机无任何运行日志，以下为代码中该路径会落下的日志与错误码埋点，供现场按图索骥：

1. 动态分配超限时应抛出的错误码（本次**未**被触发，正因如此才成功）：

   `perl-lib/VTP/Storage/Preallocation.pm:219`
   ```perl
   if ($self->is_metadata_type($type) && $size > METADATA_DISK_SIZE_GB_LIMIT * (SF_QCOW2_DISK_SIZE_1K ** 3)) {
       VTP::Exception::my_die_with_errcode("0x010039D5", "动态分配方式的磁盘不支持超过%sG", METADATA_DISK_SIZE_GB_LIMIT);
   }
   ```

2. 分配方式大小校验的唯一入口埋点：

   `perl-lib/VTP/Storage/Preallocation.pm:213`
   ```perl
   linfo("check_disk_size_by_allocation_type, allocation_type: %s, size: %d", $type, $size);
   ```
   → 现场若在 `vtpdaemon` 日志中**搜不到**该 `linfo`，即可反证"改动态分配方式时该校验根本没被调用"，与本报告结论一致。

3. 热编辑入口日志：

   `perl-lib/VTP/VAPI/VDisk/VDisk.pm:1004`
   ```perl
   linfo("disk reallocate start. reallocate param:%s", VTP::Variant::string($params->{disks}));
   ```
   → 该日志只打印 `id + provision`，**不含 size**，可作为旁证：编辑分配方式的请求本身不携带容量。
```

## Code References

（无 code_refs）

## 根因分析

### 根因一：16T 单盘类型上限只在"编辑/热变更"路径存在，创建路径完全不校验，且精简分配本身无上限

`check_disk_size_by_allocation_type` 是全代码库唯一的 16T 单盘类型上限实现，**全库仅 2 处调用**：

```
perl-lib/VTP/VMInfo.pm:10107   （SDK 编辑虚拟机路径 _check_sdk_edit_vm_disks）
perl-lib/VTP/VMInfo.pm:10801   （disk_prealloc_check，编辑/热变更加载方式通用检查）
```

而**创建磁盘**的新链路 `VTP::VDisk::VDisk::create_disks_pre_check`（`perl-lib/VTP/VDisk/VDisk.pm:42-69`）只调用了 `check_storage_size_func`（存储**容量**校验），**从未**调用 `check_disk_size_by_allocation_type`。因此：

- 创建 63T 精简盘时**没有任何 16T 拦截**；
- 且 `check_disk_size_by_allocation_type` 内部对 `off`（精简）**直接落空、无上限**（`Preallocation.pm:210-222` 只判断 `full` 与 `metadata`）。

结论：**63T 精简盘能被创建，是设计/实现上就允许的**，并非 bug。

## 解决方案

### 方案一（推荐，最小改动）：修正 `bulk_reallocate` 热变更参数结构

将 `perl-lib/VTP/VAPI/VDisk/VDisk.pm:1070-1075` 的裸 drive 包装为消费方期望的结构：

```perl
if ($vmstatus->{status} eq 'running') {
    my $hot_change_preallocate_disks = {
        $opt => {
            allocation      => dclone($drive_new),
            hot_change_flag => VTP::VMInfo::HOT_CHANGE_PREALLOCTION(),
            policy          => $disk_policies->{$opt},
        }
    };
    my $nolock = 1;
    my $reallocate_task = VTP::VMInfo::async_hot_change_disks_attributes($vmid,
        $disk_policies, $hot_change_preallocate_disks, $nolock);
    ...
}
```

或更省事：直接复用既有 `VTP::VMInfo::generate_change_disk_params($vmid, $conf, {$opt => $drive_new}, {$opt => $disk_policies->{$opt}})` 生成参数，确保结构与老链路完全一致，避免再次错位。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-12 22:08:57
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
