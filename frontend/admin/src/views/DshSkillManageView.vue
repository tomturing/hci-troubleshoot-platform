<script setup lang="ts">
/**
 * DSH 实例技能（技能管理页的「小智技能」/「小服技能」两个页签）
 *
 * 与「通用技能」页的区别（必须保持）：
 * - 通用技能页读写的是数据库 skill_definition，服务对象是平台自身 agent；
 * - 本页读写的是 DSH Pod 内 <DSH_HOME>/skills 目录，服务对象是 DSH 两个实例。
 *
 * 交互约束：
 * - 默认只读展示；点击「编辑」才进入可写状态，避免误触改动线上技能。
 * - 保存即生成新版本并原子替换现场文件，DSH 下一次加载技能即生效（无需重启）。
 * - 「启用」不在本页做：技能是否播种由环境仓 values 决定，本页只能改内容。
 * - 实例由父页签通过 props 指定，本页不再提供实例切换控件。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, EditPen, View, Clock, Check } from '@element-plus/icons-vue'

type InstanceKey = 'dsh' | 'dsh-offline'

const props = withDefaults(defineProps<{ instance?: InstanceKey }>(), { instance: 'dsh' })

interface SkillFrontmatter {
  name?: string
  description?: string
  version?: string
  userInvocable?: boolean
  modelInvocable?: boolean
}

interface SkillVersion {
  version: string
  source: string
  note?: string
  createdBy?: string
  createdAt?: string
  fileCount?: number
  bytes?: number
  checksum?: string
}

interface DshSkill {
  name: string
  enabled: boolean
  present: boolean
  status: 'active' | 'drift' | 'missing' | 'absent' | 'disabled'
  activeVersion: string | null
  activeVersionSource: string | null
  activeUpdatedAt: string | null
  fileCount: number
  bytes: number
  checksum: string | null
  frontmatter: SkillFrontmatter
  versions: number
  drift: boolean
}

interface SkillFileEntry {
  path: string
  size: number
}

interface InstanceMeta {
  label: string
  subtitle: string
  hint: string
}

const INSTANCE_META: Record<InstanceKey, InstanceMeta> = {
  dsh: {
    label: '小智技能',
    subtitle:
      'DSH 小智（诊断实例）Pod 内的文件技能。保存后立即写入现场目录并生成版本，DSH 下次加载技能即生效，无需重启。',
    hint: '已开启 ai-troubleshoot 播种',
  },
  'dsh-offline': {
    label: '小服技能',
    subtitle:
      'DSH 小服（V2 离线诊断实例）Pod 内的文件技能。该实例默认不播种技能，本页只读。',
    hint: '默认不播种技能，本页只读',
  },
}

const meta = computed(() => INSTANCE_META[props.instance])
const skills = ref<DshSkill[]>([])
const seeds = ref<string[]>([])
const loading = ref(false)
const keyword = ref('')

const apiBase = computed(() => (props.instance === 'dsh' ? '/api/dsh' : '/api/dsh-offline'))

const filteredSkills = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  if (!q) return skills.value
  return skills.value.filter(
    (skill) =>
      skill.name.toLowerCase().includes(q) ||
      (skill.frontmatter.description || '').toLowerCase().includes(q),
  )
})

function statusMeta(skill: DshSkill): { type: 'success' | 'warning' | 'danger' | 'info'; text: string } {
  switch (skill.status) {
    case 'active':
      return { type: 'success', text: '已生效' }
    case 'drift':
      return { type: 'warning', text: '现场已漂移' }
    case 'missing':
      return { type: 'danger', text: '目录缺失' }
    case 'disabled':
      return { type: 'info', text: '未启用' }
    default:
      return { type: 'info', text: '未播种' }
  }
}

function formatBytes(bytes: number): string {
  if (!bytes) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function formatTime(value: string | null): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase.value}${path}`, {
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  })
  const text = await response.text()
  let payload: any = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }
  if (!response.ok) {
    const detail = payload?.detail || payload?.message || `HTTP ${response.status}`
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return payload as T
}

async function loadSkills() {
  loading.value = true
  try {
    const data = await request<{ seeds: string[]; skills: DshSkill[] }>('/skills')
    skills.value = data.skills
    seeds.value = data.seeds
  } catch (error) {
    skills.value = []
    ElMessage.error(`加载 DSH 技能失败：${(error as Error).message}`)
  } finally {
    loading.value = false
  }
}

// ===== 详情抽屉 =====
const drawerVisible = ref(false)
const current = ref<DshSkill | null>(null)
const versions = ref<SkillVersion[]>([])
const files = ref<SkillFileEntry[]>([])
const activeTab = ref<'files' | 'versions'>('files')
const selectedPath = ref('')
const fileContent = ref('')
const fileLoading = ref(false)
const fileError = ref(false)
const editing = ref(false)
const editContent = ref('')
const saving = ref(false)

const writable = computed(() => Boolean(current.value?.enabled))
// 空文件是合法内容，不能拿 content === '' 当失败判据，否则空文件永远无法编辑。
const canEditFile = computed(
  () => writable.value && Boolean(selectedPath.value) && !fileLoading.value && !fileError.value,
)

async function openSkill(skill: DshSkill, tab: 'files' | 'versions' = 'files') {
  current.value = skill
  drawerVisible.value = true
  activeTab.value = tab
  editing.value = false
  selectedPath.value = ''
  fileContent.value = ''
  fileError.value = false
  versions.value = []
  files.value = []
  await refreshDetail()
}

async function refreshDetail() {
  if (!current.value) return
  try {
    const detail = await request<DshSkill & { versionsDetail: SkillVersion[] }>(
      `/skills/${current.value.name}`,
    )
    versions.value = detail.versionsDetail || []
    // 现场目录缺失时没有可浏览的文件，直接切到版本页引导恢复。
    if (!detail.present) {
      activeTab.value = 'versions'
      files.value = []
      selectedPath.value = ''
      fileContent.value = ''
    }
    current.value = detail
    await loadFiles()
  } catch (error) {
    ElMessage.error(`加载技能详情失败：${(error as Error).message}`)
  }
}

async function loadFiles() {
  if (!current.value?.present || !current.value.activeVersion) return
  try {
    const data = await request<{ files: SkillFileEntry[] }>(
      `/skills/${current.value.name}/versions/${current.value.activeVersion}/files`,
    )
    files.value = data.files
    if (!selectedPath.value && data.files.length > 0) {
      const skillMd = data.files.find((file) => file.path === 'SKILL.md')
      await selectFile(skillMd?.path || data.files[0].path)
    }
  } catch (error) {
    ElMessage.error(`加载文件列表失败：${(error as Error).message}`)
  }
}

async function selectFile(path: string) {
  if (!current.value) return
  selectedPath.value = path
  editing.value = false
  fileLoading.value = true
  fileError.value = false
  fileContent.value = ''
  try {
    const data = await request<{ content: string }>(
      `/skills/${current.value.name}/versions/${current.value.activeVersion}/file?path=${encodeURIComponent(path)}`,
    )
    fileContent.value = data.content
    editContent.value = data.content
  } catch (error) {
    // 二进制或超大文件不允许在线查看；保留路径以便提示，而不是静默失败。
    fileContent.value = ''
    fileError.value = true
    ElMessage.warning((error as Error).message)
  } finally {
    fileLoading.value = false
  }
}

function startEdit() {
  editing.value = true
  editContent.value = fileContent.value
}

function cancelEdit() {
  editing.value = false
  editContent.value = fileContent.value
}

async function saveFile() {
  if (!current.value || !selectedPath.value) return
  let note = ''
  try {
    const result = await ElMessageBox.prompt('本次修改会生成一个新版本，填写变更说明（可选）', '保存技能文件', {
      confirmButtonText: '保存并生效',
      cancelButtonText: '取消',
      inputPlaceholder: '例如：修正 KB-040 的排查步骤',
      inputValidator: (value) => (value || '').length <= 200 || '变更说明最多 200 字',
    })
    note = result.value || ''
  } catch {
    return
  }

  saving.value = true
  try {
    const detail = await request<DshSkill & { savedVersion: string }>(
      `/skills/${current.value.name}/file`,
      {
        method: 'PUT',
        body: JSON.stringify({ path: selectedPath.value, content: editContent.value, note }),
      },
    )
    current.value = detail
    editing.value = false
    ElMessage.success(`已保存，生成版本 ${detail.savedVersion}；DSH 下次加载技能即生效`)
    await refreshDetail()
    await selectFile(selectedPath.value)
  } catch (error) {
    ElMessage.error(`保存失败：${(error as Error).message}`)
  } finally {
    saving.value = false
  }
}

async function activateVersion(version: string) {
  if (!current.value) return
  try {
    await ElMessageBox.confirm(
      `切换后现场目录会立即变成版本 ${version}，正在进行的会话下一次加载技能时生效。`,
      '切换到该版本',
      { confirmButtonText: '立即切换', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    const detail = await request<DshSkill & { activatedVersion: string }>(
      `/skills/${current.value.name}/activate`,
      { method: 'POST', body: JSON.stringify({ version }) },
    )
    current.value = detail
    selectedPath.value = ''
    fileContent.value = ''
    ElMessage.success(`已切换到版本 ${detail.activatedVersion}`)
    await refreshDetail()
  } catch (error) {
    ElMessage.error(`切换版本失败：${(error as Error).message}`)
  }
}

async function deleteVersion(version: string) {
  if (!current.value) return
  try {
    await ElMessageBox.confirm(`删除版本 ${version} 后不可恢复（不会影响当前生效版本）。`, '删除版本', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    const detail = await request<DshSkill>(`/skills/${current.value.name}/versions/${version}`, {
      method: 'DELETE',
    })
    current.value = detail
    ElMessage.success(`已删除版本 ${version}`)
    await refreshDetail()
  } catch (error) {
    ElMessage.error(`删除版本失败：${(error as Error).message}`)
  }
}

onMounted(loadSkills)
watch(
  () => props.instance,
  async () => {
    drawerVisible.value = false
    await loadSkills()
  },
)
</script>

<template>
  <div class="dsh-skill-page">
    <div class="page-header">
      <div>
        <h2>{{ meta.label }}</h2>
        <p class="subtitle">{{ meta.subtitle }}</p>
      </div>
      <el-button :icon="Refresh" :loading="loading" @click="loadSkills">刷新</el-button>
    </div>

    <el-alert
      type="info"
      :closable="false"
      show-icon
      class="scope-tip"
      title="这一页维护的是 DSH 实例 Pod 内的文件技能"
      description="「通用技能」页维护平台自身 agent 的数据库技能目录，与这里不是同一份数据。技能是否启用由环境仓 values 的播种白名单决定，本页只能改内容，不能开启未播种的技能。"
    />

    <div class="toolbar">
      <span class="instance-hint">{{ meta.hint }}</span>
      <el-input
        v-model="keyword"
        placeholder="搜索技能名或描述"
        clearable
        class="search-input"
      />
      <span class="seed-hint">播种白名单：{{ seeds.length ? seeds.join('、') : '空（只读）' }}</span>
    </div>

    <el-table v-loading="loading" :data="filteredSkills" stripe class="skill-table">
      <el-table-column label="技能" min-width="260">
        <template #default="{ row }">
          <div class="skill-name">{{ row.name }}</div>
          <div class="skill-desc">{{ row.frontmatter.description || '（未解析到 description）' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="生效版本" width="180">
        <template #default="{ row }">
          <span class="mono">{{ row.activeVersion || '-' }}</span>
          <div class="skill-desc">{{ row.activeVersionSource === 'adopted' ? '接管现场版本' : row.activeVersionSource === 'admin' ? '管理台保存' : '' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="130">
        <template #default="{ row }">
          <el-tag :type="statusMeta(row).type" effect="light">{{ statusMeta(row).text }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="版本数" width="90" align="center">
        <template #default="{ row }">{{ row.versions }}</template>
      </el-table-column>
      <el-table-column label="文件 / 大小" width="150">
        <template #default="{ row }">{{ row.fileCount }} 个 / {{ formatBytes(row.bytes) }}</template>
      </el-table-column>
      <el-table-column label="最近更新" width="190">
        <template #default="{ row }">{{ formatTime(row.activeUpdatedAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="170" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" :icon="View" @click="openSkill(row)">查看</el-button>
          <el-button link type="primary" :icon="Clock" @click="openSkill(row, 'versions')">版本</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="drawerVisible" size="78%" :with-header="false" destroy-on-close>
      <div v-if="current" class="drawer-body">
        <div class="drawer-header">
          <div>
            <h3>{{ current.name }}</h3>
            <div class="drawer-meta">
              <el-tag :type="statusMeta(current).type" effect="light">{{ statusMeta(current).text }}</el-tag>
              <span class="mono">当前版本：{{ current.activeVersion || '-' }}</span>
              <span>{{ current.fileCount }} 个文件 / {{ formatBytes(current.bytes) }}</span>
            </div>
          </div>
          <el-button @click="drawerVisible = false">关闭</el-button>
        </div>

        <el-alert
          v-if="current.drift"
          type="warning"
          :closable="false"
          show-icon
          class="drift-tip"
          title="现场目录与当前版本不一致"
          description="技能目录可能被 DSH Agent 或人工直接修改过。保存任一文件会以现场内容生成新版本；也可以从版本页切换回历史版本覆盖现场。"
        />
        <el-alert
          v-if="!current.enabled"
          type="info"
          :closable="false"
          show-icon
          class="drift-tip"
          title="该实例未开启此技能的播种白名单"
          description="本实例对技能只读。需要在环境仓 values 的 dsh.skills.seeds 中显式开启，并重新部署后才可编辑。"
        />
        <el-alert
          v-if="!current.present"
          type="error"
          :closable="false"
          show-icon
          class="drift-tip"
          title="现场目录不存在"
          description="技能未落盘。可在「版本」页选择一个历史版本切换回来恢复现场。"
        />

        <el-tabs v-model="activeTab" class="drawer-tabs">
          <el-tab-pane label="文件" name="files" :disabled="!current.present">
            <div class="file-layout">
              <div class="file-list">
                <div
                  v-for="file in files"
                  :key="file.path"
                  class="file-item"
                  :class="{ selected: file.path === selectedPath }"
                  @click="selectFile(file.path)"
                >
                  <span class="file-path">{{ file.path }}</span>
                  <span class="file-size">{{ formatBytes(file.size) }}</span>
                </div>
              </div>
              <div class="file-viewer">
                <div class="viewer-header">
                  <span class="mono">{{ selectedPath || '选择左侧文件' }}</span>
                  <div>
                    <el-button v-if="!editing" size="small" :icon="EditPen" :disabled="!canEditFile" @click="startEdit">
                      编辑
                    </el-button>
                    <template v-else>
                      <el-button size="small" @click="cancelEdit">取消</el-button>
                      <el-button size="small" type="primary" :loading="saving" :icon="Check" @click="saveFile">
                        保存并生效
                      </el-button>
                    </template>
                  </div>
                </div>
                <div v-if="fileLoading" class="viewer-placeholder">加载中…</div>
                <el-input
                  v-else-if="editing"
                  v-model="editContent"
                  type="textarea"
                  :rows="26"
                  class="editor"
                  spellcheck="false"
                />
                <pre v-else-if="!fileError" class="viewer">{{ fileContent }}</pre>
                <div v-else class="viewer-placeholder">该文件不支持在线查看（二进制或超过 2MB）</div>
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="版本" name="versions">
            <el-table :data="versions" size="small">
              <el-table-column label="版本" width="220">
                <template #default="{ row }">
                  <span class="mono">{{ row.version }}</span>
                  <el-tag v-if="row.version === current.activeVersion" size="small" type="success" class="active-tag">
                    生效中
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="来源" width="100">
                <template #default="{ row }">
                  {{ row.source === 'adopted' ? '接管' : row.source === 'admin' ? '管理台' : row.source }}
                </template>
              </el-table-column>
              <el-table-column label="变更说明" prop="note" min-width="200" show-overflow-tooltip />
              <el-table-column label="时间" width="190">
                <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
              </el-table-column>
              <el-table-column label="文件" width="90" align="center">
                <template #default="{ row }">{{ row.fileCount ?? '-' }}</template>
              </el-table-column>
              <el-table-column label="操作" width="150" fixed="right">
                <template #default="{ row }">
                  <el-button
                    link
                    type="primary"
                    :disabled="!writable || row.version === current.activeVersion"
                    @click="activateVersion(row.version)"
                  >
                    切换到此版本
                  </el-button>
                  <el-button
                    link
                    type="danger"
                    :disabled="!writable || row.version === current.activeVersion"
                    @click="deleteVersion(row.version)"
                  >
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.dsh-skill-page {
  padding: 20px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 16px;
}

.page-header h2 {
  margin: 0 0 6px;
  font-size: 20px;
}

.subtitle {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}

.scope-tip {
  margin-bottom: 16px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.instance-hint,
.seed-hint {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.search-input {
  width: 240px;
  margin-left: auto;
}

.skill-name {
  font-weight: 600;
}

.skill-desc {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  margin-top: 2px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.mono {
  font-family: var(--el-font-family-mono, monospace);
  font-size: 12px;
}

.drawer-body {
  padding: 0 8px 8px;
}

.drawer-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 12px;
}

.drawer-header h3 {
  margin: 0 0 6px;
}

.drawer-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.drift-tip {
  margin-bottom: 12px;
}

.drawer-tabs {
  margin-top: 8px;
}

.file-layout {
  display: flex;
  gap: 12px;
  height: 62vh;
}

.file-list {
  width: 280px;
  overflow: auto;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  padding: 4px;
}

.file-item {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
}

.file-item:hover {
  background: var(--el-fill-color-light);
}

.file-item.selected {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.file-path {
  word-break: break-all;
}

.file-size {
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.file-viewer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.viewer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  gap: 12px;
}

.viewer {
  flex: 1;
  margin: 0;
  padding: 12px;
  overflow: auto;
  background: var(--el-fill-color-lighter);
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
  line-height: 1.6;
}

.editor :deep(textarea) {
  font-family: var(--el-font-family-mono, monospace);
  font-size: 12px;
  line-height: 1.6;
}

.viewer-placeholder {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--el-text-color-secondary);
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
}

.active-tag {
  margin-left: 8px;
}
</style>
