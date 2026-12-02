---
id: {{case_id}}
error_code: {{error_code}}
error_pattern: "{{error_pattern}}"
severity: {{severity}}
tags:
{{#each tags}}
  - {{this}}
{{/each}}
affected_tasks:
{{#each affected_tasks}}
  - {{this}}
{{/each}}
created_at: {{created_at}}
updated_at: {{updated_at}}
---

# {{title}}

## 错误描述

```
{{error_description}}
```

{{#if error_code}}
**错误码**: `{{error_code}`
{{/if}}

## 根因分析

### 原因分析

{{root_cause_analysis}}

{{#if storage_config}}
### 存储配置

| 配置项 | 值 |
|--------|-----|
{{#each storage_config}}
| {{key}} | `{{value}}` |
{{/each}}
{{/if}}

{{#if vm_config}}
### 虚拟机配置

| 配置项 | 值 |
|--------|-----|
{{#each vm_config}}
| {{key}} | `{{value}}` |
{{/each}}
{{/if}}

## 排查步骤

{{#each排查_steps}}
### Step {{@index}}: {{title}}

```bash
{{command}}
```

{{description}}
{{/each}}

## 解决方案

### 方案一: {{solution_1_title}}

{{solution_1_description}}

### 方案二: {{solution_2_title}}

{{solution_2_description}}

## 操作示例

{{#each操作_examples}}
### {{title}}

```bash
{{command}}
```

{{description}}
{{/each}}

## 受影响任务

{{#if affected_tasks}}
{{#each affected_tasks}}
- {{this}}
{{/each}}
{{/if}}

---

*最后更新: {{updated_at}}*
