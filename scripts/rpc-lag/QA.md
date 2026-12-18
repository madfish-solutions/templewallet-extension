# Testing a stale Tezos node

This guide is for checking that the wallet stops using a Tezos node whose latest block is too old, and switches to another node.

You can do it with your browser having extension installed.

Most of connections are passed through unchanged. Only block responses from these four nodes can be delayed:

| Name in the commands | Address |
| --- | --- |
| temple | `https://prod.tcinfra.net/rpc/mainnet` |
| smartpy | `https://mainnet.smartpy.io` |
| tzkt | `https://rpc.tzkt.io/mainnet` |
| tzbeta | `https://rpc.tzbeta.net` |

The wallet treats the node it is using as stale when that block is more than **2.5 minutes** (150 seconds) behind the phone's clock. It then asks the other nodes one by one and switches to the first whose block is more than 150 seconds newer. If none is, it stays and does not ask again for 60 seconds. Use **180 seconds** in the scenarios below.

## What you need

- Python 3: `brew install python3`
- [mitmproxy](https://mitmproxy.org/) on the computer: `brew install mitmproxy`

## Start the proxy

In the project folder:

```bash
scripts/rpc-lag/start
```

Leave this window open.

The first start also creates the mitmproxy certificate. The window prints the file path, usually `~/.mitmproxy/mitmproxy-ca-cert.pem`. You install it from your device in the next steps, not by copying that file.

## Point your device at the proxy

Do this before opening the certificate page. `http://mitm.it` only works while the device is using the proxy.

If you use Firefox, go to "Settings" > "Privacy and security" > "Connection and software security" > "Configure proxy", then select "Manual proxy configuration", set HTTP proxy to `localhost` with port 8080 and check "Also use this proxy for HTTPS". Finally, press "OK" button to apply the settings.

Otherwise, you have to set this proxy in system-wide settings. On macOS, they are available in "Settings" > "Network" > your network connection > "Details" > "Proxy". Enable webproxy for both HTTP and HTTPS.

## Trust the certificate

On your device, open the browser for testing and go to `http://mitm.it` (not https). Tap the button for your platform (or Firefox option for Firefox browser) and install the certificate.

## Set a lag

Open a **second** terminal on the computer. The proxy window stays running.

Show or change the delay with:

```bash
scripts/rpc-lag/set-lag --seconds 180 --rpc temple
```

`--seconds` is how far behind that node's block looks. `--rpc` can be repeated, and can be `temple`, `smartpy`, `tzkt`, `tzbeta`, `all`, or the full URL.

```bash
scripts/rpc-lag/set-lag --seconds 180 --rpc smartpy --rpc tzkt
scripts/rpc-lag/set-lag --seconds 0 --rpc all
```

`0` clears the lag. You do not restart the proxy. The next block response uses the new value.

The wallet looks at the node it is using about every **10 seconds**. After you set a lag, wait that long before deciding nothing happened. If no other node is far enough ahead, it stays for **60 seconds** before asking again. After it has left Temple, it checks Temple about every **5 minutes** and comes back once that block is within 2.5 minutes of the phone's clock.

## What you should see

1. With one of RPCs lagged by 180 seconds and the others at 0, there should still be requests for headers from all RPCs, but there should not be any other requests to the lagged RPC.
4. The proxy window logs a line like `Lagged temple .../blocks/head/header by 180s` when it rewrites a block.

All functionality should keep working. Those requests are not delayed. Only the block time we show the wallet is changed.

## Scenarios

**One node is behind.** `set-lag --seconds 180 --rpc temple`. Within about 10 seconds the extension should start querying another node.

**That node recovers.** `set-lag --seconds 0 --rpc temple`. The wallet keeps using the other node until the next Temple check, about 5 minutes after the switch. Then the extension can move back to Temple.

**Only one node is healthy.** `set-lag --seconds 180 --rpc smartpy --rpc tzkt --rpc tzbeta`, and `set-lag --seconds 0 --rpc temple`. The extension should stay on Temple.

A lag of 30 seconds should **not** switch nodes. That is still inside the 2.5 minute limit.

## When you are finished

1. Clear the lags: `scripts/rpc-lag/set-lag --seconds 0 --rpc all`
2. In the proxy window, press Ctrl-C.
3. Disable the proxy depending on your browser and platform.

If you skip the last step, the device loses internet as soon as the proxy stops.
