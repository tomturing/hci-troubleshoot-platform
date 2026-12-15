# agent-setip（§6.5）业务知识

路径①：VDC vmmgrd 下发静态 IP/掩码/网关/DNS/计算机名 → qemu::VMP 写入虚拟机元数据 → qemu 随启动暴露 → 虚拟机代理（windows SfSysPrep / linux VMToolsAgentAPI）开机早期经 CPUID-Hypercall 读取并设置；路径②：VDC 发 VD_AGENT_GUEST_ADDRESS 请求 → VDC 宿主 vdagent 采集 IPv4/MAC 并应答。**虚拟机侧业务，与终端无关**

## 一、业务链路

```
-> 路径①：VDC vmmgrd 把虚拟机 IP 配置（静态 IP/掩码/网关/DNS/计算机名）下发
-> 路径①：qemu::VMP 接收并写入该虚拟机的元数据（metadata）
-> 路径①：qemu 把该配置随虚拟机启动暴露给虚拟机
-> 路径①：虚拟机代理（windows SfSysPrep 内核驱动 / linux VMToolsAgentAPI）开机早期经 CPUID-Hypercall 读取配置
-> 路径①：代理把 IP 配置设置给虚拟机操作系统（网卡地址、主机名）
-> 路径②：VDC 发起 VD_AGENT_GUEST_ADDRESS 请求 → 宿主 vdagent 采集 IPv4/MAC 并应答
```

## 二、平台组件职责（本业务与终端无关）

**本业务只与 VDC 和 qemu 交互，跟终端无关**。证据分布在三处：**VDC `vmmgrd`**（下发配置、发起 `VD_AGENT_GUEST_ADDRESS`、回显 IP/MAC）、**qemu/VMP**（写虚拟机元数据并随启动暴露）、**虚拟机内代理**（windows `SfSysPrep` 内核驱动 / linux `VMToolsAgentAPI`，负责把配置落到网卡与主机名）。**终端不参与，终端日志里没有任何 IP 下发/同步记录**。



## 三、公共阶段、日志锚点与失败断点

### 路径分流

先问清「虚拟机里 IP 不对」还是「VDC 显示的 IP 不对」，两条路径证据位置不同，且都在虚拟机/平台侧。

日志锚点：
  - `SfSysPrep`
  - `VMToolsAgentAPI`
  - `VD_AGENT_GUEST_ADDRESS`
  - `静态 IP`
  - `同步`
  - `vmmgrd`
  - `VMP`

失败断点：
  - **把静态 IP 下发与 IP 同步上报当成同一条链路**
  - **跑到终端上去查**

### 路径① 配置下发（VDC→VMP）

此段在平台侧，虚拟机内无日志。

日志锚点：
  - `vmmgrd`
  - `VMP`
  - `metadata`
  - `元数据`
  - `静态 IP`
  - `计算机名`

失败断点：
  - **VDC 下发失败**
  - **VMP 未写入元数据**

### 路径① 虚拟机生效（SfSysPrep / VMToolsAgentAPI）

**windows `SfSysPrep` 是内核驱动，不是死代码**，日志在开机早期、落虚拟机系统盘、仅 DbgPrint；**linux 虚拟机走 `VMToolsAgentAPI`（`app.log` 打「设置ip」）**，不是 `SfSysPrep`。

日志锚点：
  - `SfSysPrep`
  - `SetIpAddress`
  - `CPUID`
  - `Hypercall`
  - `vmipmgr`
  - `开机早期`
  - `VMToolsAgentAPI`
  - `设置ip`
  - `app.log`

失败断点：
  - **guest 代理未加载**（早期启动阶段）
  - **在会话日志里找开机早期日志**
  - **把 linux 虚拟机也按 SfSysPrep 找**

### 路径② 请求-应答（VD_AGENT_GUEST_ADDRESS）

**请求-应答模型**；日志不打印 IP 值，只能证明通道活。

日志锚点：
  - `VD_AGENT_GUEST_ADDRESS`
  - `send_guest_ip4_mac_address`
  - `get_guest_ip4_mac_address`
  - `recv agent exception report reply msg from vdc`
  - `AGENT_CHECK_RESULT_OK`
  - `AgentCheck`

失败断点：
  - **对端没来问**（不主动上报）
  - **通道不通**
  - **虚拟机自检未通过**

### 结果核验

IP 值只能在 VDC 侧看或抓包；MAC 是 VDC 的身份锚点。

日志锚点：
  - `VDC 资源列表`
  - `IP 显示`
  - `抓包`
  - `MAC`

失败断点：
  - **只在虚拟机日志里找 IP 值**（本端不打印）


## 四、常见误判

- **把「静态 IP 下发」和「IP 同步上报」当同一件事**：前者是 VDC→VMP→`SfSysPrep` 的下发，后者是 `VD_AGENT_GUEST_ADDRESS` 的请求-应答，**证据位置与时间轴完全不同**。
- **跑到终端/瘦终端上去查 IP 同步**：**本业务只与 VDC 和 qemu 交互，跟终端无关**，终端日志里没有任何 IP 下发/同步记录。
- **认为虚拟机会「主动上报 IP」**：**这是请求-应答模型**，**「IP 不同步」的第一嫌疑是「对端没来问」**。
- **期望在 `vdagent.log` 里看到具体 IP 值**：**本端不打印 IP**，只能证明通道活（`recv ... reply msg from vdc`），看 IP 值要抓包或看 VDC。
- **把 `SfSysPrep` 当死代码/已注释**：**它是内核驱动**，负责开机早期设 IP/计算机名，是 windows 虚拟机的**标准路径**（总册已纠正前版判断）。
- **在会话建立后的日志里找静态 IP 生效记录**：`SfSysPrep` 在**开机早期**工作，日志落虚拟机系统盘。
- **对 linux 虚拟机也去找 `SfSysPrep`**：linux 虚拟机走 `VMToolsAgentAPI`（`app.log`「设置ip」），实现不同。
- **把 `VDAgent::handle_client_ip_address` 当成「设置 IP」**：它处理的是**客户端上报自身地址**。
- **静态 IP 不生效就查会话通道**：应优先查**虚拟机元数据与代理（SfSysPrep / VMToolsAgentAPI）加载**。
- **认为 IPv6 不通是 bug**：**只支持 IPv4**（函数名即证据）。
- **自检未通过时继续查 IP 同步**：`AGENT_CHECK_RESULT_OK` 不成立时 IP 同步没有意义。


## 五、待确认项

- `SfSysPrep` 的日志文件名与所在路径（仅给「guest 系统盘、开机早期」）分册未给。
- VMP 侧写入元数据失败的错误串分册未给。
- `VD_AGENT_GUEST_ADDRESS` 的发起周期（周期请求 vs 事件触发）分册未给。
- `get_guest_ip4_mac_address` / `send_guest_ip4_mac_address` 是否真的完全不打印任何日志，样板仅说明无 `{函数:行号}` 锚点。
- MAC 作为身份锚点的具体用途（资源绑定 vs 审计）分册未展开。
- linux 虚拟机静态 IP 的完整链路（VMToolsAgentAPI 与 hypervisor 元数据/CPUID 的具体交互）分册未展开。

