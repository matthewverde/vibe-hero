"""Reads the Pico guitar adapter through the Windows joystick API, outside the browser."""
import ctypes
import sys
import time

BUTTONS = ("green", "red", "yellow", "blue", "orange", "strum_up", "strum_down", "minus", "plus")
SUPPORTED = sys.platform == "win32"


class Guitar:
    def __init__(self):
        class Info(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint32) for n in "size flags x y z r u v buttons number pov r1 r2".split()]
        self.mm = ctypes.WinDLL("winmm")
        self.mm.timeBeginPeriod(1)
        self.info = Info()
        self.info.size, self.info.flags = ctypes.sizeof(Info), 0xFF     # JOY_RETURNALL
        self.pad = None

    def find(self):
        caps = ctypes.create_string_buffer(1024)
        for i in range(16):
            # Caps start with 16-bit manufacturer and product IDs; 2E8A is the Pico.
            if self.mm.joyGetDevCapsW(i, caps, 728) == 0 and caps.raw[:2] == b"\x8a\x2e" and self.mm.joyGetPosEx(i, ctypes.byref(self.info)) == 0:
                self.pad = i
                return True
        return False

    def read(self):
        """(buttons, axes), or None if it was unplugged."""
        if self.mm.joyGetPosEx(self.pad, ctypes.byref(self.info)):
            self.pad = None
            return None
        i = self.info
        return i.buttons & 0x1FF, (i.x, i.y, i.z, i.r, i.u, i.v)


def names(mask):
    return [n for i, n in enumerate(BUTTONS) if mask >> i & 1]


def judge(readings):
    """Turn a list of (buttons, axes) into a verdict."""
    seen, always = 0, 0x1FF
    for buttons, _ in readings:
        seen |= buttons
        always &= buttons
    # 0 to 65535. Windows gives 32767 for every axis until the first real reading arrives.
    whammy = [axes[2] for _, axes in readings if axes[:3] != (32767,) * 3] or [0]
    out = {"whammyMovedPercent": round((max(whammy) - min(whammy)) / 655.35), "readings": len(readings), "buttonsSeen": names(seen), "buttonsNotPressed": names(0x1FF & ~seen)}
    # The joystick on a working guitar always trembles by a few steps, even untouched.
    if len(set(readings)) < 3:
        return {"working": False, "problem": "The adapter is plugged in, but nothing is changing. The guitar probably isn't getting through: "
                "check the four wires (red pin 36, white pin 38, green pin 6, yellow pin 7), then replug the USB cable.", **out}
    if always:
        out["heldTheWholeTime"] = names(always)
    return {"working": True, **out}


def check(seconds):
    if not SUPPORTED:
        return {"message": "The guitar can only be checked on Windows."}
    guitar = Guitar()
    if not guitar.find():
        return {"working": False, "problem": "Windows can't see the guitar adapter. Check the USB cable and replug it."}
    readings, end = [], time.perf_counter() + seconds
    while time.perf_counter() < end:
        r = guitar.read()
        if r is None:
            return {"working": False, "problem": "The adapter disconnected during the check. Look for a loose USB cable."}
        readings.append(r)
        time.sleep(0.002)
    return judge(readings)
