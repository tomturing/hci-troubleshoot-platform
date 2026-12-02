---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-02 02:44:48
description: 691R1升级6113后NFS存储无法识别，回滚改动后sfvt_vtpstat.log仍报NFS server is lazy，无法使用nfs存储
keywords: R1升级6113后NFS存储无法识别, 回滚改动后sfvt_vtpstat, log仍报NFS, server, is
scenarios: default
error_codes: 0x01001BF4
---

# KB-DRAFT-<ticket-id> - 691R1升级6113后NFS存储无法识别，回滚改动后sfvt_vtpstat.log仍报NFS server is lazy，无法使用nfs存储

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-R1升级6113后NFS存储无法识别-回滚改动后sfvt_vtpstat-log仍报NFS-server-is.md`

## 问题描述

691R1升级6113后NFS存储无法识别，回滚改动后sfvt_vtpstat.log仍报NFS server is lazy，无法使用nfs存储

## 错误码

`0x01001BF4`

## 关键日志

```
### 1. 存储"lazy"判定错误（贯穿当日日志，三节点同时发生）

来源：`sfvt_vtpstatd.log`（70.2 当日 7510 条，行号示例）

```
2026-09-30 00:00:03.179745 info NFSPlugin.pm(VTP::Storage::NFSPlugin::check_connection):712 |
  [<hex-id>:000000:9e60dc] check <ip>:/veeam-backup connection failed! - NFS server is lazy
2026-09-30 12:05:13.795114 info ... check_connection):712 |
  [<hex-id>:000000:bfbe68] check <ip>:/veeam-backup connection failed! - NFS server is lazy
```
```

## Code References

（无 code_refs）

## 根因分析

### 结论（一句话）

**平台侧判定逻辑的回归是确定的一环**：6.11.3 把外置 NFS 存储的挂载参数从 6.9.1 的最小参数集改为含 `nconnect=4` / `nosharecache` / `extstor` / `conntimeo=8` / `retrans=0` 的新参数集（`NFSPlugin.pm:329/340`），并把 `nfs_lazy_umount` 由"无条件执行"收窄为"仅 `nfstype=vsnfs` 执行"（`NFSPlugin.pm:732`）。QNAP 属 `nfstype=common`，一旦挂载被判定 lazy/异常就**永不 umount、永不重挂**，于是 `check_connection` 每轮都失败、存储永久离线——这解释了"回滚改动 + 重新添加存储后仍报 lazy、仍不可用"。

**触发 lazy 的底层原因（本报告的主要假设，证据部分支持、尚未闭环）**：新增的 `nconnect=4` 等参数在目标 QNAP NFSv3 服务端上引发多连接 RPC 应答错配（内核 `xprt_lookup_rqst did not find xid ... 2049`），使挂载点真实 I/O（`touch`）超时、`showmount --export` 失败，从而 `is_nfs_server_lazy` 返回 1。**注意：该假设存在时间线反例（见"证据边界与其它可能"），不能排除"QNAP 服务端自身异常"这一并列可能。**

## 解决方案

### 方案一（推荐，根治）：修正外置 NFS 挂载参数

对 `nfstype=common` 的外置 NFS 存储，**去掉 `nconnect`（或降为 `nconnect=1`）**，并回退到兼容性更好的参数集。

- 代码改动点：`/code/app/vtp-storage/VTP/Storage/NFSPlugin.pm:329` 与 `:340`，将
  `nconnect=4` 移除或改为 `nconnect=1`；建议 `extstor,nosharecache` 对新项目保留、对存量 common 存储按服务端兼容性决定。
- 快速验证（不落代码，先在现网手动验证假设）：
- **分辨实验（用于区分"nconnect 引入" vs "QNAP 服务端自身异常"，请严格按序执行）**：
  ```bash
  # 第 0 步：先判定服务端本身是否可达/在服务（不依赖平台）
  ping -c3 <ip>
  showmount --export <ip>        # 目标：能否列出 /veeam-backup
  rpcinfo -p <ip>                # 目标：mountd/nfs 端口是否在监听

  # 第 1 步：卸载坏挂载，先以【6.9.1 最小参数，不含 nconnect】重挂
  umount -l /sf/data/<hex-id>
  mount -t nfs -o soft,sync,timeo=40,retrans=2,vers=3,noac,lookupcache=none \
        <ip>:/veeam-backup /sf/data/<hex-id>
  touch /sf/data/<hex-id>/.probe && echo "MIN-OPTS OK"

  # 第 2 步：卸载后以【6.11.3 参数，含 nconnect=4】重挂，对比
  umount -l /sf/data/<hex-id>
  mount -t nfs -o soft,sync,nolock,extstor,noac,lookupcache=none,nosharecache,vers=3,\
nconnect=4,retrans=0,conntimeo=8,timeo=350,rsize=524288,wsize=524288 \
        <ip>:/veeam-backup /sf/data/<hex-id>
  touch /sf/data/<hex-id>/.probe && echo "NEW-OPTS OK"
  dmesg | tail -20                        # 观察是否出现 xprt_lookup_rqst did not find xid
  ```
  **判读**：
  - 第 0 步若 `ping` 通但 `showmount`/`rpcinfo` 失败 → 指向服务端 mountd/rpcbind 异常（与环境假设一致，需查 QNAP 侧）。
  - 第 1 步 `touch` OK、第 2 步 `touch` 超时且复现 xid 错配 → **证实 `nconnect` 为触发因素**，采用方案一改代码。
  - 两步 `touch` 均超时/失败 → 指向 **QNAP 服务端自身问题**（导出移除/服务宕机/ACL 变化），应按服务端侧排查，平台侧问题仅在"不重挂导致无法自愈"这一层。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-02 02:44:48
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
