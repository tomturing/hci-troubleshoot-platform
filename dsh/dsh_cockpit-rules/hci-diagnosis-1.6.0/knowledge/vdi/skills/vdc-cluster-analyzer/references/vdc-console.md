# §7.6 vdc-cluster — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

集群由**分发器 + 真实服务器**组成：真实服务器 `Clusterd` **定期对本节点配置数据做整体校验**，上报文件 **md5 与分发器比对**；分发器多次比较发现不一致后，**找出差异文件做整体同步**。**所以「长时间数据校验中」是校验没收敛，不是同步进程卡死**。

```
new node -> dispatcher（apache 集群监听 8848 + 新版管理面 8851 / 控制面 8850）
  -> 整体数据校验与同步（全量同步 8854）
real server::Clusterd 定期整体校验本节点配置数据
  -> 上报文件 md5 -> dispatcher 多次比较
  -> 不一致：找出差异文件 -> 整体同步
心跳：dispatcher <-> real server（线程池需有空闲线程）
分发：dispatcher 按 ipvsadm 权重分发登录/会话
```

> **版本分代**：5.9.6+ 为新版 Go 集群（`/root/linuxs/cluster`，服务 `cluster-server` /
> `cluster-agent` / `cluster-fullsync` / `cluster-rsync`），端口见
> `pkg/consts/consts.go` / `not_allow_port.xml`：8850 控制面 / 8851 管理面 / 8852 Agent /
> 8854 FullSync / 8855 Rsync。**8848 当前版本仍在使用**——它是 **apache 集群监听/同步
> 端口**（`httpd.conf.temp` 的 `Listen 8848`、"Work for clusterd sync"、
> `not_allow_port.xml` "apache集群监听端口"），旧版 C++ clusterd 的同一 **8848** 也做
> UDP 组播心跳。即 **8848 与 8850-8855 并存**，排查时两者都验。旧版日志在
> `/etc/runtime/clusterd/log/ctrlmod.log`，新版日志在 `/sf/log/clusterd/clusterd.log` 与
> `/sf/log/cluster/fullsync`。

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `cluster-server`（新版 Go） | vdc | /sf/log/clusterd/clusterd.log | **集群控制面/管理面：校验、同步、心跳、角色**（5.9.6+） |
| `cluster-fullsync`（新版 Go） | vdc | /sf/log/cluster/fullsync | **集群整体数据校验与全量同步** |
| `clusterd`（旧版 C++） | vdc | /etc/runtime/clusterd/log/ctrlmod.log | 旧版集群控制模块（< 5.9.6） |
| `blackbox(cluster_node)` | vdc | /sf/log/blackbox/<日期>/cluster_node | **节点 STATE/HEARTBEAT 取证（心跳/线程/掉线）** |
| `blackbox(cluster)` | vdc | /sf/log/blackbox/<日期>/cluster | IPVS 快照（真实服务器权重与连接分布） |
| `ipvsadm` | vdc 工具 | - | 查看分发权重 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| /sf/log/clusterd/clusterd.log（新版）或 ctrlmod.log（旧版） | 数据校验 | **校验是否长时间不收敛** |
| /sf/log/clusterd/clusterd.log 或 ctrlmod.log | 心跳超时 / heartbeat timeout | 节点被判离线的直接原因 |
| 黑匣子 cluster_node | STATE / HEARTBEAT | **节点掉线、心跳陈旧、线程状态**（同步慢会导致丢心跳） |
| 告警日志 | 本节点被设为优先作为分发器，集群中已存在分发器 | **分发器重启后的选举副产物** |
| 告警日志 | 节点退出 / 新节点加入 | 需结合心跳/线程/校验判断是抖动还是故障 |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 长时间数据校验中 | **校验不收敛** | 查 acenter、`sysconf.conf` 换行符、端口转发、子网掩码一致性 |
| 一直显示正在加载 | **网卡数量不满足版本要求** | 591 ≥2 / 591R1 一致 / 591R2+ ≥4 |
| 节点退出 | 心跳超时 / 线程打满 / 连续 10 分钟校验 | 看 clusterd.log（新版）/ `ctrlmod.log`（旧版）与黑匣子 `cluster_node` |
| VDI 服务异常 | **appversion 不一致**或 `maxrecord.ini` 未同步 | 打相同补丁包；分发器与真实服务器同步 `maxrecord.ini` |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 现象1-原因1 | 真实服务器长时间处于数据校验中 | 真实服务器开启了 acenter 后加入集群 | 关闭 acenter 后重新加入 |
| 现象1-原因2 | 真实服务器长时间处于数据校验中 | 分发器与真实服务器 `sysconf.conf` 换行符不一致 | 统一换行符 |
| 现象1-原因3 | 真实服务器长时间处于数据校验中 | 集群通信/同步通道不通 | 恢复端口转发规则（8848 apache 集群监听 + Go 管理面 8851 / 同步 8854 均需互通） |
| 现象2-原因2 | 告警提示节点退出、新节点加入 | 真实服务器集群线程被打满，无空闲线程处理心跳 | 排查线程占用，扩容/降低同步压力 |
| 现象3-原因1 | 加入集群后页面一直显示正在加载 | 网卡数量不符合版本要求 | 按版本补齐网卡 |
| 现象4-原因1 | 真实服务器 VDI 服务异常 | appversion 不一致 | 各节点打相同补丁包 |
| 现象6-原因1 | 提示本节点被设为优先分发器且已存在分发器 | 分发器发生过重启 | 确认选举结果，必要时重新确认分发器 |
| 12047 | 【aDesk】主机组建集群失败 | vs存储问题，代码逻辑处理有问题 | 把主机目录/sf/cfg/vs/glusterfs/glusterd/nfs下的东西删除干净，再组建集群即可 |
| 13891 | 【aDesk】VDC集群真实服务器一直在数据校验中 | 分发器多配了个网口，并且还已经介入业务口了 | 删除分发器的一个网口，VDC默认支持四个网口 |
| 13844 | 【aDesk】VDC集群组建不上，查看日志报错IP_ADD_MEMBERSHIP | 发现没有配置DMZ口，导致多播包没有发出去 | 配置DMZ口 |

## 六、排障步骤（平台侧）

1. 核对各节点 `appversion` 是否一致，不一致打相同补丁包。
2. 核对网卡数量：591 ≥2 / 591R1 一致 / 591R2+ ≥4。
3. 确认集群通道互通：**8848 当前版本仍在用，是 apache 集群监听/同步端口（也能 telnet 验连通）**；另验新版 Go 集群管理面 8851 / 同步 8854 的 TCP。查端口转发规则是否丢失。
4. 看异常时刻日志：新版 `journalctl -f -u cluster-server / cluster-fullsync` 与
   `/sf/log/clusterd/clusterd.log`、`/sf/log/cluster/fullsync`；旧版才用
   `sangfor-clusterd.service` 与 `/etc/runtime/clusterd/log/ctrlmod.log`。
5. 黑匣子 `/sf/log/blackbox/<日期>/cluster_node` 看**节点 STATE/HEARTBEAT（心跳/掉线）**；
   `/sf/log/blackbox/<日期>/cluster` 看 IPVS 连接分布。**注意该文件是所在节点的本地视图**：
   判断「谁下线」以**分发器节点**导出的 `cluster_node` 为准（真实服务器自报始终 alive）。
6. 校验不收敛：核对 `sysconf.conf` 换行符、子网掩码、是否开了 acenter。
7. 负载均衡：**分别用真实服务器 IP 与分发器 IP 登录，都能登录即正常**；`ipvsadm -L` 看权重辅助。
8. `uptime` 确认各节点运行时间（判断是否重启过）。
9. 检查 `/sf/log/dump`、`/sf/log/kdump` 是否有 core 文件。
10. 以上无法定位 → 导出黑匣子（日志中心 → 平台日志 → 服务日志）交研发。

## 七、平台侧专有坑

- **「数据校验中」是校验不收敛**，不是同步进程卡死。
- **`sysconf.conf` 换行符不一致**是最容易漏的校验不收敛原因。
- **线程打满会先表现为同步慢、再表现为被踢出集群**，不要只看心跳。
- **「优先分发器」告警≈分发器重启过**，不是配置坏了。
- **负载均衡判据是两个 IP 都能登录**，不是权重看起来均匀。

