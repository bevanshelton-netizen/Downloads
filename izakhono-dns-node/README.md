# IZAKHONO DNS NODE

Authoritative-only DNS for IZAKHONO-owned zones. It is deliberately not a recursive resolver.

Capabilities: UDP/TCP authoritative DNS; A, AAAA, CNAME, NS, SOA, MX, TXT and CAA records; authoritative NXDOMAIN/NODATA responses; loopback health/control; zone reload; low-privilege systemd service; zero runtime npm dependencies.

The safe first production use is the delegated child zone domains.izakhonoafrica.co.za. Moving the whole izakhonoafrica.co.za apex must wait until every existing mail, TXT verification, website and other DNS record has been imported and verified.

Files:
- /etc/izakhono/dns-zone.json
- /etc/izakhono/dns-node.env
- control health: http://127.0.0.1:8900/health

The installer starts on loopback port 5353. The owned-public-edge activation script moves it to authoritative port 53 only after writing a production zone.

## High-availability route switching

The HA route helper is a manual, fenced operation; automatic failover remains disabled. Before touching the zone file it validates the DNS control key and both service ports. It creates a non-overwriting pre-change backup, writes the candidate zone to a temporary file, and atomically replaces the configured zone file.

The helper then requests a zone reload and verifies the requested A record against the configured authoritative resolver. The fencing state is committed only after that verification succeeds. If reload, DNS verification, or state persistence fails after the candidate zone was installed, the helper restores the pre-change backup and requests another reload. If that recovery reload also fails, the command reports both the original failure and the recovery failure; an operator must treat DNS state as uncertain and inspect the authoritative service before any further route operation.

A successful helper result is evidence only for the configured local authoritative resolver. It does not prove parent-zone delegation, public recursive propagation, public HTTPS health, or customer reachability. Never use this helper as a substitute for those separate release gates.
