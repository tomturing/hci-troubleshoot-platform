---
status: active
category: solution
audience: developer, operator
last_updated: 2026-12-22
owner: 平台开发组
---

# 四端口 HTTPS 整改与 HTTP 调用方收口

## 一、背景

2026-12-22 已把 `192.168.0.2` 上 `1110/5888/6888/7888` 四端口切为「同端口双协议分流」，并把本机 `hci-staging/staging-tls` 换为 DigiCert `*.sangfor.com.cn` 受信证书。HTTPS 侧已通过验证，但平台与现网仍有多处硬编码 `http://acli.sangfor.com.cn:<port>`；明天关闭 HTTP 明文分支前必须全部收口，否则对应功能全断。

## 二、平台仓库改动

| 文件 | 改动 | 避免的故障 |
|---|---|---|
| `backend/case-service/app/config.py` | `LOG_COLLECT_RELAY_URL` 默认改 `https://acli.sangfor.com.cn:5888` | P2 代传全断（无 env 覆盖） |
| `frontend/customer/src/components/LogCollectPanel.vue` | `RELAY_URL` 改 `https://acli.sangfor.com.cn:5888/` | P1 直传下发 URL 错误 |
| `terminal_bridge/internal/logcollect/log_collect_probe.go` | `logCollectDefaultLogServer` 改 `https://` | bridge 兜底上传地址失效 |
| `terminal_bridge/internal/acli/acli.go` | x86_64 / aarch64 默认下载 URL 改 `https://acli.sangfor.com.cn:1110/...` | acli 安装/更新全断 |
| `backend/log-server/templates/upload.html` | 新版入口横幅跳转改 `https://acli.sangfor.com.cn:7888/` | 5888 首页跳新版失效 |
| `backend/log-server/app.py` | 补 `ProxyFix(app.wsgi_app, x_for=1)`，与现网 `/acli/app.py` 对齐 | nginx 反代后 P1 票据与审计 IP 全变成 `127.0.0.1` |
| `scripts/tools/sync_acli_catalog.py`、`backend/shared/resolution/catalogs/acli_command_catalog.json` | 源地址改 `https://acli.sangfor.com.cn:6888/commandList` | 命令目录同步失败 |

## 三、现网配置改动

备份目录：`/root/https-only-backup-20261222T113954Z`。

1. `/acli/templates/upload.html:296`：跳转改 `https://acli.sangfor.com.cn:7888/`，5888 重启前过 `preflight_restart.py`（`allowed: true`）后 restart。
2. `/etc/systemd/system/acli-7888.service`：`IDTRUST_REDIRECT_URI` 改 `https://acli.sangfor.com.cn:7888/login`，`daemon-reload` 后 restart。
3. `/project/acli_doc/docusaurus.config.ts` 与两份 README：`http://acli.sangfor.com.cn:6888/` 改 `https://`，执行 `npm run build` 重建静态站；构建产物中 `http://` 计数由 8880 降为 0，`https://` 为 8880。

## 四、验证

- `terminal_bridge/internal/acli` 与 `internal/logcollect` Go 单测通过；`case-service/tests/unit/test_log_collect.py` 83 例通过；前端 `LogCollectPanel.spec.ts` + `logCollectDelivery.spec.ts` 222 例通过。
- 四端口 HTTPS `ssl_verify=0`；1110 下载 Range 206；5888 `/healthz` 200、无票据 `/init_upload` 403（严格票据模式）、首页横幅链接 https；6888 `/commandList` 301 到 `https://acli.sangfor.com.cn:6888/commandList/`；7888 登录重定向到 `https://acli.sangfor.com.cn:7888/login?next=/`。
- 4443/4888 TLS 带 SNI 与无 SNI 均 `Verify return code: 0 (ok)`，4888 路由与访问源限制未改动。
- 5888 HTTPS 请求在 `/acli/logs/upload_server.log` 中记录真实客户端 IP `14.17.59.69`（`ProxyFix` + `proxy_protocol` 链路有效）。

## 五、遗留边界

- 证书 SAN 只含 `*.sangfor.com.cn` 与 `sangfor.com.cn`，不含 IP，必须用域名访问。
- 存量桌面桥 exe 不自动更新，旧 exe 内的 1110 下载 URL 仍是 `http://`；关闭 HTTP 前需按活跃度分层推动现场重装新版 exe。
- 关闭 HTTP 的最终动作：将 `/etc/nginx/stream.conf` 四个 `map` 的 `default` 从明文内部端口改指向 TLS 内部端口（1110→11101、5888→15888、6888→16888、7888→17888）并 reload nginx。详细脚本与判据见 `/aihci/ops-tls/README.md`。
