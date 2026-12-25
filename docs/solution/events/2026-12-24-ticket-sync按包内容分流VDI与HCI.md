---
status: active
category: solution
audience: developer
last_updated: 2026-12-25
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

组件和端类型不能仅依据文件名、扩展名或少量目录条目作最终分类；下载前的目录探测只用于优化，最终结果以完整解压树和有限内容证据为准。实例目录 IP 遵循采集工具契约：优先使用内层采集包文件名中的 IP，日志内部出现的连接目标 IP 保留在原始目录中，不替换实例目录身份。

所有 VDI 组件统一遵守同一发布契约：平台只增加 `工单/vdi/组件/实例` 前缀；纯 ZIP 包装层可以展开并移除，实际业务目录和文件（例如 `sdxc_client/`、`vdiclient/`）按原始相对层级保留。

## VDI 组件归类规则矩阵

组件归类先使用路径锚点形成候选，再读取有限大小的安装日志、系统标识和环境文件消除歧义。识别结果必须能唯一确定组件、端类型和实例目录；否则进入 `vdi-classification-required`，由人工补充。

| 组件目录 | 端类型/对象 | 主要路径锚点和内容证据 | 目标实例目录 | 备注 |
|---|---|---|---|---|
| `客户端日志` | Windows 客户端 | `vdi-Logs/`、`Windows-Logs/`、`Windows-gp/`、`Environment/`、`clientbefore556/` | `windows_<采集包文件名IP>/` | 有 `Environment`、`vdi-Logs` 等客户端强证据时按客户端处理 |
| `客户端日志` | Linux 客户端 | `client_log/`、`agent_log/`、`bugreport/`、`NetStatus/`；`vdi_install.log` 中有 Ubuntu/Linux、`vdi-linux-client`、`osType` | `linux_<采集包文件名IP>/` | `NetStatus` 同时可能命中 macOS，必须结合内容证据 |
| `客户端日志` | Debian 瘦终端 | `var/log/`，以及 `<用户名>-<IP>-<版本>-<终端SN>` 文件名 | `debian-client_<IP>/` | 文件名 IP 可作为实例目录身份 |
| `客户端日志` | Android 客户端 | `logcat.txt`、`dumpsys/`、`prop.txt`、`kernel/`、`recovery/`、`history_logs/` | `android-client_<采集包文件名IP>/` | 与 Windows 客户端同包时分别形成两个组件批次 |
| `客户端日志` | macOS 客户端 | `CSAgent.log`、`crash/`、`NetStatus/`；内容有 macOS、Darwin 或 `.app` 路径 | `mac_<IP>/` | 只有共享 `NetStatus` 时不能单独判定 macOS |
| `客户端日志` | iPhone 客户端 | `Documents/EasyConn.log`、`Documents/Crash.log` | `iphone_<IP>/` | App Group 原始目录继续保留 |
| `客户端日志` | aPhone 安卓手机客户端 | `sdcard/sangfor/AndroidClient.log` | `aphone_<IP>/` | 与 Android 瘦终端使用不同组件类型 |
| `客户端日志` | TCI 胖终端 | `log/tci.log` | `tci-client_<文件名IP>/` | 文件名 IP 可作为实例目录身份 |
| `虚拟机OS日志` | Windows 虚机 | `VDAgent.log` 是强判据；同时有 `Windows-Logs/`、`Windows-gp/`、`Environment/` 等 Windows 证据时判为 Windows | `windows_<IP>/` | `VDAgent.log` 与 Windows 强证据同时出现时优先判定为 Windows 虚机 |
| `虚拟机OS日志` | Linux 虚机 | **存在 `VDAgent.log` 且没有 Windows 强证据时直接判为 Linux 虚机**；也可结合 `usr/local/sangfor/vdi/log/`、`agent_log/`、`client_log/` | `linux_<IP>/` | 该规则优先解决 Linux 客户端与 Linux 虚机共享 `agent_log/client_log` 锚点的歧义 |
| `VDC日志` | VDC 服务端 | `sf/log/`、`app/appversion`、`etc/runtime/`、`var/log/` | `vdc_<IP>/` | `sf/log` 与 aspace 共享时需要其它强锚点 |
| `SBC服务器日志` | SBC 服务端 | `sflogs/rapp/`、`sflogs/xdesk/`、`sbcv1before556/`、`xdesk/` | `sbc_<IP>/` | `xdesk` 与 PC 纳管服务端共享时不能单独判定 |
| `PC纳管服务器日志` | PC 纳管服务端 | `sflogs/xdesk/`、`devicelog/`、`xdesk/` | `pc_<IP>/` | 与 SBC 候选冲突时转人工 |
| `IOM日志` | IOM 服务端 | `home/iomlog/`、`iomlog/`、`boot.log` | `iom_<IP>/` | `home/iomlog` 发布后保留原始业务层级 |
| `aspace日志` | aspace 服务端 | `sf/log/`、`sf/cache/`、`var/log/` | `aspace_<IP>/` | 仅命中 `sf/log` 时不能与 VDC 混淆 |
| `Other日志` | 无法归入已知组件的资料 | 没有可靠组件锚点 | `Other日志/` | 不作为自动归类结果；需要人工明确选择 |

### Windows 客户端与 Windows 虚机的判定优先级

```text
存在 VDAgent.log，同时存在 Windows-Logs/Windows-gp/Environment
  -> Windows 虚机：虚拟机OS日志/windows_<IP>/

存在 VDAgent.log，但没有 Windows 强证据
  -> Linux 虚机：虚拟机OS日志/linux_<IP>/

不存在 VDAgent.log，但存在 Environment + vdi-Logs/Windows-Logs/Windows-gp
  -> Windows 客户端：客户端日志/windows_<IP>/

两类强证据同时出现且无法区分来源
  -> vdi-classification-required，人工确认
```

`vmtools/` 单独出现不能把整份包直接判为 Windows 虚机；`vdi-Logs/` 单独出现也不能把整份包直接判为 Windows 客户端。最终判断要结合强文件、包来源、端类型和实例信息。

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

如果一个原始包只能确认 `sf/log`，无法区分 VDC 与 aspace，或采集包文件名没有唯一实例 IP，则不把它放入 `Other日志`，也不猜 IP；界面显示缺失信息，补齐后通过手动同步重新处理。日志内部的其他 IP 不改变实例目录身份。完全没有 VDI 特征的历史归档沿用 HCI 合并行为。

## 归类歧义的人工接续

共享路径（例如客户端 Linux 与 macOS 都可能出现的 `NetStatus`）只用于形成候选。ticket-sync 会读取有限大小的安装日志和系统标识文件，按确定性证据消除候选；回执记录 `classificationEvidence`。证据不足时，任务快照返回候选组件、端类型、IP 和证据，管理台显示“人工归类”入口。管理员补充组件、端类型和 IP 后提交原有同步任务，服务复用本地归档的断点续传文件，按人工规格生成映射并发布到 `vdi/`。人工规格无法应用时仍保持失败，不覆盖既有材料。

## 评审补充：上传来源门禁与双侧多批次合并

本次评审确认以下业务边界：

- 只有“客户端自动收集并自动上传”的 HCI 归档允许进入自动巡检队列。
- HCI 手动收集后上传、VDI 手动收集后上传、来源未知或来源元数据不可用的归档，均不能被自动巡检拉取，只能由管理员手动同步。
- 上传来源必须读取日志服务器记录的 `upload_source`、`archive_bind_key`、`task_id`、归档路径、大小、mtime 和 SHA-256 等来源事实，不能用包名或内容猜测上传方式。
- HCI 和 VDI 都支持同一工单的多批次合并。后续批次可以追加其它组件；同一组件同一实例再次收集时，同路径使用新批次覆盖，新增路径继续保留，旧文件进入批次快照。

### 上传来源门禁

| 上传来源 | 内容类型 | 自动巡检 | 人工同步 |
|---|---|---:|---:|
| 客户端自动收集并自动上传 | HCI | 允许 | 允许 |
| HCI 手动收集后上传 | HCI | 禁止 | 允许 |
| VDI 手动收集后上传 | VDI | 禁止 | 允许 |
| 来源未知或来源元数据不可用 | HCI/VDI | 禁止 | 允许 |

来源未知时自动巡检必须 fail-closed。人工同步是管理员对该归档的明确处理授权。

### HCI/VDI 多批次合并

```text
第一次只收集客户端日志
  -> 发布 vdi/客户端日志/<实例>/...

第二次补传 VDC、SBC 或 Guest 日志
  -> 追加到同一工单的 vdi/对应组件目录

同一组件、同一实例第二天再次收集
  -> 相同相对路径使用新文件
  -> 新增相对路径继续保留
  -> 被覆盖文件进入 .batches/<批次号>/ 快照

最终结果
  -> 工单材料是所有已发布批次的并集
```

## 评审版详细流程图

```mermaid
flowchart TD
    A["日志服务器归档目录<br/>/sf/log/<工单号>/<工单号>.zip<br/>或 <工单号>-<时间戳>.zip"]
    A --> B["自动巡检每 30 秒发现归档<br/>读取归档清单和上传来源元数据"]
    A --> C["管理台人工点击手动同步<br/>POST /ticket-sync/jobs"]

    B --> D["查询上传来源事实<br/>upload_source、archive_bind_key、task_id、路径、大小、mtime、SHA-256"]
    C --> E["创建 manual 任务<br/>人工操作就是同步授权"]
    D --> F{"来源是否明确"}
    F -->|"客户端自动收集并自动上传"| G["允许进入自动同步候选<br/>自动收集 HCI"]
    F -->|"HCI 手动上传"| H["自动巡检跳过<br/>等待人工同步"]
    F -->|"VDI 手动上传"| H
    F -->|"来源未知/元数据失败"| H
    G --> I["auto 任务入队"]
    E --> J["manual 任务入队"]

    I --> K["列出该工单全部归档<br/>不只取最新包"]
    J --> K
    K --> L["plan_pending<br/>mergedArchives + routedArchives + baselineArchives"]
    L --> M{"是否存在未处理归档"}
    M -->|"否"| N["ready：已是最新"]
    M -->|"是"| O["逐包处理<br/>旧批次先处理，新批次后处理"]
    O --> P["磁盘水位检查"]
    P --> Q["rsync/SSH 拉取到 .tmp/archives<br/>保留断点续传文件"]
    Q --> R["递归解压"]
    R --> S{"是否为纯 ZIP 包装层"}
    S -->|"是"| T["展开并移除压缩包装层<br/>不发布包装目录名"]
    S -->|"否"| U["保留业务目录<br/>继续识别"]
    T --> V["完整解压树"]
    U --> V

    V --> W{"内容类型"}
    W -->|"HCI"| X{"任务来源是否允许处理 HCI"}
    X -->|"auto + 客户端自动上传"| Y["HCI 合并"]
    X -->|"manual"| Y
    X -->|"auto + 来源不符合"| Z["停止自动发布<br/>转人工处理"]
    Y --> Y1["以 hci/ 为基线构建 staging"]
    Y1 --> Y2["同路径新批次覆盖<br/>其它路径全部保留"]
    Y2 --> Y3["保存 collection-batches"]
    Y3 --> Y4["原子发布到工单/hci/"]

    W -->|"已整理 VDI 整包"| AA{"是否为 manual 任务"}
    AA -->|"否"| Z
    AA -->|"是"| AB["以 vdi/ 为基线构建 staging"]
    W -->|"VDI 组件原始包"| AC["路径锚点形成候选<br/>读取 OS/安装日志证据"]
    AC --> AD["确定组件、端类型、实例目录身份<br/>实例目录优先使用采集包文件名 IP<br/>日志内部 IP 原样保留"]
    AD --> AE{"信息是否唯一"}
    AE -->|"否"| AF["vdi-classification-required<br/>返回候选、缺失字段和识别证据"]
    AE -->|"是"| AG["只增加工单/vdi/组件/实例前缀<br/>保留 sdxc_client、vdiclient 等原始业务根目录"]
    AG --> AB
    AB --> AH["VDI 合并<br/>追加组件/实例批次"]
    AH --> AI["同路径新批次覆盖<br/>其它文件继续保留"]
    AI --> AJ["保存 .vdi-batches.json<br/>保存被覆盖文件快照"]
    AJ --> AK["原子发布到工单/vdi/"]

    AF --> AL["管理台显示人工归类入口<br/>管理员补充组件、端类型、IP"]
    AL --> AM["重新提交 manual 同步<br/>复用 .tmp/archives 断点续传"]
    AM --> O

    Y4 --> AN["更新 .sync-meta.json<br/>mergedArchives/routedArchives"]
    AK --> AN
    AN --> AO["任务 ready"]
    AO --> AP["维护任务<br/>保留期、容量、水位、陈旧 .tmp"]
    AP --> AQ["HCI 清理只删除 hci/及 HCI 记账<br/>VDI 内容和 VDI 快照保留"]
```

## 评审结论

1. 自动同步只处理明确的客户端自动上传 HCI 归档；所有人工上传归档必须手动同步。
2. HCI 和 VDI 都支持多批次合并，VDI 不是一次性发布目录。
3. VDI 只增加 `工单/vdi/组件/实例` 前缀，前缀之后保留原始业务目录和文件层级。
4. 纯 ZIP 包装层可以展开并移除，`sdxc_client/`、`vdiclient/` 等业务根目录不能剥离或改名。
5. 同一工单后续批次不能清空其它组件；同路径覆盖必须保留旧批次快照。

