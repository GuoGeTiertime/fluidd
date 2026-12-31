"""Only use fixtures here. No command, bus or printer access is necessary."""
import json
import secrets
import unittest
from unittest.mock import Mock, patch

import tiertime_network as n


def example():
    return {
        "wifi": {"adapter": "wlp0", "available": True, "mode": "dhcp", "protected": True,
                 "ip": "192.0.2.4", "mask": "255.255.255.0", "ap": True},
        "lan": {"adapter": "enp0", "available": True, "mode": "dhcp", "protected": False,
                "ip": "", "mask": "", "usb": True},
        "networks": [{"ssid": "demo", "security": "psk", "signal": 80}]
    }


BOUND = "192.0.2.4"
STATIC = {"ip": "198.51.100.23", "mask": "255.255.255.0",
          "gateway": "198.51.100.1", "dns": "198.51.100.53, 198.51.100.54"}
IDS = {"wifi": str(n.uuid.uuid4()), "lan": ""}


class NetworkTest(unittest.TestCase):
    def setUp(self):
        # Fail explicitly if a test tries to talk to a real service.
        for name in ("run", "moon", "Bus", "local_addresses", "panel_ips", "read_network", "profile"):
            mock = patch.object(n, name, side_effect=AssertionError("live call not allowed: " + name))
            mock.start()
            self.addCleanup(mock.stop)

    def test_protected_interface(self):
        for op in ({"action": "mode", "mode": "off"},
                   {"action": "connect", "ssid": "demo", "security": "psk"},
                   {"action": "address", "address": STATIC, "mode": "static"},
                   {"action": "hotspot", "ssid": "local"}):
            with self.subTest(action=op["action"]), self.assertRaisesRegex(n.Rejected, "protected"):
                n.prepare_change(dict(op, kind="wifi"), example(), IDS, BOUND)

    def test_bound_address_never_from_body(self):
        state = example()
        state["wifi"]["protected"] = False
        with self.assertRaisesRegex(n.Rejected, "protected"):
            n.prepare_change({"action":"mode", "mode":"off", "kind":"wifi", "bound":"other"}, state, IDS, BOUND)

    def test_scan_explicit_only(self):
        state = example()
        cmd = {"action": "scan", "kind": "wifi"}
        n.prepare_change(cmd, state, IDS, BOUND)
        for mode in ("off", "hotspot"):
            state["wifi"]["mode"] = mode
            with self.assertRaises(n.Rejected):
                n.prepare_change(cmd, state, IDS, BOUND)

    def test_network_overlap(self):
        cmd = {"action":"address", "kind":"lan", "mode":"static", "address": STATIC}
        n.prepare_change(cmd, example(), IDS, BOUND)
        cmd["address"] = dict(STATIC, ip="192.0.2.12", gateway="")
        with self.assertRaisesRegex(n.Rejected, "protected"):
            n.prepare_change(cmd, example(), IDS, BOUND)

    def test_invalid_ip(self):
        self.assertEqual(n.parse_address(STATIC), ("198.51.100.23/24", "198.51.100.1", "198.51.100.53,198.51.100.54"))
        for key, value in (("ip","127.0.0.1"), ("ip", "224.0.0.3"), ("mask","255.1.0.0"),
                           ("gateway","192.0.2.1"), ("gateway",STATIC["ip"]),
                           ("ip","198.51.100.255"), ("ip","198.51.100.0"), ("dns", "localhost"),
                           ("mask","0.0.0.0"), ("mask","24"), ("dns", "1.1.1.1, 0.0.0.0")):
            with self.subTest(key=key, value=value), self.assertRaises((n.Rejected, ValueError)):
                n.parse_address(dict(STATIC, **{key:value}))

    def test_usb_capability(self):
        cmd = {"action":"address", "kind":"lan", "mode":"usblink", "address": STATIC}
        n.prepare_change(cmd, example(), IDS, BOUND)
        state = example()
        state["lan"]["usb"] = False
        with self.assertRaisesRegex(n.Rejected, "unsupported"):
            n.prepare_change(cmd, state, IDS, BOUND)

    def test_wifi_security(self):
        state = example()
        state["lan"].update(ip=BOUND, mask="255.255.255.0", protected=True)
        state["wifi"].update(ip="",protected=False)
        cmd = {"action":"connect", "kind":"wifi", "ssid":"demo", "security":"psk", "password":secrets.token_hex(10)}
        n.prepare_change(cmd, state, IDS, BOUND)
        for fields in [{"security":"open","password":""},{"ssid":"unknown"},{"ssid":"字"*11},
                       {"password":"s"*64},{"password":"s"*7},{"password":"x"*16+"\n"}]:
            with self.assertRaises(n.Rejected):
                n.prepare_change(dict(cmd, **fields), state, IDS, BOUND)

    def test_aps(self):
        rows = [("one",38,0x100,1),("one",73,0x100,1),("two",88,0,0),("three",90,0x100,1),
                ("three",95,0,0),("four",89,0x200,1),("five",72,0x400,1)]
        aps = n.unique_points(rows,"one")
        self.assertEqual(aps[0], {"ssid":"one","signal":73,"security":"psk"})
        self.assertEqual({row["ssid"]:row["security"] for row in aps},
                         {"one":"psk","two":"open","three":"unsupported","four":"unsupported","five":"sae"})

    def test_current_process_and_ip_required(self):
        peer = ("127.0.0.1",32020)
        panel = ("0100007F:7D14", f"0100007F:{n.PORT:04X}")
        addr = n.IP(BOUND).packed[::-1].hex().upper()
        web = (addr+":A032", addr+":0050")
        with patch.object(n, "local_addresses", return_value={"wlp0":BOUND}), \
                patch.object(n, "panel_sockets",return_value={"12344"}), \
                patch.object(n, "established", return_value=[panel,web]) as pairs:
            self.assertEqual(n.panel_access(peer, "http://"+BOUND),BOUND)
            for origin in ("null", "http://127.0.0.1", "http://example.com", "http://"+BOUND+":82", ""):
                with self.assertRaises(n.Rejected):
                    n.panel_access(peer, origin)
            for choice in (("192.0.2.2",32020),("127.0.0.1",32021)):
                with self.assertRaises(n.Rejected):
                    n.panel_access(choice, "http://"+BOUND)
            for sockets in ([web],[panel],[]):
                pairs.return_value=sockets
                with self.assertRaises(n.Rejected):
                    n.panel_access(peer, "http://"+BOUND)

    def test_offline_cog_must_own_both_loopback_connections(self):
        peer = (n.LOOPBACK, 32020)
        panel = ("0100007F:7D14", f"0100007F:{n.PORT:04X}")
        web = ("0100007F:A032", "0100007F:0050")
        with patch.object(n, "panel_sockets", return_value={"12344"}), \
                patch.object(n, "established", return_value=[panel, web]) as pairs:
            self.assertEqual(n.panel_access(peer, "http://127.0.0.1"), n.LOOPBACK)
            for sockets in ([web], [panel], []):
                pairs.return_value = sockets
                with self.assertRaises(n.Rejected):
                    n.panel_access(peer, "http://127.0.0.1")

    def test_loopback_needs_no_second_adapter_but_keeps_subnet_checks(self):
        state = example()
        state["wifi"]["protected"] = False
        n.prepare_change({"kind": "wifi", "action": "mode", "mode": "off"}, state, IDS, n.LOOPBACK)
        with patch.object(n, "read_network", return_value=(state, IDS)):
            n.check_routes("wifi", "wlp0", n.LOOPBACK)
            state["lan"].update(ip="192.0.2.6", mask="255.255.255.0")
            with self.assertRaises(n.Rejected):
                n.check_routes("wifi", "wlp0", n.LOOPBACK)
            with self.assertRaises(n.Rejected):
                n.prepare_change({"kind":"wifi", "action":"address", "mode":"static",
                                  "address":dict(STATIC, ip="192.0.2.5", gateway="")}, state, IDS, n.LOOPBACK)

    def test_unavailable_printer_and_heaters(self):
        for state, temp, ready in (("standby",0,True),("paused",0,False),("printing",0,False),
                                   ("complete",120,False),("standby",None,False)):
            values=[{"status":{"heaters":{"available_heaters":["bed"]}}},
                    {"status":{"webhooks":{"state":"ready"},"print_stats":{"state":state},
                               "idle_timeout":{"state":"Ready"},"bed":{"target":temp}}}]
            with patch.object(n, "moon", side_effect=values):
                if ready:
                    n.check_idle(BOUND)
                else:
                    with self.assertRaisesRegex(n.Rejected,"busy"):
                        n.check_idle(BOUND)

    def test_revision(self):
        states=[(example(),IDS) for _ in range(3)]
        states[1][0]["networks"][0]["signal"] = 56
        states[2][0]["wifi"]["ip"] = "192.0.2.50"
        with patch.object(n,"read_network",side_effect=states):
            rev = n.read_state("status")[0]["revision"]
            self.assertEqual(rev,n.read_state("status")[0]["revision"])
            self.assertNotEqual(rev,n.read_state("status")[0]["revision"])
        with patch.object(n,"read_network",return_value=(example(), IDS)),self.assertRaisesRegex(n.Rejected,"stale"):
            n.commit(BOUND, {"action":"address","revision":"previous"})

    def test_no_credentials_or_url_before_enable(self):
        marker = secrets.token_hex(10)
        example_config={"printer":{"sn":"demo"},"remoteAccess":{"enabled":False,"cloudflareEnabled":True,
                        "token":marker,"frp":{"password":marker},"cloudflare":{"domainSuffix":"panel.example.com"}}}
        with patch.object(n,"profile",return_value=example_config):
            public=n.remote_snapshot()
            self.assertEqual(public["frp"]["url"],"")
            self.assertEqual(public["cloudflare"]["url"],"https://demo.panel.example.com")
            self.assertNotIn(marker,json.dumps(public))
            example_config["remoteAccess"]["cloudflare"]["domainSuffix"]="site.example.org/share"
            self.assertEqual(n.remote_snapshot()["cloudflare"]["url"],"")

    def test_no_last_user_delete_during_remote(self):
        with patch.object(n,"accounts",return_value={"one"}), patch.object(n,"remote_snapshot",return_value={"frp":{"enabled":True}}):
            with self.assertRaises(n.Rejected):
                n.update_user(BOUND, {"action":"delete","username":"one"})

    def test_reject_arbitrary_actions(self):
        for action in ("shell","restart","trusted","tunnel",None,"user"):
            with self.assertRaisesRegex(n.Rejected,"unsupported"):
                n.commit(BOUND,{"action":action})

    def test_profile_password_only_in_memory(self):
        password = secrets.token_hex(12)
        command = {"action":"connect","kind":"wifi","ssid":"Lab 01","security":"psk","password":password}
        bus = Mock()
        bus.add.return_value="/profile"
        link = dict(example()["wifi"], ip="",protected=False)
        with patch.object(n,"local_addresses",return_value={"wlp0":"198.51.100.1","eth0":BOUND}),\
             patch.object(n,"panel_ips",return_value={BOUND}),patch.object(n,"nm") as nm:
            state = example()
            state["wifi"].update(ip="198.51.100.1", protected=False)
            state["lan"].update(ip=BOUND, mask="255.255.255.0", protected=True)
            with patch.object(n,"read_network",return_value=(state, IDS)):
                n.configure(bus,command,link,IDS["wifi"],BOUND)
            self.assertNotIn(password,str(nm.call_args_list))
            self.assertIn(password,bus.add.call_args.args[0])
            bus.save.assert_called_once_with("/profile")

    def test_overlapping_dhcp_lease_rejected_before_save(self):
        state = example()
        state["lan"].update(ip="192.0.2.60", mask="255.255.255.0")
        bus = Mock()
        bus.add.return_value="/pending"
        with patch.object(n,"local_addresses",return_value={"wlp0":BOUND, "enp0":"192.0.2.60"}), \
             patch.object(n,"panel_ips",return_value={BOUND}),patch.object(n,"nm") as nm, \
             patch.object(n,"read_network",return_value=(state, IDS)):
            with self.assertRaisesRegex(n.Rejected,"protected"):
                n.configure(bus, {"action":"mode", "kind":"lan", "mode":"dhcp"},
                            state["lan"], IDS["wifi"], BOUND)
            bus.save.assert_not_called()
            self.assertEqual(nm.call_args.args[:3],("connection","delete","uuid"))

    def test_exit_hotspot_keeps_wired_panel(self):
        state = example()
        state["wifi"].update(ip="198.51.100.1", mode="hotspot", protected=False)
        state["lan"].update(ip=BOUND, mask="255.255.255.0", protected=True)
        command = {"action":"mode","kind":"wifi","mode":"dhcp"}
        bus = Mock()
        with patch.object(n,"local_addresses",return_value={"enp0":BOUND}), \
             patch.object(n,"panel_ips",return_value={BOUND}),patch.object(n,"nm") as nm:
            n.prepare_change(command, state, IDS, BOUND)
            n.configure(bus,command,state["wifi"],IDS["wifi"],BOUND)
            nm.assert_any_call("connection","down","uuid",IDS["wifi"])
            nm.assert_any_call("device","set","wlp0","autoconnect","yes")
            bus.add.assert_not_called()
            bus.save.assert_not_called()

    def test_end_to_end_scan_uses_fresh_wifi_state(self):
        with patch.object(n,"panel_ips",return_value={BOUND}), \
             patch.object(n,"read_network",side_effect=lambda:(example(),IDS)), \
             patch.object(n,"check_idle") as idle,patch.object(n,"rescan") as scan:
            rev = n.read_state("status")[0]["revision"]
            n.commit(BOUND, {"action":"scan", "kind":"wifi", "revision":rev})
            idle.assert_called_once_with(BOUND)
            scan.assert_called_once_with("wlp0")
            with self.assertRaises(n.Rejected):
                n.commit(BOUND, {"action":"scan", "kind":"lan", "revision":rev})
            scan.assert_called_once()

    def test_failed_activation_removes_only_new_profile(self):
        bus = Mock()
        bus.add.return_value="/new"
        def activation(*args,**kwargs):
            if "up" in args:
                raise n.Rejected("failed")
        with patch.object(n,"local_addresses",return_value={"wlp0":BOUND}),\
             patch.object(n,"panel_ips",return_value={BOUND}),patch.object(n,"nm",side_effect=activation) as nm:
            with self.assertRaises(n.Rejected):
                n.configure(bus,{"action":"address","kind":"lan","mode":"static","address":STATIC},
                            example()["lan"],IDS["wifi"],BOUND)
            self.assertEqual(nm.call_args.args[:3],("connection","delete","uuid"))
            self.assertNotEqual(nm.call_args.args[-1],IDS["wifi"])
            bus.save.assert_not_called()


class ServiceTest(unittest.IsolatedAsyncioTestCase):
    async def test_socket_read_only(self):
        service=n.NetworkService()
        with patch.object(n,"read_state",return_value=({"revision":"one"},{})) as read:
            for action in ("status","status","remote"):
                await service.snapshot(action,{})
            self.assertEqual(read.call_count,2)
            for method in ("apply","add","delete","mode","scan","hotspot","address","connect","trusted"):
                with self.assertRaises(n.Rejected):
                    await service.snapshot(method,{})
            with self.assertRaises(n.Rejected):
                await service.snapshot("status",{"command":"mode"})

    async def test_one_time_local_capability(self):
        service = n.NetworkService()
        service.cache["status"]=(n.time.monotonic(),{"revision":"rev"})
        begin={"action":"status","instance":n.INSTANCE,"revision":"rev"}
        with self.assertRaises(n.Rejected):
            await service.local(BOUND,dict(begin,instance="foreign"))
        grant=await service.local(BOUND,begin)
        cmd={"action":"scan","kind":"wifi","revision":"rev","token":grant["token"]}
        with patch.object(n,"commit") as action:
            with self.assertRaises(n.Rejected):
                await service.local("192.0.2.2",cmd)
            with self.assertRaises(n.Rejected):
                await service.local(BOUND,dict(cmd,token="invalid"))
            await service.local(BOUND,cmd)
            with self.assertRaises(n.Rejected):
                await service.local(BOUND,cmd)
            action.assert_called_once()
            service.cache["status"]=(n.time.monotonic(),{"revision":"rev"})
            new=await service.local(BOUND,begin)
            with self.assertRaisesRegex(n.Rejected,"busy"):
                await service.local(BOUND,dict(cmd,token=new["token"]))
            action.assert_called_once()


if __name__ == "__main__":
    unittest.main()
