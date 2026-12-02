<script setup lang="ts">
/**
 * 日志收集「唯一结论呈现」组件：表单失败态与结果态共用同一份渲染。
 *
 * 之前同一句 error_message 在结果态最多出现 4 次（横幅、观察事实、失败原因、
 * 诊断卡），两个视图态又各写一套模板，口径必然漂移。这里把「定界卡 / 观察事实 /
 * 失败原文 / 怎么查怎么办」收进一个组件：
 *   - 结果态的观察事实已在横幅里给出，这里不再重复；
 *   - 表单态没有横幅，观察事实在这里给出；
 *   - 失败原文与建议只在诊断卡出现一次。
 * 所有标签取自契约生成物，组件自身不写展示文案。
 */
import { computed } from 'vue'
import { UI_TEXT } from '@hci/shared'
import LogCollectDiagnosis from '@/components/LogCollectDiagnosis.vue'
import LogCollectFaultCard from './LogCollectFaultCard.vue'
import type { LogCollectDisplayView } from '@/api/logCollect'

interface CollectAlertView {
  code?: string | null
  title?: string | null
  customer_text?: string | null
  tone?: string | null
  check?: string[]
  fix?: string[]
}

const props = withDefaults(
  defineProps<{
    variant: 'form' | 'result'
    showDiagnosis?: boolean
    code?: string | null
    reason?: string
    display?: (LogCollectDisplayView & { collect_alert?: CollectAlertView | null }) | null
    conditions?: { key: string; label: string }[]
    /** 重新安装进行中：由父组件持有并发锁，子组件只负责呈现 loading 态 */
    reinstalling?: boolean
    /**
     * 这条失败是否已被之后的一次成功重装修过（父组件按时间先后判定）。
     * 为真时收起「重新安装」按钮并给出已处理说明——否则用户会在插件早已补齐、
     * 证据也显示全部节点落盘的情况下，再点一次全集群清空重发。
     */
    reinstallApplied?: boolean
  }>(),
  {
    showDiagnosis: false,
    code: null,
    reason: '',
    display: null,
    conditions: () => [],
    reinstalling: false,
    reinstallApplied: false,
  },
)

const emit = defineEmits<{ (e: 'reinstall'): void }>()

/**
 * 需要「重新安装」专属入口的失败码：插件未落盘或未装完整，但 acli 工具本身已装好。
 * 这类失败不能复用 acliFailure 安装卡——那会谎报"工具未安装"，
 * 引导用户点一个并不解决插件缺失的重传按钮。
 *
 * 011 是「插件目录空间不足导致安装不完整」：与 010 同一处置动作（重装），
 * 但要先清空间；诊断卡的检查项已经把这一步写在前面。
 */
const REINSTALL_ERROR_CODES: readonly string[] = ['LC-INSTALL-010', 'LC-INSTALL-011']
const needsReinstall = computed(
  () =>
    props.showDiagnosis && REINSTALL_ERROR_CODES.includes(String(props.code || '').trim()),
)
/** 需要入口、且这次失败还没被之后的成功重装处理过，才给按钮 */
const showReinstall = computed(() => needsReinstall.value && !props.reinstallApplied)

// 采集告警：交付成功也可能存在，客户需要「如何检查 / 如何处理」，
// 但不能与失败诊断卡混淆——这是两件正交的事。
const collectAlert = computed<CollectAlertView | null>(() => props.display?.collect_alert ?? null)

// 2026-11-16：已交付（success / partial）不再向客户呈现 fault 归因卡，
// 只保留阶段条；真正的失败结论不受影响，仍完整显示错误定位。
const showFault = computed(
  () => !['success', 'partial'].includes(String(props.display?.conclusion ?? '')),
)
</script>

<template>
  <div class="lc-status-card">
    <!-- 结果态：三段五组件 + S1-S8 阶段条；已交付时隐藏 fault 卡 -->
    <LogCollectFaultCard
      v-if="variant === 'result' && props.display"
      :display="props.display"
      :show-fault="showFault"
    />

    <!-- 观察事实：两个视图态都在这里给出一次；横幅不再重复拼这一段。
         横幅在 fault_attribution 存在时会提前返回，指望它兜底会漏掉多值条件。 -->
    <div v-if="props.conditions.length" class="lc-evidence">
      {{ UI_TEXT.labels.observed_facts }}：{{ props.conditions.map(item => item.label).join('、') }}
    </div>

    <!-- 采集告警三问：交付成功也可能出现，单独成卡且明确不是交付失败 -->
    <div v-if="collectAlert" class="lc-collect-alert">
      <div class="lc-collect-alert-head">
        <span class="lc-collect-alert-title">{{ collectAlert.title || '采集告警' }}</span>
        <el-tag v-if="collectAlert.code" size="small" effect="plain">{{ collectAlert.code }}</el-tag>
      </div>
      <p class="lc-collect-alert-problem">{{ collectAlert.customer_text }}</p>
      <div v-if="collectAlert.check?.length" class="lc-collect-alert-block">
        <strong>如何确认</strong>
        <ol><li v-for="(item, index) in collectAlert.check" :key="`ca-check-${index}`">{{ item }}</li></ol>
      </div>
      <div v-if="collectAlert.fix?.length" class="lc-collect-alert-block">
        <strong>如何处理</strong>
        <ol><li v-for="(item, index) in collectAlert.fix" :key="`ca-fix-${index}`">{{ item }}</li></ol>
      </div>
    </div>

    <!-- 失败原文 + 怎么查 + 怎么办：全页唯一一处 -->
    <LogCollectDiagnosis
      v-if="props.showDiagnosis"
      :code="props.code ?? null"
      :reason="props.reason ?? ''"
    />
    <!-- 插件不完整专属入口：诊断文案建议"重新安装"，但此前没有任何可点的按钮。
         放在统一状态卡而不是 acliFailure 卡，避免把"工具已装但插件缺失"误报成"工具未装"。 -->
    <div v-if="showReinstall" class="lc-reinstall">
      <el-button
        type="primary"
        size="small"
        :loading="props.reinstalling"
        :disabled="props.reinstalling"
        @click="emit('reinstall')"
      >
        重新安装
      </el-button>
      <span class="lc-reinstall-hint">
        安装器会清空集群节点的插件目录并重新分发，完成后需重新下发场景清单。
      </span>
    </div>
    <!-- 已被之后的成功重装修过：撤掉按钮，并说明这条诊断为何还在。
         只撤按钮不说话，用户会以为功能丢了；不说清"诊断是历史记录"，
         又会以为修复没生效。 -->
    <div v-else-if="needsReinstall" class="lc-reinstall-done">
      本工单已在这次失败之后完成过一次强制重装，无需再次重装；可点下方「重新收集」验证。
    </div>
  </div>
</template>

<style scoped>
.lc-collect-alert {
  margin-top: 8px;
  padding: 12px;
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: 6px;
  background: var(--el-color-warning-light-9);
}
.lc-collect-alert-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.lc-collect-alert-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-color-warning-dark-2);
}
.lc-collect-alert-problem {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--el-text-color-primary);
}
.lc-collect-alert-block {
  margin-top: 10px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}
.lc-collect-alert-block strong {
  color: var(--el-text-color-primary);
}
.lc-collect-alert-block ol {
  margin: 4px 0 0;
  padding-left: 20px;
}
.lc-collect-alert-block li {
  margin-top: 2px;
}
.lc-reinstall {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.lc-reinstall-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
/* 已处理说明：与可点的入口区分开，不抢诊断卡的注意力 */
.lc-reinstall-done {
  margin-top: 10px;
  font-size: 12px;
  color: var(--el-color-success);
}
</style>
