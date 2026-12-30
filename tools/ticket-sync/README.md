# HCI 工单日志同步服务（ticket-sync）

宿主机常驻服务：把日志源服务器上的工单归档（`<工单号>.zip` 或带时间戳的同工单归档）通过 SSH 拉回、
逐层解压，按包内内容识别为 HCI 或 VDI，再分别发布到 `/sf/tickets/<工单号>/hci/`
或 `/sf/tickets/<工单号>/vdi/`，供 DSH 诊断工作台通过 hostPath 只读挂载使用。

日志服务器上的 HCI 归档既可能由平台“日志收集”客户端上传，也可能由工程师直接运行 `acli log_collect create` 后人工上传。同步只依据远端工单归档和已合并身份，case-service 任务记录不是同步前提。case-service 可能自动补录 `task_source=manual_log_server` 的人工归档，表中的空模块是“参数未知”。仅在补录任务与远端归档的路径、大小、mtime 对应时标记单包来源；否则保持未知，日志仍可用于按实际内容取证。

> 设计文档：`docs/solution/events/2026-10-23-工单日志宿主机同步服务.md`
> 自动巡检与清理：`docs/task/events/2026-10-29-ticket-sync自动巡检与清理.md`

## 1. 服务介绍

### 1.1 为什么是宿主机服务，不是 k3s 容器

该能力被刻意放在集群之外，作为 systemd 常驻服务运行：

| 判据 | 宿主机服务（本服务） | 容器内服务 |
|---|---|---|
| 写 `/sf/tickets` | 本地路径直接写 | 需 hostPath 挂到该容器 |
| 修改生效 | 重启进程，秒级 | 重建镜像 + 滚动更新，分钟级 |
| 工具链 | 宿主 GNU `unzip`/`tar`（支持 `-P`） | 基础镜像决定，可能缺 `-P`/`-Z1` |
| 对现有服务影响 | 零 | 需改 Deployment/镜像/RBAC |

代价是脱离 GitOps（属"宠物"部署），因此**升级通过本目录的部署脚本完成，不走 ArgoCD**。

### 1.2 数据流

```
浏览器 admin-ui /dsh-diagnosis
      │  POST /ticket-sync/jobs  （nginx 反代到宿主机 18080）
      ▼
宿主机 192.168.0.4:18080  hci-ticket-sync（Python + uv + systemd，User=node）
      │
      ├─ 每 30s SSH 扫描 /sf/log 当天归档，本地缺失则自动入队
      ├─ 每 30s 执行一轮清理（保留期 + 磁盘水位 + 幽灵记账 + .trash/.tmp）
      ├─ ① 列出该工单目录内**全部**归档，算出还没合并的那几份
      ├─ ② 逐个 rsync 拉取 → /sf/tickets/.tmp/<工单号>/archives/（失败保留，供续传）
      ├─ ③ 逐个解压到自己的临时目录，再合并进 build/ 树（冲突取最新包）
      └─ ④ 按完整解压树分流：HCI → hci/；已整理或可识别的 VDI 原始包 → vdi/
      ▼
/sf/tickets/<工单号>/  ──hostPath(只读)──►  DSH Pod  /data/tickets/<工单号>/
```

### 1.2.1 同一工单多次采集：全部合并，冲突取最新

5888 归档时为保留历史，同一工单目录里可能出现多份 zip：规范名 `<工单号>.zip`
与 `<工单号>-<YYYYmmddHHMMSS>[-序号].zip`。**每一份都代表一次独立的采集**，
它们在时间范围、目标节点、故障场景上都可能不同，因此设备上的工单目录必须是
所有采集内容的**并集**——只同步最新一份会让早先采集到的日志凭空消失。

合并规则（产品口径，2026-11-12 确认）：

| 情形 | 处理 |
|---|---|
| 同一个相对路径在多个包里都有 | 以**最新**那份为准（判据：包 mtime 大者；mtime 相同则规范名优先） |
| 某个路径只在一部分包里存在 | 全部保留 |
| 最终产物 | `/sf/tickets/<工单号>/hci/` 下每个路径只出现一次的文件唯一结构 |

实现要点：

- **任务开始时列出该工单目录内全部归档**（不受"当天/最近 N 天"窗口限制），
  再按 `.sync-meta.json` 的 `mergedArchives` 算出未合并集合。巡检那条
  "每工单只留最新一份"的视图只用于判断"要不要入队"，不决定拉什么。
- **只拉未合并的包**：以已发布产物为基线做**硬链接克隆**（不复制字节，65 GiB
  也能秒级完成），把新包解压后合并进去。一次新增采集不会让历史包重下。
- **包的身份是 `(mtime, size)`，不是文件名**：5888 重传时会把旧规范名改名成带
  时间戳的名字（mtime 保留），按名字比会把它当新包重拉一遍。
- **合并只替换目录项，不原地写内容**：克隆树与**当前已发布产物共享 inode**，
  而发布是最后一步 rename——原地覆盖会在发布前就改掉用户正在看的日志。
- **失败隔离**：任一包拉取/解压失败时整单失败，**旧产物原样保留**（不会发布半套
  合并结果）；已下载归档留在 `.tmp/<工单号>/archives/` 供 rsync 续传。重试时
  "尚未发布成功"的包会重新拉取——合并中间态不跨任务复用，避免脏树。
- **单个坏包不拖死整单**（2026-12-01）：同一工单目录里常常同时躺着"某次采集中断
  留下的残包"和后来补采的完整包。逐包解压时，某份顶层归档若 `archive-corrupt`
  且一条都没解出，只跳过该包并继续合并其余归档；只有**全部**包都解不出来才判
  整单失败（此时仍用首个坏包的原始错误收尾，绝不发布空产物）。被跳过的包记进
  `mergedArchives`，下一轮不再重复拉取；源端修复后包的 `(mtime, size)` 变化，
  会重新进入待合并集合。产物成功发布时，`job.message` 会明确写出哪些归档损坏、
  其内容不在产物中。
  - 只降级 `archive-corrupt`：密码错、磁盘不足、超配额属于环境问题，换一个包
    也一样，必须整单失败。
  - 拉取后还会核对本地字节数与远端声明体积（rsync 退出 0 也查）：残片立刻删除、
    从零重拉，避免把"本地只拉到半截"误判成"源端坏包"。
- 升级兼容：改造前发布的目录没有 `mergedArchives`，无法判断历史包是否已合并。
  自动任务默认**只合并"升级后新增"的包**，其余记为 `baselineArchives`（不能因为
  升级首轮就把几百 GiB 历史包全拉一遍，2026-11-01 的 766 GiB 事故）；手动
  `POST /jobs` 代表用户"要全部内容"的判断，会回填 baseline。需要存量工单也自动
  补齐时置 `TICKET_MERGE_BACKFILL_LEGACY=true`（盘量代价由运维在窗口期决策）。

### 1.3 目录契约

```
/sf/tickets/
├── <工单号>/                 工单容器（DSH 直接选这一层）
│   ├── hci/                  ticket-sync 解压并合并的 HCI 采集内容
│   ├── vdi/                  人工合入的 VDI 组件与虚拟机 OS 日志
│   └── .sync-meta.json       HCI 同步事实：completedAt / bytes / files / hasLogs
│                             + remoteMtime / remoteSize（这份产物对应的远端版本）
│                             + mergedArchives（已合并进产物的包）
│                             + baselineArchives（升级前历史包，未自动回填）
├── .tmp/<工单号>/            合并中间态：archives/（下载件，供续传）+
│                             build/（合并树，发布后消失）+ extract/（逐包解压）
└── .ticket-sync.db           SQLite：任务历史 + 产物用量 + 墓碑 + 清理流水
```

- ticket-sync 对 `hci/` 负责同步、替换和清理；对 `vdi/` 只追加日志服务器识别出的远端 VDI 批次，重同步、容量淘汰、过期清理和手动删除 HCI 副本均保留已有 VDI 内容。容量与日志可用性仍只统计 HCI 内容。替换 HCI 时将旧树暂存到 `.tmp/.publish-backups/<工单号>-hci`，切换失败回滚，进程启动时恢复中断的切换并清理已完成发布的旧树。
- 日志服务器上的每份归档先完整解压再按内容识别：含 `log_list.json`/`collect_record.txt`/`sp_*` 的归档按 HCI 合并；根为 `vdi/` 的归档按已整理 VDI 合入；命中 VDI 组件锚点且能唯一确认组件、端类型和实例 IP 的原始包，按现有映射合入 `vdi/`。两类特征同时出现或组件、实例信息不唯一时进入 `vdi-classification-required`；完全没有 VDI 特征的历史归档沿用 HCI 合并行为。
- VDI 原始包的共享路径只产生候选，服务会读取有限大小的 OS/安装标识文件消除端类型歧义。客户端实例目录优先使用采集工具内层归档文件名中的 IP；日志内部的 IP 作为原始内容路径保留。服务把 `classificationEvidence` 写入批次回执。仍无法确定时，任务返回候选组件、端类型、IP 和证据；管理台可打开“人工归类”，补充信息后复用断点续传重新发布，不需要重新从日志服务器下载。
- 所有 VDI 原始日志组件统一使用同一目录契约：只在工单、组件和实例目录前加平台前缀，前缀之后保留原包解压后的业务目录和文件层级；纯 ZIP 包装层会剥离，`sdxc_client/`、`vdiclient/` 等业务根目录不会剥离或改名。
- `hci/` 与 `vdi/` 仍是两条独立产线：HCI 重同步和清理不删除 VDI；远端 VDI 批次写入根目录 `routedArchives` 与 `vdi/.vdi-batches.json`，保存远端包身份、批次号及原始成员到目标路径的映射，避免纯 VDI 工单被自动巡检重复下载。
- 升级前平铺在工单根目录的 HCI 产物，在下一次同步时迁入 `hci/`；即使没有新增归档也会迁移。迁移过程中保留 `vdi/`。
- 多次 HCI 采集的每份归档在 `hci/.collection-batches/<mtime微秒>-<字节数>/` 留存本包的 `log_list.json`、`collect_record.txt` 与 `source.json`。原清单缺失或超过保留上限时，`source.json` 明确记录状态。DSH 默认盘点跳过快照目录，需核对旧批次时按确切路径读取。当前发布树仍以较新归档覆盖同名业务日志。
- 配置 `TICKET_COLLECTION_INTENTS_URL` 为 case-service 的 `/internal/log-collect/admin/tasks` 基础路径，并配置匹配平台 `INTERNAL_API_TOKEN` 的 `TICKET_COLLECTION_INTENTS_TOKEN` 后，ticket-sync 每次同步向 case-service 查询该工单已保存的任务，写入 `hci/.collection-tasks.json`。本地 Compose 将 case-service 仅映射到宿主回环地址 `127.0.0.1:18001`；K3s 部署填宿主机可达的内部服务地址。任务的 `modules`、`task_source`、日期、节点范围和自定义场景快照保留原始记录；接口暂不可用时保留上次成功取得的记录。任务与具体归档之间未有稳定标识时，关联仍标为待核。
- 直接运行 `acli log_collect create` 的人工采集可登记原始参数，随后手动同步或自动发现归档时与平台任务一同合入 HCI 工单。示例：`python3 -m app.collection_intents --root /sf/tickets --ticket Q2026010100001 --task-id manual-1 --modules vm_start,network,storage --date-from 2026-12-10 --date-to 2026-12-11 --ips 10.0.0.1 --vm-ids 123 --archive-name Q2026010100001.zip`。在宿主安装目录下使用 `./.venv/bin/python -m app.collection_intents`。未填写归档名时保留任务参数，归档归属待核。平台接口暂不可用时，已取得的平台记录和新增人工记录仍同时保留。
- DSH 配置 `DSH_TICKET_SYNC_LEASE_URL` 与 `DSH_TICKET_SYNC_LEASE_TOKEN` 后，读取 HCI 工单前向 ticket-sync 申请最长两小时的调查租约。读取时每分钟续租；租约有效期间自动保留期和容量清理跳过该工单。ticket-sync 用 `TICKET_LEASE_TOKEN` 校验请求，两端令牌必须一致。清理与续租串行，以免新租约和删除交错。Compose 的 dsh-offline 提供 URL 与令牌环境变量；Helm 可通过 `dsh.skills.env` 注入相同变量。令牌与 URL 未配置时保持现有离线取证能力，并在上线核对中标明租约保护未启用。

### VDI 人工上传与材料状态

支持工程师将 VDI 资料传到本机普通目录后，使用本机命令提交一个组件批次。例如来源目录内含本次 VDC 日志时执行：

```bash
python3 -m app.vdi_upload --root /sf/tickets --ticket Q2026010100001 --component VDC日志 --source /path/to/vdc-logs --batch-id vdc-20261213-1
```

宿主安装后从 `~/.local/share/hci-ticket-sync` 目录执行 `./.venv/bin/python -m app.vdi_upload`，参数相同。

可加 `--collected-at 2026-12-13T10:00:00+08:00`、`--instance vdc-node-1`、`--window-start` 和 `--window-end` 登记来源及故障窗口，时间必须带时区。批次号同工单不可重复。命令先校验来源中的普通文件和符号链接，按默认 250 GiB 剩余空间水位检查，再在 `.tmp/.vdi-staging/` 构建合并树，整批发布到 `工单/vdi/`。成功后输出含文件数、字节数、SHA-256 和上传时刻的 JSON 回执，完整批次保存在 `vdi/.vdi-batches.json`。每批原件通过硬链接保留在 `vdi/.batches/<批次号>/`，供覆盖后按清单中的 `snapshotPath` 回读；首次覆盖未登记的旧文件时原件保留在 `vdi/.batches/_legacy/`。常规盘点隐藏这些快照以免重复计证。复制失败或来源无文件时保持旧版 VDI 目录。提交期间应由该命令独占同工单 VDI 写入，旧式直接复制的文件可被发现，但没有批次回执。不同部署的安全水位可用 `--min-free-bytes` 调整。

管理端“日志收集”页面还提供“上传 VDI”入口：填写工单号并选择压缩包后，浏览器以原始二进制流调用 `POST /ticket-sync/vdi-upload?ticket_id=<工单号>`。压缩包必须以 `vdi/` 为根目录，可为 zip、tar、tar.gz、tgz、tar.xz 或 tar.bz2；服务端逐文件校验路径、链接和大小后，原子合入或创建 `工单/vdi/`，不会删除已有 HCI 或 VDI 批次。上传回执会写入同一套 `.vdi-batches.json` / `.vdi-summary.json`，后续 HCI 自动同步只替换 `工单/hci/`，沿用并保留该工单容器及 `vdi/` 内容。

同一入口的“组件原始日志包”模式接收已有采集工具的包。页面选择八大类组件，客户端再选八种端类型，虚拟机 OS 再选 Windows/Linux。首次以 `preview=true` 和 `import_spec` 上传原包，接口返回匹配路径和实例分组，原包在服务端暂存一小时。填写实例 IP、VMID、用户名和计算机名后调用 `POST /vdi-import-commit` 提交预览凭证与实例信息；多实例包逐组填写。服务端重新校验暂存原包，按已知路径识别组件，将成员映射到标准实例目录；找不到对应组件的已知路径或多个来源映射同一目标实例时拒绝发布。回执记录原包成员到发布路径的映射。提交成功后删除暂存原包。

Windows 客户端和 Windows 虚拟机原包如果包含日志工具生成的 `Environment/ipconfig.txt`，预览阶段会自动提取 IPv4 并回填实例 IP。`Environment/set.txt` 与 `Environment/route.txt` 作为补充来源，预览同时显示候选 IP 和来源文件，用户可以修改自动回填值。

`debian-client`、`android-client` 和 `tci-client` 的原始收集包如果按 `<VDI用户名>-<IP>-<客户端版本>-<终端SN>` 命名，预览优先从文件名提取 IP，并将来源显示为“文件名”。文件名没有有效 IP 时再回退到包内日志文件识别。

Linux 客户端和 Linux 虚拟机工具 `VdiIntegrityCheck2.0.sh` 生成的 `host/network/ip_addr.txt`、`host/network/ifconfig.txt` 和 `host/network/ip_route.txt` 会在预览时作为 IP 来源。macOS `VdiIntegrityCheck.bin` 当前没有单独的网络信息文件或带 IP 的输出包名，只有包内日志出现明确网络地址时才会自动给出候选，否则需要手工填写。

组件原包模式可一次选多个压缩包，也可继续追加。每个包独立选择组件和端类型；同类包可批量设置类型，实例字段仍逐包填写。页面逐包预览、按顺序发布到同一工单，成功与失败状态分别保留。失败包可在原页面重试，已发布包不会重复提交。每个包使用独立批次回执，整个选择集合不作为一个原子事务。

管理端的 VDI 整包上传与组件原包预览使用持久化分片会话：`POST /vdi-upload-sessions` 按工单、文件名、大小和文件指纹恢复已有会话，返回已收分片序号；浏览器只向 `PUT /vdi-upload-sessions/{session_id}/chunks/{index}` 补传缺失分片，最后调用 `POST /vdi-upload-sessions/{session_id}/complete`。单片 8 MiB，服务端记录每片 SHA-256，完成前逐片复核，再调用原有目录校验与原子发布。分片会话保留 24 小时供浏览器重试和服务重启后续传，超龄会话由维护轮次清理。组件原包完成后沿用一小时有效的预览凭证，确认实例信息后调用原有 `/vdi-import-commit`。

VDI 压缩包的路径规则：绝对路径、路径穿越、反斜杠路径、符号链接、设备文件和其它特殊文件会拒绝；顶层普通文件必须位于 `vdi/` 下。macOS 压缩元数据 `__MACOSX`、`.DS_Store`、`._*` 会跳过，不写入产物；`vdi/` 下其它隐藏文件（例如 `.sangfor.*`）按普通日志文件保留。

HCI 原始 acli 包缺少 Guest 系统资料时，管理端“上传 HCI 虚机日志”可一次选多个压缩包。每个包以 `hci/` 为根，下面只能包含 `windows_<VMID>_<IP>/` 或 `linux_<VMID>_<IP>/`，单个包也可包含多台虚机。`POST /ticket-sync/hci-guest-upload?ticket_id=<工单号>` 按文件流接收，校验目录与成员类型后发布到工单 `hci/`，并在工单隐藏目录 `.hci-guests/` 保存活跃版本和批次快照。HCI 自动同步发布前持同一工单锁重新叠加该活跃版本，因此先上传 Guest、后同步 acli 包，以及同工单增量同步均保留这些资料。多个浏览器文件顺序上传，每个文件有独立回执；失败时界面显示已完成数量，剩余文件可重试。原始压缩包只保留指纹和文件快照，不保留完整 ZIP。

`GET /materials` 和 `GET /materials/{ticketId}` 分别返回全部及单工单的 HCI、VDI 来源可用性。VDI 状态区分 `committed`、`unregistered` 和 `absent`。`GET /artifacts` 在原有 HCI 同步字段之外附带 `materials`，供管理端同时展示两侧材料。材料需求由 DSH 按问题判断，来源存在和故障窗覆盖由具体取证确认。
- `.tmp` 以点开头，文件选择器默认不展示。
- **不再有 `.trash` 回收站**：旧版本在发布时直接删除。原件始终留在日志源服务器
  `/sf/log` 上并有独立备份，需要旧版本时重新同步一次即可；留一份"可回退"
  只会白占几十 GiB，且这份占用不在容量记账里（2026-11-12 磁盘写满的隐性来源之一）。
  升级前遗留的 `.trash` 目录会被每轮清理；若条目中含人工 VDI 资料，则保留并记录日志，供人工恢复。
- `<工单目录>/.sync-meta.json` 是**清理与容量判断的唯一事实来源**：`completedAt` 决定保留期、
  `bytes` 免去每日全盘统计、`hasLogs` 决定容量淘汰顺序。目录 mtime 只在没有
  meta 的历史目录上兜底——它会被外部写操作改写，不能作为判据。
- 它同时是**合并进度的唯一事实来源**：`mergedArchives` 记已合并的包身份，
  `baselineArchives` 记"有意没回填"的历史包。下一次任务据此算出还缺哪几份，
  不依赖目录内容比较（那是 44 万文件级的全盘遍历）。

### 1.4 任务状态机

```
queued ──► fetching ──► extracting ──► ready
   │           │            │
   └───────────┴────────────┴──► failed
   │
   └──► cancelled

ready ──(保留期到期 / 磁盘水位淘汰)──► cleaned
```

- `cleaned` 不是失败：产物被清理掉了，但原件仍在日志源服务器上，重新 `POST /jobs`
  即可恢复。必须单独一个阶段——删除后从列表里凭空消失，用户就无法区分
  "从没同步过"和"同步过但被清掉了"。`/artifacts` 会回传 `cleanedAt` 与
  `cleanupReason`，界面标签为「已清理」。

- 同一工单串行：重复提交返回 `409 job-running`。
- **并发闸门只约束自动任务**（`TICKET_CONCURRENCY`，默认 `2`）。手动任务代表用户
  当下的一次显式判断，**立即开始、不排队**：一轮巡检入队 5 个 60 GiB 级的包之后，
  用户点击"同步日志"仍会马上进入 `fetching`，不必排在队尾等两批跑完。
  - 代价必须说清：并发上限不再是全局硬上限。N 个用户同时点 N 个不同工单，就是
    N 个 rsync 同时跑。"2 并发 × 65 GiB"的磁盘余量假设只覆盖自动路径；
    `TICKET_MIN_FREE_BYTES`（磁盘红线）与 `TICKET_MAX_EXTRACT_BYTES`（展开上限）
    仍然对两条路径一视同仁，是不会被绕过的硬护栏。
  - 可观测：`/metrics` 的 `ticket_sync_active_jobs_origin{origin="manual"|"auto"}`
    单独暴露，任务日志带 `origin=`，SQLite `jobs.origin` 可回溯。
- 任务来源落库（`jobs.origin`，`auto` / `manual`）：重启后 `/artifacts` 仍能回答
  "这个任务是人工点出来的吗"，也是排查"没人点过却自己跑起来"的第一分岔点。
- 任务状态落 SQLite（`<产物根>/.ticket-sync.db`），重启后 `/jobs`、`/artifacts` 仍能查到历史。
  重启时遗留的 `queued/fetching/extracting` 会被改写为 `interrupted`——它与 `failed`
  必须区分：前者重新触发通常就能成功，后者才需要排查日志源。
- `.tmp` 半成品**不再在启动时无差别清空**：目录按工单号固定，保住已下载的归档
  才能让 `rsync --partial` 跨重启续传。只有超过 2 小时（`STALE_WORKSPACE_SECONDS`，
  与 unit 里 `ExecStartPre` 的 `-mmin +120` 对齐）未更新的残留会被回收；
  正在下载的目录 mtime 一直在刷新，不会被误删。
- publish 返回之后「本次同步成功」就是既成事实：之后的写 meta、记账都属于收尾，
  任一步失败只追加告警、状态保持 `ready`。若改判成 `failed`，用户点重试会把
  几十 GiB 的包完整重拉一遍。
- **一次任务 = 合并 N 个包**：`currentArchive` 是当前正在处理的包，
  `totalBytes` 是本轮待拉取各包体积之和，`receivedBytes`/`extractedBytes`/`fileCount`
  在包之间累计；`ready` 时 `extractedBytes`/`fileCount` 以**合并后的最终树**为准
  （各包相加会把重复文件算多次）。
- **手动同步已是最新**时直接返回 `ready` 且 `message="已是最新，无新增归档"`，
  不重建目录（重建等于把时间花在无意义的全量重算上）。
- **本批待合并包全是转储**（vmcore 等）：已有产物时把它们记入 `mergedArchives`
  后返回 `ready`（避免每轮巡检反复探测同一批转储）；没有产物时仍按
  `non-log-payload` 确定性失败，不创建空目录冒充"已同步"。

### 1.5 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/jobs` | 创建手动同步任务（立即开始，不受并发上限/退避/墓碑限制，仅受同工单串行约束），body `{"ticketId":"Q2026102100147"}`，返回 202 / 400 / 409 |
| `GET` | `/jobs/{ticketId}` | 查询阶段与进度（字节、文件数、当前归档、错误码） |
| `GET` | `/artifacts` | 本地工单目录 + 自动/手动任务 + 已清理工单；响应含 `root`（真实产物根目录）与每单 `extractedBytes`（解压后占用）/ `completedAt`（同步完成时刻，来自记账行而非目录 mtime） |
| `GET` | `/cleanup-events?limit=100` | 最近清理动作流水（保留期删除 / 水位淘汰 / 幽灵行对账 / 熔断拒绝 / 手动删除 `manual`）+ 近 24h 汇总 + 当前阈值。条目字段**统一为 camelCase**（`ticketId` / `freeBytes` / `occurredAt`），与本服务其它端点一致；`store` 返回的 snake_case 行在端点内完成转换 |
| `DELETE` | `/jobs/{ticketId}` | 取消任务（已下载归档保留，供下次续传） |
| `DELETE` | `/artifacts/{ticketId}` | **手动删除本地 HCI 同步副本**：取消在跑的任务、把 HCI 产物与工作目录移入 `.trash` 后台清理、删记账行并写 `manual` 墓碑（自动巡检不再拉回）。`vdi/` 保留。返回 204 / 400 / 404；日志源服务器原件不受影响。后续 `POST /jobs` 手动同步成功即清墓碑、恢复正常自动同步 |
| `POST` | `/jobs/{ticketId}/abandon` | **放弃该工单的自动重试**（置终态）：保留产物与历史，手动同步不受影响 |
| `DELETE` | `/jobs/{ticketId}/abandon` | 恢复自动重试（清掉终态与退避记录） |
| `POST` | `/maintenance/pause` | 升级用闸门：拒绝新入队（手动/自动），**不影响在跑任务**；内存态，重启即失效 |
| `POST` | `/maintenance/resume` | 升级脚本异常退出时恢复入队 |
| `GET` | `/health` | 健康、磁盘余量、活跃任务数、入队闸门状态 `paused` |
| `GET` | `/metrics` | Prometheus 文本指标：磁盘余量与**双阈值**、水位熔断次数、幽灵行清理数、近 24h 分类型清理量与释放字节、活跃任务、维护耗时 |

工单号唯一合法形态：`^Q\d{13}$`（`Q` + `YYYYMMDD` + 5 位当天序号）。服务端强制校验，
不接受任何路径分隔符，因此可直接拼进 `/sf/log` 与 `/sf/tickets` 路径。

### 1.6 自动巡检与保留期清理

- 维护协程**首次等待一个周期**（默认 30s），避免启动时与网络/挂载初始化争抢。
- 之后按 `TICKET_AUTO_SYNC_INTERVAL_SECONDS` 发现候选，**分两路而不是按天窗口一刀切**：
  ① 常规扫描只看**当天**归档；② 额外回看 `TICKET_AUTO_SCAN_DAYS`（默认 7）天，
  但**只保留 `retries` 表里有失败记录的工单**。仅当本地目录不存在且没有墓碑时才入队，
  单轮最多入队 `MAX_AUTO_JOBS_PER_SCAN`（5）个，其余顺延到下一轮。
  - **为什么不能按天窗口一刀切**：2026-11-01 把窗口放宽到 7 天后，升级首轮巡检就把
    95 个归档里 57 个**从未同步过**的历史工单全部入队，一次消耗 766 GiB，只能停服止血。
    历史存量不是"漏同步"——客户从未要求同步它们。
  - **为什么要回看**：昨天 23:50 失败、退避到 00:10 的任务，只扫当天就会永久漏掉，
    退避阶梯等于白设。判据用 `retries`（同步意图的证据），而不是"本地有没有目录"。
- **墓碑（`tombstones` 表）**：产物被保留期或容量淘汰删除时写一条
  `(ticket_id, synced_at, removed_at)`。它是"这个工单同步成功过"的唯一证据——
  删掉目录的同时如果把记忆也抹了，扫描就会把远端还在的归档重新拉回来，
  变成"删了又拉"的无限循环。墓碑只挡自动扫描，**手动 `POST /jobs` 不受限制**
  （用户显式点击代表新的判断）；重新同步成功后墓碑被抹掉。过期墓碑按
  `TOMBSTONE_RETENTION_DAYS`（30 天）回收。
- **失败退避持久化**：退避状态落 `retries` 表而不是只存内存。只存内存时重启即
  清零，而每次重试都是完整重拉——一次部署重启就能让几十 GiB 的坏包再拉一遍。
- **远端换包/新增采集会重同步**：本地已有产物时不再一律跳过，而是拿扫描到的
  `(mtime, size)` 与发布时写进 `.sync-meta.json` 的 `remoteMtime`/`remoteSize`
  比对；远端变新或体积变化才算"换了一版"，并同时清掉该工单的失败退避（客户重传
  说明上次失败的原因可能已经消失）。旧实现的 docstring 声称支持远端更新，代码却只
  判断目录存在就 `return None` —— 客户重传修复版永远到不了本地。
  - 这条判据只决定**要不要入队**；入队后真正拉哪些包由 `mergedArchives` 决定，
    所以"新增一次采集"表现为"远端最新包变了 → 入队 → 只合并新包"。
  - 判据幂等：比的是"我上次拉的是哪一版"，不是"完成时间与 mtime 谁大"，同一个
    输入永远给出同一结论，不会因为一次元数据写失败退化成每轮重拉。
  - 历史目录（改造前发布，meta 里没有这两项）一律按"没变"处理：升级首轮绝不能
    因此把存量产物重拉一遍（2026-11-01 的 766 GiB 教训）。
  - 只认"远端变新"方向：即便哪天 rsync 不再保留 mtime，也只会漏判，不会变成
    每轮重拉；体积变化仍然能兜住重传。
  - **终态优先于远端换包**：`retries` 里 failures 到上限（用户点「放弃自动重试」，
    或重试次数真的用尽）时，本地已有产物也不再因远端换包而重同步——否则清掉这条
    记录会连带让 `_note_failure` 的终态护栏失效，人工放弃等于没点。要恢复必须显式
    `DELETE /jobs/{id}/abandon` 或手动 `POST /jobs`（两者都代表人的新判断）。
- **重试有终点**：退避阶梯到 6 小时就不再增长，若不设上限，必然失败的包会永远
  在两小时一次的循环里空转（2026-11-01 实测 6 个工单、12.2 GiB），并让 7 天宽窗口
  永久开着。现在累计失败 `MAX_RETRY_ATTEMPTS`（6）次即转终态；**确定性失败**
  （`non-log-payload`、`bad-password`、`too-large`、`quota-exceeded`、`invalid-ticket-id`、
  `not-found`、`archive-corrupt`）第一次就转终态，不浪费重试额度。
  `archive-corrupt` 属于"数据事实"：源端压缩流被截断时，重拉多少次都是同一份坏数据
  （实测 `Q2026102802029` 的 zip 能过 `unzip -t`、两端 md5 一致，但内层 gzip 流在
  1 GiB 边界截断）。终态只约束自动扫描，手动
  `POST /jobs` 永远放行，`job.message` 会追加"已停止自动重试，可手动重试"，
  `/artifacts` 的 `retry.exhausted` 为 `true`。
- **放弃自动重试必须走接口，不要直接改库**：`retries` 表只是镜像，内存才是运行态
  权威——2026-11-02 实测 `sqlite3 update retries set failures=6` 被运行中进程下一次
  写入覆盖回 4，只能停服改库再启动。`POST /jobs/{ticketId}/abandon` 同时改内存与库，
  不需要停服；`DELETE` 同路径恢复自动重试。已处于终态的工单不会再被后续失败改写。
- **宽窗口补扫按 5 分钟节流**（`DEEP_SCAN_MIN_INTERVAL_SECONDS`）：只要 `retries`
  非空就启用 7 天窗口，而巡检是 30 秒一轮，不节流就退化成每 31 秒 ssh 遍历一遍
  近百个归档（远端 `/sf/log` 有 1060 个目录）。单轮入队上限只挡入队，挡不住遍历。
- **清理频率是每轮巡检（默认 30 秒），不是每天一次**。旧实现用
  `if last_cleanup_date != now.date()` 把清理绑在"跨天"上，结果一天只有 00:06 那一次
  淘汰：白天涌入的几百 GiB 无人管，直到把与 k3s 共享的 2.1T 盘写满、kubelet 把整栈
  （含可观测栈自己）驱逐——2026-11-12 16:18 那次全栈中断 36 分钟。
  每轮的动作顺序固定，且前一步是后一步的前提：
  1. **幽灵行对账**：删掉"记账有行、磁盘无目录"的 `artifacts` 行（只做 `is_dir()`，
     成本可忽略）。不清的话，程序外删除会让记账虚高——实测 41 行幽灵记账合计 577 GiB
     （DB 说 1467 GiB、磁盘只有 889 GiB），下一轮淘汰会按虚高总量**多删真实产物**。
  2. **回收站清空**：清理历史遗留的 `.trash` 条目；含人工 VDI 资料的条目保留并记录日志。
  3. **`.tmp` 陈旧回收**：超过 2 小时未更新的半成品（跳过正在同步的工单，否则会
     毁掉 rsync 续传与当前合并树）。
  4. **保留期删除**：超过 `TICKET_RETENTION_DAYS`（默认 3）天的 `Q\d{13}/hci` 产物，
     跳过 `.tmp`、非工单目录和正在同步的工单。判据是 `completedAt`。
  5. **容量 / 水位淘汰**：见 1.6.1。

  第 2、3 步必须排在第 5 步之前：`.trash` 与超龄 `.tmp` 都是可再生数据，先释放它们，
  才轮得到删除用户可能还要用的已发布产物。
  每一步的删除动作都写进 `cleanup_events` 表（工单号、字节数、**动作当时的磁盘余量**、
  依据），并可通过 `GET /cleanup-events` 查询。清理是唯一会无声删除用户数据的路径，
  没有流水就无法回答"我的日志去哪了"。
- **对账必须先于过期判断**：历史目录的 meta 只有 bytes/hasLogs、没有 `completedAt`，
  此时只能回退目录 mtime；而 mtime 会被 DSH 往产物里写报告、人工 touch 刷新，
  直接拿它当完成时间，一份老产物每天都会被算成"刚同步完"，永远不满足保留期
  （`Q2026102101911` 是 10-21 的包，10-30 被刷新后 64.3 GiB 一直没回收，
  `ticket_sync_expired_removed_total` 恒为 0）。所以启动首轮与之后每 10 分钟的
  重量对账会把当时的 mtime 固化成显式 `completedAt`，此后再被写入也不再漂移。
- `completedAt` 只接受 `(0, now+5min]` 区间内的数值：`true` 是 int 子类、
  会被当成 1970 年而误删，`0` 同理，未来时间则永远不会过期，一律按缺失处理。
- 产物用量记在 SQLite 的 `artifacts` 表。重量对账（每 10 分钟）只处理"目录 mtime 变过
  **或判据尚未固化**"的工单，其余跳过。跳过前仍读一次 meta（几十字节的小文件），因为
  "`completedAt` 有没有固化"本身就是判据——第一版补丁把它漏在跳过条件之外，
  结果存量的 mtime 从上次对账起就没再变过，被直接跳过，37 个目录 0 个被固化。
  真正昂贵的体积扫描仍只在 mtime 变化时进行，容量判断由 SQL 聚合完成。
  正在同步的工单本轮跳过，但仍算"见过"，否则末尾的 `known - seen` 会把它
  刚写好的记账行删掉。
- 淘汰顺序为**先非日志载荷、再最旧优先**：一个 65 GiB 的 dump 工单不该挤掉多个
  可用日志工单。
- 容量与保留期两条路径都是**阻塞 IO，必须在线程池里执行**。2026-10-31 00:00:07–00:03:35
  的实测事故就是同步遍历 550 GiB 把事件循环钉死，期间所有 HTTP 请求排队。
  改动后维护耗时会写进 `/metrics` 的 `ticket_sync_maintenance_duration_seconds`。
- **体积重算（`reconcile_artifacts`）单独降频到 10 分钟**：它要补写历史目录的 meta、
  重算 `bytes`，冷缓存下扫 44 万文件要数分钟，绝不能挂在 30 秒的循环上。准确性由
  每轮的幽灵行对账兜住。
- 扫描失败只记日志，不中断服务，下一轮自动重试。

### 1.6.1 磁盘水位双阈值（软淘汰 / 硬熔断）

**唯一可信的判据是磁盘剩余空间**。产物记账、保留天数都是代理指标：记账会漂移
（见幽灵行），`.tmp` 里在途的归档与解压产物根本不在记账范围内。2026-11-12 的
根因就是"按记账做容量控制"，而记账从未反映真实水位。

| 阈值 | 变量 | 默认 | 语义 |
|---|---|---|---|
| 软阈值（主动淘汰） | `TICKET_EVICT_FREE_BYTES` | **400 GiB** | 余量低于它就删最旧产物，删到回升至阈值之上 |
| 硬阈值（熔断拒绝） | `TICKET_MIN_FREE_BYTES` | **250 GiB** | 余量低于它直接拒绝新任务，**一个字节都不写** |
| 差额 | — | **150 GiB** | 让"淘汰"先于"熔断"发生 |

反推依据（每一项都可复算）：

1. kubelet 驱逐线：`nodefs.available` 阈值实测 114,853,190,729 B ≈ **107 GiB**。
   跌破它同节点 Pod 被批量驱逐，这是绝对不能碰的地板。
2. 单任务峰值写入：归档上限 20 GiB（实测最大 27 GiB，按 30 计）+ 单层解压增量
   ≤ 60 GiB ⇒ 约 **90 GiB**。
3. 硬阈值 = 107（地板）+ 90（峰值）+ 53（安全边际）≈ **250 GiB**。
4. 软阈值 = 250 + 150（一轮淘汰要能腾出 1.5 个任务的空间）≈ **400 GiB**。

**两条阈值的关系在启动时强制校验**（`config._validate_waterline`）：软阈值必须严格
大于硬阈值，否则服务直接起不来。理由：两者反了不会在运行时报错，只会表现成
"每次都失败、清理永远来不及"，现场只能靠人工读 journal 才发现。同理
`TICKET_RETENTION_DAYS` 必须大于 `TICKET_MIN_KEEP_DAYS`，否则容量淘汰会抢在保留期
之前删完，保留期永远删 0 个（实测 `ticket_sync_expired_removed_total` 恒为 0）。

水位闸门落在三个位置，全部在**写入之前**：

| 位置 | 阶段标识 | 说明 |
|---|---|---|
| 任务开始 | `stage=start` | 磁盘不安全时连远端探测（一趟 ssh）都不做，用户点一次就立刻得到结论 |
| 拉取之前 | `stage=fetch` | rsync 一开跑就会把整个归档写进来（实测最大 27 GiB） |
| 每层解压之前 | `stage=depth=N` | 单层增量可达 60 GiB，`max_depth=12` 时攒到解完再判必然写穿 |

失败码是 `low-disk`（与 `no-space` 区分）：`low-disk` 是"提前拦下的预防"，
`no-space` 是"已经写满的事实"。前端文案分别为"已暂停写入（自动清理执行中，稍后重试）"
与"服务器磁盘空间不足"，避免用户以为数据被写坏。

> 历史教训：`_audit` 里的余量检查是**写完一层之后**才做的，本质是"写完再判"。
> 2026-11-12 那天它一次都没能拦住写入——等服务发现没空间时，kubelet 已经把
> 整栈驱逐，清理逻辑连跑的机会都没有。

### 1.7 解压能力与降级

解压交给宿主 GNU `unzip` / `tar` 与 p7zip（`7z`）：

| 格式 | 工具 | 说明 |
|---|---|---|
| zip（`PK\x03\x04`） | `unzip -P` | 支持 ZipCrypto 密码 |
| tar / tar.gz / tar.xz / tar.bz2（`ustar`@257、`1f8b`、`fd 37 7a 58 5a`、`BZh`） | GNU `tar` | 按魔数选 `-xf` / `-xzf` / `-xJf` / `-xjf` |
| tar.zst / zst（`28 b5 2f fd`） | GNU `tar --use-compress-program=zstd` | HCI 节点每日滚动日志归档（如 `16.tar.zst`）；宿主必须装 `zstd`，缺失时保留原件并计入"无法解压" |
| rar（`Rar!\x1a\x07`） | `unrar`，回退 `7z x` | 依赖 rarlab 二进制或 p7zip 的 RAR5 解码器 |
| 7z（`7z\xbc\xaf\x27\x1c`） | `7z x` | — |

**格式按魔数判定，扩展名只作兜底**。2026-11-01 实测 `Q2026102700681` /
`Q2026102800262` / `Q2026102801855` 三个工单的 `<工单号>.zip` 实际是**未压缩 tar**
（内容是 `10.137.x.x-时间.tgz`）：按扩展名调 `unzip` 必然 `exit=9`，被归为
`archive-corrupt` 后进入永不成功的重试循环，12.2 GiB 卡死。现在扩展名与真实格式
不一致会在日志里留一条 `归档扩展名与实际格式不一致` 告警，并按真实格式解压。

下列"单点问题"不会升级为整包失败，但都会留下可追踪的告警：

| 情形 | 处理 | 可见字段 |
|---|---|---|
| 归档 < 64 字节（采集端写坏的占位包） | 删除并跳过 | 日志 `跳过占位=N` |
| `.rar` 解不开（unrar 与 p7zip 都不支持该压缩方法） | 保留原件，继续其它归档 | 日志 `无法解压=N`、`job.message` |
| `.tar.zst` / `.zst` 解不开（宿主未装 zstd，或压缩流内部不是 tar） | 保留原件，继续其它归档；日志含 `归档格式=zstd` 可确认已走新路径 | 日志 `无法解压=N`、`job.message` |
| 自动任务：归档只含转储（vmcore / kdump / `.core` / `.dump` / `.dmp`），无日志清单 | 下载前识别（按魔数选列举器），直接跳过 | 错误码 `non-log-payload` |
| 手动任务：同样的归档 | 不做内容判定，照常下载、解压、合并 | 无 `non-log-payload`，`job.message` 含"手动同步跳过内容判定"日志可查 |
| 解压后产物里既无 `log_list.json`、`sp_*`，也没有任意层级的 `<节点目录>/sf/log/`（探测深度 ≤3、最多 200 个目录） | 自动任务仍发布并提示"可能仅含转储文件"；手动任务仍发布但不追加内容评价 | `job.message` |
| 压缩流被截断（gzip 缺尾部 CRC+ISIZE，`tar: Unexpected EOF`）或成员级数据损坏（`unzip exit=80`、bad CRC） | **保留已解出内容**并继续，计入截断数；残缺压缩包删除，避免反复扫描 | 日志 `截断=N`、`job.message`"N 个归档被截断，已保留可读部分" |

`../last_log` 统一父路径预扫描用 Python `tarfile` 读压缩流，截断的 gzip 会抛 `EOFError`（不属于 `TarError`/`OSError`）。扫描阶段遇到它直接返回 False、交回 GNU `tar` 子进程，仍走上面的截断降级并保留已解内容；手工归一阶段遇到同类截断同样按 `archive-corrupt` 可降级抛出，不再冒泡成 `extract-failed`（2026-12-30 `Q2026123001512` 的内层 `sp_192.168.1.252.tgz`）。

下载前的"是不是日志包"探测只读归档条目名，不解压、不下载。远端按**魔数**选列举器：
`PK\x03\x04` 走 `unzip -Z1`、`1f8b` 走 `tar -tzf`、offset 257 的 `ustar` 走 `tar -tf`。
不能按扩展名——实测 `Q2026102700681` / `Q2026102800262` / `Q2026102801855` 的顶层包名为
`.zip`、内容却是裸 tar（文件头就是首个成员名 `172.…` / `10.1…`），按扩展名调 `unzip`
必然 `exit=9`/`3`，7 天内 10 次探测失败放行，前置拦截形同虚设。探测失败（格式未知、
ssh 不可用、超时 20s）一律按日志包放行，绝不因此拦下正常工单。

**手动同步不做内容判定**（2026-11-25）：页面"同步日志"按钮产生的任务 `origin=manual`，
执行时**不调用** `list_remote_entries`，因此不会生成 `non-log-payload`，`vmdumpcore`、
`.dump` 等也会照常下载解压——是否值得同步和解压由点击的人判断，不由程序判断。
`hasLogs` 仍按产物事实写入 meta / `artifacts`，容量淘汰口径不变；磁盘水位、归档密码、
归档损坏与体积/层级超限等物理或资源闸门对手动任务同样生效。自动巡检规则完全不变。

嵌套层数上限（`TICKET_MAX_DEPTH`）是**停止下钻的护栏，不是整单失败的判据**：
达到上限时保留已解出的产物、把剩余归档计入 `depth_truncated` 并在 `job.message`
里提示"N 个归档超出嵌套层数上限，未继续解压"。理由是主体日志都在浅层，
为几个深层附件回滚整个工作目录会让用户拿不到任何日志。

RAR 解压走双通道：优先 `unrar`（rarlab 静态二进制，RAR5 全方法），失败再回退
`7z`。宿主机没有 root，`tools/ticket-sync/deploy/install-user.sh` 会把 unrar 装到 `~/.local/bin`，
unit 里显式补了 `PATH`——否则 `shutil.which("unrar")` 会静默落空。

**归档的生命周期**：每个采集包由 `rsync` 拉到 `.tmp/<工单号>/archives/`，直到**该包解压
并合并成功**才释放（释放时机在 `publish` 之前，否则会跟着 `rename` 进产物目录）。旧实现
在开始解压时就 `unlink` 归档"腾空间"，解压中途失败后 work_dir 里连归档都没有
（实测三个失败工单的目录全空），下一轮重试只能从 0 重拉 16–65 GiB——`rsync --partial`
形同虚设。归档暂存期间，`_find_archives` 与 `_tree_stats` 都显式排除它：否则它会被
当成嵌套归档再解一次（产物里多出一层同名目录），还会把归档体积算进产物大小。
解压前余量放不下这份归档时**直接以 `no-space` 失败、不删归档**：删掉只会把"空间不足"
变成一条莫名其妙的解压失败，还白白丢掉已下载的几十 GiB（下次只能全量重拉）。

此外每层解压后都会补权限：文件补属主读写位、目录补执行位。源端
`sf/log/kubelet`、`sf/log/containerd` 等目录权限常是 `drw-r--r--`，
`tar --no-same-permissions` 补不回缺失的 `x`，不处理则 DSH 与本地遍历都进不去，
深层归档会被整片漏扫。日志字段 `补权限=N`。

### 1.8 错误码

| code | 触发条件 | 前端展示 |
|---|---|---|
| `invalid-ticket-id` | 工单号不匹配 `^Q\d{13}$` | 工单号格式错误 |
| `not-found` | 源侧文件不存在 | 该工单在 0.2 上不存在 |
| `too-large` | 归档超过 20 GiB | 工单包过大 |
| `bad-password` | unzip 密码错误 / 密码为空 | 归档密码错误，请联系运维 |
| `archive-corrupt` | 头部校验失败 | 压缩包已损坏 |
| `low-disk` | **写入前**的余量预检低于硬阈值（`TICKET_MIN_FREE_BYTES`） | 磁盘余量低于安全水位，已暂停写入（自动清理执行中，稍后重试） |
| `no-space` | 写到一半真的没空间（`unzip exit 50` / `ENOSPC`） | 服务器磁盘空间不足 |
| `quota-exceeded` | 展开后超限（400 GiB / 50 万文件） | 解压体积异常，已中止 |
| `depth-exceeded` | 已废弃：嵌套超限改为停止下钻并保留产物，见 1.7 | 不再出现 |
| `ssh-failed` | ssh/rsync 非零退出 | 无法连接 0.2 |
| `extract-failed` | 其他解压错误 | 解压失败，请查看服务日志 |
| `non-log-payload` | 仅自动任务：归档只含 vmdumpcore/.core 等转储（无 `log_list.json`、无 `sp_*.tgz`） | 该工单包不是日志包（仅含转储文件），已跳过 |

### 1.9 配置项

全部来自环境变量（`app/config.py`），未设置时使用代码默认值：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `TICKET_SOURCE_HOST` | `192.168.0.2` | 日志源服务器 |
| `TICKET_SOURCE_PORT` | `22468` | SSH 端口 |
| `TICKET_SOURCE_USER` | `acli` | SSH 用户 |
| `TICKET_SSH_KEY` | `~/.ssh/id_ed25519` | 私钥路径（系统级部署常用 `/etc/hci-ticket-sync/id_ed25519`） |
| `TICKET_ARCHIVE_PASSWORD` | 空 | 归档密码；解压前必需，空则任务报 `bad-password` |
| `TICKET_ROOT` | `/sf/tickets` | 产物根目录（须 node:node 可写） |
| `TICKET_LISTEN_HOST` | `192.168.0.4` | 监听地址（不要用 `0.0.0.0`） |
| `TICKET_LISTEN_PORT` | `18080` | 监听端口 |
| `TICKET_MAX_ARCHIVE_BYTES` | 20 GiB | 单工单归档上限 |
| `TICKET_MAX_EXTRACT_BYTES` | 400 GiB | 展开总量上限 |
| `TICKET_MIN_FREE_BYTES` | **250 GiB** | 硬阈值：剩余空间低于它拒绝写入（必须 < `TICKET_EVICT_FREE_BYTES`） |
| `TICKET_EVICT_FREE_BYTES` | **400 GiB** | 软阈值：剩余空间低于它主动淘汰最旧产物 |
| `TICKET_MAX_FILES` | `500000` | 文件数上限（实测单工单最多 176,562） |
| `TICKET_MAX_DEPTH` | `12` | 解压嵌套层数上限（实测最深 7 层；超限只停止下钻） |
| `TICKET_CONCURRENCY` | `2` | 自动任务并发上限（手动任务立即执行，不计入此闸门） |
| `TICKET_AUTO_SYNC_ENABLED` | `true` | 是否启用远端自动扫描 |
| `TICKET_AUTO_SYNC_INTERVAL_SECONDS` | `30` | 自动扫描间隔 |
| `TICKET_AUTO_SCAN_DAYS` | `7` | 自动扫描回看的归档窗口（天），跨天才能重试昨天的失败任务 |
| `TICKET_RETENTION_DAYS` | **`3`** | 本地工单目录保留天数。判据是同步完成时刻，**不是工单号里的日期**（客户可能隔几天再上传历史工单）。远端 `/sf/log` 保留期远大于 7 天且有备份，本地删掉后可随时重拉 |
| `TICKET_MAX_TOTAL_BYTES` | 1 TiB | 产物总量上限（盘已扩到 2.1T）。**第三重保险**——主控是上面两个剩余空间阈值，两者冲突时以剩余空间为准 |
| `TICKET_MIN_KEEP_DAYS` | **`1`** | 容量淘汰的最短保留天数（不足则只告警不删）。**必须小于保留期**，否则淘汰抢在保留期前面，保留期永远删 0 个 |
| `TICKET_MERGE_BACKFILL_LEGACY` | `false` | 自动任务是否回填"升级前发布"的历史采集包；打开后存量工单首次被扫到会补齐全部历史归档（盘量代价由运维在窗口期决策） |

配置模板见 `tools/ticket-sync/deploy/ticket-sync.env.example`。**密码只存在宿主机 env 文件，不入库、
不进集群 Secret、不进镜像。**

## 2. 部署方式

服务提供两套等价部署，运行身份都是 `node`（`/sf/tickets` 属主 `node:node`，
换其他身份要么写不进，要么 DSH 读不到）：

| 项 | 用户级 unit（无 root，推荐） | 系统级 unit（生产规范） |
|---|---|---|
| 代码与 venv | `~/.local/share/hci-ticket-sync` | `/opt/hci-ticket-sync` |
| 配置 | `~/.config/hci-ticket-sync/ticket-sync.env` | `/etc/hci-ticket-sync/ticket-sync.env` |
| unit | `~/.config/systemd/user/hci-ticket-sync.service` | `/etc/systemd/system/hci-ticket-sync.service` |
| 管理 | `systemctl --user` | `systemctl` |
| 日志 | `journalctl --user -u hci-ticket-sync` | `journalctl -u hci-ticket-sync` |
| 一键脚本 | ✅ `tools/ticket-sync/deploy/install-user.sh` | ❌ 手动安装 |

### 2.1 前置条件

1. 宿主已装 `uv`；`/sf/tickets` 已创建且属主 `node:node`、权限 `750`
   （`install -d -o node -g node -m 750 /sf/tickets`）。
2. `node` 可通过 SSH 免密登录日志源（`~/.ssh/config` 或密钥已就绪）。
3. 用户级部署需 `loginctl enable-linger node` 才能开机自启（`node` 可自助开启）。

### 2.2 方式 A：用户级部署（无 root，脚本一键完成）

见第 3 节。产物：代码与 `.venv` 在 `~/.local/share/hci-ticket-sync`，配置在
`~/.config/hci-ticket-sync/ticket-sync.env`，unit 安装到
`~/.config/systemd/user/`，由 `install-user.sh` 全自动完成。

### 2.3 方式 B：系统级部署（需要 root）

```bash
# 1) 代码与 venv
sudo install -d -o node -g node /opt/hci-ticket-sync
sudo cp -a tools/ticket-sync/app tools/ticket-sync/pyproject.toml tools/ticket-sync/uv.lock /opt/hci-ticket-sync/
sudo -u node bash -lc 'cd /opt/hci-ticket-sync && uv sync --frozen --no-dev'

# 2) 配置（600，填入归档密码）
sudo install -d -m 700 -o node -g node /etc/hci-ticket-sync
sudo install -m 600 -o node -g node \
  tools/ticket-sync/deploy/ticket-sync.env.example /etc/hci-ticket-sync/ticket-sync.env
# 编辑 /etc/hci-ticket-sync/ticket-sync.env，填 TICKET_ARCHIVE_PASSWORD 等

# 3) unit
sudo install -m 644 tools/ticket-sync/deploy/hci-ticket-sync.service \
  /etc/systemd/system/hci-ticket-sync.service
sudo systemctl daemon-reload
sudo systemctl enable --now hci-ticket-sync
```

### 2.4 部署校验

```bash
# 服务状态
systemctl --user status hci-ticket-sync        # 或 systemctl status（系统级）

# 健康检查（含版本、磁盘余量、活跃任务）
curl -s http://192.168.0.4:18080/health

# 本地工单目录 + 任务总览 + 已清理工单（响应含真实 root 路径）
curl -s http://192.168.0.4:18080/artifacts

# 清理动作流水与当前双阈值：排查"磁盘为什么没降下来"的第一入口
curl -s 'http://192.168.0.4:18080/cleanup-events?limit=20' | python3 -m json.tool

# 手动触发一个工单
curl -s -X POST http://192.168.0.4:18080/jobs \
  -H 'Content-Type: application/json' -d '{"ticketId":"Q2026102100147"}'
```

### 2.5 回滚

```bash
# 用户级
systemctl --user disable --now hci-ticket-sync
rm -f ~/.config/systemd/user/hci-ticket-sync.service
systemctl --user daemon-reload
# 数据目录 /sf/tickets 不删除，避免误伤已同步产物
```

## 3. 部署脚本使用方法

### 3.1 `tools/ticket-sync/deploy/install-user.sh` —— 一键安装 / 一键升级

以当前登录用户（`node`）安装并常驻，**不需要 root**，**幂等可反复执行**：

```bash
bash tools/ticket-sync/deploy/install-user.sh
```

脚本做的事（顺序）：

1. 把 `app/` 与 `pyproject.toml`、`uv.lock` 拷到 `~/.local/share/hci-ticket-sync/`
   （`.venv` 由 `uv` 自己维护，不删除重装）。
2. `uv sync --frozen --no-dev`：严格按 `uv.lock` 安装，不带测试依赖。
3. 若 `~/.config/hci-ticket-sync/ticket-sync.env` **不存在**，从模板生成（600）后
   **中止并提示先填密码**；已存在的 env 文件**永不被覆盖**。
4. 校验 `TICKET_ARCHIVE_PASSWORD` 非空，否则中止。
5. 安装 unit 到 `~/.config/systemd/user/`，`daemon-reload` → `enable` → `restart`。
6. 尝试 `loginctl enable-linger node` 保证开机自启，失败仅告警。

> 注意：`ExecStart` 里的 `${TICKET_LISTEN_HOST/PORT}` 展开**看不到代码默认值**，
> 缺了就是空字符串。因此两个 unit 都用 `Environment=` 预置了 `192.168.0.4:18080`，
> env 文件仍可覆盖。

### 3.2 首次安装

```bash
# 第一次运行会因缺密码中止，并生成模板
bash tools/ticket-sync/deploy/install-user.sh

# 编辑配置，至少填入 TICKET_ARCHIVE_PASSWORD
vi ~/.config/hci-ticket-sync/ticket-sync.env

# 再次运行即完成安装并启动
bash tools/ticket-sync/deploy/install-user.sh
```

### 3.3 升级（同步新代码）

仓库更新后，**重跑同一个脚本即可完成升级**：

```bash
git -C <repo> pull --ff-only
bash tools/ticket-sync/deploy/install-user.sh
```

**升级不会影响正在跑的同步任务**，流程是：

1. `POST /maintenance/pause` 关闭入队闸门（自动巡检与手动同步都暂时拒绝，在跑任务不动）；
2. 轮询 `/health` 等 `activeJobs` 归零，默认最多等 30 分钟，可用 `TICKET_SYNC_UPGRADE_WAIT_SECONDS` 调整；
3. 仍不空闲则**中止升级、不改动任何代码**，并自动恢复入队，任务继续跑；
4. 确认空闲后先 `systemctl --user stop`，再替换 `app` 与依赖，最后 `start`；
5. 任何一步失败都会由 EXIT trap 恢复入队与已停止的服务；闸门是内存态，重启后天然为开。

旧版本服务没有 `/maintenance/pause` 端点（404），此时退化为"仅等空闲"：本次升级仍不会杀掉在跑任务，但检查到空闲与停服之间可能存在自动巡检入队的极小竞态；升级到本次代码后，后续升级由闸门消除该竞态。

如需人工确认现场状态：

```bash
curl -s http://192.168.0.4:18080/health    # activeJobs / paused
```

### 3.4 常用运维命令

```bash
systemctl --user status hci-ticket-sync      # 状态
systemctl --user restart hci-ticket-sync     # 重启（不重新拷代码）
systemctl --user stop hci-ticket-sync        # 停止
journalctl --user -u hci-ticket-sync -f      # 实时日志（任务日志带 ticket= job=）
journalctl --user -u hci-ticket-sync --since "10 min ago"
```

### 3.5 命令行单工单调试（不经 HTTP）

```bash
cd tools/ticket-sync
uv run python -m app.cli Q2026102100147            # 同步并解压
uv run python -m app.cli Q2026102100147 --dry-run  # 只校验配置/工单号/权限
uv run python -m app.cli Q2026102100147 --force    # 目标已存在时强制重建
uv run python -m app.cli Q2026102100147 --keep-archive  # 保留下载的 zip 备查
```

退出码：`0` 成功；`2` 参数或配置问题；`3` 业务失败（`TicketError`）。

手上已经有下载好的归档、只想在本地拆开看（不经服务、不落 `/sf/tickets`）时，用同口径的
独立脚本 [scripts/unpack-log.sh](scripts/unpack-log.sh)：

```bash
# 缺省在【当前目录】生成 <归档名去后缀>/，例如 Q2026102100147/
TICKET_ARCHIVE_PASSWORD='***' bash tools/ticket-sync/scripts/unpack-log.sh Q2026102100147.zip
bash tools/ticket-sync/scripts/unpack-log.sh -p '***' -d 8 -f Q2026102100147.zip ./logs/Q2026102100147
```

密码优先级：`-p` > 环境变量 `TICKET_ARCHIVE_PASSWORD` > `~/.config/hci-ticket-sync/ticket-sync.env`。
脚本与 `app/extractor.py` 同一套判定：按**魔数**识别格式（含 `28 b5 2f fd` → tar.zst，扩展名只兜底）、
逐层展开嵌套包（内层解到同名兄弟目录）、解完补权限；内层归档解压成功后删除（`--keep-archives` 保留），
**输入归档本身永不删除**。宿主缺 `zstd` 时脚本启动即告警，遇到 tar.zst 保留原件；服务侧同样降级。
解压失败但已有产物时保留可读部分，退出码 `1`。

### 3.6 测试

```bash
cd tools/ticket-sync
# 注意：需 PYTHONPATH=.；并覆盖仓库根 pyproject 的 `-n`(xdist)，否则无 xdist 的 venv 会报错
PYTHONPATH=. uv run --frozen pytest -o addopts="" -p no:cacheprovider -q
```

写用例时**不要把"现在"钉成具体日期**：`store.add_tombstone` 的 `removed_at` 写的是
`datetime.now()` 的真实时刻，而清理的 cutoff 由测试传入的"现在"推导。基准日期一旦写成常量，
两者就用了不同时钟源，过期判定会随日历漂移——`self.now = datetime(2026, 11, 1, 12, 0)`
曾让 `test_prune_drops_tombstone_and_unblocks_scan` 在 2026-11-02 12:00 之后每天必然失败。
需要"过期 / 未过期"两侧覆盖时，用 `datetime.now(TZ) + timedelta(days=TOMBSTONE_RETENTION_DAYS ± 1)`，
并与保留期常量绑定而不是写死天数。

## 4. 安全边界

- 只监听内网地址（默认 `192.168.0.4`），不监听 `0.0.0.0`；入口经 admin-ui 同源反代。
- 服务本身不做认证：能直连 18080 的客户端可绕过页面直接调接口，依赖管理面内网访问控制。
- SSH 私钥 `0600` 属主 `node`；归档密码仅存本地 env 文件，不写日志、不出现在响应中。
- 进程以非特权用户运行，`NoNewPrivileges`、`PrivateTmp`。
- 已知残余风险：`unzip -P` 会让密码出现在该进程 `argv` 中（单用户运维环境，已接受）。
