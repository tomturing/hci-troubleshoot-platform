<script setup lang="ts">
/**
 * 技能管理（管理台）。
 *
 * 与「工具管理」一致：侧边栏只有一个父入口，页内用页签切换三个子页面。
 * - 通用技能：数据库 skill_definition，服务平台自身 agent；
 * - 小智技能：DSH 诊断实例 Pod 内的文件技能；
 * - 小服技能：DSH-V2 离线诊断实例 Pod 内的文件技能。
 *
 * 三者事实源不同（数据库目录 vs 两个实例各自的 Pod 文件目录），
 * 只共享「技能」这一信息架构位置，不共享数据。
 */
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import DshSkillManageView from './DshSkillManageView.vue'
import SkillRegistryView from './SkillRegistryView.vue'

type SkillTab = 'general' | 'xiaozhi' | 'xiaofu'

const TAB_KEYS: SkillTab[] = ['general', 'xiaozhi', 'xiaofu']

const route = useRoute()
const router = useRouter()

function resolveTab(value: unknown): SkillTab {
  return TAB_KEYS.includes(value as SkillTab) ? (value as SkillTab) : 'general'
}

const activeTab = ref<SkillTab>(resolveTab(route.query.tab))

watch(activeTab, (value) => {
  const query = { ...route.query }
  if (value === 'general') {
    delete query.tab
  } else {
    query.tab = value
  }
  router.replace({ query })
})

// 旧链接（/dsh-skills）重定向或手工改 query 时，保持页签与地址一致。
watch(
  () => route.query.tab,
  (value) => {
    const next = resolveTab(value)
    if (next !== activeTab.value) activeTab.value = next
  },
)
</script>

<template>
  <div class="skills-manage-page">
    <el-tabs v-model="activeTab" class="skills-manage-tabs">
      <el-tab-pane label="通用技能" name="general" lazy>
        <SkillRegistryView />
      </el-tab-pane>
      <el-tab-pane label="小智技能" name="xiaozhi" lazy>
        <DshSkillManageView instance="dsh" />
      </el-tab-pane>
      <el-tab-pane label="小服技能" name="xiaofu" lazy>
        <DshSkillManageView instance="dsh-offline" />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<style scoped>
.skills-manage-page {
  padding: 0;
}

.skills-manage-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}
</style>
