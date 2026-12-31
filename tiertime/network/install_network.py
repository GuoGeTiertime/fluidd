"""Optional system component installed with the Tiertime Fluidd web bundle."""
import ctypes
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile

SERVICE = "tiertime-network.service"
HELPER = "tiertime_network.py"
LOCATION = Path("/opt/tiertime-network")
SYSTEMD = Path("/etc/systemd/system")
OWNER = ".tiertime-fluidd-network"


def control(*args, required=True):
    result = subprocess.run(["/bin/systemctl", *args], timeout=45, check=False,
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL)
    if required and result.returncode:
        raise RuntimeError("Tiertime network service could not be updated")
    return result.returncode == 0


def install_file(path, content, mode):
    with tempfile.NamedTemporaryFile(dir=str(path.parent), delete=False) as stream:
        tmp = Path(stream.name)
        try:
            stream.write(content)
            stream.flush()
            os.fchmod(stream.fileno(), mode)
            os.fsync(stream.fileno())
            os.replace(str(tmp), str(path))
        finally:
            if tmp.exists():
                tmp.unlink()


def network_available():
    if (sys.version_info < (3, 9) or os.geteuid() != 0 or
            not Path("/usr/bin/nmcli").is_file() or not Path("/run/systemd/system").is_dir() or
            not Path("/home/tier/printer_data/comms/moonraker.sock").is_socket()):
        return False
    try:
        ctypes.CDLL("libnm.so.0")
        ctypes.CDLL("libgio-2.0.so.0")
    except OSError:
        return False
    return control("is-active", "--quiet", "NetworkManager", required=False)


def install_network(source, pins, location=LOCATION, systemd=SYSTEMD):
    """Do not adopt an existing third-party unit. Revert both service files on error."""
    helper, marker, service = location / HELPER, location / OWNER, systemd / SERVICE
    incoming = {}
    for target in (helper, service):
        data = source / target.name
        if data.is_symlink() or not data.is_file():
            raise RuntimeError("Network service payload missing")
        contents = incoming[target] = data.read_bytes()
        if hashlib.sha256(contents).hexdigest() != pins[target.name]:
            raise RuntimeError("Network service checksum mismatch")
    if not network_available():
        print("Network helper requires a compatible device updater, Moonraker and NetworkManager. Web only.")
        return
    if any(p.is_symlink() for p in (location, marker, helper, service, service.parent, location.parent)):
        raise RuntimeError("Unexpected network service path")
    previous = location.exists() or service.exists()
    if previous:
        if (not marker.is_file() or not helper.is_file() or not service.is_file()
                or location.stat().st_uid != 0 or location.stat().st_mode & 0o022):
            raise RuntimeError("Existing network service is not managed by this installer")
        check = " ".join(hashlib.sha256(p.read_bytes()).hexdigest() for p in (helper, service))
        if marker.read_text(encoding="ascii") != check:
            raise RuntimeError("Existing network service was customized")
    elif control("cat", SERVICE, required=False):
        raise RuntimeError("Existing system network service found")
    enabled = previous and control("is-enabled", "--quiet", SERVICE, required=False)
    active = previous and control("is-active", "--quiet", SERVICE, required=False)
    incoming[marker] = " ".join(pins[name] for name in (HELPER, SERVICE)).encode("ascii")
    saved = {p: p.read_bytes() for p in incoming} if previous else {}
    if saved == incoming and active:
        return
    if not previous:
        location.mkdir(mode=0o755)
    started = False
    try:
        for path, payload in incoming.items():
            install_file(path, payload, 0o600 if path == marker else 0o644)
        control("daemon-reload")
        started = True
        if not previous:
            control("enable", SERVICE)
        if active or not previous:
            control("restart", SERVICE)
            control("is-active", "--quiet", SERVICE)
        print("Tiertime network helper installed")
    except BaseException:
        if started:
            control("stop", SERVICE, required=False)
            if not enabled and not previous:
                control("disable", SERVICE, required=False)
        for path in incoming:
            if previous:
                install_file(path, saved[path], 0o600 if path == marker else 0o644)
            elif path.is_file() and path.read_bytes() == incoming[path]:
                path.unlink()
        if not previous:
            location.rmdir()
        control("daemon-reload")
        if active:
            control("start", SERVICE)
        raise
