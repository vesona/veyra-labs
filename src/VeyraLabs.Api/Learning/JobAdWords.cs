namespace VeyraLabs.Api.Learning;

/// <summary>Something a job ad may ask for, and what in the app teaches it.</summary>
/// <param name="Words">Separated by "|". Found whole, with or without a final "s". A word starting with "=" keeps its capitals.</param>
public sealed record JobNeed(string Id, string Name, string Words)
{
    public string[] Skills { get; init; } = [];
    /// <summary>A whole system, such as Linux: all work on it counts.</summary>
    public string[] Os { get; init; } = [];
    /// <summary>Lessons that explain it, where no exercise practices it.</summary>
    public string[] Lessons { get; init; } = [];
}

/// <summary>
/// The words a job ad is searched for. To teach the app a new word, add it to its line. What the app does not teach is
/// listed too, with nothing behind it, so that an ad asking for it says so instead of keeping quiet.
/// </summary>
public static class JobAdWords
{
    public static readonly JobNeed[] All =
    [
        // Whole systems.
        new("linux", "Linux", "Linux|Ubuntu|Debian|Unix") { Os = [OperatingSystems.Linux, OperatingSystems.Rocky] },
        new("rhel", "Red Hat Linux (RHEL, Rocky)", "Red Hat|RHEL|Rocky Linux|CentOS|AlmaLinux|RHCSA") { Os = [OperatingSystems.Rocky] },
        new("windows-server", "Windows Server", "Windows Server|Windows administration|Windows administrator") { Os = [OperatingSystems.Windows] },

        // Skills with exercises. The ids are those of the Progress page.
        new("networking", "Networking", "networking|network|TCP/IP|TCP|UDP|IP addressing|subnetting|subnet|VLAN|routing|router|switching|switches|=LAN|=WAN|DHCP|=NAT|OSPF|BGP|CCNA") { Skills = ["networking"] },
        new("dns", "DNS", "DNS|name resolution") { Skills = ["name-resolution", "windows-dns"] },
        new("firewalls", "Firewalls", "firewall|iptables|nftables|access control list|=ACL") { Skills = ["firewalld", "windows-firewall"] },
        new("firewalld", "firewalld", "firewalld") { Skills = ["firewalld"] },
        new("vpn", "VPN", "VPN|IPsec|WireGuard") { Skills = ["vpn"] },
        new("files", "Files and the command line", "command line|command-line|CLI|Bash|shell") { Skills = ["shell"] },
        new("scripting", "Scripting", "scripting|script|Bash scripting|shell scripting|shell script|Python|automation|automate|automating") { Skills = ["scripting"] },
        new("powershell", "Windows PowerShell", "PowerShell") { Skills = ["windows-powershell"] },
        new("scheduling", "Scheduled jobs", "cron|scheduled task|job scheduling") { Skills = ["scheduling", "windows-scheduling"] },
        new("services", "Services and startup", "systemd|Linux services|Windows services|boot process|service management") { Skills = ["systemd", "windows-services"] },
        new("performance", "Processes and performance", "performance tuning|performance troubleshooting|process management|capacity planning") { Skills = ["processes"] },
        new("storage", "Disks and file systems", "storage|file system|filesystem|disk management|RAID|NFS") { Skills = ["storage", "windows-storage"] },
        new("lvm", "LVM", "LVM|logical volume") { Skills = ["lvm"] },
        new("shares", "File shares", "file share|file sharing|shared drive|SMB|Samba") { Skills = ["windows-shares"] },
        new("backups", "Backups", "backup|back-up|disaster recovery|restoring data") { Skills = ["backups"] },
        new("accounts", "Users and groups", "user account|user management|account management|users and groups|identity and access management|=IAM|onboarding and offboarding|starters and leavers|joiners and leavers|password reset") { Skills = ["users-groups", "windows-accounts"] },
        new("permissions", "File permissions", "file permission|permissions|NTFS|access rights|least privilege") { Skills = ["linux-permissions", "windows-permissions"] },
        new("active-directory", "Active Directory and Group Policy", "Active Directory|=AD|Group Policy|GPO|domain controller") { Skills = ["windows-accounts"] },
        new("ssh", "Remote access with SSH", "SSH") { Skills = ["ssh"] },
        new("remote", "Remote access", "remote access|remote administration|remote management|WinRM") { Skills = ["ssh", "windows-remoting"] },
        new("web", "Web servers and certificates", "web server|Apache|nginx|IIS|TLS|SSL|certificate management|PKI") { Skills = ["web-server", "windows-web"] },
        new("logs", "Logs and monitoring", "log analysis|log review|logging|monitoring|event log|SIEM|syslog") { Skills = ["log-analysis", "windows-logging", "monitoring"] },
        new("incidents", "Security incidents", "incident response|security incident|security operations|SOC|threat detection|threat hunting|alert triage|triaging alerts|digital forensics") { Skills = ["incident-response"] },
        new("hardening", "Security hardening", "hardening|security best practice|secure configuration") { Skills = ["hardening", "selinux"] },
        new("selinux", "SELinux", "SELinux") { Skills = ["selinux"] },
        new("authentication", "Sign-in and authentication", "authentication|MFA|2FA|multi-factor|multifactor|single sign-on|SSO") { Skills = ["authentication"] },
        new("vulnerabilities", "Vulnerabilities and patching", "vulnerability|vulnerabilities|vulnerability management|patching|patch management|CVE") { Skills = ["vulnerability-management"] },
        new("email", "Email security", "phishing|SPF|DKIM|DMARC|email security") { Skills = ["email-security"] },
        new("packages", "Installing software", "package management|software installation|software deployment") { Skills = ["packages"] },
        new("containers", "Containers", "container|containerization|containerisation|Docker|Podman") { Skills = ["containers"] },
        new("cloud", "Cloud (AWS)", "AWS|Amazon Web Services|EC2|S3|cloud infrastructure|cloud computing|cloud platform|cloud technologies") { Skills = ["cloud-networking", "cloud-identity", "cloud-storage"] },
        new("git", "Git", "Git|version control|GitHub|GitLab") { Skills = ["git"] },
        new("pipelines", "Deployment pipelines", "CI/CD|continuous integration|continuous deployment|deployment pipeline|DevOps") { Skills = ["pipelines"] },
        new("apis", "Web APIs", "API|=REST|RESTful") { Skills = ["apis"] },
        new("sql", "Databases and SQL", "SQL|database|PostgreSQL|Postgres|MySQL|MariaDB") { Skills = ["sql", "databases"] },
        new("hardware", "Hardware", "hardware|PC repair|PC builds|peripherals") { Skills = ["hardware"] },
        new("support", "IT support", "IT support|technical support|help desk|helpdesk|service desk|desktop support|end user support|end-user support|troubleshooting|1st line|2nd line|first line|second line") { Skills = ["support"] },

        // Explained in a lesson, with nothing to practice it on.
        new("change", "Change management", "change management|change control|ITIL") { Lessons = ["planned-changes", "keeping-systems-running"] },
        new("microsoft-365", "Microsoft 365 and Entra ID", "Microsoft 365|Office 365|=M365|=O365|Entra ID|=Entra|Azure AD|Azure Active Directory|Exchange Online") { Lessons = ["windows-cloud-accounts"] },
        new("virtualization", "Virtual machines", "virtualisation|virtualization|virtual machine|VMware|Hyper-V|vSphere|=ESXi") { Lessons = ["virtual-machines"] },
        new("wireless", "Wi-Fi", "Wi-Fi|WiFi|wireless") { Lessons = ["support-wifi"] },
        new("printers", "Printers", "printer|printing") { Lessons = ["support-printers"] },
        new("phones", "Phones and mobile devices", "iPhone|iOS|Android|mobile device") { Lessons = ["phones"] },
        new("macs", "Macs", "=Mac|macOS|Mac OS") { Lessons = ["macs"] },
        new("writing", "Tickets and documentation", "documentation|documenting|ticketing system|ticketing|written communication") { Lessons = ["support-tickets"] },

        // Not taught.
        new("azure", "Microsoft Azure", "Azure"),
        new("gcp", "Google Cloud", "GCP|Google Cloud"),
        new("terraform", "Terraform and infrastructure as code", "Terraform|infrastructure as code|infrastructure-as-code|=IaC|CloudFormation|=Bicep"),
        new("ansible", "Configuration tools (Ansible, Puppet, Chef)", "Ansible|Puppet|Chef|configuration management"),
        new("kubernetes", "Kubernetes", "Kubernetes|=K8s|OpenShift"),
        new("jenkins", "Jenkins", "Jenkins"),
        new("programming", "Programming languages", "Java|JavaScript|TypeScript|C#|C++|=.NET|Golang|Ruby|=PHP|=Rust|React|Node.js"),
        new("cisco", "Network vendor equipment", "Cisco|Juniper|Aruba|Meraki|Fortinet|FortiGate|Palo Alto|SonicWall"),
        new("voip", "Telephony (VoIP)", "VoIP|telephony"),
        new("siem-products", "Named security products", "Splunk|Sentinel|Wazuh|QRadar|CrowdStrike|SentinelOne|Microsoft Defender|EDR|XDR"),
        new("monitoring-products", "Named monitoring tools", "Nagios|Zabbix|Datadog|Prometheus|Grafana|SolarWinds|PRTG"),
        new("pentest", "Penetration testing", "penetration testing|penetration test|pentest|pentesting|Metasploit|Burp Suite|red team"),
        new("compliance", "Compliance and risk", "compliance|=ISO 27001|ISO27001|NIST|PCI|GDPR|HIPAA|SOC 2|risk assessment|risk management|=audit|auditing"),
        new("device-management", "Device management tools", "Intune|SCCM|MECM|MDM|Jamf|Autopilot"),
        new("business-tools", "Business software", "ServiceNow|Jira|Zendesk|Salesforce|=SAP|SharePoint|Microsoft Teams|Microsoft Office"),
        new("people", "Communication and customer service", "communication skills|customer service|customer-facing|customer facing|teamwork|team player|stakeholder|interpersonal"),
        new("certificates", "Certifications and degrees", "certification|certified|CompTIA|Security+|Network+|=A+|CCNP|CISSP|MCSA|=AZ-900|=AZ-104|degree|Bachelor's|Bachelors|diploma"),
        new("clearance", "Clearance and driving licence", "security clearance|driving licence|driver's license|right to work"),
    ];
}
