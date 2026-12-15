# vdesk-diskmap（§5.10）业务知识

终端 SangforCSClient 按策略选盘 → RVLSession disk 通道（DiskChannel）→ qemu spice-server → 虚拟机 SRAPDiskService 暴露为网络盘 → SRAPDiskNP 注册 ProviderOrder → SRAPDiskDrv minifilter 过滤 IO 回传终端

## 一、业务链路

```
-> 终端 SangforCSClient 按策略选择可映射的本地盘
-> 终端 RVLSession 建立 disk 通道（DiskChannel）
-> qemu spice-server 经 virtio-serial 转发
-> 虚拟机 SRAPDiskService 接收并暴露为网络盘
-> 虚拟机 SRAPDiskNP 注册网络提供者（ProviderOrder 含 SRAPDiskSvr）
-> 虚拟机 SRAPDiskDrv minifilter 接管文件 IO 回传终端
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | `SangforCSClient` 选盘 → `RVLSession` DiskChannel → 虚拟机 `SRAPDiskService` + `SRAPDiskNP`（ProviderOrder）+ `SRAPDiskDrv`（minifilter） |


**先按现象定层，再看 `ProviderOrder`，最后才看驱动**：
- **三层失效表现（最快的定位表）**：**`SRAPDiskService` 没起 → 完全无盘**；**`SRAPDiskNP` 未注册 → 有盘但打不开**；**`SRAPDiskDrv` 未加载 → 打开后 IO 报错**。
- **`ProviderOrder` 必须含 `SRAPDiskSvr`**：`SRAPDiskService` 启动时校验，**缺失会主动补注册**，但**补注册后需重启生效**——「网络位置里看不到盘」第一步看注册表值。
- **终端侧可能根本没选盘**：`SangforCSClient` 按策略选盘，**策略不允许则该盘不进通道**，此时虚拟机侧一切正常但看不到盘。
- **业务选型边界（高频误判）**：**标准存储设备（U 盘）应优先用磁盘重定向，而不是 USB 白名单**；「U 盘不映射」的处置是**配置磁盘重定向策略**。
- **18 项条件校验**：驱动版本不符 / 服务未起 / 会话未连等**任一项不过即不映射**；`WaitLocalMapDiskFin` 超时是另一条失败路径。
- **`SRAPDiskDrv` 是 minifilter，易被杀软拦截**——IO 报错先排查杀软驱动冲突。
- VDC：磁盘映射策略（哪些盘可映射）由 VDC 下发，**VDC 不承载数据面**。


## 三、公共阶段、日志锚点与失败断点

### 终端选盘（策略层）

**终端没选盘则后面全无**；`SfRemoteAppClient` 的 `OnSessionDiskMapResult` 是结果回调。

日志锚点：
  - `SangforCSClient`
  - `磁盘映射策略`
  - `选盘`
  - `OnSessionDiskMapResult`

失败断点：
  - 策略未允许该盘
  - 终端未选出盘

### 通道建立

**`WaitLocalMapDiskFin` 超时 = 挂载未完成**，不是通道没建。

日志锚点：
  - `DiskChannel`
  - `disk 通道`
  - `SDX LocalDisk:`
  - `WaitLocalMapDiskFin`
  - `event_disk_map_fin_`

失败断点：
  - disk 通道未建
  - **`WaitLocalMapDiskFin` 超时**

### 服务端三层（`SRAPDiskService` / `SRAPDiskNP` / `SRAPDiskDrv`）

**三层失效表现各异**，凭现象直接定层。

日志锚点：
  - `SRAPDiskService`
  - `OnSessionConnect`
  - `SRAPDiskNP`
  - `ProviderOrder`
  - `SRAPDiskSvr`
  - `SRAPDiskDrv`
  - `minifilter`
  - `IOCTL_MRX_NETDISK_`
  - `18 项条件校验`

失败断点：
  - Service 没起 → 完全无盘
  - NP 未注册 → 有盘打不开
  - Drv 未加载 → IO 报错
  - 18 项条件校验任一不过
  - 杀软拦截 minifilter

### IO 回传

**能进目录但读写失败 = `SRAPDiskDrv` 层**。

日志锚点：
  - `IOCTL_MRX_NETDISK_`
  - `IOCTL`
  - `文件 IO`
  - `读写`

失败断点：
  - `IOCTL_MRX_NETDISK_*` 调用失败
  - 杀软驱动冲突


## 四、常见误判

- **不按现象定层就翻驱动日志**：三层表现不同，**先定层再查**。
- **「看不到盘」只看服务端**：可能是**终端没选盘**（策略不允许），虚拟机侧完全正常。
- **「有盘打不开」和「无盘」用同一套排查**：前者是 **`SRAPDiskNP` 未注册**，后者是 **`SRAPDiskService` 没起**。
- **改完 `ProviderOrder` 不重启就验收**：补注册**需重启生效**。
- **把 IO 报错当驱动损坏**：`SRAPDiskDrv` 是 **minifilter，易被杀软拦截**，先排查杀软。
- **用 USB 白名单解决 U 盘映射**：**标准存储设备应优先用磁盘重定向策略**，方向错了永远配不出来。
- **把 `WaitLocalMapDiskFin` 超时当通道没建**：通道建了但挂载没完成，是两件事。
- **在 mac/linux/移动端查映射盘**：这些端**没有该能力**，是能力缺失不是故障。


## 五、待确认项

- 总册提到「**18 项条件校验**」，但**具体 18 项的清单分册未逐条列出**。
- `WaitLocalMapDiskFin` 的超时阈值分册未给。
- 盘符冲突（映射盘与本地盘同盘符）的处置分册未给。
- windows 分册只给 `rvlsession_<id>.log` 的 `disk`/`DiskChannel` 与虚拟机日志的 `ProviderOrder`，无失败错误串。
- 支持的磁盘类型（固定盘/移动盘/网络盘）边界分册未明确。