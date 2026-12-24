---
status: active
category: solution
audience: developer
last_updated: 2026-12-24
owner: team
---

# ticket-sync 按包内容分流 VDI 与 HCI

## 背景

日志服务器上的工单压缩包统一使用工单号加时间命名。包名只能绑定工单，不能判断内容来源。除了 HCI `acli log_collect` 归档，日志服务器还会出现包含 VDI 组件原始日志的工单包；两者必须进入同一工单的不同材料目录。

## 处理契约

每份远端归档独立处理，身份仍使用远端路径、mtime 和 size。包完成安全解压后，以完整目录内容识别：

| 内容证据 | 类型 | 处理目录 |
|---|---|---|
| `log_list.json`、`collect_record.txt`、`sp_*` 等 HCI 采集特征 | HCI | `工单/hci/`，沿用多包并集及较新文件覆盖 |
| `vdi/` 下已有标准组件目录 | 已整理 VDI | 去掉包内 `vdi/` 前缀，原子合入 `工单/vdi/` |
| 已知 VDI 组件路径锚点，且组件、端类型、实例 IP 可唯一确定 | VDI 组件原始包 | 按现有组件映射合入 `工单/vdi/` |
| HCI 与 VDI 特征同时出现，或组件/端类型/IP 不唯一 | 待人工确认 | 不发布，不猜测目录；任务以 `vdi-classification-required` 终态等待人工手动重试 |

不能仅依据文件名、扩展名或少量目录条目作最终分类。下载前的目录探测只用于优化，最终结果以完整解压树为准。

## 目录和幂等

HCI 和 VDI 继续独立维护。HCI 重同步、容量淘汰、过期清理和删除只作用于 `hci/`；VDI 批次保留在 `vdi/.vdi-batches.json` 和 `.batches/` 快照中。远端 VDI 处理结果写入工单根目录 `.sync-meta.json` 的 `routedArchives`，纯 VDI 工单也能据此判断归档已处理，避免自动巡检重复下载。

同一远端包的批次号由 `(mtime, size)` 派生；重复巡检不会重复发布。源端产生新的 mtime 或 size 后视为新批次。已发布目标文件发生覆盖时，旧文件先进入批次快照，当前目录保留最新内容。

## 例子

```text
Q2026122400123-20261224100000.zip
  log_list.json + sp_10.0.0.1.tgz
  -> Q2026122400123/hci/sp_10.0.0.1/...

Q2026122400123-20261224103000.zip
  vdi/VDC日志/vdc_10.0.0.8/sf/log/...
  -> Q2026122400123/vdi/VDC日志/vdc_10.0.0.8/sf/log/...

Q2026122400123-20261224110000.zip
  clientbefore556/... + Environment/ipconfig.txt(10.0.0.21)
  -> Q2026122400123/vdi/客户端日志/windows_10.0.0.21/...
```

如果一个原始包只能确认 `sf/log`，无法区分 VDC 与 aspace，或发现多个候选 IP，则不把它放入 `Other日志`，也不猜 IP；界面显示缺失信息，补齐后通过手动同步重新处理。完全没有 VDI 特征的历史归档沿用 HCI 合并行为。

