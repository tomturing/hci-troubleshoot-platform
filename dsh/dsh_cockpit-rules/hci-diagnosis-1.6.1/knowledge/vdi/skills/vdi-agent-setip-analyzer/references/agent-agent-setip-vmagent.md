# §6.5 agent-setip — 虚拟机内代理（路径①生效）（`vmagent`）虚拟机侧知识

## 一、虚拟机侧在链路中的角色

虚拟机操作系统内的代理负责把元数据落到网卡与主机名：**windows 虚拟机 = `SfSysPrep`（内核驱动，开机早期经 CPUID-Hypercall，仅 DbgPrint）**；**linux 虚拟机 = `VMToolsAgentAPI`（`app.log` 打「设置ip」）**。**这是本业务真正的「生效」环节，日志在虚拟机内、不在终端。**

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `SfSysPrep（windows 虚拟机）` | guest 侧（windows 系统盘驱动） | 仅 DbgPrint（无磁盘日志） |
| `VMToolsAgentAPI（linux 虚拟机）` | guest 侧（linux 虚拟机） | VMToolsAgentAPI/app.log |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `CPUID-Hypercall 元数据读取` | 开机早期代理从 hypervisor 取配置 |

## 四、平台侧配置（排查时要核对的项）

- 代理是否随系统启动加载
- 网卡是否在白名单（windows SfSysPrep：Sangfor FastIO / Intel PRO/1000 MT / Realtek RTL8139* / Inspur FastIO）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| [SfSys]（windows，DbgView） | ip state / SetIpAddress | windows 虚拟机设 IP 记录 |
| VMToolsAgentAPI/app.log（linux） | 设置ip | linux 虚拟机设 IP 记录 |



## 六、排障要点

- 确认虚拟机的操作系统类型，选对代理的日志位置（windows→`[SfSys]`；linux→`VMToolsAgentAPI/app.log`）。
- 确认代理日志中有设置 IP 的记录与结果。
- **不要用另一个平台的代理名去找**（linux 找 `SfSysPrep` / windows 找 VMToolsAgentAPI 都是错的）。

