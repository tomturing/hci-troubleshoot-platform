# 开机故障子场景 · 路由

`vm-start.md` 主流程在子场景分流后，按下表加载细节。

| 关键词 / 错误码 | 子场景 | 加载文档 |
|----------------|--------|---------|
| 镜像忙 / `0x0100186F` / qemu-nbd | image-busy（镜像忙） | `image-busy.md` |
| 启动超时 / 开机卡住 / `0x010015BF` / vhost-user | start-timeout（启动超时） | `start-timeout.md` |
| 其他开机失败 | 通用开机失败分析 | 回 `../stages/vm-start.md` |

## 快速判据

- **镜像忙**：`LOG_ps_user.txt` 中 `qemu-nbd` 占用 `vm-disk`，或 vtpdaemon 报 `ret=-11`（加锁失败）
- **启动超时**：vtpdaemon 报 `Connect Socket Failed` / `vhost_user`，QMP 控制通道无法建立

## KB 对照

| KB | 场景 |
|----|------|
| KB-005 | 虚拟机镜像忙 |
| KB-022 | 虚拟机关机失败 / 启动超时 |
| KB-028 | 虚拟机配置问题 |
| KB-040 | 启动超时无法连接到控制通道 |
