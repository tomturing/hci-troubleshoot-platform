import { createPlanGate, visiblePlanState } from './plan-gate.mjs'

export const name = 'hci-weknora-agent-guard'
export const inject = ['tools', 'systemPrompt']

export const TOOL_NAMES = [
  'hci_kb_list_knowledge_bases',
  'hci_kb_search',
  'hci_kb_read_document',
  'hci_kb_find_document',
  'hci_quick_ask',
  'hci_reasoning_ask',
  'mcp__hci_weknora__support_inventory',
  'mcp__hci_weknora__support_bundle_map',
  'mcp__hci_weknora__support_collect_manifest',
  'mcp__hci_weknora__support_read',
  'mcp__hci_weknora__support_search',
  'mcp__hci_weknora__support_archive_inventory',
  'mcp__hci_weknora__support_archive_search',
  'mcp__hci_weknora__support_archive_read',
  'mcp__hci_weknora__support_sqlite_schema',
  'mcp__hci_weknora__support_sqlite_query',
  'mcp__hci_weknora__support_packet_analyze',
  'mcp__hci_weknora__support_dump_analyze',
  'mcp__hci_weknora__support_evtx_analyze',
  'mcp__hci_weknora__support_etl_analyze',
  'mcp__hci_weknora__support_procmon_analyze',
  'mcp__hci_weknora__rule_inventory',
  'mcp__hci_weknora__rule_read',
  'mcp__hci_weknora__rule_asset_inventory',
  'mcp__hci_weknora__rule_asset_read',
  'hci_evidence_status',
]

const FORBIDDEN = new Set(['subagent', 'subagent_fork'])
const UNSCOPED = new Set(['bash', 'pwsh', 'read', 'write', 'edit', 'glob', 'grep'])
const CHILD_TOOLS = new Set([...TOOL_NAMES.filter(name => name !== 'hci_evidence_status'), 'structured_output'])

export function apply(ctx, config = {}) {
  const searchDefault = config.investigationKbSearchEnabled !== false
  ctx.on('agent/created', ({ agent }) => {
    const groupBound = /^wecom-v2-group-[a-f0-9]{32}(?:-n[1-9][0-9]*)?$/u
      .test(String(agent?.id ?? agent?.session?.header?.id ?? ''))
    agent.ctx.systemPrompt.section({
      name: 'hci:investigation-efficiency',
      order: agent.ctx.systemPrompt.getSectionOrder('TOOL_WORKFLOW'),
      text: '取证效率：同一材料批次复用 inventory 文件清单，材料更新才 refresh。先按组件/节点/文件 pattern 缩小范围；同一批文件的多个字面关键词合并到 support_search.queries，并明确 any/all。已有命中只回读必要上下文，不为精确总数重复全扫。独立检查只有净收益明确才按现有 workflow 限额并行；有依赖的先完成前置检查。覆盖不足保持 partial，不因预算到时推定排除。关键机制、必要前提及影响处置的竞争解释已核对后收口，不扩大旁路调查。报告前调用 hci_evidence_status，一次补齐缺失项，使用 citation_templates 的原名和链接，避免重复生成全文修正引用。',
    })
    agent.ctx.systemPrompt.section({
      name: 'tool:workflow',
      order: agent.ctx.systemPrompt.getSectionOrder('TOOL_WORKFLOW'),
      text: groupBound
        ? '企微群只在首轮正式取证前展示一次初始排查计划，覆盖首轮同时提出的全部问题，包含诊断起点、云小服 初步推测、可能原因、验证目标与区分判据；开启案例检索时先取一次案例候选，失败则注明限制。此群后续追问、质疑、补充日志、继续和重启恢复均沿用首轮计划与证据，包括使用“新问题：”等措辞的消息；新增材料只说明本轮复核重点，局部追问直接回答，不重发计划、不重跑三阶段。检索开关表示本轮允许检索，不表示必须调用；只有新机制、竞争解释冲突或用户明确要求才追加知识检索。独立只读取证有明确并行收益时才使用 workflow，最多三个直接子 Agent，等待并核对全部结果后再收尾。'
        : '同一诊断问题只在首次正式取证前展示初始排查计划，包含诊断起点、云小服 初步推测、可能原因、验证目标与区分判据；开启案例检索时先取一次案例候选，失败则注明限制。追问、质疑、补充日志、继续和重启恢复均沿用已有计划与证据。新增材料只说明本轮复核重点；局部追问直接回答，不重跑三阶段、不重复案例检索。检索开关表示本轮允许检索，不表示必须调用；只有新机制、竞争解释冲突或用户明确要求才追加知识检索。用户明确以“新问题：”“新的故障：”“新诊断问题：”“重新开始诊断：”开启独立问题时建立新的计划；不明确时先沿用当前问题，必要时澄清。独立只读取证有明确并行收益时才使用 workflow，最多三个直接子 Agent，等待并核对全部结果后再收尾。',
    })
    agent.ctx.systemPrompt.section({
      name: 'hci:continuation-state', order: 195,
      text: () => {
        const state = visiblePlanState(agent, searchDefault)
        return `当前诊断接续状态：issue=${state.issueKey}，mode=${state.mode}，已有有效计划=${state.required && state.ready}，本轮允许案例检索=${state.weknora}。已有计划时直接接续；先回答本轮问题，只补受影响检查。逐条区分观察、检测时间与实际发生时间、直接失败条件与上游原因，不将部分节点证据推广到全部节点。`
      },
    })
    agent.ctx.systemPrompt.section({
      name: 'hci:scoped-judgments', order: 196,
      text: '所有诊断性答复都先调用 hci_evidence_status，复用 evidence_records 中的有效引用；新增材料只重新核验受影响来源。hci_finalize 的 output_kind=answer 用于局部追问，report 用于首次完整报告或有实质变化的报告。非 undetermined 判断须提交 claims：statement 与答复逐字一致，subjects 使用已读原文的稳定主机/VM 标识，逐条列出支持与反对的 evidence_ids、判断层级、时间依据和限制。每项主要判断必须有相邻路径与必要原文。告警巡检、成员检测或采样时间只能证明检测时状态，不能直接当成掉电、卡死的发生时间；两台启动记录不证明四台全部同时掉电。只有处理关键反证后才能提高确认程度，缺证保留未知。不得把门禁通过宣称为因果自动验证。support_inventory/search 使用 directory 先限制节点或子目录；按 next_after_path/next_after_byte/next_after_line 接续，不重扫全包。',
    })
    agent.ctx.systemPrompt.section({
      name: 'hci:specialized-analysis', order: 197,
      text: 'HCI 与 VDI 日志共用当前工单绑定。需要识别合包目录、VMID 或采集点时先用 support_bundle_map 定向盘点，零字节状态单独记录。HCI 支持包可直接从工单根的 sp_<IP>/ 开始，也可位于 hci/sp_<IP>/；用 rule_read 读取 hci/COLLECTION_MODULES.md，一次 log_collect 可用 -m 选择多个模块，先读取 hci/.collection-tasks.json 中的平台任务参数和有序模块，再逐模块核对 -d、-i；缺任务记录时标明未知，自定义场景的 core 槽位须结合 scenario 快照解释。先用 support_collect_manifest 汇总 log_list.json 的每节点动作结果，重要失败回读 collect_record.txt 与原文；逐包 source.json 的 collectionOrigin 可来自确切人工登记，或与 case-service 的 manual_log_server 补录在归档路径、大小、mtime 上吻合；其余保持未知，不能凭同工单存在任务就认定该包由客户端采集；.sync-meta.json 用于核实已合并归档，同单多次采集按批次另行核对。other 是独立默认专项，最终合并树的一份清单不能代表所有采集批次。纯 HCI 问题直接查平台和同一 hci/ 下的 Guest 材料；桌面问题按 VDC、宿主机、Guest、客户端的实际失败阶段追踪，并用 rule_read 读取 VDI_HCI_CHECK.md，对目标 VM 和故障窗同步做有界 HCI 底座核查。已知对象时两侧只读取证可并行；HCI 材料缺失时记录范围，发现异常时核对因果。先用规则知识按需定位 VDI 业务流；连接、黑屏或掉线时用 rule_read 读取 vdi/CONNECTION_MODES.md，确认默认模式的实际尝试路径或明确的直连、负载均衡代理、VDC 代理，并逐段取证。VDI 日志按 vdi/LOG_READING.md 和命中的 skill 文档理解，文本现场事实用 support_search/support_read 取证。需协议层证据时用 rule_read 读取 specialists/network-packet.md，再调用 support_packet_analyze；需 Windows 崩溃证据时读取 specialists/windows-dump.md，再调用 support_dump_analyze；原始 .evtx 用 support_evtx_analyze，.etl 用 support_etl_analyze，ProcMon XML 用 support_procmon_analyze。先按时窗、事件/进程或操作缩小范围，再核对返回的代表性事件、统计与覆盖状态。独立检查可交给有界 workflow 子任务，主 Agent 逐项核对返回结果。报告引用可回读的帧、转储字段或解析事件，保留解析失败、采样、符号缺失、扫描上限及采集点限制。文件名、同窗异常和解析任务完成均只作线索。',
    })
    agent.ctx.systemPrompt.section({
      name: 'vdi:log-reading', order: 198,
      text: 'VDI 问题先用 rule_read 读取 vdi/LOG_READING.md、vdi/KB/routing/problem-skill-map.md 和命中的 vdi/skills/<name>/SKILL.md。日志分析由 DSH 按 skill 的链路、候选根因与日志锚点直接完成，文本日志用 support_search/support_read 取证；原始 .evtx、.etl 和大型 ProcMon XML 用对应的 support_evtx_analyze、support_etl_analyze、support_procmon_analyze 解析工具取证。归档未展开、日志加密或后端类型未知时明确覆盖缺口。先判定是否涉及目标 VM，纯终端、管理控制台或认证链路可用 VDI 侧证据收口；涉及虚机启动、连接或运行时，按 VDC 映射和故障时窗核查实际 HCI 节点。',
    })
  })
  if (typeof ctx.tools.presentAs === 'function') ctx.tools.presentAs('native')
  const inherited = ctx.tools.schemas().map(tool => tool.name)
  const denied = inherited.filter(name => FORBIDDEN.has(name) || UNSCOPED.has(name))
  if (denied.length) ctx.tools.restrict({ deny: denied })
  ctx.tools.guard(exec => {
    if (FORBIDDEN.has(exec.name)) {
      return 'HCI diagnosis delegates only through the bounded workflow tool'
    }
    const header = exec.agent?.session?.header
    if (header?.origin === 'subagent' || (header?.delegationDepth ?? 0) > 0) {
      if (header?.origin !== 'subagent' || header?.delegationDepth !== 1 || !header?.parentSession) {
        return 'HCI diagnosis only permits direct workflow children of the root agent'
      }
      if (!CHILD_TOOLS.has(exec.name)) {
        return 'HCI workflow children may only use task-bound read-only evidence and knowledge tools'
      }
    }
    if (UNSCOPED.has(exec.name)) {
      return 'HCI diagnosis must use the task-bound support tools; unscoped shell and filesystem tools are disabled'
    }
    return undefined
  })
  ctx.tools.guard(createPlanGate(searchDefault))
}
