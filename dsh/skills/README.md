# DSH 技能种子（`/opt/dsh-skills`）

本目录是 DSH 诊断实例的**技能种子**：镜像构建时整体复制到 `/opt/dsh-skills`，容器启动时由
`dsh/docker-entrypoint.sh` 播种到 `<DSH_HOME>/skills/<name>`（见下方"播种规则"）。

| 技能 | 用途 | 调用方式 | 运行时依赖 |
|---|---|---|---|
| `ai-troubleshoot/` | HCI 工单日志自动排障流水线（场景匹配 → 并行检索 → KB 匹配 → 环境健康度 → 报告 → 经验沉淀） | **绑定工单的诊断任务默认路径**：模型侧可见（无 `disable-model-invocation`），技能内阶段 0 强制先输出「初始排查计划」再跑编排；普通问答不启用 | `bash`、`python3`（仅标准库）、`flock` |

## 播种规则

- 由环境变量 `DSH_SEED_SKILLS`（空格分隔的技能名）控制，**为空就不播种**。离线实例（DSH-V2）保持为空，
  两个实例共用同一镜像但只有诊断实例会拿到技能。
- 只在 `<DSH_HOME>/skills/<name>` **不存在**时复制。技能目录支持热编辑（DSH 的 `dsh-skill-filesystem`
  每次加载都重读文件），因此重启不会覆盖现场改动；要让镜像里的新版本生效，删掉持久化目录里的那份再重启。
- 运行时数据与技能目录分离：`AT_DATA_DIR`（KB 案例、根因库、索引自进化产物）与 `AT_REPORTS_DIR`
  （报告）必须指向持久化可写目录（Chart 的 `dsh.skills.env`），自进化只写数据目录，不改技能目录。

## 管理台热编辑与版本（`admin/server.mjs`）

管理台「DSH技能」页通过 Pod 内的 `admin/server.mjs` 读写技能目录，链路：

```
admin-ui -> api-gateway(/api/dsh/skills, require_admin)
         -> Service:8080/__internal/skills/ (dsh-proxy)
         -> 127.0.0.1:3099 (本服务)
```

- **只监听 127.0.0.1**，`/__internal/` 不匹配 Ingress 的 `/dsh` 前缀，公网不可达。
- **保存即热生效**：原子替换现场文件（`SKILL.md` 最后写），watcher 收到变更后目录刷新；
  技能正文每次加载都会重读，脚本与参考文档同样是热更新。
- **版本快照**放在 `<DSH_HOME>/.skill-store/<name>/`（`skills` 的同级目录，watcher 不扫描），
  回滚就是把旧快照重新物化到现场目录。
- **启用边界**：只有 `DSH_SEED_SKILLS` 白名单内的技能可写；离线实例白名单为空，管理台对它只读。
  启用/停用技能必须改环境仓 values，不能在管理台绕过。

测试：`node --test dsh/skills/admin/server.test.mjs`。
设计说明：`docs/solution/events/2026-12-03-DSH技能热编辑与版本管理.md`。

## `ai-troubleshoot` 不是手写的

`ai-troubleshoot/` 由 `build/build_ai_troubleshoot.py` 从原始技能包**机械改写**得到，每一处替换都断言
恰好命中一次。**不要直接改 `ai-troubleshoot/` 下的文件**——改了也会在下一次组装时丢失。

```bash
# 在仓库根目录执行；<原始包目录> 在仓库之外
python3 dsh/skills/build/build_ai_troubleshoot.py <原始包目录>            # 重新组装（覆盖 ai-troubleshoot/）
python3 dsh/skills/build/build_ai_troubleshoot.py <原始包目录> --check    # 只校验入库产物与组装结果是否一致
```

`SKILL.md` 与 `references/configuration.md` 是整体重写的，源文件在 `build/templates/`。
脚本头部的 docstring 列出了全部改写口径（裁剪远程抓取与代码仓库、工单布局改写、多节点覆盖、版本识别回退等）。

## 相关文档

- 设计与决策：`docs/solution/events/2026-12-02-DSH诊断接入ai-troubleshoot技能.md`
- 诊断实例私有的全局指令（技能例外段）：`dsh/agent-instructions/AGENTS.md`
