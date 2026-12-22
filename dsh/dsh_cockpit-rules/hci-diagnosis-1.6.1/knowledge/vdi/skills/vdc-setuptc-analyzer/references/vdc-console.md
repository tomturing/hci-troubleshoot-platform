# §7.3 vdc-setuptc — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

管理员在控制台「终端管理」页点开机，**全部处理都在 VDC 侧**。终端只负责用浏览器提交请求，**不参与任何过滤或发包**；终端之所以能被叫醒，是因为它的网卡在关机态仍等待 Magic Packet。

```
浏览器（任意终端）POST 开机
  -> vdc::PHP startUpClient（操作权限 / tc_feature 能力位过滤型号 / 区域权限）
  -> vdc::myPopen 异步执行 tc_startup.sh（页面立刻返回 ERROR_OK）
  -> vdc::dbctl 查 tcinfo.state=0 拼 MAC -> wakeonlan 发 102 字节魔术包 UDP 255.255.255.255:32767
  -> 终端网卡上电 -> 脚本重查 tcinfo.state（最多 3 轮 / 45 秒）
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `startUpClient（PHP）` | vdc web 层 | VDC syslog | **三层过滤与权限校验** |
| `tc_startup.sh` | vdc 脚本层 | VDC syslog | **拼 MAC 并逐台发魔术包** |
| `wakeonlan` | vdc 脚本层 | VDC syslog（`wakeonlan return value`） | **UDP 32767 广播魔术包** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC syslog | start up failed! client: | **失败终端的 hardsn 列表** |
| VDC syslog | wakeonlan return value | 发包返回码 |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 页面返回成功但终端没醒 | **`ERROR_OK` 只代表脚本已提交** | 看 `start up failed!` 与抓包 |
| 日志方括号里的值被当 MAC | **那是 `hardsn`，不是 MAC** | 用 `hardsn` 反查 `tcinfo` 拿 MAC |
| 列表里靠后的终端全都没醒 | **批量中止** | 查脚本中止点 |
| 跨网段叫不醒 | **定向广播不出网段** | 确认终端与 VDC 同网段或放行 32767 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090701394 | 管理物理PC开机功能无法正常开启物理机，在VDC网口抓包未抓到开机的数据包信息 | 分层表述（裁决依据：CriticalReviewer 仲裁建议 + StandardAnalyzer/CodeTraceAnalyzer 证据）。 - **直接原因**：WOL 魔包未送达目标物理 PC 网卡——定向魔包因目标关机、ARP (incomplete) 内核无法构造二层帧而必不发包；广播兜底魔包（UDP 32767）亦未送达（L2 交换机广播抑制，或 PC 有线网卡未启用/不支持 WOL、BIOS 未开启）。PC 直至 15 | 1：定向失效+广播未达（区分"包未发出/未送达"）；2：广播兜底未达/L2（源自 C260212935）；3：PC 网卡 WOL 能力（源自 Q2025052311738）；4：定向 WOL 机制缺陷；5：次生：gRPC 抖动；日志锚点：`need startup`；可靠度 60% |

## 六、排障步骤（平台侧）

1. **取证转 VDC**：先看 `start up failed!` 的 hardsn 列表。
2. 抓包 `udp port 32767` 判断魔术包是否发出。
3. 按三层过滤（权限 / tc_feature / 区域）与批量中止定位。
4. 跨网段场景确认定向广播不可出网段。

## 七、平台侧专有坑

- **页面返回 `ERROR_OK` 不代表终端醒了**，只代表脚本已提交。
- **`start up failed!` 方括号里是 `hardsn` 不是 MAC**，直接拿去发包必然全失败。
- **魔术包是定向广播 `255.255.255.255:32767`**，跨网段不转发。

