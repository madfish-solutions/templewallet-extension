"""The four fallback Tezos RPC hosts the lag proxy can rewrite."""

from pathlib import Path

RPCS = (
    {
        "alias": "temple",
        "url": "https://prod.tcinfra.net/rpc/mainnet",
        "host": "prod.tcinfra.net",
        "prefix": "/rpc/mainnet",
    },
    {
        "alias": "smartpy",
        "url": "https://mainnet.smartpy.io",
        "host": "mainnet.smartpy.io",
        "prefix": "",
    },
    {
        "alias": "tzkt",
        "url": "https://rpc.tzkt.io/mainnet",
        "host": "rpc.tzkt.io",
        "prefix": "/mainnet",
    },
    {
        "alias": "tzbeta",
        "url": "https://rpc.tzbeta.net",
        "host": "rpc.tzbeta.net",
        "prefix": "",
    },
)

LAGS_PATH = Path(__file__).resolve().parent / "lags.json"

# The certificate page is answered by mitmproxy. Tunneling this host reaches the real site,
# which then says the traffic is not going through the proxy.
MITM_IT_HOST = "mitm.it"

# mitmproxy matches "host" or "host:port".
ALLOW_HOSTS = [
    rf"^{host.replace('.', r'\.')}(?::\d+)?$"
    for host in (MITM_IT_HOST, *(rpc["host"] for rpc in RPCS))
]


def intercept_host(host: str) -> bool:
    """True for hosts the proxy should decrypt. Everything else is tunneled."""
    name = host.lower().split(":")[0].rstrip(".")
    if name == MITM_IT_HOST:
        return True
    return any(name == rpc["host"] for rpc in RPCS)


def urls_for(names: list[str]) -> list[str]:
    """Resolve aliases, full URLs, or 'all' to the canonical RPC URLs."""
    if any(name.strip().lower() == "all" for name in names):
        return [rpc["url"] for rpc in RPCS]

    resolved: list[str] = []
    known = ", ".join([rpc["alias"] for rpc in RPCS] + ["all"])
    for name in names:
        token = name.strip().rstrip("/").lower()
        match = next(
            (
                rpc
                for rpc in RPCS
                if token in {rpc["alias"], rpc["url"].rstrip("/").lower(), rpc["host"]}
            ),
            None,
        )
        if match is None:
            raise SystemExit(f"Unknown RPC {name!r}. Use one of: {known}. Or pass the full URL.")
        if match["url"] not in resolved:
            resolved.append(match["url"])
    return resolved
