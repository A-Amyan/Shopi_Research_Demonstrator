"""Measure an owned Windows Ollama process tree on a fixed, local workload."""

import ctypes as C
from ctypes import wintypes as W
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import time
import urllib.request

ROOT = Path(__file__).resolve().parent
PORT = 11443
SAMPLE_SECONDS = 0.1
K32 = C.WinDLL("kernel32", use_last_error=True)
PSAPI = C.WinDLL("psapi", use_last_error=True)


class Entry(C.Structure):
    _fields_ = [
        ("size", W.DWORD), ("usage", W.DWORD), ("pid", W.DWORD),
        ("heap", C.c_size_t), ("module", W.DWORD), ("threads", W.DWORD),
        ("parent", W.DWORD), ("priority", W.LONG), ("flags", W.DWORD),
        ("name", W.WCHAR * 260),
    ]


class Memory(C.Structure):
    _fields_ = [("size", W.DWORD), ("faults", W.DWORD)] + [
        (field, C.c_size_t) for field in (
            "peak_working_set", "working_set", "peak_paged_pool", "paged_pool",
            "peak_nonpaged_pool", "nonpaged_pool", "pagefile", "peak_pagefile",
        )
    ]


K32.CreateToolhelp32Snapshot.argtypes = [W.DWORD, W.DWORD]
K32.CreateToolhelp32Snapshot.restype = W.HANDLE
K32.Process32FirstW.argtypes = [W.HANDLE, C.POINTER(Entry)]
K32.Process32NextW.argtypes = K32.Process32FirstW.argtypes
K32.OpenProcess.argtypes = [W.DWORD, W.BOOL, W.DWORD]
K32.OpenProcess.restype = W.HANDLE
K32.CloseHandle.argtypes = [W.HANDLE]
K32.GetProcessTimes.argtypes = [W.HANDLE] + [C.POINTER(W.FILETIME)] * 4
PSAPI.GetProcessMemoryInfo.argtypes = [W.HANDLE, C.POINTER(Memory), W.DWORD]


def descendants(pid):
    snapshot = K32.CreateToolhelp32Snapshot(2, 0)
    if snapshot == C.c_void_p(-1).value:
        raise C.WinError(C.get_last_error())
    ancestry = {}
    try:
        entry = Entry(size=C.sizeof(Entry))
        ok = K32.Process32FirstW(snapshot, C.byref(entry))
        while ok:
            ancestry[entry.pid] = entry.parent
            ok = K32.Process32NextW(snapshot, C.byref(entry))
    finally:
        K32.CloseHandle(snapshot)
    found = {pid}
    while True:
        children = {p for p, parent in ancestry.items() if parent in found}
        if children <= found:
            return found
        found.update(children)


def metrics(pid):
    process = K32.OpenProcess(0x0400 | 0x0010, False, pid)
    if not process:
        return None
    try:
        created, exited, kernel, user = [W.FILETIME() for _ in range(4)]
        memory = Memory(size=C.sizeof(Memory))
        if not K32.GetProcessTimes(process, *map(C.byref, (created, exited, kernel, user))):
            return None
        if not PSAPI.GetProcessMemoryInfo(process, C.byref(memory), memory.size):
            return None
        ticks = sum((item.dwHighDateTime << 32) + item.dwLowDateTime for item in (kernel, user))
        return {"cpu_seconds": ticks / 10_000_000, "working_set_bytes": memory.working_set}
    finally:
        K32.CloseHandle(process)


def sample(pid):
    return {p: m for p in descendants(pid) if (m := metrics(p)) is not None}


def await_local():
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(40):
        try:
            with opener.open(f"http://127.0.0.1:{PORT}/api/version", timeout=1) as response:
                return json.load(response)["version"]
        except OSError:
            time.sleep(.25)
    raise RuntimeError("The owned local Ollama instance did not start.")


def workload(node, env, arm, mode):
    return [node, "--experimental-transform-types", str(ROOT / "profile-workload.mjs"), arm, mode]


def profile(node, env, server_pid, arm):
    subprocess.run(workload(node, env, arm, "warmup"), env=env, check=True, stdout=subprocess.DEVNULL)
    beginning = sample(server_pid)
    if len(beginning) < 2:
        raise RuntimeError("The warm Ollama inference worker was not visible in the process sample.")
    latest = beginning.copy()
    samples = []
    peak = 0
    start = time.perf_counter()
    with subprocess.Popen(workload(node, env, arm, "measure"), env=env,
                          stdout=subprocess.PIPE, text=True, encoding="utf-8") as worker:
        while worker.poll() is None:
            current = sample(server_pid)
            latest.update(current)
            working_set = sum(item["working_set_bytes"] for item in current.values())
            peak = max(peak, working_set)
            samples.append({"elapsed_seconds": time.perf_counter() - start, "process_count": len(current),
                            "working_set_bytes": working_set})
            time.sleep(SAMPLE_SECONDS)
        output, _ = worker.communicate()
        if worker.returncode:
            raise RuntimeError(f"The {arm} workload exited with code {worker.returncode}.")
    latest.update(sample(server_pid))
    duration = time.perf_counter() - start
    cpu = sum(item["cpu_seconds"] - beginning.get(pid, {"cpu_seconds": 0})["cpu_seconds"]
              for pid, item in latest.items())
    records = [json.loads(line) for line in output.splitlines()]
    return {"arm": arm, "wall_seconds": duration, "cpu_seconds": cpu,
            "average_logical_cores": cpu / duration, "peak_sampled_working_set_bytes": peak,
            "identity": records[0], "requests": records[1:], "samples": samples}


def main():
    node, ollama = (shutil.which(name) for name in ("node", "ollama"))
    if not node or not ollama:
        raise RuntimeError("Node.js and Ollama must be installed locally.")
    env = dict(os.environ, OLLAMA_HOST=f"127.0.0.1:{PORT}", OLLAMA_NUM_PARALLEL="1",
               OLLAMA_NO_CLOUD="1", SHOPI_DEMO_OLLAMA=f"http://127.0.0.1:{PORT}")
    with subprocess.Popen([ollama, "serve"], env=env, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW) as server:
        try:
            version = await_local()
            if server.poll() is not None:
                raise RuntimeError("The profile port was already in use.")
            results = [profile(node, env, server.pid, arm) for arm in ("baseline", "backbone")]
        finally:
            server.terminate()
    output = {"platform": platform.platform(), "logical_cpus": os.cpu_count(),
              "ollama_version": version, "sample_interval_requested_seconds": SAMPLE_SECONDS, "arms": results}
    path = ROOT / "runs" / "resource-profile.json"
    path.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    print(path)


if __name__ == "__main__":
    main()