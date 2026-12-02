# 故障诊断报告

## 一、基本信息

| 项目 | 内容 |
|------|------|
| 问题ID | {{icare_id}} |
| 问题类型 | {{problem_type}} |
| 涉及服务 | {{affected_services}} |
| 发生时间 | {{occurred_at}} |
| 严重程度 | {{severity}} |

## 二、问题描述

{{problem_description}}

{{#if error_code}}
**错误码**: `{{error_code}}`
{{/if}}

{{#if trace_id}}
**Trace ID**: `{{trace_id}}`
{{/if}}

## 三、日志分析

### 3.1 匹配日志条目

找到 **{{log_match_count}}** 条匹配的日志条目。

```
{{log_snippets}}
```

### 3.2 调用链分析

**服务统计**: ERROR: {{error_count}} | WARN: {{warn_count}} | INFO: {{info_count}}

```
{{call_chain}}
```

## 四、根因分析

### 4.1 直接原因

{{root_cause_direct}}

### 4.2 根本原因

{{root_cause_root}}

### 4.3 影响范围

{{impact_scope}}

## 五、解决方案

### 5.1 立即处理

{{solution_immediate}}

### 5.2 根本修复

{{solution_f根治}}

### 5.3 预防措施

{{solution_prevention}}

## 六、操作步骤

{{#each solution_steps}}
### Step {{@index}}: {{title}}

```bash
{{command}}
```

{{description}}
{{/each}}

## 七、相关配置

{{#if vm_config}}
### 虚拟机配置

| 配置项 | 值 |
|--------|-----|
{{#each vm_config}}
| {{key}} | `{{value}}` |
{{/each}}
{{/if}}

{{#if storage_config}}
### 存储配置

| 配置项 | 值 |
|--------|-----|
{{#each storage_config}}
| {{key}} | `{{value}}` |
{{/each}}
{{/if}}

## 八、类似案例

{{#if related_cases}}
参考以下相似案例：
{{#each related_cases}}
- {{id}}: {{title}}（案例全文按 id 在技能案例库中查找）
{{/each}}
{{/if}}

---

*报告生成时间: {{generated_at}}*
*故障自动排障系统 v1.0*
