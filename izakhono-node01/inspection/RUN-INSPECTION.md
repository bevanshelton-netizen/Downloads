# NODE01 owned-host inspection: run guide

This guide is for an existing IZAKHONO-owned Windows or Linux desktop/server only. It does not install NODE01, change the machine, enroll an agent, open ports, or connect a public service.

## Before running

- Use a machine IZAKHONO owns or is authorised to inspect.
- Do not run this on the owner laptop; that device remains an administration client, not NODE01 production runtime.
- Do not buy hardware or cloud services for this step.
- Save the matching inspection script from this branch to a local folder on the candidate machine.

## Windows

1. Download [inspect-owned-host.ps1](https://raw.githubusercontent.com/bevanshelton-netizen/Downloads/izakhono/node01-owned-host-acceptance-v1/izakhono-node01/inspection/inspect-owned-host.ps1).
2. Open PowerShell. Administrator rights are not required for the basic report; some hardware/security fields may be unavailable without them.
3. Run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\inspect-owned-host.ps1
```

The script is intended to be read-only and writes a JSON report. Review the report before sharing it.

## Linux

1. Download [inspect-owned-host.sh](https://raw.githubusercontent.com/bevanshelton-netizen/Downloads/izakhono/node01-owned-host-acceptance-v1/izakhono-node01/inspection/inspect-owned-host.sh).
2. Open a terminal in the folder where it was saved.
3. Run:

```bash
bash ./inspect-owned-host.sh
```

The script is intended to be read-only and writes a text report. Optional SMART information is queried only if the smartctl utility is already installed; the script does not install it or start a disk test.

## Return the result safely

Send the generated report privately for review. Before sharing, remove or mask any serial numbers, asset tags, hostnames, usernames, or other information you do not want disclosed. Do not post the report publicly.

## What happens next

The report will be checked against the NODE01 acceptance standard: CPU/RAM/storage, disk health, operating system support, security controls, network link, and available runtime prerequisites. A report is evidence for assessment, not approval to install or activate anything.

NODE01 remains **UNBOUND** until a separate runtime host is selected, security and backup controls are verified, and the owner acceptance gates are met. No public-live claim, DNS change, paid hosting, hardware purchase, or production installation is authorised by running these scripts.
