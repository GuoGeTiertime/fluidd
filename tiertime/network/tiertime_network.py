#!/usr/bin/python3
"""Read through Moonraker. Mutations are restricted to the local Cog network process.

Only status and remote are registered as read-only extension methods. Do not put
a password, user-supplied text, raw command output or request in a diagnostic.
"""
import asyncio
import contextlib
import ctypes
import fcntl
import hashlib
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import struct
import subprocess
import time
import uuid

AGENT = "tiertime-network"
PORT = 17821
LOOPBACK = "127.0.0.1"
ROOT = Path.home() / "printer_data"
IPC = ROOT / "comms/moonraker.sock"
PANEL = Path("/sys/fs/cgroup/system.slice/fluidd-panel-cog.service/cgroup.procs")
NM = "org.freedesktop.NetworkManager"
BASE = "/org/freedesktop/NetworkManager"
VERSION = 1
INSTANCE = secrets.token_hex(16)
IP = ipaddress.IPv4Address
IFACE = re.compile(r"[A-Za-z0-9_.-]{1,15}")
ID = re.compile(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C.UTF-8",
       "HOME": str(Path.home()), "NO_COLOR": "1", "TERM": "dumb"}


class Rejected(Exception):
    pass


def require(condition, code="failed"):
    if not condition:
        raise Rejected(code)


def clean(s, limit=128):
    return (isinstance(s, str) and len(s.encode("utf-8")) <= limit and
            not any(ord(c) < 32 or ord(c) == 127 for c in s))


def revision(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def run(*args, timeout=6):
    # All tools have fixed absolute names. Passwords never pass through argv.
    result = subprocess.run(args, timeout=timeout, env=ENV, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    require(result.returncode == 0)
    return result.stdout.decode("utf-8", "replace").rstrip("\n")


def nm(*args, timeout=6):
    return run("/usr/bin/nmcli", "--colors", "no", "-t", *args, timeout=timeout)


def local_addresses():
    result = {}
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        for _, name in socket.if_nameindex():
            if not IFACE.fullmatch(name):
                continue
            with contextlib.suppress(OSError):
                entry = fcntl.ioctl(sock, 0x8915, struct.pack("256s", name.encode()))
                address = IP(entry[20:24])
                if not address.is_loopback:
                    result[name] = str(address)
    return result


def panel_sockets():
    """Get only socket inodes in the dedicated service's network process."""
    result = set()
    for pid in PANEL.read_text().split():
        process = Path("/proc") / pid
        try:
            if process.stat().st_uid != os.geteuid():
                continue
            if not (process / "comm").read_text().strip().startswith(("WPENetwork", "WebKitNetwork", "cog")):
                continue
            for fd in (process / "fd").iterdir():
                with contextlib.suppress(OSError):
                    target = os.readlink(fd)
                    if target.startswith("socket:["):
                        result.add(target[8:-1])
        except OSError:
            continue
    return result


def established(inodes):
    for line in Path("/proc/net/tcp").read_text().splitlines()[1:]:
        row = line.split()
        if len(row) > 9 and row[3] == "01" and row[9] in inodes:
            yield row[1], row[2]


def panel_access(peer, origin):
    # Do not trust a query parameter, user agent or proxy header. Check the peer's
    # ephemeral port against the actual established socket owned by the Cog unit.
    require(peer[0] == "127.0.0.1")
    match = re.fullmatch(r"http://([0-9.]+)", origin)
    require(match)
    bound = match.group(1)
    require((bound == LOOPBACK or bound in local_addresses().values()))
    sockets = set(established(panel_sockets()))
    require((f"0100007F:{peer[1]:04X}", f"0100007F:{PORT:04X}") in sockets)
    # The active Fluidd websocket must also belong to this panel on the same IP.
    addr = IP(bound).packed[::-1].hex().upper()
    require(any(src.startswith(addr + ":") and dst in (addr + ":0050", addr + ":1BD5")
                for src, dst in sockets))
    return bound


def panel_ips():
    try:
        return {str(IP(bytes.fromhex(dst[:8])[::-1])) for src, dst in established(panel_sockets())
                if src[:8] == dst[:8] and dst[9:] in {"0050", "1BD5"}}
    except OSError:
        return set()


def profile():
    try:
        source = ROOT / "config/screen.conf"
        if source.is_symlink() or source.stat().st_size > 1024 * 1024:
            return {}
        raw = json.loads(source.read_text(encoding="utf-8-sig"))
        return raw if isinstance(raw, dict) else {}
    except (ValueError, OSError):
        return {}


def section(values, name):
    data = values.get(name)
    return data if isinstance(data, dict) else {}


def remote_snapshot():
    config = profile()
    remote = section(config, "remoteAccess")
    sn = str(section(config, "printer").get("sn") or "").lower()
    cidr = section(config, "moonraker").get("trustedLanCidr", "")
    try:
        cidr = str(ipaddress.IPv4Network(cidr, strict=False)) if isinstance(cidr, str) else ""
    except ValueError:
        cidr = ""
    state = {"trusted": cidr}
    for kind, key, prop, default in (
        ("frp", "enabled", "publicHost", "tiertime.vip"),
        ("cloudflare", "cloudflareEnabled", "domainSuffix", "pp3dp.cn")
    ):
        enabled = remote.get(key)
        if not isinstance(enabled, bool):
            continue
        service = {"enabled": enabled, "url": ""}
        domain = str(section(remote, kind).get(prop) or default).lower()
        if (enabled and sn not in {"undefined", "null", "none"} and
                re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", sn) and
                re.fullmatch(r"(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}", domain)):
            service["url"] = "https://" + sn + "." + domain
        state[kind] = service
    return state


def presets():
    data = section(section(profile(), "network"), "usblink")
    return {key: data[key] for key in ("ip", "mask", "gateway", "dns")
            if clean(data.get(key), 64) and re.fullmatch(r"[0-9., ]*", data[key])}


class PointerArray(ctypes.Structure):
    # Public GLib GPtrArray ABI. References belong to the enclosing NMClient.
    _fields_ = (("data", ctypes.POINTER(ctypes.c_void_p)), ("size", ctypes.c_uint))


class NetworkReader:
    """Take one libnm snapshot without a background GLib loop or nmcli processes."""
    def __init__(self):
        self.lib = lib = ctypes.CDLL("libnm.so.0")
        p, s, u = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_uint
        array = ctypes.POINTER(PointerArray)

        def bind(ret, names, *args):
            for name in names.split():
                entry = getattr(lib, "nm_" + name)
                entry.argtypes, entry.restype = args or (p,), ret
                setattr(self, name, entry)

        bind(p, "client_new", p, p)
        bind(array, "client_get_devices client_get_connections device_wifi_get_access_points")
        bind(p, "device_get_active_connection active_connection_get_connection "
                "device_get_ip4_config device_wifi_get_active_access_point "
                "connection_get_setting_ip4_config access_point_get_ssid "
                "connection_get_setting_wireless setting_wireless_get_ssid")
        bind(u, "device_get_device_type device_get_state device_wifi_get_mode "
                "device_wifi_get_capabilities access_point_get_flags access_point_get_strength "
                "access_point_get_wpa_flags access_point_get_rsn_flags ip_address_get_prefix "
                "client_wireless_get_enabled setting_ip_config_get_num_addresses "
                "setting_ip_config_get_num_dns")
        bind(s, "device_get_iface device_get_hw_address connection_get_uuid connection_get_id "
                "ip_address_get_address ip_config_get_gateway setting_ip_config_get_method "
                "setting_ip_config_get_gateway")
        bind(array, "ip_config_get_addresses")
        bind(ctypes.POINTER(s), "ip_config_get_nameservers")
        bind(p, "setting_ip_config_get_address", p, u)
        bind(s, "setting_ip_config_get_dns", p, u)
        lib.g_bytes_get_data.argtypes = [p, ctypes.POINTER(ctypes.c_size_t)]
        lib.g_bytes_get_data.restype = p
        lib.g_object_unref.argtypes = [p]
        lib.g_object_unref.restype = None
        lib.g_main_context_iteration.argtypes = [p, ctypes.c_int]
        lib.g_main_context_iteration.restype = ctypes.c_int

    @staticmethod
    def objects(array):
        if not array:
            return []
        items = array.contents
        require(items.size < 8192)
        return [items.data[i] for i in range(items.size) if items.data[i]]

    def ssid(self, value):
        if not value:
            return ""
        size = ctypes.c_size_t()
        raw = self.lib.g_bytes_get_data(value, ctypes.byref(size))
        if not raw or size.value > 32:
            return ""
        try:
            name = ctypes.string_at(raw, size.value).decode()
            return name if clean(name, 32) and name.strip() else ""
        except UnicodeError:
            return ""

    def networks(self, device, current):
        rows = []
        for ap in self.objects(self.device_wifi_get_access_points(device)):
            ssid = self.ssid(self.access_point_get_ssid(ap))
            if not ssid:
                continue
            flags = self.access_point_get_wpa_flags(ap) | self.access_point_get_rsn_flags(ap)
            rows.append((ssid, self.access_point_get_strength(ap), flags, self.access_point_get_flags(ap)))
        return unique_points(rows, current)

    def address(self, value):
        if not value:
            return {}
        ip = IP(self.ip_address_get_address(value).decode())
        mask = ipaddress.IPv4Network((str(ip), self.ip_address_get_prefix(value)), strict=False)
        return {"ip": str(ip), "mask": str(mask.netmask)}

    def addresses(self, device):
        cfg = self.device_get_ip4_config(device)
        if not cfg:
            return {}
        addresses = self.objects(self.ip_config_get_addresses(cfg))
        servers = self.ip_config_get_nameservers(cfg)
        dns = []
        if servers:
            for i in range(3):
                if not servers[i]:
                    break
                dns.append(servers[i].decode())
        return dict(self.address(addresses[0] if addresses else None),
                    gateway=(self.ip_config_get_gateway(cfg) or b"").decode(), dns=", ".join(dns))

    def stored(self, client, adapter):
        # Only show pending profiles created by this helper. A disconnected port
        # has no live IP. Its saved address belongs in the editor, not the summary.
        entries = []
        for conn in self.objects(self.client_get_connections(client)):
            label = (self.connection_get_id(conn) or b"").decode(errors="replace")
            match = re.fullmatch(r"Tiertime (?:LAN|USBLink) " + re.escape(adapter) +
                                 r" ([0-9]{10,})-[a-f0-9]{8}", label)
            if match:
                entries.append((int(match[1]), conn))
        return max(entries, default=(0, None))[1]

    def draft(self, cfg):
        if not self.setting_ip_config_get_num_addresses(cfg):
            return {}
        count = min(3, self.setting_ip_config_get_num_dns(cfg))
        return dict(self.address(self.setting_ip_config_get_address(cfg, 0)),
                    gateway=(self.setting_ip_config_get_gateway(cfg) or b"").decode(),
                    dns=", ".join(self.setting_ip_config_get_dns(cfg, i).decode() for i in range(count)))

    def read(self):
        client = self.client_new(None, None)
        require(client)
        try:
            return self.snapshot(client)
        finally:
            self.lib.g_object_unref(client)
            # Release callbacks queued by libnm during disposal. Nothing runs while idle.
            for _ in range(32):
                if not self.lib.g_main_context_iteration(None, 0):
                    break

    def snapshot(self, client):
        devices = self.objects(self.client_get_devices(client))
        state = {"wifi": {}, "lan": {}, "networks": [], "presets": presets()}
        protected = panel_ips()
        ids = {}
        for key, typ in (("wifi", 2), ("lan", 1)):
            wifi = key == "wifi"
            candidates = [dev for dev in devices if self.device_get_device_type(dev) == typ]
            if not candidates:
                continue
            dev = min(candidates, key=lambda d: (not self.device_get_ip4_config(d), not self.device_get_active_connection(d)))
            adapter = (self.device_get_iface(dev) or b"").decode()
            if not IFACE.fullmatch(adapter) or adapter.startswith("-"):
                continue
            active = self.device_get_active_connection(dev)
            conn = self.active_connection_get_connection(active) if active else None
            ids[key] = self.connection_get_uuid(conn).decode() if conn else ""
            if not wifi and not active:
                conn = self.stored(client, adapter)
            link = state[key] = {
                "adapter": adapter, "available": self.device_get_state(dev) >= 20,
                "mac": (self.device_get_hw_address(dev) or b"").decode(),
                "ssid": "", "mode": "dhcp", "ip": "", "mask": "", "gateway": "", "dns": "",
                "ap": wifi and bool(self.device_wifi_get_capabilities(dev) & 0x40),
                "usb": not wifi and bool(state["presets"])
            }
            link.update(self.addresses(dev))
            link["protected"] = bool(link["ip"] and (not protected or link["ip"] in protected))
            cfg = self.connection_get_setting_ip4_config(conn) if conn else None
            if cfg and self.setting_ip_config_get_method(cfg) == b"manual":
                label = self.connection_get_id(conn) or b""
                link["mode"] = "usblink" if not wifi and label.startswith(b"Tiertime USBLink ") else "static"
                if not active:
                    link["draft"] = self.draft(cfg)
            if wifi:
                ap = self.device_wifi_get_active_access_point(dev)
                if not self.client_wireless_get_enabled(client):
                    link["mode"] = "off"
                elif self.device_wifi_get_mode(dev) == 3:
                    link["mode"] = "hotspot"
                    wireless = self.connection_get_setting_wireless(conn) if conn else None
                    if wireless:
                        link["ssid"] = self.ssid(self.setting_wireless_get_ssid(wireless))
                else:
                    if ap:
                        link["ssid"] = self.ssid(self.access_point_get_ssid(ap))
                    state["networks"] = self.networks(dev, link["ssid"])
        return state, ids


def unique_points(rows, current):
    found = {}
    for ssid, signal, flags, privacy in rows:
        # NM80211ApSecurityFlags: PSK, 802.1X and SAE. Never downgrade an
        # encrypted network if an open AP advertises the same name.
        auth = "unsupported"
        if not flags and not privacy & 1:
            auth = "open"
        elif not flags & 0x200:
            if flags & 0x100:
                auth = "psk"
            elif flags & 0x400:
                auth = "sae"
        old = found.get(ssid)
        if old and old["security"] != auth:
            old["security"] = "unsupported"
        elif not old or old["signal"] < signal:
            found[ssid] = {"ssid": ssid, "security": auth, "signal": min(100, signal)}
    return sorted(found.values(), key=lambda x: (x["ssid"] != current, -x["signal"]))[:128]


def read_network():
    return NetworkReader().read()


def rescan(adapter):
    nm("-f", "IN-USE", "device", "wifi", "list", "ifname", adapter, "--rescan", "yes", timeout=18)


def ipv4_host(text):
    require(isinstance(text, str))
    address = IP(text)
    require(1 <= address.packed[0] < 224 and address.packed[0] != 127)
    return address


def parse_address(raw):
    require(isinstance(raw, dict) and set(raw) == {"ip", "mask", "gateway", "dns"})
    require(all(clean(item, 64) for item in raw.values()))
    ip = ipv4_host(raw["ip"])
    network = ipaddress.IPv4Network((str(ip), raw["mask"]), strict=False)
    require(str(network.netmask) == raw["mask"] and 1 <= network.prefixlen <= 30)
    ends = (network.network_address, network.broadcast_address)
    require(ip not in ends)
    if raw["gateway"]:
        gateway = ipv4_host(raw["gateway"])
        require(gateway in network and gateway != ip and gateway not in ends)
    dns = re.split(r"[,\s]+", raw["dns"].strip()) if raw["dns"] else []
    require(len(dns) <= 3)
    for entry in dns:
        ipv4_host(entry)
    return f"{ip}/{network.prefixlen}", raw["gateway"], ",".join(dns)


def quote(value):
    # GVariant double-quoted strings. Always quote individual data fields.
    return json.dumps(value, ensure_ascii=False)


class Bus:
    """Small libgio binding for NM checkpoints and in-memory profiles.

    Target images already ship GIO with nmcli. No additional Python bindings
    are required. In particular never pass a WPA key to nmcli or busctl.
    """
    def __init__(self):
        self.lib = lib = ctypes.CDLL("libgio-2.0.so.0")
        ptr, string, integer = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int

        def bind(name, result, *types):
            func = getattr(lib, name)
            func.argtypes, func.restype = types, result

        bind("g_bus_get_sync", ptr, integer, ptr, ptr)
        bind("g_dbus_connection_call_sync", ptr, ptr, string, string, string, string,
             ptr, ptr, integer, integer, ptr, ptr)
        bind("g_variant_parse", ptr, ptr, string, ptr, ptr, ptr)
        bind("g_variant_unref", None, ptr)
        bind("g_variant_is_floating", integer, ptr)
        bind("g_variant_ref_sink", ptr, ptr)
        bind("g_variant_get_child_value", ptr, ptr, ctypes.c_size_t)
        bind("g_variant_get_string", string, ptr, ptr)
        bind("g_object_unref", None, ptr)
        self.conn = lib.g_bus_get_sync(1, None, None)
        require(self.conn, "unsupported")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.lib.g_object_unref(self.conn)

    @contextlib.contextmanager
    def parse(self, value):
        variant = self.lib.g_variant_parse(None, value.encode(), None, None, None)
        require(variant)
        if self.lib.g_variant_is_floating(variant):
            self.lib.g_variant_ref_sink(variant)
        try:
            yield variant
        finally:
            self.lib.g_variant_unref(variant)

    def call(self, method, parameters, *, path=BASE, interface=NM, result_path=False):
        with self.parse(parameters) as value:
            response = self.lib.g_dbus_connection_call_sync(
                self.conn, NM.encode(), path.encode(), interface.encode(), method.encode(),
                value, None, 0, 4500, None, None
            )
        require(response)
        try:
            if result_path:
                first = self.lib.g_variant_get_child_value(response, 0)
                require(first)
                try:
                    path = self.lib.g_variant_get_string(first, None).decode()
                    require(path.startswith(BASE + "/"))
                    return path
                finally:
                    self.lib.g_variant_unref(first)
        finally:
            self.lib.g_variant_unref(response)

    @contextlib.contextmanager
    def checkpoint(self, adapter):
        dev = self.call("GetDeviceByIpIface", "(" + quote(adapter) + ",)", result_path=True)
        handle = self.call("CheckpointCreate", "([objectpath " + quote(dev) +
                           "], uint32 48, uint32 0)", result_path=True)
        parameter = "(objectpath " + quote(handle) + ",)"
        try:
            yield
            self.call("CheckpointDestroy", parameter)
        except Exception:
            # The NetworkManager timeout also covers a terminated process.
            with contextlib.suppress(Exception):
                self.call("CheckpointRollback", parameter)
            raise

    def add(self, settings):
        return self.call("AddConnectionUnsaved", settings, path=BASE + "/Settings",
                         interface=NM + ".Settings", result_path=True)

    def profile_path(self, identifier):
        return self.call("GetConnectionByUuid", "(" + quote(identifier) + ",)",
                         path=BASE + "/Settings", interface=NM + ".Settings", result_path=True)

    def save(self, path):
        self.call("Save", "()", path=path, interface=NM + ".Settings.Connection")


def new_settings(command, adapter, name, identifier):
    """Construct only a new, initially unsaved, interface-specific connection."""
    wifi = command["kind"] == "wifi"
    hotspot = command["action"] == "hotspot"
    typ = "802-11-wireless" if wifi else "802-3-ethernet"
    connection = {"id": quote(name), "interface-name": quote(adapter),
                  "type": quote(typ), "uuid": quote(identifier), "autoconnect": "false"}
    sections = {"connection": connection, typ: {}, "ipv4": {"method": quote("auto")},
                "ipv6": {"method": quote("auto")}}
    if wifi:
        ssid = command["ssid"].encode()
        sections[typ] = {"ssid": "@" + "ay [" + ",".join(map(str, ssid)) + "]",
                         "mode": quote("ap" if hotspot else "infrastructure")}
        if hotspot:
            sections["ipv4"]["method"] = quote("shared")
            sections["ipv6"]["method"] = quote("disabled")
        if command.get("security") != "open":
            key = "sae" if command.get("security") == "sae" else "wpa-psk"
            sections[typ]["security"] = quote(typ + "-security")
            sections[typ + "-security"] = {"key-mgmt": quote(key), "psk": quote(command["password"])}
    def block(fields):
        pairs = [quote(key) + ":<" + value + ">" for key, value in fields.items()]
        return "@a{sv} {" + ",".join(pairs) + "}"
    return "(@a{sa{sv}} {" + ",".join(quote(k) + ":" + block(v) for k, v in sections.items()) + "},)"


def prepare_change(command, state, ids, bound):
    kind, action = command.get("kind"), command["action"]
    require(kind in ("wifi", "lan"))
    link = state[kind]
    require(link.get("available") and IFACE.fullmatch(link["adapter"]), "unsupported")
    if action == "scan":
        require(kind == "wifi" and link["mode"] not in ("off", "hotspot"))
        return
    other = state["wifi" if kind == "lan" else "lan"]
    require(not link["protected"] and bound != link["ip"] and
            (bound == LOOPBACK or (bound == other.get("ip") and other.get("protected"))), "protected")
    if action == "mode":
        require(command.get("mode") in (("dhcp", "off") if kind == "wifi" else ("dhcp",)))
        if kind == "wifi" and command["mode"] == "dhcp":
            require(link["mode"] == "off" or ids["wifi"], "unsupported")
    elif action == "address":
        require(command.get("mode") == "static" or
                (command.get("mode") == "usblink" and kind == "lan" and link["usb"]), "unsupported")
        require(kind == "lan" or (ids[kind] and link["mode"] not in ("off", "hotspot")), "unsupported")
        ip, _, _ = parse_address(command["address"])
        target = ipaddress.IPv4Interface(ip).network
        if other.get("ip"):
            current = ipaddress.IPv4Network((other["ip"], other["mask"]), strict=False)
            require(not target.overlaps(current), "protected")
    elif action in ("connect", "hotspot"):
        require(kind == "wifi")
        ssid, secret = command.get("ssid"), command.get("password")
        require(clean(ssid, 32) and ssid.strip() and clean(secret, 63))
        if action == "connect":
            security = command.get("security")
            require(link["mode"] not in ("off", "hotspot") and security in ("psk", "sae", "open"))
            require(any(x["ssid"] == ssid and x["security"] == security for x in state["networks"]), "stale")
            if security == "open":
                require(secret == "")
                return
        else:
            require(link["ap"], "unsupported")
        require(len(secret) >= 8)
    else:
        raise Rejected("unsupported")


def check_routes(kind, adapter, bound):
    # DHCP, a remote AP and hotspot mode can also supply a conflicting subnet.
    # Fail before persisting anything and let the adapter checkpoint restore it.
    state, _ = read_network()
    other = state["lan" if kind == "wifi" else "wifi"]
    link = state[kind]
    require((bound == LOOPBACK or (other.get("ip") == bound and other.get("protected"))) and
            link.get("adapter") == adapter and link.get("ip") and not link["protected"], "protected")
    if bound == LOOPBACK and not other.get("ip"):
        return
    primary = ipaddress.IPv4Network((other["ip"], other["mask"]), strict=False)
    secondary = ipaddress.IPv4Network((link["ip"], link["mask"]), strict=False)
    require(not primary.overlaps(secondary), "protected")


def configure(bus, command, link, active, bound):
    action = command["action"]
    adapter = link["adapter"]
    wifi = command["kind"] == "wifi"
    require(bound in panel_ips(), "protected")
    require(local_addresses().get(adapter) != bound, "protected")
    if wifi and action == "mode" and command["mode"] == "dhcp" and link["mode"] == "hotspot":
        require(ID.fullmatch(active), "unsupported")
        nm("connection", "down", "uuid", active)
        nm("device", "set", adapter, "autoconnect", "yes")
        require((bound == LOOPBACK or bound in local_addresses().values()) and bound in panel_ips(), "protected")
        return
    if wifi and action == "mode" and (command["mode"] == "off" or link["mode"] == "off"):
        desired = "off" if command["mode"] == "off" else "on"
        nm("radio", "wifi", desired)
        require(nm("radio", "wifi") == ("disabled" if desired == "off" else "enabled"))
        require((bound == LOOPBACK or bound in local_addresses().values()) and bound in panel_ips(), "protected")
        return

    # Keep the original system connection intact, including its secrets and routes.
    label = "USBLink" if command.get("mode") == "usblink" else ("WiFi" if wifi else "LAN")
    identifier = str(uuid.uuid4())
    name = f"Tiertime {label} {adapter} {time.time_ns()}-{identifier[:8]}"
    profile_id = ""
    was_off = wifi and link["mode"] == "off"
    try:
        if was_off:
            nm("radio", "wifi", "on")
        if wifi and action in ("mode", "address"):
            require(ID.fullmatch(active) and link["mode"] != "hotspot", "unsupported")
            nm("connection", "clone", "--temporary", "uuid", active, name)
            identifier = nm("-g", "connection.uuid", "connection", "show", "id", name)
            require(ID.fullmatch(identifier) and identifier != active)
            profile_id = identifier
            path = bus.profile_path(identifier)
        else:
            path = bus.add(new_settings(command, adapter, name, identifier))
            profile_id = identifier
        # A failed checkout can only remove a profile that was just created here.
        settings = ["connection", "modify", "--temporary", "uuid", profile_id,
                    "connection.autoconnect", "no", "connection.interface-name", adapter]
        if action == "address":
            ip, gateway, servers = parse_address(command["address"])
            settings += ["ipv4.method", "manual", "ipv4.addresses", ip, "ipv4.gateway", gateway,
                         "ipv4.dns", servers, "ipv4.ignore-auto-dns", "yes"]
        elif action == "mode":
            settings += ["ipv4.method", "auto", "ipv4.gateway", "", "ipv4.addresses", "",
                         "ipv4.dns", "", "ipv4.ignore-auto-dns", "no"]
        if action != "hotspot":
            settings += ["ipv4.may-fail", "no", "ipv4.route-metric", "1800"]
        nm(*settings)
        carrier = Path("/sys/class/net") / adapter / "carrier"
        unplugged = not wifi and not active and carrier.exists() and carrier.read_text().strip() == "0"
        if not unplugged:
            nm("--wait", "22", "connection", "up", "uuid", identifier, "ifname", adapter, timeout=26)
            addresses = local_addresses()
            expected = command.get("address", {}).get("ip")
            require(addresses.get(adapter) and (not expected or addresses[adapter] == expected))
            check_routes(command["kind"], adapter, bound)
        require((bound == LOOPBACK or bound in local_addresses().values()) and bound in panel_ips(), "protected")
        nm("connection", "modify", "--temporary", "uuid", identifier,
           "connection.autoconnect", "no" if action == "hotspot" else "yes",
           "connection.autoconnect-priority", "80")
        bus.save(path)
    except Exception:
        if profile_id and profile_id != active:
            with contextlib.suppress(Exception):
                nm("connection", "delete", "uuid", profile_id)
        if was_off:
            with contextlib.suppress(Exception):
                nm("radio", "wifi", "off")
        raise


def moon(bound, method, path, payload=None):
    # Target only this printer's own numeric address, never a caller-supplied URI.
    require((bound == LOOPBACK or bound in local_addresses().values()), "protected")
    with contextlib.closing(http.client.HTTPConnection(bound, 80, timeout=4)) as httpd:
        body = json.dumps(payload).encode() if payload else None
        httpd.request(method, path, body, {"Content-Type": "application/json"})
        response = httpd.getresponse()
        require(response.status == 200)
        result = json.loads(response.read(128 * 1024))
        require("result" in result and "error" not in result)
        return result["result"]


def check_idle(bound):
    # Recheck at commit. A warm screen or stale UI cannot authorize a change.
    from urllib.parse import quote as escape
    base = "/printer/objects/query?"
    objects = moon(bound, "GET", base + "heaters=available_heaters")["status"]
    heaters = objects["heaters"]["available_heaters"]
    require(isinstance(heaters, list) and len(heaters) <= 128, "busy")
    targets = "".join("&" + escape(key, safe="") + "=target" for key in heaters)
    status = moon(bound, "GET", base + "print_stats=state&idle_timeout=state&webhooks=state" + targets)["status"]
    require(status["webhooks"]["state"] == "ready" and
            status["print_stats"]["state"] in ("standby", "cancelled", "complete") and
            status["idle_timeout"]["state"] in ("Idle", "Ready") and
            all(status[name].get("target") == 0 for name in heaters), "busy")


def accounts(bound):
    result = moon(bound, "GET", "/access/users/list")
    return {user["username"] for user in result["users"] if user["username"] != "_TRUSTED_USER_"}


def update_user(bound, command):
    user = command.get("username")
    require(clean(user, 64) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", user))
    users = accounts(bound)
    if command["action"] == "add":
        password = command.get("password")
        require(clean(password, 512) and 8 <= len(password) <= 128 and user not in users)
        moon(bound, "POST", "/access/user", {"username": user, "password": password})
        require(user in accounts(bound))
    else:
        flags = remote_snapshot()
        require(user in users and (len(users) > 1 or all(
            flags.get(k, {}).get("enabled") is False for k in ("frp", "cloudflare"))))
        moon(bound, "DELETE", "/access/user", {"username": user})
        require(user not in accounts(bound))


def read_state(method):
    if method == "remote":
        public = {"remote": remote_snapshot()}
        ids = {}
    else:
        state, ids = read_network()
        public = state
    # Signal and nearby AP churn do not invalidate unrelated edits. A requested
    # SSID's security is checked separately against the latest AP list.
    stamp = revision([method, ids, {k: v for k, v in public.items() if k != "networks"}])
    public.update(version=VERSION, instance=INSTANCE, revision=stamp)
    return public, ids


def commit(bound, command):
    action = command.get("action")
    require(action in ("scan", "address", "mode", "connect", "hotspot", "add", "delete"), "unsupported")
    user_action = action in ("add", "delete")
    state, ids = read_state("remote" if user_action else "status")
    require(command.get("revision") == state["revision"], "stale")
    require(bound in panel_ips(), "protected")
    if user_action:
        check_idle(bound)
        update_user(bound, command)
        return
    prepare_change(command, state, ids, bound)
    kind = command["kind"]
    link = state[kind]
    check_idle(bound)
    if action == "scan":
        rescan(link["adapter"])
        return
    with Bus() as bus, bus.checkpoint(link["adapter"]):
        configure(bus, command, link, ids[kind], bound)


def notify_ready():
    where = os.getenv("NOTIFY_SOCKET")
    if where:
        with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as sock:
            sock.connect("\0" + where[1:] if where.startswith("@") else where)
            sock.sendall(b"READY=1\nSTATUS=Registered with Moonraker")


class NetworkService:
    def __init__(self):
        self.gate = asyncio.Lock()
        self.cache = {}
        self.grant = None
        self.last_scan = float("-inf")

    async def snapshot(self, method, params):
        require(method in ("status", "remote") and (not params or params == {"refresh": True}), "unsupported")
        async with self.gate:
            age = 1 if params else 4
            stamp, data = self.cache.get(method, (0, None))
            if data and time.monotonic() - stamp < age:
                return data
            result, _ = await asyncio.to_thread(read_state, method)
            self.cache[method] = (time.monotonic(), result)
            return result

    async def agent(self):
        # A single Unix socket, no Klipper object subscription or polling task.
        delay = 1
        while True:
            writer = None
            try:
                reader, writer = await asyncio.open_unix_connection(str(IPC), limit=262144)
                await self.send(writer, {"jsonrpc": "2.0", "id": 1, "method": "server.connection.identify",
                                 "params": {"client_name": AGENT, "version": "1.0.0", "type": "agent",
                                            "url": "https://www.tiertime.com/"}})
                registered = False
                while True:
                    raw = await reader.readuntil(b"\x03")
                    request = json.loads(raw[:-1])
                    if "method" not in request:
                        if request.get("id") == 1:
                            require("result" in request)
                            delay = 1
                            registered = True
                            notify_ready()
                        continue
                    if "id" not in request or not registered:
                        continue
                    reply = {"jsonrpc": "2.0", "id": request["id"]}
                    try:
                        reply["result"] = await self.snapshot(request["method"], request.get("params"))
                    except Exception:
                        reply["error"] = {"code": -32601, "message": "Unavailable network operation"}
                    await self.send(writer, reply)
            except (OSError, ValueError, EOFError, asyncio.LimitOverrunError, Rejected):
                pass
            finally:
                self.grant = None
                self.cache.clear()
                if writer:
                    writer.close()
                    with contextlib.suppress(Exception):
                        await writer.wait_closed()
            await asyncio.sleep(delay)
            delay = min(30, delay * 2)

    async def send(self, writer, value):
        writer.write(json.dumps(value, separators=(",", ":")).encode() + b"\x03")
        await writer.drain()

    async def local(self, bound, command):
        if command.get("action") == "status":
            require(command.get("instance") == INSTANCE, "stale")
            stamp = command.get("revision")
            require(any(item[1]["revision"] == stamp for item in self.cache.values()), "stale")
            self.grant = (bound, stamp, secrets.token_urlsafe(32), time.monotonic())
            return {"version": VERSION, "instance": INSTANCE, "revision": stamp, "token": self.grant[2]}
        require(self.grant and self.grant[0] == bound and self.grant[1] == command.get("revision")
                and time.monotonic() - self.grant[3] <= 900 and
                secrets.compare_digest(self.grant[2], str(command.get("token"))), "stale")
        self.grant = None
        require(not self.gate.locked(), "busy")
        async with self.gate:
            if command.get("action") == "scan":
                require(time.monotonic() - self.last_scan > 5, "busy")
                self.last_scan = time.monotonic()
            self.cache.clear()
            await asyncio.to_thread(commit, bound, command)
            return {"version": VERSION, "result": "ok"}

    async def request(self, reader, writer):
        method, target, protocol = (await reader.readline()).decode("ascii").strip().split()
        require(protocol in ("HTTP/1.0", "HTTP/1.1") and method in ("OPTIONS", "POST") and
                target == "/v1/network")
        headers = {}
        for _ in range(40):
            raw = await reader.readline()
            if raw == b"\r\n":
                break
            name, sep, value = raw.decode("latin-1").partition(":")
            key = name.lower()
            require(sep and key not in headers)
            headers[key] = value.strip()
        else:
            raise Rejected("failed")
        require(headers.get("host") == f"127.0.0.1:{PORT}" and "transfer-encoding" not in headers)
        address = panel_access(writer.get_extra_info("peername"), headers.get("origin", ""))
        if method == "OPTIONS":
            require(headers.get("access-control-request-method") == "POST")
            return address, None
        require(headers.get("x-tiertime-panel") == "network-v1" and
                headers.get("content-type", "").lower() == "application/json")
        length = int(headers["content-length"])
        require(0 < length <= 4096)
        payload = json.loads(await reader.readexactly(length))
        require(isinstance(payload, dict))
        return address, payload

    async def handle(self, reader, writer):
        origin, response, code = "", {}, "403 Forbidden"
        try:
            address, command = await asyncio.wait_for(self.request(reader, writer), timeout=3)
            origin = "http://" + address
            code = "200 OK"
            if command is not None:
                response = await self.local(address, command)
        except Rejected as exc:
            response = {"version": VERSION, "result": exc.args[0]}
        except Exception:
            response = {"version": VERSION, "result": "failed"}
        try:
            data = json.dumps(response).encode()
            headers = [f"HTTP/1.1 {code}", "Connection: close", "Cache-Control: no-store",
                       "Content-Type: application/json", f"Content-Length: {len(data)}"]
            if origin:
                headers += [f"Access-Control-Allow-Origin: {origin}", "Vary: Origin",
                            "Access-Control-Allow-Methods: POST", "Access-Control-Max-Age: 300",
                            "Access-Control-Allow-Headers: Content-Type, X-Tiertime-Panel"]
            writer.write(("\r\n".join(headers) + "\r\n\r\n").encode() + data)
            await writer.drain()
        except OSError:
            pass
        finally:
            writer.close()


async def main():
    service = NetworkService()
    server = await asyncio.start_server(service.handle, "127.0.0.1", PORT, limit=8192, backlog=8)
    async with server:
        await service.agent()


if __name__ == "__main__":
    asyncio.run(main())
