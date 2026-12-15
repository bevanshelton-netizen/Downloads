# IZAKHONO NODE01 candidate-host inspection (Windows)
# READ-ONLY: inventory only. Does not install software, change settings, start services,
# alter firewall/DNS, access secrets, or bind NODE01 to this machine.
# Run from PowerShell: .\inspect-owned-host.ps1
$ErrorActionPreference = "Continue"

function Get-SafeValue([scriptblock]$Block) {
    try { & $Block } catch { $null }
}

$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor
$bios = Get-CimInstance Win32_BIOS
$disks = Get-CimInstance Win32_DiskDrive
$volumes = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3"
$physicalDisks = Get-SafeValue { Get-PhysicalDisk | Select-Object FriendlyName, MediaType, BusType, HealthStatus, OperationalStatus, Size }
$secureBoot = Get-SafeValue { Confirm-SecureBootUEFI }
$tpm = Get-SafeValue { Get-Tpm | Select-Object TpmPresent, TpmReady, TpmEnabled, TpmActivated }
$bitlocker = Get-SafeValue { Get-BitLockerVolume | Select-Object MountPoint, VolumeType, ProtectionStatus, VolumeStatus, EncryptionMethod }
$firewall = Get-SafeValue { Get-NetFirewallProfile | Select-Object Name, Enabled, DefaultInboundAction, DefaultOutboundAction }
$adapters = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Select-Object Name, InterfaceDescription, Status, LinkSpeed
$services = Get-CimInstance Win32_Service | Where-Object { $_.State -eq "Running" -and $_.StartMode -eq "Auto" } | Select-Object -First 40 Name, DisplayName, StartMode
$containers = Get-SafeValue { docker version --format '{{.Server.Version}}' 2>$null }
$virtualization = Get-SafeValue { (Get-CimInstance Win32_Processor | Select-Object -First 1).VirtualizationFirmwareEnabled }

$result = [ordered]@{
  inspection = [ordered]@{
    standard = "IZAKHONO NODE01 owned-host read-only inspection v1"
    inspected_utc = (Get-Date).ToUniversalTime().ToString("o")
    changes_made = $false
    node01_binding = "UNBOUND"
    production_approval = "NOT_GRANTED"
  }
  host = [ordered]@{
    computer_name = $env:COMPUTERNAME
    manufacturer = $cs.Manufacturer
    model = $cs.Model
    domain_or_workgroup = $cs.Domain
    ownership_and_authority = "OWNER_CONFIRMATION_REQUIRED"
  }
  operating_system = [ordered]@{
    caption = $os.Caption
    version = $os.Version
    build = $os.BuildNumber
    architecture = $os.OSArchitecture
    last_boot = $os.LastBootUpTime
  }
  cpu = @($cpu | ForEach-Object { [ordered]@{
    name = $_.Name
    cores = $_.NumberOfCores
    logical_processors = $_.NumberOfLogicalProcessors
    virtualization_firmware_enabled = $_.VirtualizationFirmwareEnabled
  }})
  memory = [ordered]@{
    installed_bytes = [int64]$cs.TotalPhysicalMemory
    installed_gb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 2)
  }
  firmware = [ordered]@{
    bios_manufacturer = $bios.Manufacturer
    bios_version = $bios.SMBIOSBIOSVersion
    bios_release_date = $bios.ReleaseDate
    secure_boot = $secureBoot
    tpm = $tpm
  }
  storage = [ordered]@{
    drives = @($disks | ForEach-Object { [ordered]@{
      model = $_.Model
      interface = $_.InterfaceType
      size_bytes = [int64]$_.Size
      status = $_.Status
    }})
    physical_disk_health = $physicalDisks
    fixed_volumes = @($volumes | ForEach-Object { [ordered]@{
      drive = $_.DeviceID
      filesystem = $_.FileSystem
      size_bytes = [int64]$_.Size
      free_bytes = [int64]$_.FreeSpace
    }})
    bitlocker = $bitlocker
  }
  network = [ordered]@{
    physical_adapters = $adapters
    note = "IP addresses, MAC addresses, Wi-Fi names and routes intentionally excluded."
  }
  security = [ordered]@{
    firewall_profiles = $firewall
    tpm = $tpm
    secure_boot = $secureBoot
  }
  workload_indicators = [ordered]@{
    docker_server_version = $containers
    automatic_running_services_sample = $services
    note = "Service sample is informational; review workload ownership before any deployment."
  }
  assessment = [ordered]@{
    automated_decision = "MANUAL_REVIEW_REQUIRED"
    note = "This report is not a production acceptance. Verify ownership, disk health, cooling, power/UPS, backups, security, workload capacity and restore capability."
  }
}

$out = Join-Path (Get-Location) ("IZAKHONO-HOST-INSPECTION-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".json")
$result | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 -Path $out
Write-Host "Read-only inspection complete. Report: $out"
Write-Host "No configuration changes were made. NODE01 remains UNBOUND."
