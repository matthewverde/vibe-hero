"""How busy the processor and graphics chips are, from Windows' performance counters."""
import collections
import ctypes
import os
import re
import sys

MORE_DATA = 0x800007D2


class Item(ctypes.Structure):
    _fields_ = [("name", ctypes.c_wchar_p), ("status", ctypes.c_uint32), ("value", ctypes.c_double)]


class Load:
    PATHS = {"cpu": r"\Processor(_Total)\% Processor Time", "programs": r"\Process(*)\% Processor Time",
             "gpu": r"\GPU Engine(*engtype_3D)\Utilization Percentage"}

    def __init__(self):
        if sys.platform != "win32":
            raise OSError("only available on Windows")
        self.pdh = ctypes.WinDLL("pdh")
        self.query, self.counters = ctypes.c_void_p(), {}
        if self.pdh.PdhOpenQueryW(None, None, ctypes.byref(self.query)):
            raise OSError("performance counters unavailable")
        for name, path in self.PATHS.items():
            counter = ctypes.c_void_p()
            if self.pdh.PdhAddEnglishCounterW(self.query, path, None, ctypes.byref(counter)) == 0:
                self.counters[name] = counter
        self.pdh.PdhCollectQueryData(self.query)     # rates need two readings

    def _values(self, name):
        if name not in self.counters:
            return []
        size, count, form = ctypes.c_uint32(0), ctypes.c_uint32(0), 0x200 | 0x8000   # double, may exceed 100
        args = (self.counters[name], form, ctypes.byref(size), ctypes.byref(count))
        if self.pdh.PdhGetFormattedCounterArrayW(*args, None) & 0xFFFFFFFF != MORE_DATA:
            return []
        buffer = ctypes.create_string_buffer(size.value)
        if self.pdh.PdhGetFormattedCounterArrayW(*args, buffer):
            return []
        items = ctypes.cast(buffer, ctypes.POINTER(Item))
        return [(items[i].name, items[i].value) for i in range(count.value) if items[i].status < 2 and items[i].value > 0]

    def read(self):
        """Percentages since the last read. Programs are a share of the whole processor."""
        self.pdh.PdhCollectQueryData(self.query)
        programs, chips = collections.Counter(), collections.Counter()
        for name, value in self._values("programs"):
            name = name.split("#")[0]
            if name not in ("_Total", "Idle"):
                programs[name] += value / (os.cpu_count() or 1)
        for name, value in self._values("gpu"):
            chip = re.search(r"luid_\w+?_\w+?(?=_phys)", name)
            chips[chip.group() if chip else "?"] += value
        cpu = self._values("cpu")
        return {"cpu": round(cpu[0][1]) if cpu else None, "gpu": round(max(chips.values(), default=0)),
                "programs": {n: round(v, 1) for n, v in programs.most_common(3)}}
