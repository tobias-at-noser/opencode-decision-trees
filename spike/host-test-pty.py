#!/usr/bin/env python3
"""Run a real TUI on a PTY; forward lines from stdin and capture its screen stream."""
import fcntl
import os
import pty
import select
import signal
import struct
import sys
import termios

raw_input = sys.argv[1:2] == ["--raw-input"]
args = sys.argv[2:] if raw_input else sys.argv[1:]
pid, master = pty.fork()
if pid == 0:
    os.execvp(args[0], args)
fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 120, 0, 0))
try:
    pending = b""
    while True:
        ready, _, _ = select.select([master, sys.stdin], [], [], 0.25)
        if master in ready:
            try:
                data = os.read(master, 65536)
            except OSError:
                break
            if not data:
                break
            sys.stdout.buffer.write(data)
            sys.stdout.buffer.flush()
        if sys.stdin in ready:
            chunk = os.read(sys.stdin.fileno(), 65536)
            if not chunk:
                break
            if raw_input:
                os.write(master, chunk)
                continue
            pending += chunk
            while b"\n" in pending:
                line, pending = pending.split(b"\n", 1)
                os.write(master, line + b"\r")
finally:
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    os.waitpid(pid, 0)
