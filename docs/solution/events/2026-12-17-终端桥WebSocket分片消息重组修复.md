---
status: active
category: solution
audience: developer, operator
last_updated: 2026-12-17
owner: team
---

# 2026-12-17 终端桥 WebSocket 分片消息重组修复

## 现象

工单 `Q2026110302166` 在平台修复脚本下发后重新发起日志收集
（task `497c02d8-ebb0-4a8d-a36d-6a183c6ea2d6`，trace `lc-Q2026110302166-1797499990575`），
任务创建响应已正确携带 `script_files`（`asyscol`，sha256
`a0b0ed5d9dd3aa14d12c5cf0b238e430fd7f2b5f1d66720fb9aae5c51ad1dff0`），但任务一直停在
`pending / progress=0`，桥侧没有 `log_collect.start action=create`。

`bridge_execution_logs`（bridge 实例 `fe74ca27-fd7a-5be6-9203-a897f1f25b13`，版本
`v2.39.0-116-g83af8e94`）在 09:33:18.699–09:33:21.175 出现 133 条
`bridge.消息解析失败`，单条 payload 体积分布为 131000 字节（主体）、111014、19986、53081 等，
合计 **16,801,095 字节**，与双架构脚本 base64 + JSON 包装后的体积吻合；紧接着只有
`log_collect.capabilities` 正常回包，没有 `create`。

## 根因

浏览器把超过约 128KB 的单条 WebSocket 消息按 RFC 6455 拆成多个分片帧（文本帧 +
ContinuationFrame）。终端桥使用的 `golang.org/x/net/websocket` 中
`websocket.Message.Receive`（`Codec.Receive`）是**按帧**读取，`hybiFrameHandler` 只把续帧的
OpCode 改写为原类型后直接返回，不会把续帧载荷拼回同一条消息。于是 16.8MiB 的 `create`
消息被拆成 133 段，每一段都被 `json.Unmarshal` 当成独立消息解析失败并 `continue`，`create`
永远进不了业务分发。

此前没有暴露，是因为平台脚本下发缺陷导致 `create` 消息很小；配套文件修复后首次真正携带
6.4MiB 二进制脚本的 base64 内容，触发了该协议层限制。

## 修复

`terminal_bridge/cmd/bridge/dispatch.go`：派发循环不再调用 `websocket.Message.Receive`，
改为在 `websocket.Conn.Read` 返回的连续载荷流上创建 `json.Decoder`，逐条解码完整 JSON 值。
`Conn.Read` 在帧结束时自动读取下一帧，因此续帧会被无缝拼接；协议中每条消息都是一个独立
JSON 对象，Decode 可按值边界正确切分。

边界处理：

- 正常关闭/对端断开（`io.EOF` / `io.ErrUnexpectedEOF`）仍按“WebSocket 接收结束”记录并退出。
- 非 EOF 解码错误记录“消息解析失败”后断开连接：流式解码出错后无法保证后续字节仍对齐
  消息边界，继续读取只会把后续消息拼进坏数据。
- 协议消息均为 JSON 对象（无二进制帧），流式解码不改变任何既有路由与业务字段。
- `ws.MaxPayloadBytes` 仍保留在服务端配置中供直接使用 `Codec.Receive` 的场景/测试使用；
  派发入口不再受帧上限限制（原实现按帧计限，跨帧消息本就不受限）。

## 验证

新增 `terminal_bridge/cmd/bridge/dispatch_fragment_test.go`：通过原始 WebSocket 握手连接
测试服务器，按浏览器方式把一个 256KB+ 的 JSON 消息拆成 4 个掩码帧（1 个文本帧 + 3 个续帧）
发送，断言派发入口能完整重组并返回 `vm_console_result`（非法 operation 被入口拒绝）。

- 修复前：测试复现 3 条逐帧“消息解析失败”，等待响应超时失败。
- 修复后：单测通过；`cd terminal_bridge && go test -timeout 300s ./...` 全量通过。

## 部署与遗留

- 该修复只在终端桥 exe 中，必须随 main 合并后由 `Build terminal_bridge` 工作流重新生成
  `frontend/customer/public/downloads/terminal_bridge.exe`，现场重新安装后才生效；
  未重装的新版本桥仍会在携带二进制脚本的 `create` 上失败。
- 现场旧任务 `497c02d8-ebb0-4a8d-a36d-6a183c6ea2d6` 是本次失败留下的 `pending` 孤儿记录，
  重装新桥后需先取消/结束该任务再重新发起采集（否则会因进行中任务互斥返回 409）。
