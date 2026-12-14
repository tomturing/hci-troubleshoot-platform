#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdi-pc-analyzer — vdi-pc（§7.13）候选根因分析器。

候选根因（CAUSES）与 ``references/vdi-pc-cause-catalog.md`` 一一对应，
每条给出日志锚点正则。``status=ok`` 时 ``verified`` 表示该候选在日志中出现；
``status=degraded``（``verified=null``）表示对应日志缺失，须按 SKILL.md 工作流
补采集后重跑，**不得**当作已排除。

用法::

    python3 scripts/analyze.py --context <ctx.md> \\
        --terminal-type <windows客户端|android8瘦终端|...> \\
        [--cause-id 01,03|all] [--time 15:30]
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
sys.path.insert(0, os.path.abspath(
    os.path.join(_HERE, os.pardir, os.pardir, "_shared")))

import common  # noqa: E402
import analyzer_runner  # noqa: E402

COMMAND_NAME = 'vdi-pc-analyzer'

SUPPORTED_TERMINALS = (
    'windows',
)

CAUSES = [
    {
        'id': '01',
        'group': '阶段一：PC 工作站服务状态',
        'desc': '抓图服务未运行导致黑屏（骨架）',
        'log_kinds': [
            'rcserver_log',
            'client_log',
        ],
        'patterns': [
            'rcserver',
            'capture.*service',
            'grab',
            '抓图服务',
            'session.*fail',
        ],
        'recommendation': '**黑屏先查 PC 工作站服务状态**：确认 rcserver 运行、会话已建立、抓屏未报错；**不要直接重连终端或重装客户端**。',
        'actions': [
            {
                'step': '1',
                'name': '查 rcserver 运行',
                'command': '确认 PC 工作站 rcserver 进程运行、会话已建立',
                'expect': '进程未运行/会话未建立=本候选',
            },
            {
                'step': '2',
                'name': '查抓屏报错',
                'command': '在 rcserver 日志过滤 capture/grab 报错',
                'expect': '抓屏失败=根因',
            },
            {
                'step': '3',
                'name': '恢复服务',
                'command': '重启 rcserver/重建会话后重开',
                'expect': '画面恢复=已解决',
            },
            {
                'step': '4',
                'name': '回归',
                'command': '重新接入确认黑屏是否复现',
                'expect': '不黑屏=已解决',
            },
        ],
        'sample': '2026-11-29 12:00:00 pcworkstation: rcserver capture service stopped, grab fail, session not established',
    },
    {
        'id': '02',
        'group': '阶段二：抓图与编码',
        'desc': '抓图/编码异常致花屏、模糊（编码配置/版本差异，骨架）',
        'log_kinds': [
            'rcserver_log',
            'client_log',
        ],
        'patterns': [
            'encoder',
            'h264',
            'mjpeg',
            'encode',
            '花屏',
            '画面模糊',
        ],
        'recommendation': '**画面花屏/模糊归编码类**：先确认抓图正常，再对比正常对象的编码配置与版本；**不要先判网络/带宽**。',
        'actions': [
            {
                'step': '1',
                'name': '确认抓图正常',
                'command': '确认 rcserver 抓屏正常，仅编码/回传画面异常',
                'expect': '抓图正常=进入编码类',
            },
            {
                'step': '2',
                'name': '对比编码配置',
                'command': '对比正常与异常对象的编码器/参数与版本',
                'expect': '存在差异=根因方向',
            },
            {
                'step': '3',
                'name': '按差异处置',
                'command': '修正编码配置或补齐版本',
                'expect': '画面正常=已解决',
            },
            {
                'step': '4',
                'name': '回归',
                'command': '重新接入观察画面质量',
                'expect': '花屏/模糊消失=已解决',
            },
        ],
        'sample': '2026-11-29 12:01:00 pcworkstation: capture ok but encode fail, h264/mjpeg encoder mismatch, 画面模糊',
    },
    {
        'id': '03',
        'group': '阶段三：输入法同步',
        'desc': '输入法状态不同步 / 中文无法输入（骨架）',
        'log_kinds': [
            'client_log',
            'rcserver_log',
        ],
        'patterns': [
            'input ?method',
            '\\bime\\b',
            '输入法',
            'keyboard layout',
            'sync.*ime',
        ],
        'recommendation': '**输入法状态不同步**只查 inputs 通道上的输入法状态上送与工作站侧注入；**键盘整体无响应不归此类**，走键鼠类。',
        'actions': [
            {
                'step': '1',
                'name': '区分范围',
                'command': '确认仅输入法状态异常，键盘其他按键可用',
                'expect': '仅输入法异常=本候选',
            },
            {
                'step': '2',
                'name': '查输入法状态上送',
                'command': '在 inputs 通道日志过滤 input method/ime',
                'expect': '状态上送缺失/错乱=根因',
            },
            {
                'step': '3',
                'name': '处置',
                'command': '按结论修正输入法状态同步或切换输入法复测',
                'expect': '中文可输入=已解决',
            },
            {
                'step': '4',
                'name': '回归',
                'command': '切换中英文与不同输入法复测',
                'expect': '状态一致=已解决',
            },
        ],
        'sample': '2026-11-29 12:02:00 pcworkstation: input method state not sync, ime mismatch on inputs channel, 输入法无法输入中文',
    },
    {
        'id': '04',
        'group': '阶段四：音频通道',
        'desc': '音频播放无声（playback 子通道，骨架）',
        'log_kinds': [
            'client_log',
            'rcserver_log',
        ],
        'patterns': [
            'playback',
            'audio',
            '无声',
            'no sound',
            'sink',
        ],
        'recommendation': '**音频无声先限定为 playback 子通道**：与 record 分开定位，确认播放子通道收发、终端输出设备与采样格式一致。',
        'actions': [
            {
                'step': '1',
                'name': '限定 playback',
                'command': '确认是播放无声、录音另行判断',
                'expect': '仅播放异常=本候选',
            },
            {
                'step': '2',
                'name': '查 playback 子通道',
                'command': '在日志过滤 playback/audio 看收发是否正常',
                'expect': '子通道无数据/报错=根因',
            },
            {
                'step': '3',
                'name': '核对输出设备',
                'command': '核对终端输出设备与采样格式',
                'expect': '设备/格式不匹配=根因',
            },
            {
                'step': '4',
                'name': '处置回归',
                'command': '修正后播放测试音频',
                'expect': '有声音=已解决',
            },
        ],
        'sample': '2026-11-29 12:03:00 pcworkstation: audio playback silent, no sound on playback sub-channel, sink format mismatch',
    },
    {
        'id': '05',
        'group': '阶段四：音频通道',
        'desc': '音频录音（麦克风）异常（record 子通道，骨架）',
        'log_kinds': [
            'client_log',
            'rcserver_log',
        ],
        'patterns': [
            'record',
            'microphone',
            '录音',
            'capture.*audio',
            'source',
        ],
        'recommendation': '**录音异常限定为 record 子通道**：与 playback 分开定位，确认麦克风采集、record 子通道与工作站侧输入设备。',
        'actions': [
            {
                'step': '1',
                'name': '限定 record',
                'command': '确认是录音异常、播放另行判断',
                'expect': '仅录音异常=本候选',
            },
            {
                'step': '2',
                'name': '查 record 子通道',
                'command': '在日志过滤 record/capture audio 看采集与收发',
                'expect': '采集无数据/报错=根因',
            },
            {
                'step': '3',
                'name': '核对输入设备',
                'command': '核对工作站侧麦克风与权限',
                'expect': '设备/权限问题=根因',
            },
            {
                'step': '4',
                'name': '处置回归',
                'command': '修正后录音测试',
                'expect': '可录音=已解决',
            },
        ],
        'sample': '2026-11-29 12:04:00 pcworkstation: record error, microphone capture source not available on record sub-channel',
    },
    {
        'id': '06',
        'group': '阶段五：键鼠输入',
        'desc': '键鼠输入无响应或不同步（inputs 注入，骨架）',
        'log_kinds': [
            'client_log',
            'rcserver_log',
        ],
        'patterns': [
            'keyboard',
            'mouse',
            'inputs',
            'input',
            '键鼠',
        ],
        'recommendation': '**键鼠无响应/不同步查 inputs 通道注入**：键盘与鼠标注入路径不同，分别确认；**系统 USB 键鼠映射走 usbredir，不属本业务**。',
        'actions': [
            {
                'step': '1',
                'name': '分键盘/鼠标',
                'command': '分别测试键盘与鼠标是否可用，确认异常范围',
                'expect': '仅某一项异常=缩小范围',
            },
            {
                'step': '2',
                'name': '查 inputs 通道',
                'command': '在日志过滤 inputs/keyboard/mouse 看收发与注入',
                'expect': '无收发/注入报错=根因',
            },
            {
                'step': '3',
                'name': '排除 usbredir',
                'command': '确认是否为系统 USB 键鼠映射场景',
                'expect': '是 USB 映射=转 usbredir 类技能',
            },
            {
                'step': '4',
                'name': '处置回归',
                'command': '按结论恢复 inputs 注入后复测键鼠',
                'expect': '键鼠正常=已解决',
            },
        ],
        'sample': '2026-11-29 12:05:00 pcworkstation: keyboard works but mouse no response, inputs channel mouse inject not received, 键鼠不同步',
    },
]

verify_cause = analyzer_runner.verify_cause


def main(argv=None):
    return analyzer_runner.run(
        COMMAND_NAME, CAUSES, SUPPORTED_TERMINALS, common, argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))