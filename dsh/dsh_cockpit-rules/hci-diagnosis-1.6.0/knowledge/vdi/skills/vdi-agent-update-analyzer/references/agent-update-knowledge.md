# agent-update（§6.6）业务知识

**虚拟机侧业务，与终端无关**。Windows 虚拟机：VDC agentd 下发升级通知 → 虚拟机 VDAgent 下载升级包（状态 0→1/2）→ 置 VDS_DESKTOP_INSTALL_UPDATES → 拉起一次性服务 VDAgentUpdate.exe 从注册表读包路径并安装（→3 失败）→ 安装后重建服务并自禁用；Linux 虚拟机：spice-vdagent 经 vdagentd-vdictrl 收通知 → 下载 → **update_tray 托盘让用户确认** → 安装 → 重启提示（无 VDAgentUpdate.exe、无注册表），日志在虚拟机内 usr/local/sangfor/vdi/log/system.log

## 一、业务链路

```
-> VDC agentd 下发升级通知
-> 虚拟机 VDAgent 收到通知（OnDownloadAgentUpdate）并置 AGENT_UPDATE_DOWNLOADING(0)
-> 下载升级包 → 成功置 AGENT_UPDATE_DOWNLOADCOMPLETE(1) / 失败置 AGENT_UPDATE_DOWNLOADERROR(2)
-> 置 VDS_DESKTOP_INSTALL_UPDATES，拉起一次性服务 VDAgentUpdate.exe
-> InstallAgentUpdate 从注册表 REG_KEY_VDSERVER_FILEPATHW 读包路径并执行安装
-> 安装失败置 AGENT_UPDATE_INSTALLERROR(3)；成功则重建服务
-> VDAgentUpdate 自禁用（一次性设计）
```

## 二、平台组件职责（本业务与终端无关）

虚拟机侧（升级对象是虚拟机内 agent，与终端无关）

**先看 VDC 状态码定阶段，再进虚拟机取证据**：
- **VDC 侧看运行时状态**：`VM_AGENT_UPDATE(16)` = 升级中；**`VM_AGENT_UPDATE_FAIL(19)` = 失败终态、不会自愈**；`VM_AGENT_REPAIRING(25)` 是自愈中（等它跑完）。**`19` 要人工介入**；这些状态也说明**问题在虚拟机内，不在 VDC**。
- **虚拟机侧看四状态码**（`ProtoMsg.h`）：
  - `0 AGENT_UPDATE_DOWNLOADING`：正在下载
  - `1 AGENT_UPDATE_DOWNLOADCOMPLETE`：下载完成，待安装
  - **`2 AGENT_UPDATE_DOWNLOADERROR`：下载失败**（案例 11845：查虚拟机到 VDC 的下载通路与磁盘空间）
  - **`3 AGENT_UPDATE_INSTALLERROR`：安装失败**
  **`2` 与 `3` 是完全不同的两条排查路径。**
- **「卡在下载」= 状态没从 DOWNLOAD 走到 INSTALL**：两个 VDS 状态位 `VDS_DESKTOP_DOWNLOAD_UPDATES` → `VDS_DESKTOP_INSTALL_UPDATES` 由 `VpnMsgHandler` 推进。
- **「状态到 INSTALL 但装不上」→ 先看注册表** `REG_VDESKTOP_VERSIONW\REG_KEY_VDSERVER_FILEPATHW` 指向的文件是否存在/被删。
- **日志位置陷阱**：虚拟机 `SFLogs/SYSTEM/` 下**没有升级专用行**；可见日志在**宿主侧 `vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer*`，且是 UTF-16LE 编码**——**必须按 `utf-16-le` 解码**，否则 grep 只会说「二进制文件」或返回空。
- **`VDAgentUpdate.exe` 平时不在服务列表里是正常的**（装完自禁用）。


## 三、公共阶段、日志锚点与失败断点

### 升级通知下发

虚拟机收不到通知时状态不会进 `AGENT_UPDATE_DOWNLOADING(0)`。

日志锚点：
  - `agentd`
  - `OnDownloadAgentUpdate`
  - `VpnMsgHandler`
  - `升级通知`

失败断点：
  - **VDC 未下发升级通知**

### 下载升级包

`2` = 下载失败（案例 11845：下载通路/磁盘空间）；卡住在下载说明状态位没推进。

日志锚点：
  - `AGENT_UPDATE_DOWNLOADING`
  - `AGENT_UPDATE_DOWNLOADCOMPLETE`
  - `AGENT_UPDATE_DOWNLOADERROR`
  - `VDS_DESKTOP_DOWNLOAD_UPDATES`

失败断点：
  - **`AGENT_UPDATE_DOWNLOADERROR(2)`**（下载失败）
  - **卡在 DOWNLOADING 不走**

### 拉起安装服务

两个 VDS 状态位是 DOWNLOAD→INSTALL 的推进标志。

日志锚点：
  - `VDS_DESKTOP_INSTALL_UPDATES`
  - `VDAgentUpdate.exe`
  - `InstallAgentUpdate`

失败断点：
  - **`VDS_DESKTOP_INSTALL_UPDATES` 未置位**（服务没被拉起）

### 执行安装

**包路径从注册表读，不从命令行传**；`3` = 安装失败。

日志锚点：
  - `InstallAgentUpdate`
  - `REG_VDESKTOP_VERSIONW`
  - `REG_KEY_VDSERVER_FILEPATHW`
  - `AGENT_UPDATE_INSTALLERROR`

失败断点：
  - **`AGENT_UPDATE_INSTALLERROR(3)`**
  - **注册表路径指向的文件不存在**
  - **文件被占用无法替换**

### 服务重建与自禁用

`VDAgentUpdate` 是一次性服务，装完把自己禁用。

日志锚点：
  - `PostMessageLoop`
  - `重建服务`
  - `自禁用`
  - `VDAgentUpdate`

失败断点：
  - **重启后 agent 未恢复**
  - **在服务列表里找 VDAgentUpdate**（它已自禁用）


## 四、常见误判

- **把 `2`（下载失败）与 `3`（安装失败）当同一种故障**：排查方向完全不同——`2` 查下载通路与磁盘，`3` 查注册表包路径与文件占用。
- **在虚拟机 `SFLogs/SYSTEM/` 里找升级日志**：**那里没有升级专用行**，日志在宿主侧 `vmtools/Sfp2v/Log/<日期>/`。
- **用 grep 直接读 `vmtools/Sfp2v/Log/` 下的日志**：文件是 **UTF-16LE**，grep 会说「二进制文件」或返回空——**这不代表没有日志，需按 `utf-16-le` 解码**。
- **在服务列表里找不到 `VDAgentUpdate.exe` 就判为没升级**：它**装完会把自己禁用**，平时不存在是正常的。
- **状态到 INSTALL 但装不上还去查网络**：先看注册表 `REG_VDESKTOP_VERSIONW\REG_KEY_VDSERVER_FILEPATHW` 指向的文件在不在。
- **VDC 显示 `VM_AGENT_UPDATE_FAIL(19)` 还在 VDC 侧找原因**：这是**虚拟机内部状态**，**问题不在 VDC**；且它是**失败终态、不会自愈**。
- **把 `VM_AGENT_REPAIRING(25)` 当失败**：那是**自愈中**，等它跑完。
- **认为「状态更新慢」是故障**：VDC 是**拉模型**（默认 2 分钟周期），先对周期再谈故障。
- **升级完成后只看「装成功」不看版本号**：以虚拟机内实际 agent 版本为准。


## 五、待确认项

- 非 windows 虚拟机的 agent 升级包与路径机制（本册只覆盖 windows 虚拟机）未给。
- `VDAgentUpdate` 安装失败的具体错误码/错误串分册未给（只有状态码 3）。
- `VDS_DESKTOP_INSTALL_UPDATES` 未置位时的日志串分册未给。
- 升级包下载的 URL/接口名分册未给。
- 「文件被占用无法替换」的具体报错串分册未给。
- agent 版本号在虚拟机哪个注册表/文件可比对，分册未给。

