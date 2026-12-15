"""Windows 离线解析 Worker 的真实样本与边界用例。"""

from __future__ import annotations

import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
for wheel in sorted((ROOT / "vendor").glob("*.whl")):
    if str(wheel) not in sys.path:
        sys.path.insert(0, str(wheel))

from windows_log_tools.cli import main  # noqa: E402
from windows_log_tools.etl_analyze import analyze_etl  # noqa: E402
from windows_log_tools.evtx_analyze import analyze_evtx  # noqa: E402
from windows_log_tools.procmon_analyze import analyze_procmon  # noqa: E402

FIXTURES = ROOT / "tests" / "fixtures"


PROCMON_XML = """<?xml version="1.0" encoding="utf-8"?>
<procmon>
  <processlist>
    <process>
      <ProcessIndex>0</ProcessIndex><ProcessId>100</ProcessId><ParentProcessId>1</ParentProcessId>
      <ProcessName>vdiagent.exe</ProcessName><ImagePath>C:\\Program Files\\Sangfor\\vdiagent.exe</ImagePath>
      <CompanyName>Sangfor</CompanyName><Version>1.2.3</Version><Description>VDI Agent</Description>
      <StartTime>133000000000000000</StartTime><FinishTime>0</FinishTime>
    </process>
    <process>
      <ProcessIndex>1</ProcessIndex><ProcessId>200</ProcessId><ParentProcessId>1</ParentProcessId>
      <ProcessName>helper.exe</ProcessName><ImagePath>C:\\Program Files\\Other\\helper.exe</ImagePath>
      <CompanyName>Other Vendor</CompanyName>
    </process>
  </processlist>
  <eventlist>
    <event><Time_of_Day>下午 10:30:45.1234567</Time_of_Day><ProcessIndex>0</ProcessIndex><PID>100</PID>
      <Process_Name>vdiagent.exe</Process_Name><Operation>CreateFile</Operation>
      <Path>C:\\Windows\\System32\\missing.dll</Path><Result>NAME NOT FOUND</Result>
      <Detail>Desired Access: Read</Detail><Duration>0.001</Duration>
      <Stack><frame>ntdll.dll!LdrLoadDll</frame><frame>kernel32.dll!LoadLibraryExW</frame></Stack></event>
    <event><Time_of_Day>下午 10:30:46.0000000</Time_of_Day><ProcessIndex>0</ProcessIndex><PID>100</PID>
      <Process_Name>vdiagent.exe</Process_Name><Operation>RegOpenKey</Operation>
      <Path>HKLM\\SOFTWARE\\Sangfor</Path><Result>SUCCESS</Result><Detail>Desired Access: Read</Detail></event>
    <event><Time_of_Day>下午 10:30:47.5000000</Time_of_Day><ProcessIndex>1</ProcessIndex><PID>200</PID>
      <Process_Name>helper.exe</Process_Name><Operation>Load Image</Operation>
      <Path>C:\\Program Files\\Other\\helper.dll</Path><Result>ACCESS DENIED</Result></event>
  </eventlist>
</procmon>
"""


class WindowsLogToolsTest(unittest.TestCase):
    def test_evtx_real_sample_and_filters(self) -> None:
        report = analyze_evtx(str(FIXTURES / "issue_38.evtx"))
        self.assertEqual(report["status"], "complete")
        self.assertEqual(report["summary"]["events_scanned"], 1)
        self.assertEqual(report["summary"]["matching_events"], 1)
        self.assertEqual(report["events"][0]["event_id"], 4672)
        self.assertIn("Microsoft-Windows-Security-Auditing", report["events"][0]["provider"])
        self.assertTrue(any("top_event_id event_id=4672" in line for line in report["facts"]))
        self.assertFalse(any("<Event" in line for line in report["facts"]))

        filtered = analyze_evtx(
            str(FIXTURES / "issue_38.evtx"),
            {
                "event_ids": [4672],
                "levels": [0],
                "provider": "security-auditing",
                "channel": "Security",
                "keyword": "SeDebugPrivilege",
                "start_time": "2017-06-23T05:31:19Z",
                "end_time": "2017-06-23T05:32:00Z",
            },
        )
        self.assertEqual(filtered["status"], "complete")
        self.assertEqual(filtered["summary"]["matching_events"], 1)

        excluded = analyze_evtx(str(FIXTURES / "issue_38.evtx"), {"event_ids": [1]})
        self.assertEqual(excluded["status"], "complete")
        self.assertEqual(excluded["summary"]["matching_events"], 0)
        self.assertTrue(excluded["facts"])

    def test_evtx_empty_and_invalid_files_are_distinct(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            empty = directory / "empty.evtx"
            empty.write_bytes(b"")
            invalid = directory / "invalid.evtx"
            invalid.write_bytes(b"not-an-evtx" * 400)
            corrupt = directory / "corrupt.evtx"
            corrupt.write_bytes(b"ElfFile\x00" + b"\x00" * 4088)
            self.assertEqual(analyze_evtx(str(empty))["status"], "empty")
            self.assertEqual(analyze_evtx(str(invalid))["status"], "parser_failed")
            self.assertEqual(analyze_evtx(str(corrupt))["status"], "parser_failed")

    def test_etl_real_sample_coverage_and_window(self) -> None:
        report = analyze_etl(str(FIXTURES / "lxcore_kernel.etl"))
        self.assertEqual(report["status"], "complete")
        self.assertEqual(report["summary"]["trace"]["session_name"], "lxcore_kernel")
        self.assertEqual(report["summary"]["etw"]["events"], 2)
        self.assertEqual(report["coverage"]["chunks_scanned"], 3)
        self.assertGreater(report["summary"]["trace"]["duration_s"], 0)

        limited = analyze_etl(str(FIXTURES / "lxcore_kernel.etl"), {"max_chunks": 1})
        self.assertEqual(limited["status"], "partial")
        self.assertEqual(limited["coverage"]["stop_reason"], "max_chunks")
        self.assertEqual(limited["coverage"]["chunks_scanned"], 1)

        windowed = analyze_etl(
            str(FIXTURES / "lxcore_kernel.etl"),
            {
                "start_time": "2020-07-14T12:04:31Z",
                "end_time": "2020-07-14T12:04:43Z",
            },
        )
        self.assertEqual(windowed["status"], "complete")
        self.assertEqual(windowed["summary"]["etw"]["events"], 2)

        outside = analyze_etl(
            str(FIXTURES / "lxcore_kernel.etl"),
            {
                "start_time": "2030-01-01T00:00:00Z",
                "end_time": "2030-01-01T00:01:00Z",
            },
        )
        self.assertEqual(outside["status"], "complete")
        self.assertEqual(outside["summary"]["etw"]["events"], 0)
        self.assertGreaterEqual(outside["coverage"]["events_outside_window"], 2)

    def test_etl_invalid_file_fails_without_fabricating_facts(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "bad.etl"
            path.write_bytes(b"bad-etl" * 100)
            report = analyze_etl(str(path))
            self.assertEqual(report["status"], "parser_failed")
            self.assertEqual(report["facts"], [])

    def test_etl_kernel_disk_io_record_is_parsed_without_loading_etw_providers(self) -> None:
        from etl.parsers.kernel.io import DiskIo_TypeGroup1
        from etl.parsers.kernel.thread import Thread_TypeGroup1

        thread_mof = Thread_TypeGroup1.pattern.build(
            dict(
                ProcessId=8,
                ThreadId=1234,
                StackBase=0,
                StackLimit=0,
                UserStackBase=0,
                UserStackLimit=0,
                Affinity=0,
                Win32StartAddr=0,
                TebBase=0,
                SubProcessTag=0,
                BasePriority=8,
                PagePriority=5,
                IoPriority=2,
                ThreadFlags=0,
            )
        )
        mof = DiskIo_TypeGroup1.pattern.build(
            dict(
                DiskNumber=0,
                IrpFlags=0,
                TransferSize=4096,
                Reserved=0,
                ByteOffset=0,
                FileObject=0,
                Irp=0,
                HighResponseTime=0,
                IssuingThreadId=1234,
            )
        )
        timestamp_ticks = 111_016_387_360  # 样本跟踪开始后约 3 秒（QPC 自启动计时）

        def system_record(group: int, event_type: int, version: int, timestamp: int, body: bytes) -> bytes:
            size = 32 + len(body)
            record = (
                struct.pack("<HBBHBBIIQII", version, 2, 0xC0, size, event_type, group, 7, 8, timestamp, 0, 0) + body
            )
            return record + b"\x00" * (-len(record) % 8)

        record = system_record(5, 1, 3, timestamp_ticks, thread_mof) + system_record(1, 10, 3, timestamp_ticks + 1, mof)
        fixture = (FIXTURES / "lxcore_kernel.etl").read_bytes()
        chunk_header = bytearray(fixture[8192 : 8192 + 72])
        struct.pack_into("<III", chunk_header, 0, 8192, 72 + len(record), 72 + len(record))
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "disk.etl"
            path.write_bytes(fixture + bytes(chunk_header) + record + b"\x00" * (8192 - 72 - len(record)))
            report = analyze_etl(
                str(path),
                {
                    "start_time": "2020-07-14T12:04:31Z",
                    "end_time": "2020-07-14T12:04:43Z",
                },
            )
            self.assertEqual(report["status"], "complete")
            self.assertEqual(report["coverage"]["parse_errors"], 0)
            self.assertEqual(report["summary"]["disk_io"]["events"], 1)
            self.assertEqual(report["summary"]["disk_io"]["total_bytes"], 4096)
            self.assertEqual(report["summary"]["disk_io"]["reads"], 1)
            self.assertEqual(report["summary"]["processes"]["top_disk"][0]["pid"], 8)
            self.assertEqual(report["summary"]["processes"]["top_disk"][0]["disk_bytes"], 4096)

    def test_procmon_streaming_summary_and_filters(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "procmon.xml"
            path.write_text(PROCMON_XML, encoding="utf-8")
            report = analyze_procmon(str(path), {"max_events": 2})
            self.assertEqual(report["status"], "complete")
            self.assertEqual(report["summary"]["events_scanned"], 3)
            self.assertEqual(report["summary"]["process_count"], 2)
            self.assertEqual(report["summary"]["failed_events"], 2)
            self.assertEqual(report["summary"]["events_returned"], 2)
            vdiagent = next(item for item in report["summary"]["top_processes"] if item["name"] == "vdiagent.exe")
            self.assertEqual(vdiagent["company"], "Sangfor")
            failed = analyze_procmon(
                str(path),
                {
                    "process": "vdiagent",
                    "failed_only": True,
                    "operation": "CreateFile",
                    "result": "NAME NOT FOUND",
                    "keyword": "missing.dll",
                    "time_start": "22:30:45",
                    "time_end": "22:30:46",
                },
            )
            self.assertEqual(failed["status"], "complete")
            self.assertEqual(failed["summary"]["matching_events"], 1)
            self.assertEqual(failed["events"][0]["pid"], 100)
            self.assertTrue(failed["events"][0]["stack"])

            partial = analyze_procmon(str(path), {"max_scan_events": 1})
            self.assertEqual(partial["status"], "partial")
            self.assertTrue(partial["coverage"]["scan_limit_reached"])
            self.assertEqual(partial["coverage"]["events_scanned"], 1)

    def test_procmon_empty_and_malformed_xml_are_distinct(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            empty = directory / "empty.xml"
            empty.write_bytes(b"")
            malformed = directory / "malformed.xml"
            malformed.write_text("<procmon><eventlist><event>", encoding="utf-8")
            other = directory / "other.xml"
            other.write_text("<root><item>value</item></root>", encoding="utf-8")
            self.assertEqual(analyze_procmon(str(empty))["status"], "empty")
            self.assertEqual(analyze_procmon(str(malformed))["status"], "parser_failed")
            self.assertEqual(analyze_procmon(str(other))["status"], "parser_failed")

    def test_cli_writes_json_report(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "report.json"
            code = main(
                [
                    "evtx",
                    "--input",
                    str(FIXTURES / "issue_38.evtx"),
                    "--output",
                    str(output),
                    "--options",
                    json.dumps({"max_events": 1}),
                ]
            )
            self.assertEqual(code, 0)
            report = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual(report["status"], "complete")
            self.assertEqual(report["schema_version"], 1)


if __name__ == "__main__":
    unittest.main()
