# §7.3 vdc-setuptc — 通知终端开机（startUpClient + tc_startup.sh + wakeonlan）（`vdc`）服务端知识

## 一、服务端在链路中的角色

**三层过滤 + 一次性 CLI 的发包链**：
- **过滤①**：`GetStartUpTypeList` 只放行 `tc_feature` 里 `client_feature % 2 = 1` 的 `box_type`（**按终端型号能力位**）；
- **过滤②**：`tc_startup.sh` 只挑 `tcinfo.state = 0`；
- **过滤③**：`CheckIsEnableEditObj(AREA_OBJ_CLIENT, tcid)` 区域权限。
**`myPopen` 异步**：页面立刻 `ERROR_OK`，**只代表命令已提交**。
**`wakeonlan` 是一次性 CLI**（`ps` 看不到正常）：`send_broad_package` 组 **102 字节**包（`6×0xFF` + MAC×16）发往 **`255.255.255.255:32767`**；**`deal_wakeonlan_request` 每个 MAC 一个 socket，第 k 个失败即中止（MAC 解析失败 `-1` / 发送失败 `-2`）、后续全不发**。
**结果判据是 `tcinfo.state` 变非 0**（3 轮 / 45 秒），**不是 `wakeonlan` 返回值**（`sendto` 返回值根本没检查）。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `PHP ClientManageController（startUpClient）` | vdc/webui/php | VDC 日志族 |
| `tc_startup.sh（一次性脚本）` | vdc/bin | syslog（INFO 级） |
| `wakeonlan（一次性 CLI）` | vdc/bin | stdout / VDC 日志族 |
| `arpnotify（免费 ARP，**不是开机**）` | vdc/bin | `Arpnotify is Running` |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `start up failed! client: [...]` | **失败终端的 hardsn（INFO 级）** |
| `wakeonlan return value` | `0` 成功 / `-1` 参数 / `-2` 环境 |
| `No initialization number or macs.` | 参数缺失（`-1`） |
| `Can't socket option SO_BROADCAST` | 广播权限失败（`-2`） |

## 四、VDC 侧配置（排查时要核对的项）

- `tc_feature.client_feature` 第 0 位 = 支持网络唤醒
- `tcinfo.state`（0 = 未开机，**由终端注册上报写入**）
- 管理员区域编辑权限 `AREA_OBJ_CLIENT`
- 终端 BIOS 网络唤醒开关（终端侧）
- 广播域：**魔术包不能跨路由器**

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| syslog | start up failed! client: | **失败列表（hardsn，INFO 级）** |
| syslog | wakeonlan return value | 发包返回码 |
| tcpdump | udp port 32767 | **包是否真发出（唯一实证）** |

## 六、排障要点

- **先定是「被过滤」还是「发了包」**：查 `tc_feature` 能力位 / `tcinfo.state` / 区域权限。
- **页面 `ERROR_OK` 不能当成功**。
- 看 `start up failed!`（**INFO 级、内容是 hardsn**）。
- 抓包 `udp port 32767`：有包则 VDC 无责。
- 「靠后终端全没醒」→ 逐个 MAC 手工发，定位触发中止的那个 MAC（解析失败 `-1` 或发送失败 `-2`）。

