# §3.13B / §3.28（索引 #48）终端认证（guest-auth） — VDC 中心管理器（`vdc`）服务端知识

## 一、服务端在链路中的角色

下发终端认证策略（经 conf.csp）、按硬件标识认身份（auth_client_servlet）、维护设备清单。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `mod_twf_cluster` | vdc/mod_twf | mod_twf 日志 |
| `auth_client_servlet` | vdc/por | servlet 日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `/por/conf.csp` | 下发终端认证策略 |
| `/por/login_client.csp` | 终端认证（硬件标识 + auth_key） |

## 四、VDC 侧配置（排查时要核对的项）

- 终端认证策略是否启用并绑定到该终端/终端组
- 终端在设备清单中是否已注册
- dev_sn / 硬件标识是否为唯一值（避免固定值或克隆复用）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| auth_client_servlet 日志 | login_client / hardware | 认证请求与结果 |



## 六、排障要点

- 确认策略已下发且绑定到该终端。
- 核对设备清单与硬件标识唯一性。
- 标识重复时批量重置终端硬件标识（Q2026011400938）。

