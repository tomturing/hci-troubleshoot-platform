---
name: vdi-client-https-analyzer
description: >
  深信服 VDI「PC 客户端 https/http 请求失败」工具类分析器（公共基础类）。

  PC VDI 客户端部分 https/http 请求由 libcurl 发起，失败原因不止一种：TLS/SSL 证书校验失败、
  加密套件/TLS 版本不匹配、网络代理（libcurl 默认读取 https_proxy/http_proxy 等环境变量）、
  SNI/主机名校验失败、DNS/TCP 不可达、服务端返回 4xx/5xx、ALPN/HTTP2 协商失败。

  **定位是"被调用的能力"**：只回答"这条 https/http 请求为什么失败"，不定义业务故障域。
  被 vdi-client-userauth-analyzer、vdi-client-certauth-analyzer、vdi-client-rclist-analyzer 等
  业务 skill 在"请求发不出去 / 握手失败 / 返回异常"时**直接代用**，对 7 条通用失败成因给出
  证据核对结论（每条附日志原文）。
  用于：现象为访问 VDC 超时/失败、TLS 握手失败、证书报错、请求被代理拦截、返回 4xx/5xx 时。
  以日志与 libcurl/openssl 行为为依据，无依据的现象只列为待验证假设。
---

# vdi-client-https-analyzer

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。

## 0. 定位（工具类，先读）

本 SKILL 属**工具类 / 公共基础类**（公共基础工具类）：被任意业务流
analyzer 调用，提供"**https/http 请求失败成因**"的分析能力，自身不定义业务故障域。§1 解耦规则同样适用。

**何时由调用方代用**（调用方 skill 的判断依据）：

- 现象是"访问 VDC 超时/失败""登录请求发不出去""握手失败""证书报错""请求被代理拦截""返回 4xx/5xx"；
- 调用方业务链路里某一段是"客户端经 https/http 访问 VDC"，而该段表现异常；
- 用户/工单描述指向证书、加密、代理、DNS/连通性、HTTP 状态码之一。

**不应代用**：现象明确落在其它业务域（认证密码错误、资源权限、显示/输入等），https 请求本身正常。
业务语义（是登录、是证书认证、还是取资源列表）由调用方负责，本工具只回答"这条 https 请求为什么失败"。

## 1. 业务链路（请求失败可能落在的位置）

```
1) 进程环境 / 代理：libcurl 读取 https_proxy/http_proxy/HTTPS_PROXY/HTTP_PROXY/ALL_PROXY
2) 网络可达：DNS 解析 → TCP 三次握手（443）
3) TLS 握手：证书校验（有效期/链/信任）→ SNI/主机名 → 加密套件/TLS 版本 → ALPN/HTTP2
4) 应用层：HTTP 请求已到达服务端 → 返回 2xx/4xx/5xx
```

**定位法**：失败落在上面哪一段，就命中哪一类候选。客户端日志（libcurl/openssl 报错原文）通常直接点明阶段；
无法从日志判定阶段时，按 §3 工作流用抓包/openssl 现场命令补齐。

## 2. 适用 / 不适用

**适用**：

- 访问 VDC 超时/失败，疑似客户端进程被 https/http 代理环境变量劫持（libcurl 默认读环境变量）
- TLS 握手失败、`no shared cipher`、`wrong version number`（加密套件/TLS 版本不匹配）
- `SSL certificate problem` / `certificate verify failed`（证书校验失败）
- `no alternative certificate subject name matches`（SNI/主机名不匹配）
- `Could not resolve host` / `Connection refused`（DNS/可达性问题）
- 返回 4xx/5xx（鉴权、地址、服务端异常）

**不适用**：现象属于其它业务链：回业务流总册 §0 索引或调用方 skill 重新定位。

支持端：windows / mac / linux / debian / android4 / android8 / iphone / aphone（https 失败与端类型无关，PC 为主）。

> **代理环境变量必查**：部分 PC VDI 客户端用 libcurl 发 https/http 请求，libcurl 会**默认读取进程环境变量
> `https_proxy`/`http_proxy`/`HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY`**，代理不可达或指向错误地址会导致客户端访问
> VDC 失败。排查访问 VDC 失败时**务必先**检查客户端进程环境变量：
> - Linux：`cat /proc/<VDI客户端PID>/environ | tr '\0' '\n' | grep -i proxy`
> - Windows：procexp 选中 VDI 客户端进程 → Properties → Environment 选项卡，检查是否有 http/https proxy 环境变量
>
> 有代理配置且不可用/地址错误 → 清理或改正后重试登录。（对应候选 03）

## 3. 工作流（自动执行，顺序不可跳）

1. 读总览：references/client-https-knowledge.md（libcurl 行为 + 各失败阶段对照 + 常见误判）。
2. 读候选目录：references/client-https-cause-catalog.md，按 §1 请求链路逐条核对 7 个候选的日志锚点、适用条件与反证；不执行 Python 分析脚本。
3. 核对现场证据：在当前工单日志中定向检索并回读原文，记录有支持证据 / 被反证排除 / 证据不足；需要补采集或现场命令确认时，把它列为下一步操作，不编造执行结果。
4. 输出结论：每条候选给出证据结论、当前工单内日志相对路径与必要原文，或说明缺失日志和最少补采项；业务结论由调用方结合其它证据综合。

## 5. 关联 SKILL

本 SKILL 为工具类，被以下业务 skill 调用（见各 skill 的 `## 关联 SKILL`）：

- `vdi-client-userauth-analyzer`：用户名密码认证，登录请求访问 VDC 失败时
- `vdi-client-certauth-analyzer`：证书认证，证书流程访问 VDC 失败时
- `vdi-client-rclist-analyzer`：取资源列表，rclist 请求 https 失败时
- （其它业务 skill 同理，只要其链路含"客户端经 https/http 访问 VDC"）

## 6. 参考文件

- references/client-https-knowledge.md：libcurl 行为、失败阶段对照、常见误判。
- references/client-https-cause-catalog.md：7 条候选根因（证书 / TLS / 代理 / SNI / 可达 / 应用层 / ALPN）。
