"""Rewrite Tezos block headers so a chosen RPC looks a few seconds behind.

Only mitm.it and the four fallback RPC hosts are decrypted. Every other connection,
including WebSockets, is tunneled with its real certificate. A WebSocket upgrade is never
rewritten: answering 101 without the server socket crashes mitmdump on close.

Lag seconds are read from lags.json on each response. Change them with set-lag
while this proxy is running.
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mitmproxy import ctx
from mitmproxy import http
from mitmproxy.proxy.layers.tcp import TCPLayer

from lag import read_lags, rpc_for, shift_block
from rpcs import ALLOW_HOSTS, LAGS_PATH, intercept_host


def is_websocket(flow: http.HTTPFlow) -> bool:
    if flow.response is not None and flow.response.status_code == 101:
        return True
    upgrade = flow.request.headers.get("upgrade", "")
    if "websocket" in upgrade.lower():
        return True
    return "sec-websocket-key" in flow.request.headers


class RpcLag:
    def running(self):
        # Decrypt the RPC hosts and mitm.it. Other sites, and their WebSockets, keep their own certificates.
        if list(ctx.options.allow_hosts) != ALLOW_HOSTS:
            ctx.options.allow_hosts = ALLOW_HOSTS
        # Lazy waits until the client handshake, so the server name is still the hostname.
        if ctx.options.connection_strategy != "lazy":
            ctx.options.connection_strategy = "lazy"
        ctx.log.info(f"RPC lag file: {LAGS_PATH}")
        ctx.log.info("Decrypting mitm.it and the four Tezos RPC hosts. Other connections are tunneled.")

    def next_layer(self, nextlayer):
        server = nextlayer.context.server.address
        if not server or intercept_host(server[0]):
            return
        # A TLS layer is already chosen. Replacing it here would break the handshake.
        if any(type(layer).__name__ in {"ClientTLSLayer", "ServerTLSLayer"} for layer in nextlayer.context.layers):
            return
        if not isinstance(nextlayer.layer, TCPLayer):
            nextlayer.layer = TCPLayer(nextlayer.context, ignore=True)

    def response(self, flow: http.HTTPFlow):
        if flow.response is None or is_websocket(flow):
            return
        rpc = rpc_for(flow.request.pretty_host, flow.request.path)
        if rpc is None:
            return
        seconds = read_lags().get(rpc["url"], 0)
        if seconds <= 0:
            return
        try:
            payload = flow.response.json()
        except ValueError:
            return
        if not shift_block(payload, seconds):
            return
        flow.response.text = json.dumps(payload)
        ctx.log.info(f"Lagged {rpc['alias']} {flow.request.path} by {seconds}s")


addons = [RpcLag()]
