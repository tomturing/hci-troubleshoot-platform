# §1.1 client-line — VDC 中心管理器（`vdc`）服务端知识

## 一、服务端在链路中的角色

下发多线路配置（config_servlet）并在选中线路上接受接入（mod_twf_cluster / schannel）。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `httpd/apache` | vdc/apache | apache error_log / access_log |
| `mod_twf_cluster` | vdc/mod_twf | mod_twf_cluster 日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `/por/config.csp` | 下发多线路配置 |
| `/por/general.csp` | 通用线路/配置（android4 MultiLineHandler 使用） |

## 四、平台侧配置（排查时要核对的项）

- 多线路地址与端口是否正确、可在终端网络可达
- 外网映射端口是否被其它业务占用（案例 Q2024061900909）
- 各线路的优先级 `?right=N` 配置

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| mod_twf_cluster 日志 | config / line | 下发的线路信息 |



## 六、排障要点

- 核对 VDC 侧线路配置的 IP:端口 与终端网络可达性一致。
- “网页能登、客户端不能”优先核对映射端口占用。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090200125 | 客户端接入资源后闪退（接入 3D 虚拟机资源 CAD1-1 后 ~30~60 秒 vdi_session 崩溃，自动重连又崩溃，共 28 次） | vdi_session 进程在视频渲染链路（VAAPI 硬件 H.264 解码 → OpenGL/EGL 视频输出，dmabuf+EGLImage 纹理上屏）调用国产 GPU DRI 驱动（cx4_dri.so / libcx4keinterface_v2.so，伴 cx4_drv_video.so / jmgpu_dri.so）时发生确定性 SIGSEGV（CR2=0x10246 页错误），崩溃点固定（vdi_session 偏移 0 | 1：根因（硬解+EGL 驱动崩溃）；2：根因（国产 GPU 驱动缺陷）；3：根因（无兜底/无守卫）；4：日志缺口（未验证项）；5：GPU 型号仲裁（待确认项）；日志锚点：`SIGSEGV`、`0x315cdb`、`Q2022101400096`；可靠度 85% |
| Q2026092100910（icare | 客户端接入 SBC2 远程应用失败，界面卡在"正在 VDI 握手"，296s 后接入资源会话超时；10:06:45 / 10:46:30 两次超时，10:31 重试后短暂恢复，10:40 再次失败 | 分层表述。churn 发起者归属为待仲裁项（M1），崩溃模块为首要候选（待 minidump 确认），均不作为"已确认"表述。 - **直接原因**：xAppInit.exe / xremoteappinit.exe 每次启动 ~2s 后以 0x40010004 (STATUS_FATAL_USER_CALLBACK_EXCEPTION) → 0xC0000409 (fail-fast) 退出，sdxsound/sdxinput 同签名 | 1：根因（组件崩溃）P0；2：根因（churn 放大）P0；3：根因（组件缺陷）P1；4：根因（churn 触发源）P1；5：根因（组件崩溃）P2；日志锚点：`0x40010004`、`STATUS_FATAL_USER_CALLBACK_EXCEPTION`、`0xC0000409`、`WM_INIT_PROC_OK`；可靠度 78% |
| Q2026092301059 | 3D 虚拟机约 2026-09-23 14:40 黑屏，重启后恢复 | vddisplay 进程（pid 8744）死亡 → 桌面捕获/编码管线（GPCapture → vddisplay 编码下发）停止产出帧 → 客户端黑屏（约 13:42 起显示管线静默，14:40 用户观察到黑屏）。 - **根本原因**：vddisplayService 的保活看门狗因代码缺陷静默失效（`KeepVDDisplayAlive.cpp`：OpenEvent 返回 NULL 时走 `Sleep(3000)+continu | 1：根本原因（保活失效）；2：直接原因（vddisplay 死亡概率）；3：加剧机制（error-64 一刀切 + 断连挂死）；4：版本级（5.9.1R2 缺陷方向）；5：未定案项补证；日志锚点：`KeepVDDisplayAlive.cpp`、`Sleep(3000)+continue`、`dwWaitTime`、`vddisplay is dead, will restart`；可靠度 85% |
| Q2026092700076 | 客户端登录资源闪退（用户描述：大约中午 12:36 左右）。登录后资源列表空白、客户端自动退出，反复多次。 | sdxc 客户端将 Terminal Service（远程桌面）资源判定为 unsupported（`CheckResourceType` 对 `RES_TYPE_TERMINALSERVICE` 直接 return false），资源列表渲染为空（`resource list count 0`）；在资源为空的情况下，客户端又被 ATrust/第三方 `force` 联动登出或用户托盘手动退出（exit code 0），表现为"登录资源 | 1：根因（资源类型不兼容）；2：根因（客户端版本）；3：根因（服务端版本）；4：根因（产品决策）；5：触发条件（ATrust 联动登出）；日志锚点：`RES_TYPE_TERMINALSERVICE`、`resource list count 0`、`force`、`GetUserClientConf 404 Not Found`；可靠度 核心根因 90%**；退出触发机制子项 |
| Q2026100900087 | 虚拟机"8.30-9.00左右黑屏重启"，桌面黑屏冻结约 14 分钟后被异常断电重启，重启后恢复。 | 虚拟机被宿主机 qemu 层强制异常断电重启——System.evtx EventID 41 Kernel-Power（08:47:55）+ EventID 6008 意外关机（08:47:59），无 EventID 1074 干净关机、无 BSOD/minidump，agent 无主动关机/重启指令。**（H2 高置信，但为 guest 侧排除法推断，缺宿主机侧实锤）** - **根本原因**：虚拟机在严重内存不足状态下运行（物理 1 | 1：根因（根本/内存）；2：根因（根本/页面文件）；3：根因（触发/监控）；4：根因（触发/用户侧）；5：根因（直接/qemu 层，待实锤）；日志锚点：`DISP_CHANGE_FAILED`、`ERROR_GEN_FAILURE`、`JGYW0005`；可靠度 约 72~75% |
| Q2026100900201 | 虚拟机反馈卡死（卡死 → 自动重启自恢复） | 分层表述。注意：具体根因在 Standard（H4 安全驱动）与 CodeTrace（GPU/vGPU 通道）之间存在分叉，需宿主侧（VMP）证据仲裁，可靠度仅为 35%，此处并列呈现而非写成定论。 - **直接原因**：虚拟机突发**系统级挂起（hang）**——pagent 09:00:20 最后一次心跳后整机周期性活动全部停止，09:01:21 以"意外关机"方式重启（Kernel-Power EventID 41，Bugchec | 1：直接原因/分叉仲裁；2：根本原因（H4 方向）；3：根本原因（GPU 通道方向）；4：触发条件/宿主扰动；可靠度 35% |
| Q2026101500665 | 2026-10-15 09:11 左右客户端登录虚拟机"点不进去"（无法接入虚拟桌面），HCI 控制台 10:16 重启虚拟机后 10:17 恢复 | 虚拟机内核驱动缺陷触发 **BugCheck 0xD1（DRIVER_IRQL_NOT_LESS_OR_EQUAL）**——某内核态驱动在过高 IRQL 下访问无效分页内存，系统蓝屏冻结，客户端无法接入。 - **根本原因**：虚拟机内核态驱动缺陷引发 0xD1，**具体故障驱动未定位**（无 minidump，BugcheckInfoFromEFI 参数全 0）；候选方向为第三方显示/镜像驱动（DameWare Mirror Driv | [高优先] 排查/更新/卸载第三方显示镜像驱动**——重点锁定 DameWare Development Mirror Driver（DWRCST.exe，远程控制镜像驱动，历史 Q2026010901819"第三方驱动致虚拟机蓝屏卡死"机制同源，本次虽非天融信但同为第三方驱动缺陷）及 seewo Virtual MonitorX、Sangfor TitanGPU 显示链路。方法：先获取并解析本次；[中优先] 核查近期驱动/安全补丁变更 |
| Q2026061001373 | 盒子使用很卡慢，替换后正常需要评估走返修 | 由于网络存在异常（丢包率高），导致盒子CPU处理瓶颈，出现VDC连接异常 | 客户网络质量差，督促客户解决网络质量： 交换机： 1，开广播抑制/ARP抑制/风暴控制 2，划分VLAN/VXLAN/端口隔离 vdc协议调优： 1，换用HEDC/SDT协议 历史案例 |

