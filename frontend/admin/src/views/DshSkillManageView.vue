<script setup lang="ts">
/**
 * DSH 实例技能（技能管理页的「小智技能」/「小服技能」两个页签）
 *
 * 与「通用技能」页的区别（必须保持）：
 * - 通用技能页读写的是数据库 skill_definition，服务对象是平台自身 agent；
 * - 本页读写的是 DSH Pod 内 <DSH_HOME>/skills 目录，服务对象是 DSH 两个实例。
 *
 * 文件工作台的交互约束：
 * - 左侧保留目录层级，支持展开/折叠与拖拽调整宽度；点击文件在新标签页打开。
 * - 右侧标签页独立保存每个文件的预览/编辑状态；Markdown 默认预览、双击进入编辑。
 * - 脚本按扩展名做语法高亮；大于 300KB 的文件退化为纯文本，避免卡死浏览器。
 * - 默认只读展示；写操作要求实例在播种白名单内。保存/删除都会生成新版本，下次加载生效。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Refresh, EditPen, View, Clock, Check, Document, Folder, Plus, Delete,
} from '@element-plus/icons-vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import python from 'highlight.js/lib/languages/python'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import json from 'highlight.js/lib/languages/json'
import yaml from 'highlight.js/lib/languages/yaml'
import ini from 'highlight.js/lib/languages/ini'
import sql from 'highlight.js/lib/languages/sql'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import makefile from 'highlight.js/lib/languages/makefile'
import xml from 'highlight.js/lib/languages/xml'
import 'highlight.js/styles/github.css'
import {
  basename,
  buildSkillFileTree,
  fileKind,
  highlightLanguage,
  stripFrontmatter,
  type SkillFileEntry,
  type SkillFileTreeNode,
} from '@/utils/skillFileTree'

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

interface OpenFile {
  path: string
  content: string
  savedContent: string
  mode: 'preview' | 'edit'
  loading: boolean
  error: string
  isNew: boolean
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

for (const [name, language] of Object.entries({
  bash, python, javascript, typescript, json, yaml, ini, sql, dockerfile, makefile, xml,
})) {
  hljs.registerLanguage(name, language)
}

const meta = computed(() => INSTANCE_META[props.instance])
const apiBase = computed(() => (props.instance === 'dsh' ? '/api/dsh' : '/api/dsh-offline'))

const skills = ref<DshSkill[]>([])
const seeds = ref<string[]>([])
const loading = ref(false)
const keyword = ref('')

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
    case 'active': return { type: 'success', text: '已生效' }
    case 'drift': return { type: 'warning', text: '现场已漂移' }
    case 'missing': return { type: 'danger', text: '目录缺失' }
    case 'disabled': return { type: 'info', text: '未启用' }
    default: return { type: 'info', text: '未播种' }
  }
}

function formatBytes(bytes?: number): string {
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
const saving = ref(false)

const treeData = computed<SkillFileTreeNode[]>(() => buildSkillFileTree(files.value))
const defaultExpanded = computed(() => treeData.value.filter((node) => node.type === 'dir').map((node) => node.path))
const writable = computed(() => Boolean(current.value?.enabled && current.value?.present))

// ===== 文件标签页 =====
const openFiles = ref<OpenFile[]>([])
const activeFilePath = ref('')
const activeFile = computed(() => openFiles.value.find((file) => file.path === activeFilePath.value) || null)

function closeFileTab(path: string) {
  const index = openFiles.value.findIndex((file) => file.path === path)
  if (index < 0) return
  openFiles.value.splice(index, 1)
  if (activeFilePath.value === path) {
    activeFilePath.value = openFiles.value[Math.min(index, openFiles.value.length - 1)]?.path || ''
  }
}

async function openSkill(skill: DshSkill, tab: 'files' | 'versions' = 'files') {
  current.value = skill
  drawerVisible.value = true
  activeTab.value = tab
  openFiles.value = []
  activeFilePath.value = ''
  versions.value = []
  files.value = []
  await refreshDetail()
}

async function loadFileList() {
  if (!current.value?.present || !current.value.activeVersion) {
    files.value = []
    return
  }
  try {
    const data = await request<{ files: SkillFileEntry[] }>(
      `/skills/${current.value.name}/versions/${current.value.activeVersion}/files`,
    )
    files.value = data.files
    // 首次打开自动打开 SKILL.md；后续刷新保留管理员已经打开的工作区。
    if (openFiles.value.length === 0 && data.files.some((file) => file.path === 'SKILL.md')) {
      await openFile('SKILL.md')
    }
  } catch (error) {
    ElMessage.error(`加载文件列表失败：${(error as Error).message}`)
  }
}

async function refreshDetail() {
  if (!current.value) return
  try {
    const detail = await request<DshSkill & { versionsDetail: SkillVersion[] }>(
      `/skills/${current.value.name}`,
    )
    versions.value = detail.versionsDetail || []
    if (!detail.present) {
      activeTab.value = 'versions'
      openFiles.value = []
      activeFilePath.value = ''
    }
    current.value = detail
    await loadFileList()
  } catch (error) {
    ElMessage.error(`加载技能详情失败：${(error as Error).message}`)
  }
}

async function openFile(path: string, isNew = false) {
  if (openFiles.value.some((file) => file.path === path)) {
    activeFilePath.value = path
    return
  }
  const tab: OpenFile = {
    path, content: '', savedContent: '', mode: isNew ? 'edit' : 'preview',
    loading: !isNew, error: '', isNew,
  }
  openFiles.value.push(tab)
  // ref 数组会把 push 进去的对象转成响应式代理；必须改代理对象，
  // 直接改上面的原始 tab 不会触发渲染，标签页会永远停在「加载中…」。
  const reactiveTab = openFiles.value[openFiles.value.length - 1]
  activeFilePath.value = path
  if (isNew) return
  try {
    const data = await request<{ content: string }>(
      `/skills/${current.value!.name}/versions/${current.value!.activeVersion}/file?path=${encodeURIComponent(path)}`,
    )
    reactiveTab.content = data.content
    reactiveTab.savedContent = data.content
  } catch (error) {
    reactiveTab.error = (error as Error).message
    ElMessage.warning((error as Error).message)
  } finally {
    reactiveTab.loading = false
  }
}

function onTreeNodeClick(data: SkillFileTreeNode) {
  if (data.type === 'file') void openFile(data.path)
}

function setMode(file: OpenFile, mode: 'preview' | 'edit') {
  if (mode === 'edit' && !writable.value) {
    ElMessage.warning('该实例未开启技能播种白名单，本页只读')
    return
  }
  file.mode = mode
}

function onDoubleClick(file: OpenFile) {
  if (file.mode === 'preview') setMode(file, 'edit')
}

function cancelEdit(file: OpenFile) {
  file.content = file.savedContent
  if (file.isNew) {
    closeFileTab(file.path)
    return
  }
  file.mode = 'preview'
}

async function createFile() {
  if (!current.value || !writable.value) return
  try {
    const result = await ElMessageBox.prompt(
      '输入相对技能目录的文件路径，可直接写子目录（如 scripts/check.sh）',
      '新建文件',
      {
        confirmButtonText: '创建并编辑',
        cancelButtonText: '取消',
        inputPlaceholder: 'scripts/new.sh',
        inputValidator: (value) => {
          const path = (value || '').trim()
          if (!path) return '路径不能为空'
          if (path.startsWith('/') || path.split('/').some((part) => part === '..' || part === '.' || !part)) {
            return '路径必须在技能目录内，不能包含 /、.. 或空目录段'
          }
          return true
        },
      },
    )
    const path = result.value.trim()
    if (openFiles.value.some((file) => file.path === path)) {
      ElMessage.warning('该文件已在工作区打开')
      activeFilePath.value = path
      return
    }
    await openFile(path, true)
  } catch {
    // 用户取消
  }
}

async function saveFile(file: OpenFile) {
  if (!current.value) return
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
      { method: 'PUT', body: JSON.stringify({ path: file.path, content: file.content, note }) },
    )
    current.value = detail
    file.savedContent = file.content
    file.isNew = false
    file.mode = 'preview'
    ElMessage.success(`已保存，生成版本 ${detail.savedVersion}；DSH 下次加载技能即生效`)
    await refreshDetail()
  } catch (error) {
    ElMessage.error(`保存失败：${(error as Error).message}`)
  } finally {
    saving.value = false
  }
}

async function deleteFile(file: OpenFile) {
  if (!current.value || !writable.value) return
  if (file.path === 'SKILL.md') {
    ElMessage.warning('SKILL.md 是技能入口文件，不能删除，请编辑内容')
    return
  }
  try {
    await ElMessageBox.confirm(
      `删除 ${file.path} 会生成一个新版本；当前会话若已加载该脚本，下次加载才生效。`,
      '删除文件',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    const detail = await request<DshSkill & { deletedVersion: string }>(
      `/skills/${current.value.name}/file?path=${encodeURIComponent(file.path)}`,
      { method: 'DELETE' },
    )
    current.value = detail
    closeFileTab(file.path)
    ElMessage.success(`已删除 ${file.path}，生成版本 ${detail.deletedVersion}`)
    await refreshDetail()
  } catch (error) {
    ElMessage.error(`删除失败：${(error as Error).message}`)
  }
}

// ===== 渲染 =====
const renderCache = new Map<string, { content: string; html: string }>()

function cached(key: string, content: string, render: () => string): string {
  const hit = renderCache.get(key)
  if (hit && hit.content === content) return hit.html
  const html = render()
  if (renderCache.size > 40) renderCache.clear()
  renderCache.set(key, { content, html })
  return html
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!)
}

function markdownHtml(file: OpenFile): string {
  return cached(`md:${file.path}`, file.content, () => {
    try {
      return DOMPurify.sanitize(marked.parse(stripFrontmatter(file.content), { async: false }) as string)
    } catch {
      return `<pre>${escapeHtml(file.content)}</pre>`
    }
  })
}

function codeHtml(file: OpenFile): string {
  const language = highlightLanguage(file.path)
  // 超大文件不进高亮器：2MB 的正则扫描会冻结浏览器标签页。
  if (!language || file.content.length > 300_000) return ''
  return cached(`code:${file.path}`, file.content, () => {
    try {
      return hljs.highlight(file.content, { language, ignoreIllegals: true }).value
    } catch {
      return escapeHtml(file.content)
    }
  })
}

// ===== 目录树宽度拖拽 =====
const widthKey = `dsh-skill-tree-width-${props.instance}`
const treeWidth = ref(Number(localStorage.getItem(widthKey) || 320))
let disposingResize = false

function startResize(event: MouseEvent) {
  const startX = event.clientX
  const startWidth = treeWidth.value
  const onMove = (moveEvent: MouseEvent) => {
    treeWidth.value = Math.min(640, Math.max(220, startWidth + moveEvent.clientX - startX))
  }
  const onUp = () => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
    localStorage.setItem(widthKey, String(treeWidth.value))
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
  disposingResize = true
}

onBeforeUnmount(() => {
  if (disposingResize) localStorage.setItem(widthKey, String(treeWidth.value))
})

// ===== 版本操作 =====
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
    openFiles.value = []
    activeFilePath.value = ''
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
      confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning',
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
      <el-input v-model="keyword" placeholder="搜索技能名或描述" clearable class="search-input" />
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
          <div class="skill-desc">
            {{ row.activeVersionSource === 'adopted' ? '接管现场版本' : row.activeVersionSource === 'admin' ? '管理台保存' : '' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="130">
        <template #default="{ row }"><el-tag :type="statusMeta(row).type" effect="light">{{ statusMeta(row).text }}</el-tag></template>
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

    <el-drawer v-model="drawerVisible" class="skill-drawer" size="92%" :with-header="false" destroy-on-close>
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
          type="warning" :closable="false" show-icon class="drift-tip"
          title="现场目录与当前版本不一致"
          description="技能目录可能被 DSH Agent 或人工直接修改过。保存任一文件会以现场内容生成新版本；也可以从版本页切换回历史版本覆盖现场。"
        />
        <el-alert
          v-if="!current.enabled"
          type="info" :closable="false" show-icon class="drift-tip"
          title="该实例未开启此技能的播种白名单"
          description="本实例对技能只读。需要在环境仓 values 的 dsh.skills.seeds 中显式开启，并重新部署后才可编辑。"
        />
        <el-alert
          v-if="!current.present"
          type="error" :closable="false" show-icon class="drift-tip"
          title="现场目录不存在"
          description="技能未落盘。可在「版本」页选择一个历史版本切换回来恢复现场。"
        />

        <el-tabs v-model="activeTab" class="drawer-tabs">
          <el-tab-pane label="文件" name="files" :disabled="!current.present">
            <div class="workbench">
              <div class="tree-pane" :style="{ width: `${treeWidth}px` }">
                <div class="pane-toolbar">
                  <span class="pane-title">文件</span>
                  <el-tooltip content="新建文件（路径可含子目录）" placement="bottom">
                    <el-button link :icon="Plus" :disabled="!writable" @click="createFile" />
                  </el-tooltip>
                  <el-tooltip content="刷新文件列表" placement="bottom">
                    <el-button link :icon="Refresh" @click="refreshDetail" />
                  </el-tooltip>
                  <span class="tree-count">{{ files.length }}</span>
                </div>
                <el-tree
                  :data="treeData"
                  :props="{ label: 'name', children: 'children' }"
                  node-key="path"
                  :default-expanded-keys="defaultExpanded"
                  class="file-tree"
                  @node-click="onTreeNodeClick"
                >
                  <template #default="{ data }">
                    <div class="tree-node" :title="data.path">
                      <el-icon class="tree-icon"><Folder v-if="data.type === 'dir'" /><Document v-else /></el-icon>
                      <span class="tree-label">{{ data.name }}</span>
                      <span v-if="data.type === 'file'" class="tree-size">{{ formatBytes(data.size) }}</span>
                    </div>
                  </template>
                </el-tree>
              </div>

              <div class="resize-handle" title="拖动调整左侧宽度" @mousedown.prevent="startResize"></div>

              <div class="editor-pane">
                <template v-if="activeFile">
                  <div class="editor-toolbar">
                    <span class="mono file-path">{{ activeFile.path }}</span>
                    <div class="toolbar-actions">
                      <el-button-group>
                        <el-button size="small" :type="activeFile.mode === 'preview' ? 'primary' : undefined" :icon="View" @click="setMode(activeFile, 'preview')">预览</el-button>
                        <el-button size="small" :type="activeFile.mode === 'edit' ? 'primary' : undefined" :icon="EditPen" :disabled="!writable" @click="setMode(activeFile, 'edit')">编辑</el-button>
                      </el-button-group>
                      <el-button size="small" :icon="Delete" :disabled="!writable || activeFile.path === 'SKILL.md'" @click="deleteFile(activeFile)">删除</el-button>
                      <template v-if="activeFile.mode === 'edit'">
                        <el-button size="small" @click="cancelEdit(activeFile)">取消</el-button>
                        <el-button size="small" type="primary" :icon="Check" :loading="saving" @click="saveFile(activeFile)">保存并生效</el-button>
                      </template>
                    </div>
                  </div>

                  <el-tabs v-model="activeFilePath" type="card" class="file-tabs" closable @tab-remove="closeFileTab">
                    <el-tab-pane v-for="file in openFiles" :key="file.path" :name="file.path">
                      <template #label>
                        <span class="tab-label" :title="file.path">
                          <el-icon><Document /></el-icon>{{ basename(file.path) }}
                          <span v-if="file.content !== file.savedContent" class="dirty-dot">•</span>
                        </span>
                      </template>
                      <div class="tab-content" @dblclick="onDoubleClick(file)">
                        <div v-if="file.loading" class="viewer-placeholder">加载中…</div>
                        <div v-else-if="file.error" class="viewer-placeholder error-text">{{ file.error }}</div>
                        <textarea
                          v-else-if="file.mode === 'edit'"
                          v-model="file.content"
                          class="code-editor"
                          spellcheck="false"
                        />
                        <article
                          v-else-if="fileKind(file.path) === 'markdown'"
                          class="markdown-body"
                          v-html="markdownHtml(file)"
                        />
                        <pre v-else-if="codeHtml(file)" class="code-view" v-html="codeHtml(file)"></pre>
                        <pre v-else class="code-view plain">{{ file.content }}</pre>
                      </div>
                    </el-tab-pane>
                  </el-tabs>
                </template>
                <div v-else class="viewer-placeholder empty">从左侧选择文件，双击内容可直接进入编辑</div>
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="版本" name="versions">
            <el-table :data="versions" size="small">
              <el-table-column label="版本" width="220">
                <template #default="{ row }">
                  <span class="mono">{{ row.version }}</span>
                  <el-tag v-if="row.version === current.activeVersion" size="small" type="success" class="active-tag">生效中</el-tag>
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
                  <el-button link type="primary" :disabled="!writable || row.version === current.activeVersion" @click="activateVersion(row.version)">切换到此版本</el-button>
                  <el-button link type="danger" :disabled="!writable || row.version === current.activeVersion" @click="deleteVersion(row.version)">删除</el-button>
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
.dsh-skill-page { padding: 20px; }
.page-header { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 16px; }
.page-header h2 { margin: 0 0 6px; font-size: 20px; }
.subtitle { margin: 0; color: var(--el-text-color-secondary); font-size: 13px; }
.scope-tip { margin-bottom: 16px; }
.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.instance-hint, .seed-hint { color: var(--el-text-color-secondary); font-size: 12px; }
.search-input { width: 240px; margin-left: auto; }
.skill-name { font-weight: 600; }
.skill-desc { color: var(--el-text-color-secondary); font-size: 12px; margin-top: 2px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mono { font-family: var(--el-font-family-mono, monospace); font-size: 12px; }

.drawer-body { height: 100%; display: flex; flex-direction: column; padding: 0 16px 12px; }
.drawer-header { display: flex; align-items: flex-start; justify-content: space-between; padding: 16px 0 10px; }
.drawer-header h3 { margin: 0 0 6px; }
.drawer-meta { display: flex; align-items: center; gap: 12px; color: var(--el-text-color-secondary); font-size: 12px; }
.drift-tip { margin-bottom: 10px; }
.drawer-tabs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.drawer-tabs :deep(.el-tabs__content) { flex: 1; min-height: 0; }
.drawer-tabs :deep(.el-tab-pane) { height: 100%; }

.workbench { display: flex; height: 100%; min-height: 0; border: 1px solid var(--el-border-color-lighter); border-radius: 6px; overflow: hidden; }
.tree-pane { flex: 0 0 auto; display: flex; flex-direction: column; min-width: 0; background: var(--el-fill-color-blank); }
.pane-toolbar { height: 38px; flex: 0 0 38px; display: flex; align-items: center; gap: 6px; padding: 0 8px; border-bottom: 1px solid var(--el-border-color-lighter); }
.pane-title { font-size: 13px; font-weight: 600; margin-right: auto; }
.tree-count { color: var(--el-text-color-secondary); font-size: 12px; }
.file-tree { flex: 1; min-height: 0; overflow: auto; padding: 4px 2px; }
.tree-node { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; font-size: 12px; }
.tree-icon { color: var(--el-text-color-secondary); flex: 0 0 auto; }
.tree-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tree-size { margin-left: auto; color: var(--el-text-color-placeholder); font-size: 11px; flex: 0 0 auto; }
.resize-handle { flex: 0 0 5px; cursor: col-resize; background: var(--el-border-color-lighter); transition: background .15s; }
.resize-handle:hover { background: var(--el-color-primary-light-5); }
.editor-pane { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--el-fill-color-blank); }
.editor-toolbar { height: 38px; flex: 0 0 38px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 10px; border-bottom: 1px solid var(--el-border-color-lighter); }
.file-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--el-text-color-secondary); }
.toolbar-actions { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.file-tabs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.file-tabs :deep(.el-tabs__header) { margin: 0; flex: 0 0 auto; }
.file-tabs :deep(.el-tabs__content) { flex: 1; min-height: 0; }
.file-tabs :deep(.el-tab-pane) { height: 100%; }
.tab-label { display: inline-flex; align-items: center; gap: 4px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dirty-dot { color: var(--el-color-warning); font-size: 16px; line-height: 0; }
.tab-content { height: 100%; min-height: 0; overflow: auto; padding: 12px 16px 24px; }
.viewer-placeholder { height: 100%; display: flex; align-items: center; justify-content: center; color: var(--el-text-color-secondary); border: 1px dashed var(--el-border-color); border-radius: 6px; }
.viewer-placeholder.error-text { color: var(--el-color-danger); }
.code-editor { width: 100%; height: 100%; min-height: 400px; border: 1px solid var(--el-border-color-lighter); border-radius: 4px; padding: 12px; resize: none; outline: none; font-family: var(--el-font-family-mono, monospace); font-size: 12px; line-height: 1.6; tab-size: 2; }
.code-view { margin: 0; padding: 14px 16px; background: var(--el-fill-color-lighter); border-radius: 6px; font-family: var(--el-font-family-mono, monospace); font-size: 12px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; }
.code-view.plain { color: var(--el-text-color-primary); }
.markdown-body { max-width: 980px; font-size: 13px; line-height: 1.75; color: var(--el-text-color-primary); }
.markdown-body :deep(h1), .markdown-body :deep(h2), .markdown-body :deep(h3) { margin: 18px 0 8px; }
.markdown-body :deep(pre) { padding: 12px; overflow: auto; background: var(--el-fill-color-lighter); border-radius: 6px; }
.markdown-body :deep(code) { font-family: var(--el-font-family-mono, monospace); font-size: 12px; }
.markdown-body :deep(table) { border-collapse: collapse; margin: 10px 0; }
.markdown-body :deep(th), .markdown-body :deep(td) { border: 1px solid var(--el-border-color); padding: 4px 10px; }
.active-tag { margin-left: 8px; }
</style>

<style>
/* 抽屉被 teleport 到 body，作用域样式无法命中其 body 容器。 */
.skill-drawer .el-drawer__body { padding: 0; height: 100%; overflow: hidden; }
</style>
